#!/usr/bin/env node
/*
 * Live HTTP smoke for GET /api/v1/users/me/export (GDPR export).
 * Run from repository root against the default .env service: node test/users-export-smoke.cjs
 * No Nest boot, mocked service, migrations, truncation, or mutations of existing data.
 * SQL is limited to test-user bootstrap and fixture-scoped final cleanup.
 */
'use strict';

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const path = require('node:path');
const { Client } = require('pg');
const bcrypt = require('bcryptjs');
require('dotenv').config({
  path: path.resolve(__dirname, '../.env'),
  quiet: true,
});

const BASE = 'http://127.0.0.1:3000/api/v1';
const runId = `ue-smoke-${Date.now()}-${randomUUID().slice(0, 8)}`;
let assertions = 0;
let requests = 0;
let interrupted = false;
const started = Date.now();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const check = (condition, label) => {
  assert.ok(condition, label);
  assertions++;
};
const equal = (actual, expected, label) => {
  assert.deepEqual(actual, expected, label);
  assertions++;
};

for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => {
    interrupted = true;
  });

const db = new Client(
  process.env.DATABASE_URL
    ? { connectionString: process.env.DATABASE_URL }
    : {
        host: process.env.DATABASE_HOST,
        port: Number(process.env.DATABASE_PORT || 5432),
        database: process.env.DATABASE_NAME,
        user: process.env.DATABASE_USERNAME,
        password: process.env.DATABASE_PASSWORD,
        ...(process.env.DATABASE_SSL_ENABLED === 'true'
          ? {
              ssl: {
                rejectUnauthorized:
                  process.env.DATABASE_REJECT_UNAUTHORIZED === 'true',
                ca: process.env.DATABASE_CA,
                key: process.env.DATABASE_KEY,
                cert: process.env.DATABASE_CERT,
              },
            }
          : {}),
      },
);

async function http(
  method,
  route,
  { token, body, status = 200 } = {},
) {
  if (interrupted) throw new Error('Interrupted; cleaning up fixtures');
  let response;
  try {
    response = await fetch(`${BASE}${route}`, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (error) {
    throw new Error(`${method} ${route} failed: ${error.message}`);
  }
  requests++;
  let payload = null;
  if (response.status !== 204) {
    payload = await response.json().catch(() => null);
  }
  if (response.status !== status) {
    throw new Error(
      `${method} ${route} expected ${status} got ${response.status}: ${JSON.stringify(payload)?.slice(0, 300)}`,
    );
  }
  return payload;
}

let fixtureUserId;

async function main() {
  await db.connect();
  const email = `${runId}@example.com`;
  const password = randomUUID();
  const inserted = await db.query(
    `INSERT INTO "user" (email,password,provider,"displayName",handle,"roleId","statusId")
     VALUES ($1,$2,'email',$3,$4,2,1) RETURNING id`,
    [email, await bcrypt.hash(password, 10), runId, `@${runId}`],
  );
  fixtureUserId = inserted.rows[0].id;

  const login = await http('POST', '/auth/email/login', {
    body: { email, password },
  });
  equal(login.user.id, fixtureUserId, 'real HTTP login uses fixture user');

  // 401 without a bearer token.
  await http('GET', '/users/me/export', { status: 401 });

  const pet = await http('POST', '/pets', {
    token: login.token,
    body: { nickname: `${runId}-dog`, species: 'dog' },
    status: 201,
  });
  await http('POST', '/species-requests', {
    token: login.token,
    body: { speciesName: 'Rabbit', note: 'smoke export' },
    status: 201,
  });

  const archive = await http('GET', '/users/me/export', {
    token: login.token,
  });

  const sections = [
    'exportedAt',
    'user',
    'pets',
    'posts',
    'walks',
    'blocks',
    'speciesRequests',
  ];
  equal(
    Object.keys(archive).sort(),
    sections.sort(),
    'export has exactly the seven contract keys',
  );
  check(
    !Number.isNaN(Date.parse(archive.exportedAt)),
    'exportedAt parses as ISO timestamp',
  );
  equal(archive.user.id, fixtureUserId, 'archive user is the fixture account');
  equal(archive.user.email, email, 'archive carries the login email');
  check(
    archive.pets.length === 1 && archive.pets[0].id === pet.id,
    'archive lists the pet created over HTTP',
  );
  check(
    archive.speciesRequests.length === 1 &&
      archive.speciesRequests[0].speciesName === 'Rabbit',
    'archive lists the species request',
  );
  for (const key of ['posts', 'walks', 'blocks'])
    check(Array.isArray(archive[key]), `${key} section is an array`);

  const serialized = JSON.stringify(archive).toLowerCase();
  for (const forbidden of ['password', '"hash"', 'session', 'refresh', 'token'])
    check(
      !serialized.includes(forbidden),
      `archive never contains ${forbidden}`,
    );

  // forgot/password must stay 204 even with no local SMTP (dev safe-degrade).
  await http('POST', '/auth/forgot/password', {
    body: { email },
    status: 204,
  });

  console.log(
    `PASS all: ${assertions} assertions, ${requests} HTTP requests, ${((Date.now() - started) / 1000).toFixed(1)}s`,
  );
}

;(async () => {
  try {
    await main();
  } catch (error) {
    console.error(`FAIL ${error.message}`);
    process.exitCode = 1;
  }
})().finally(async () => {
  if (fixtureUserId) {
    // Fixture-scoped cleanup: sessions reference the user without cascade,
    // so drop them first; remaining FKs cascade from the user row.
    await db.query('DELETE FROM session WHERE "userId" = $1', [fixtureUserId]);
    const removed = await db.query('DELETE FROM "user" WHERE id = $1', [
      fixtureUserId,
    ]);
    check(removed.rowCount === 1, 'fixture user fully removed');
    const left = await db.query('SELECT id FROM "user" WHERE id = $1', [
      fixtureUserId,
    ]);
    check(left.rowCount === 0, 'zero residue verified');
    console.log(
      `PASS cleanup: fixture user and cascaded rows removed (${assertions} assertions total)`,
    );
  }
  await db.end().catch(() => {});
});
