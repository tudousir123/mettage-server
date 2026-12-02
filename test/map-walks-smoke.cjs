#!/usr/bin/env node
/*
 * Live HTTP integration smoke for the default .env database + real OSS service.
 * Run from repository root: node test/map-walks-smoke.cjs
 * No Nest boot, mocked service, migrations, truncation, or mutations of existing data.
 * SQL is limited to test-user bootstrap, assertions, and fixture-scoped final cleanup.
 * Every API mutation uses an actual HTTP request. Do not run concurrent copies.
 */
'use strict';

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const path = require('node:path');
const { Client } = require('pg');
const bcrypt = require('bcryptjs');
const {
  S3Client,
  DeleteObjectCommand,
  HeadObjectCommand,
  GetBucketVersioningCommand,
  ListObjectVersionsCommand,
} = require('@aws-sdk/client-s3');
require('dotenv').config({
  path: path.resolve(__dirname, '../.env'),
  quiet: true,
});

const BASE = 'http://127.0.0.1:3000/api/v1';
const cleanupRun =
  process.argv[2] === '--cleanup-run' ? process.argv[3] : undefined;
if (
  process.argv.length > 2 &&
  !/^mw-smoke-\d{13}-[a-f0-9]{8}$/.test(cleanupRun ?? '')
)
  throw new Error('Expected --cleanup-run followed by an exact smoke run ID');
const runId =
  cleanupRun ?? `mw-smoke-${Date.now()}-${randomUUID().slice(0, 8)}`;
const userIds = [];
const uploadKeys = new Set();
const petIds = new Set();
const postIds = new Set();
let assertions = 0;
let requests = 0;
let lastRequestAt = 0;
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
const phase = (label) =>
  console.log(
    `PASS ${label} (${assertions} assertions, ${requests} HTTP requests)`,
  );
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
let oss;
let bucketVersioning;

async function ossSend(command) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await oss.send(command, {
        abortSignal: AbortSignal.timeout(15000),
      });
    } catch (error) {
      // Only idempotent reads/deletes use this helper; never replay API mutations.
      if (
        attempt >= 2 ||
        (error.$metadata?.httpStatusCode &&
          error.$metadata.httpStatusCode < 500)
      )
        throw error;
      console.log(
        'WAIT transient OSS request; retrying with a bounded timeout',
      );
    }
  }
}

async function objectVersions(key) {
  const found = [];
  let KeyMarker, VersionIdMarker;
  for (;;) {
    const page = await ossSend(
      new ListObjectVersionsCommand({
        Bucket: process.env.AWS_POST_MEDIA_BUCKET,
        Prefix: key,
        KeyMarker,
        VersionIdMarker,
      }),
    );
    for (const row of [
      ...(page.Versions ?? []),
      ...(page.DeleteMarkers ?? []),
    ]) {
      if (row.Key === key) found.push(row);
    }
    if (!page.IsTruncated) return found;
    check(Boolean(page.NextKeyMarker), 'version listing provides continuation');
    KeyMarker = page.NextKeyMarker;
    VersionIdMarker = page.NextVersionIdMarker;
  }
}

async function http(
  method,
  route,
  { token, body, status = 200, binary = false } = {},
) {
  if (interrupted) throw new Error('Interrupted; cleaning up fixtures');
  // At most 80 requests/min from this script, leaving capacity for iOS integration.
  await sleep(Math.max(0, 750 - (Date.now() - lastRequestAt)));
  for (let attempt = 0; attempt < 4; attempt++) {
    lastRequestAt = Date.now();
    requests++;
    let response;
    try {
      response = await fetch(`${BASE}${route}`, {
        method,
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(30000),
        redirect: 'error',
      });
    } catch {
      if (method === 'GET' && attempt < 3) {
        console.log('WAIT transient HTTP read failure; retrying GET only');
        await sleep(1000);
        continue;
      }
      // Never retry ambiguous failures of POST/toggle requests.
      throw new Error(
        `${method} ${route.split('?')[0]} transport failure (not retried)`,
      );
    }
    if (response.status === 429 && attempt < 3) {
      // Nest's throttler rejects before controller execution, so a confirmed 429 is safe to retry.
      const retry = response.headers.get('retry-after');
      const seconds = Number(retry);
      const delay = retry && Number.isFinite(seconds) ? seconds * 1000 : 61000;
      await response.arrayBuffer();
      console.log('WAIT shared-IP rate limit; retrying a rejected request');
      await sleep(Math.max(1000, Math.min(delay + 1000, 61000)));
      continue;
    }
    let bytes;
    try {
      bytes = Buffer.from(await response.arrayBuffer());
    } catch {
      if (method === 'GET' && attempt < 3) {
        console.log('WAIT interrupted HTTP read; retrying GET only');
        await sleep(1000);
        continue;
      }
      throw new Error(`${method} response body failed (no unsafe retry)`);
    }
    check(
      response.status === status,
      `${method} ${route.split('?')[0]} expected HTTP ${status}, received ${response.status}`,
    );
    if (binary) return { bytes, headers: response.headers };
    return bytes.length ? JSON.parse(bytes.toString('utf8')) : null;
  }
}
const get = (route, token, status = 200) =>
  http('GET', route, { token, status });
const post = (route, body, token, status = 201) =>
  http('POST', route, { body, token, status });
const patch = (route, body, token) => http('PATCH', route, { body, token });
const del = (route, token, status = 204) =>
  http('DELETE', route, { token, status });
const rows = async (sql, args = []) => (await db.query(sql, args)).rows;

// Independent spherical-vector oracle, deliberately not importing route-privacy.ts.
const R = 6371008.8;
const rad = (degrees) => (degrees * Math.PI) / 180;
const vec = (p) => [
  Math.cos(rad(p.lat)) * Math.cos(rad(p.lng)),
  Math.cos(rad(p.lat)) * Math.sin(rad(p.lng)),
  Math.sin(rad(p.lat)),
];
const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const norm = (v) => Math.hypot(...v);
const unit = (v) => v.map((x) => x / norm(v));
const angle = (a, b) => Math.atan2(norm(cross(a, b)), dot(a, b));
const distance = (a, b) => R * angle(vec(a), vec(b));
function segmentDistance(home, start, end) {
  const h = vec(home),
    a = vec(start),
    b = vec(end);
  const n = cross(a, b),
    ab = angle(a, b);
  let best = Math.min(angle(h, a), angle(h, b));
  if (norm(n) < 1e-14) return R * best;
  const normal = unit(n);
  const projected = h.map((v, i) => v - dot(h, normal) * normal[i]);
  if (norm(projected) < 1e-14) return R * best;
  const foot = unit(projected);
  for (const p of [foot, foot.map((v) => -v)]) {
    if (Math.abs(angle(a, p) + angle(p, b) - ab) < 1e-10)
      best = Math.min(best, angle(h, p));
  }
  return R * best;
}
function verifyPrivacy(actual, original, label) {
  check(
    !('publicRoutePoints' in actual),
    `${label}: public response excludes owner-only geometry field`,
  );
  for (const home of [original[0], original.at(-1)]) {
    for (const point of actual.routePoints) {
      check(
        distance(home, point) >= 300,
        `${label}: every point clears both 300m circles`,
      );
      check(!('timestamp' in point), `${label}: public point strips timestamp`);
    }
    for (let i = 1; i < actual.routePoints.length; i++) {
      check(
        segmentDistance(
          home,
          actual.routePoints[i - 1],
          actual.routePoints[i],
        ) >= 300,
        `${label}: every rendered geodesic segment clears both 300m circles`,
      );
    }
  }
}
const original = Array.from({ length: 41 }, (_, i) => ({
  lat: 31.2,
  lng: 121.4 + i * 0.0005,
  timestamp: new Date(Date.UTC(2026, 10, 30, 8, 0, i * 30)).toISOString(),
}));
function walkBody(ids, overrides = {}) {
  return {
    petIds: ids,
    startedAt: '2026-11-30T08:00:00.000Z',
    endedAt: '2026-11-30T08:20:00.000Z',
    distanceMeters: 1,
    durationSeconds: 1,
    visibility: 'public',
    routePoints: original,
    caption: runId,
    ...overrides,
  };
}
async function createUser(suffix) {
  const password = `Smoke-${randomUUID()}-9`;
  const email = `${runId}-${suffix}@mettage.test`;
  const [user] = await rows(
    `INSERT INTO "user" (email,password,provider,"displayName",handle,"roleId","statusId")
    VALUES ($1,$2,'email',$3,$4,2,1) RETURNING id`,
    [
      email,
      await bcrypt.hash(password, 10),
      `${runId}-${suffix}`,
      `@${runId}-${suffix}`,
    ],
  );
  userIds.push(user.id);
  const login = await post(
    '/auth/email/login',
    { email, password },
    undefined,
    200,
  );
  equal(login.user.id, user.id, 'real HTTP login uses fixture user');
  check(
    typeof login.token === 'string' && login.token.length > 30,
    'login returns token',
  );
  return { id: user.id, token: login.token };
}
async function createPet(user, suffix) {
  const pet = await post(
    '/pets',
    { nickname: `${runId}-${suffix}`, species: 'dog' },
    user.token,
  );
  petIds.add(pet.id);
  return pet;
}
async function createWalk(user, body) {
  const walk = await post('/walks', body, user.token);
  if (walk.postId) postIds.add(walk.postId);
  return walk;
}
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
  'base64',
);
async function upload(user, suffix) {
  const result = await post(
    '/media/presign',
    {
      fileName: `${runId}-${suffix}.png`,
      mimeType: 'image/png',
      fileSize: png.length,
      scene: 'post',
    },
    user.token,
    200,
  );
  // Register keys before checking anything so even partially completed uploads are cleaned.
  uploadKeys.add(result.objectKey);
  check(
    ['s3', 's3-presigned'].includes(result.driver),
    'presign uses real OSS driver',
  );
  check(
    new URL(result.uploadUrl).hostname.endsWith('.aliyuncs.com'),
    'presigned upload targets OSS',
  );
  let response;
  try {
    response = await fetch(result.uploadUrl, {
      method: 'PUT',
      headers: {
        'Content-Type': 'image/png',
        'Content-Length': String(png.length),
      },
      body: png,
      signal: AbortSignal.timeout(30000),
    });
  } catch {
    throw new Error('OSS fixture upload transport failure');
  }
  check(response.status === 200, 'real OSS presigned PUT succeeds');
  await response.arrayBuffer();
  return { ...result, route: `/media/post-files/${result.objectKey}` };
}
async function readPhoto(photo, token, status = 200) {
  const result = await http('GET', photo.route, {
    token,
    status,
    binary: true,
  });
  if (status === 200) {
    equal(result.bytes, png, 'streamed real OSS image bytes match upload');
    equal(
      result.headers.get('cache-control'),
      'private, no-store',
      'media has private no-store cache policy',
    );
    check(
      result.headers.get('content-type').startsWith('image/png'),
      'streamed media MIME matches',
    );
    check(
      !result.headers.has('location'),
      'media response streams without public URL redirect',
    );
  }
}

async function initializeOSS() {
  check(
    ['s3', 's3-presigned'].includes(process.env.FILE_DRIVER),
    'default .env uses OSS storage',
  );
  check(
    process.env.AWS_POST_MEDIA_BUCKET && process.env.AWS_S3_ENDPOINT,
    'default OSS settings exist',
  );
  oss = new S3Client({
    region: process.env.AWS_S3_REGION,
    endpoint: process.env.AWS_S3_ENDPOINT,
    forcePathStyle: false,
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
    credentials: {
      accessKeyId: process.env.ACCESS_KEY_ID,
      secretAccessKey: process.env.SECRET_ACCESS_KEY,
    },
  });
  const versioning = await ossSend(
    new GetBucketVersioningCommand({
      Bucket: process.env.AWS_POST_MEDIA_BUCKET,
    }),
  );
  bucketVersioning = versioning.Status ?? 'Disabled';
  check(
    ['Disabled', 'Enabled', 'Suspended'].includes(bucketVersioning),
    'OSS versioning state known before creating fixtures',
  );
  console.log(`INFO real OSS bucket versioning: ${bucketVersioning}`);
}

async function main() {
  await initializeOSS();
  console.log(`INFO fixture run: ${runId}`);
  equal((await get('/health')).status, 'ok', 'live service healthy');
  const a = await createUser('a'),
    b = await createUser('b');
  const a1 = await createPet(a, 'a1'),
    a2 = await createPet(a, 'a2'),
    b1 = await createPet(b, 'b1');

  const seeds = (await get('/map/spots?limit=100')).items.filter((s) =>
    s.id.startsWith('f17d9f10-ec01-4000-8000-'),
  );
  equal(seeds.length, 12, 'all twelve representative seeds are public');
  equal(
    [...new Set(seeds.map((s) => s.city))].sort(),
    ['Berlin', 'London', '上海', '北京'].sort(),
    'seeds cover four cities',
  );
  equal(
    [...new Set(seeds.map((s) => s.category))].sort(),
    ['cafe', 'hospital', 'park'],
    'seeds cover three categories',
  );
  check(
    seeds.every(
      (s) =>
        s.source === 'curated' &&
        s.attribution &&
        s.tags.includes('approx-location'),
    ),
    'seeds are attributed curated approximate markers',
  );
  for (const city of ['上海', '北京', 'London', 'Berlin'])
    equal(
      seeds.filter((s) => s.city === city).length,
      3,
      `${city} contains three seeds`,
    );
  for (const category of ['cafe', 'hospital', 'park', 'shop']) {
    const items = (
      await get(`/map/spots?category=${category}&source=curated&limit=100`)
    ).items;
    check(
      items.every((s) => s.category === category && s.source === 'curated'),
      'category/source filters intersect',
    );
  }
  const osm = (await get('/map/spots?source=osm')).items;
  check(
    osm.every((s) => s.source === 'osm'),
    'OSM source remains separate',
  );
  const near = (await get('/map/spots?lat=31.241&lng=121.442&radiusMeters=1'))
    .items;
  check(
    near.some((s) => s.id === seeds.find((s) => s.name === '长寿公园').id),
    '1m radius includes exact seed position',
  );
  check(
    near.every((s) => s.distanceMeters <= 1),
    'radius excludes distant spots',
  );
  const defaults = (await get('/map/spots?lat=31.241&lng=121.442')).items;
  check(
    defaults.every(
      (s, i) =>
        s.distanceMeters <= 5000 &&
        (!i || s.distanceMeters >= defaults[i - 1].distanceMeters),
    ),
    'default 5000m sorted by distance',
  );
  equal((await get('/map/spots?limit=1')).items.length, 1, 'map limit applied');
  await get('/map/spots?lat=0', undefined, 400);
  for (const query of [
    'lat=91&lng=0',
    'lat=0&lng=181',
    'radiusMeters=50001',
    'radiusMeters=0',
    'limit=101',
    'limit=0',
    'lat=&lng=0',
    'source=invalid',
    'category=invalid',
  ])
    await get(`/map/spots?${query}`, undefined, 422);
  await get('/map/spots?lat=90&lng=180&radiusMeters=50000');
  await get('/map/spots?lat=-90&lng=-180&radiusMeters=1');
  const spotInput = {
    name: `${runId}-pending`,
    category: 'shop',
    latitude: 31.24,
    longitude: 121.44,
    city: runId,
    tags: ['smoke'],
  };
  await post('/map/spots', spotInput, undefined, 401);
  await get('/map/spots', 'invalid-token', 401);
  await post('/map/spots', { ...spotInput, name: '   ' }, a.token, 422);
  await post('/map/spots', { ...spotInput, latitude: 91 }, a.token, 422);
  const spot = await post('/map/spots', spotInput, a.token);
  equal(spot.source, 'curated', 'new recommendation uses curated source');
  equal(
    (
      await rows('SELECT status FROM pet_spots_curated WHERE id=$1', [spot.id])
    )[0].status,
    'pending',
    'new recommendation is pending',
  );
  const spotQuery =
    '/map/spots?lat=31.24&lng=121.44&radiusMeters=1&source=curated';
  check(
    (await get(spotQuery, a.token)).items.some((s) => s.id === spot.id),
    'author sees pending spot',
  );
  check(
    !(await get(spotQuery)).items.some((s) => s.id === spot.id),
    'guest cannot see pending spot',
  );
  check(
    !(await get(spotQuery, b.token)).items.some((s) => s.id === spot.id),
    'other user cannot see pending spot',
  );
  const dateLine = await post(
    '/map/spots',
    {
      ...spotInput,
      name: `${runId}-dateline`,
      latitude: 0,
      longitude: -179.999,
    },
    a.token,
  );
  check(
    (
      await get('/map/spots?lat=0&lng=179.999&radiusMeters=500', a.token)
    ).items.some((s) => s.id === dateLine.id),
    'radius crosses international date line',
  );
  const polar = await post(
    '/map/spots',
    { ...spotInput, name: `${runId}-polar`, latitude: 89.999, longitude: -120 },
    a.token,
  );
  check(
    (
      await get('/map/spots?lat=90&lng=60&radiusMeters=500', a.token)
    ).items.some((s) => s.id === polar.id),
    'radius handles polar longitudes',
  );
  phase('map seeds, queries, bounds, pending ownership and auth');

  await post('/walks', walkBody([a1.id]), undefined, 401);
  await get('/walks', undefined, 401);
  await post('/walks', walkBody([a1.id, b1.id]), a.token, 403);
  await post('/walks', walkBody([randomUUID()]), a.token, 404);
  for (const overrides of [
    { petIds: [a1.id, a1.id] },
    { routePoints: [{ lat: 91, lng: 0 }] },
    { distanceMeters: 200001 },
    { durationSeconds: 604801 },
    {
      routePoints: Array.from({ length: 10001 }, () => ({
        lat: 31.2,
        lng: 121.4,
      })),
    },
  ])
    await post('/walks', walkBody([a1.id], overrides), a.token, 422);
  for (const overrides of [
    { endedAt: '2026-11-30T07:59:00Z' },
    { endedAt: '2026-12-08T08:00:00Z' },
    {
      routePoints: [
        { lat: 0, lng: 0 },
        { lat: 0, lng: 0.03 },
      ],
    },
    { routePoints: [{ lat: 0, lng: 0, timestamp: '2026-12-01T00:00:00Z' }] },
    {
      routePoints: [
        { lat: 0, lng: 0, timestamp: '2026-11-30T08:02:00Z' },
        { lat: 0, lng: 0, timestamp: '2026-11-30T08:01:00Z' },
      ],
    },
    {
      routePoints: Array.from({ length: 150 }, (_, i) => ({
        lat: 0,
        lng: i % 2 ? 0.015 : 0,
      })),
    },
  ])
    await post('/walks', walkBody([a1.id], overrides), a.token, 400);
  const normal = await createWalk(
    a,
    walkBody([a1.id, a2.id], { createPost: true }),
  );
  equal(normal.trimHomePrivacy, true, 'default privacy trim enabled');
  equal(normal.petIds, [a1.id, a2.id], 'walk preserves all owned pets');
  equal(
    normal.durationSeconds,
    1200,
    'duration derived from timestamps, not client estimate',
  );
  check(
    Math.abs(
      normal.distanceMeters -
        original
          .slice(1)
          .reduce((sum, p, i) => sum + distance(original[i], p), 0),
    ) < 0.01,
    'distance derived from raw route, not client estimate',
  );
  equal(
    normal.routePoints[0],
    original[0],
    'owner keeps exact start and timestamp',
  );
  equal(
    normal.routePoints.at(-1),
    original.at(-1),
    'owner keeps exact end and timestamp',
  );
  const publicNormal = await get(`/walks/${normal.id}`);
  check(
    publicNormal.routePoints.length >= 2,
    'long route provides non-empty public section',
  );
  verifyPrivacy(publicNormal, original, 'normal route');
  verifyPrivacy(
    await get(`/walks/${normal.id}`, b.token),
    original,
    'other viewer route',
  );
  await get(`/walks/${normal.id}`, 'invalid-token', 401);
  const linked = await get(`/posts/${normal.postId}`);
  equal(
    new Set(linked.linkedPetIds),
    new Set([a1.id, a2.id]),
    'generated post links both pets',
  );
  equal(linked.walkId, normal.id, 'hydrated post exposes associated walkId');
  const shortRoute = original.slice(0, 5);
  const short = await createWalk(
    a,
    walkBody([a1.id], { routePoints: shortRoute, distanceMeters: 200000 }),
  );
  const shortPublic = await get(`/walks/${short.id}`);
  equal(
    shortPublic.routePoints,
    [],
    'sub-600m route exposes no precise coordinates despite bogus client distance',
  );
  equal(shortPublic.photoSpots, [], 'short route exposes no photo points');
  const privateWalk = await createWalk(
    a,
    walkBody([a2.id], { visibility: 'private' }),
  );
  await get(`/walks/${privateWalk.id}`, undefined, 403);
  await get(`/walks/${privateWalk.id}`, b.token, 403);
  equal(
    (await get(`/walks/${privateWalk.id}`, a.token)).routePoints[0],
    original[0],
    'private walk owner retains exact trace',
  );
  const noTrim = await createWalk(
    a,
    walkBody([a2.id], { trimHomePrivacy: false }),
  );
  const noTrimPublic = await get(`/walks/${noTrim.id}`);
  equal(
    noTrimPublic.routePoints[0],
    { lat: original[0].lat, lng: original[0].lng },
    'explicit trim=false reveals first coordinates without timestamp',
  );
  equal(
    noTrimPublic.routePoints.at(-1),
    { lat: original.at(-1).lat, lng: original.at(-1).lng },
    'explicit trim=false reveals final coordinates',
  );
  // Outbound, return close to home, then another excursion. A client draws every returned segment.
  const revisit = [
    { lat: 0, lng: 0 },
    { lat: 0, lng: 0.009 },
    { lat: 0.006, lng: 0.009 },
    { lat: 0, lng: 0.001 },
    { lat: -0.006, lng: 0.009 },
    { lat: 0, lng: 0.015 },
  ];
  const loop = await createWalk(a, walkBody([a2.id], { routePoints: revisit }));
  const loopPublic = await get(`/walks/${loop.id}`);
  check(
    loopPublic.routePoints.length >= 2,
    'revisit route retains a safe section',
  );
  verifyPrivacy(loopPublic, revisit, 'home revisit');
  const dense = Array.from({ length: 10000 }, (_, i) => ({
    lat: 31.2,
    lng: 121.4 + i * 0.000001,
    timestamp: '2026-11-30T08:00:00.000Z',
  }));
  const denseBody = walkBody([a2.id], { routePoints: dense });
  check(
    Buffer.byteLength(JSON.stringify(denseBody)) > 100 * 1024,
    'dense trace exercises body size above default Express 100KiB',
  );
  const denseWalk = await createWalk(a, denseBody);
  verifyPrivacy(
    await get(`/walks/${denseWalk.id}`),
    dense,
    '10000-point trace',
  );
  await post(
    '/walks',
    walkBody([a2.id], { oversizedUnknownField: 'x'.repeat(2 * 1024 * 1024) }),
    a.token,
    413,
  );
  const own = (await get(`/walks?petId=${a2.id}&limit=2`, a.token)).items;
  equal(own.length, 2, 'own walks limit works');
  check(
    own.every((w) => w.petIds.includes(a2.id)),
    'own walks pet filter works',
  );
  equal(
    (await get(`/walks?petId=${a1.id}`, b.token)).items,
    [],
    'own history excludes another owner',
  );
  await get('/walks?limit=101', a.token, 422);
  await del(`/walks/${normal.id}`, b.token, 403);
  phase(
    'walk ownership, validation, canonical metrics, 300m points/segments and body limit',
  );

  const homePhoto = await upload(a, 'home'),
    safePhoto = await upload(a, 'safe'),
    foreignPhoto = await upload(b, 'foreign');
  await readPhoto(safePhoto, undefined, 403);
  await readPhoto(safePhoto, a.token);
  const safePoint = original[20];
  await post(
    '/walks',
    walkBody([a2.id], {
      photoSpots: [
        { ...safePoint, mediaUrl: 'https://example.invalid/photo.jpg' },
      ],
    }),
    a.token,
    400,
  );
  await post(
    '/walks',
    walkBody([a2.id], {
      photoSpots: [
        {
          ...safePoint,
          mediaUrl: foreignPhoto.cdnUrl,
          objectKey: foreignPhoto.objectKey,
        },
      ],
    }),
    a.token,
    403,
  );
  const unknownKey = `post-media/2026/12/${randomUUID()}.png`;
  await post(
    '/walks',
    walkBody([a2.id], {
      photoSpots: [
        { ...safePoint, mediaUrl: 'ignored', objectKey: unknownKey },
      ],
    }),
    a.token,
    403,
  );
  const photoWalk = await createWalk(
    a,
    walkBody([a2.id], {
      createPost: true,
      photoSpots: [
        {
          lat: original[0].lat,
          lng: original[0].lng,
          mediaUrl: homePhoto.cdnUrl,
          objectKey: homePhoto.objectKey,
        },
        {
          lat: original.at(-1).lat,
          lng: original.at(-1).lng,
          mediaUrl: homePhoto.cdnUrl,
          objectKey: homePhoto.objectKey,
        },
        { lat: safePoint.lat, lng: safePoint.lng, mediaUrl: safePhoto.cdnUrl },
      ],
    }),
  );
  equal(
    photoWalk.photoSpots.length,
    3,
    'owner receives all full photo coordinates',
  );
  const publicPhotos = await get(`/walks/${photoWalk.id}`);
  equal(
    publicPhotos.photoSpots.length,
    1,
    'start/end photos omitted from public walk',
  );
  equal(
    publicPhotos.photoSpots[0].objectKey,
    safePhoto.objectKey,
    'canonical URL resolves owned upload key',
  );
  for (const p of publicPhotos.photoSpots)
    check(
      distance(p, original[0]) >= 300 && distance(p, original.at(-1)) >= 300,
      'public photo outside both home circles',
    );
  const photoPost = await get(`/posts/${photoWalk.postId}`);
  equal(
    photoPost.mediaItems.map((m) => m.key),
    [safePhoto.objectKey],
    'generated public post excludes protected home photos',
  );
  equal(
    (
      await rows('SELECT "postId" FROM post_media_upload WHERE key=$1', [
        safePhoto.objectKey,
      ])
    )[0].postId,
    photoWalk.postId,
    'safe media binds to generated post',
  );
  await readPhoto(safePhoto);
  await readPhoto(homePhoto, undefined, 403);
  await post(
    '/walks',
    walkBody([a2.id], {
      photoSpots: [{ ...safePoint, mediaUrl: safePhoto.cdnUrl }],
    }),
    a.token,
    403,
  );
  const standalone = await createWalk(
    a,
    walkBody([a2.id], {
      createPost: false,
      photoSpots: [
        {
          lat: safePoint.lat,
          lng: safePoint.lng,
          mediaUrl: homePhoto.cdnUrl,
          objectKey: homePhoto.objectKey,
        },
      ],
    }),
  );
  equal(standalone.photoSpots.length, 1, 'standalone walk owner sees photo');
  equal(
    (await get(`/walks/${standalone.id}`)).photoSpots,
    [],
    'createPost=false photo coordinates remain author-only',
  );
  await readPhoto(homePhoto, b.token, 403);
  await readPhoto(homePhoto, a.token);
  // Regression: publishing a private walk's post must reapply home-photo privacy.
  const convertedPrivate = await createWalk(
    a,
    walkBody([a2.id], {
      visibility: 'private',
      createPost: true,
      photoSpots: [
        {
          lat: original[0].lat,
          lng: original[0].lng,
          mediaUrl: homePhoto.cdnUrl,
          objectKey: homePhoto.objectKey,
        },
      ],
    }),
  );
  equal(
    (await get(`/posts/${convertedPrivate.postId}`, a.token)).mediaItems.length,
    1,
    'private generated post retains owner home photo',
  );
  await patch(
    `/posts/${convertedPrivate.postId}`,
    { visibility: 'public' },
    a.token,
  );
  equal(
    (await get(`/posts/${convertedPrivate.postId}`)).mediaItems,
    [],
    'private-walk post publication strips protected home photo',
  );
  await readPhoto(homePhoto, undefined, 403);
  await readPhoto(homePhoto, b.token, 403);
  equal(
    (await get(`/walks/${convertedPrivate.id}`, a.token)).visibility,
    'private',
    'publishing associated post does not publish private walk',
  );
  await get(`/walks/${convertedPrivate.id}`, undefined, 403);
  // An explicit media patch cannot reintroduce the same protected walk photo either.
  await patch(
    `/posts/${convertedPrivate.postId}`,
    {
      mediaItems: [
        {
          id: 'protected-home',
          kind: 'remoteURL',
          value: homePhoto.cdnUrl,
          key: homePhoto.objectKey,
        },
      ],
    },
    a.token,
  );
  equal(
    (await get(`/posts/${convertedPrivate.postId}`)).mediaItems,
    [],
    'explicit post media patch also respects walk home privacy',
  );
  await readPhoto(homePhoto, undefined, 403);
  await patch(`/posts/${photoWalk.postId}`, { visibility: 'private' }, a.token);
  await get(`/walks/${photoWalk.id}`, undefined, 403);
  await get(`/walks/${photoWalk.id}`, b.token, 403);
  await readPhoto(safePhoto, undefined, 403);
  await readPhoto(safePhoto, b.token, 403);
  await readPhoto(safePhoto, a.token);
  await get(`/walks/${photoWalk.id}`, a.token);
  await del(`/walks/${photoWalk.id}`, b.token, 403);
  await del(`/walks/${photoWalk.id}`, a.token);
  await get(`/walks/${photoWalk.id}`, a.token, 404);
  await get(`/posts/${photoWalk.postId}`, a.token, 404);
  check(
    (
      await rows('SELECT "deletedAt" FROM post WHERE id=$1', [photoWalk.postId])
    )[0].deletedAt,
    'walk deletion soft-deletes generated post',
  );
  await readPhoto(safePhoto, a.token, 404);
  phase(
    'real OSS upload/binding/streaming, photo location privacy and post visibility',
  );

  const singleWalk = await createWalk(
    a,
    walkBody([a1.id], { createPost: true }),
  );
  const singlePost = await post(
    '/posts',
    { authorPetId: a1.id, content: runId },
    a.token,
  );
  postIds.add(singlePost.id);
  const otherPost = await post(
    '/posts',
    { authorPetId: b1.id, content: runId },
    b.token,
  );
  postIds.add(otherPost.id);
  await post(`/pets/${b1.id}/follow`, { followerPetId: a1.id }, a.token, 200);
  await post(`/pets/${a1.id}/follow`, { followerPetId: b1.id }, b.token, 200);
  await post(`/posts/${otherPost.id}/like`, { petId: a1.id }, a.token, 200);
  const comment = await post(
    `/posts/${otherPost.id}/comments`,
    { petId: a1.id, content: runId },
    a.token,
  );
  const before = await get(`/posts/${otherPost.id}`);
  equal(
    [before.likeCount, before.commentCount],
    [1, 1],
    'fixture interactions counted before pet deletion',
  );
  const beforePet = await get(`/pets/${b1.id}`);
  equal(
    [beforePet.followerCount, beforePet.followingCount],
    [1, 1],
    'fixture follow counts established',
  );
  await del(`/pets/${a1.id}`, undefined, 401);
  await del(`/pets/${a1.id}`, b.token, 403);
  await del(`/pets/${a1.id}`, a.token);
  await get(`/pets/${a1.id}`, a.token, 404);
  check(
    (await rows('SELECT "deletedAt" FROM pet WHERE id=$1', [a1.id]))[0]
      .deletedAt,
    'pet is soft-deleted',
  );
  const retainedPost = await get(`/posts/${normal.postId}`);
  equal(
    retainedPost.authorPetId,
    a2.id,
    'multi-pet post author reassigns to surviving pet',
  );
  equal(retainedPost.authorPet.id, a2.id, 'hydrated author is surviving pet');
  equal(
    retainedPost.linkedPetIds,
    [a2.id],
    'deleted pet removed from post links',
  );
  equal(retainedPost.walkId, normal.id, 'surviving post keeps walkId');
  equal(
    (await get(`/walks/${normal.id}`, a.token)).petIds,
    [a2.id],
    'multi-pet walk retains remaining pet',
  );
  await get(`/walks/${singleWalk.id}`, a.token, 404);
  for (const id of [singleWalk.postId, singlePost.id]) {
    await get(`/posts/${id}`, a.token, 404);
    check(
      (await rows('SELECT "deletedAt" FROM post WHERE id=$1', [id]))[0]
        .deletedAt,
      'single-pet post is soft-deleted',
    );
  }
  equal(
    (await get(`/walks?petId=${a1.id}`, a.token)).items,
    [],
    'deleted-pet walk history cleared',
  );
  check(
    (await get(`/walks?petId=${a2.id}`, a.token)).items.length > 0,
    'other pet walk history survives',
  );
  const after = await get(`/posts/${otherPost.id}`);
  equal(
    [after.likeCount, after.commentCount],
    [0, 0],
    'deleted pet likes/comments decrement surviving post counters',
  );
  equal(
    (await get(`/posts/${otherPost.id}/comments`)).data,
    [],
    'deleted pet comment hidden',
  );
  check(
    (await rows('SELECT "deletedAt" FROM comment WHERE id=$1', [comment.id]))[0]
      .deletedAt,
    'deleted pet comment soft-deleted',
  );
  const afterPet = await get(`/pets/${b1.id}`);
  equal(
    [afterPet.followerCount, afterPet.followingCount],
    [0, 0],
    'incoming/outgoing follow counts cleaned',
  );
  equal(
    (
      await rows(
        'SELECT count(*)::int AS n FROM post_like WHERE "likerPetId"=$1',
        [a1.id],
      )
    )[0].n,
    0,
    'deleted pet likes removed',
  );
  equal(
    (
      await rows(
        'SELECT count(*)::int AS n FROM pet_follow WHERE "followerPetId"=$1 OR "targetPetId"=$1',
        [a1.id],
      )
    )[0].n,
    0,
    'deleted pet follow edges removed',
  );
  equal(
    (
      await rows(
        'SELECT count(*)::int AS n FROM post_pet_link WHERE "petId"=$1',
        [a1.id],
      )
    )[0].n,
    0,
    'deleted pet post links removed',
  );
  check(
    (await get('/pets/mine', a.token)).some((p) => p.id === a2.id),
    'remaining pet still belongs to active owner',
  );
  await del(`/pets/${a1.id}`, a.token, 404);
  phase(
    'pet soft deletion, author reassignment, multi/single walks and interaction counters',
  );

  await post('/species-requests', { speciesName: 'Rabbit' }, undefined, 401);
  await post(
    '/species-requests',
    { speciesName: 'Rabbit' },
    'invalid-token',
    401,
  );
  for (const body of [
    { speciesName: '  ' },
    { speciesName: 'x'.repeat(81) },
    { speciesName: 42 },
    { speciesName: 'Rabbit', note: 'x'.repeat(1001) },
  ])
    await post('/species-requests', body, a.token, 422);
  const species = await post(
    '/species-requests',
    { speciesName: '  Rabbit  ', note: `  ${runId}  ` },
    a.token,
  );
  equal(species.speciesName, 'Rabbit', 'species request trimmed');
  equal(species.status, 'pending', 'species request awaits review');
  check(
    species.createdAt && species.id,
    'species response includes identity and creation time',
  );
  const speciesRow = (
    await rows(
      'SELECT "ownerId",note,status FROM species_requests WHERE id=$1',
      [species.id],
    )
  )[0];
  equal(
    speciesRow,
    { ownerId: a.id, note: runId, status: 'pending' },
    'species persists with author and trimmed note',
  );
  const bSpecies = await post(
    '/species-requests',
    { speciesName: 'Hamster', note: runId },
    b.token,
  );
  const bSpot = await post(
    '/map/spots',
    { ...spotInput, name: `${runId}-other-owner` },
    b.token,
  );
  const bWalk = await createWalk(b, walkBody([b1.id]));
  for (const table of [
    'walk_sessions',
    'species_requests',
    'pet_spots_curated',
  ]) {
    check(
      (
        await rows(
          `SELECT count(*)::int AS n FROM ${table} WHERE "ownerId"=$1`,
          [a.id],
        )
      )[0].n > 0,
      `account has ${table} fixture before closure`,
    );
  }
  await del('/users/me', a.token);
  await get('/auth/me', a.token, 401);
  await get(`/walks/${normal.id}`, undefined, 404);
  for (const table of [
    'walk_sessions',
    'species_requests',
    'pet_spots_curated',
  ]) {
    equal(
      (
        await rows(
          `SELECT count(*)::int AS n FROM ${table} WHERE "ownerId"=$1`,
          [a.id],
        )
      )[0].n,
      0,
      `account closure erases ${table}`,
    );
  }
  check(
    (await rows('SELECT "deletedAt" FROM "user" WHERE id=$1', [a.id]))[0]
      .deletedAt,
    'account closure soft-deletes owner',
  );
  check(
    (await rows('SELECT id FROM species_requests WHERE id=$1', [bSpecies.id]))
      .length === 1,
    'other account species request retained',
  );
  check(
    (await get(spotQuery, b.token)).items.some((s) => s.id === bSpot.id),
    'other account pending spot retained',
  );
  await get(`/walks/${bWalk.id}`, b.token);
  await get(`/pets/${b1.id}`, b.token);
  phase(
    'species validation and account closure erases only its three new personal-data types',
  );
}

async function cleanup() {
  const errors = [];
  // Discover every upload for our known test users, including a presign whose HTTP reply was lost.
  if (userIds.length) {
    try {
      for (const row of await rows(
        'SELECT key FROM post_media_upload WHERE "ownerUserId"=ANY($1::int[])',
        [userIds],
      ))
        uploadKeys.add(row.key);
      for (const row of await rows(
        'SELECT id FROM pet WHERE "ownerId"=ANY($1::int[])',
        [userIds],
      ))
        petIds.add(row.id);
      for (const row of await rows(
        'SELECT id FROM post WHERE "authorUserId"=ANY($1::int[])',
        [userIds],
      ))
        postIds.add(row.id);
    } catch {
      errors.push('fixture discovery failed');
    }
  }
  for (const key of uploadKeys) {
    try {
      check(
        /^post-media\/\d{4}\/\d{2}\/[0-9a-f-]{36}\.png$/.test(key),
        'cleanup accepts only tracked managed PNG keys',
      );
      if (bucketVersioning === 'Disabled') {
        await ossSend(
          new DeleteObjectCommand({
            Bucket: process.env.AWS_POST_MEDIA_BUCKET,
            Key: key,
          }),
        );
      } else {
        for (const version of await objectVersions(key)) {
          check(
            typeof version.VersionId === 'string',
            'tracked object version has an explicit version ID',
          );
          await ossSend(
            new DeleteObjectCommand({
              Bucket: process.env.AWS_POST_MEDIA_BUCKET,
              Key: key,
              VersionId: version.VersionId,
            }),
          );
        }
        equal(
          await objectVersions(key),
          [],
          'tracked OSS object versions and delete markers all removed',
        );
      }
      let missing = false;
      try {
        await ossSend(
          new HeadObjectCommand({
            Bucket: process.env.AWS_POST_MEDIA_BUCKET,
            Key: key,
          }),
        );
      } catch (error) {
        if (error.$metadata?.httpStatusCode === 404) missing = true;
        else throw error;
      }
      check(missing, 'deleted OSS fixture returns 404');
    } catch {
      errors.push('OSS fixture deletion/zero-residue verification failed');
    }
  }
  if (userIds.length) {
    try {
      await db.query('BEGIN');
      // Defense in depth: ids must also match this exact run's unique account prefix.
      const owned = await rows(
        'SELECT id FROM "user" WHERE id=ANY($1::int[]) AND "displayName" LIKE $2',
        [userIds, `${runId}-%`],
      );
      equal(
        owned.length,
        userIds.length,
        'cleanup account IDs match this fixture run',
      );
      await db.query('DELETE FROM session WHERE "userId"=ANY($1::int[])', [
        userIds,
      ]);
      await db.query(
        'DELETE FROM "user" WHERE id=ANY($1::int[]) AND "displayName" LIKE $2',
        [userIds, `${runId}-%`],
      );
      await db.query('COMMIT');
      const checks = [
        ['user', 'id=ANY($1::int[])', userIds],
        ['session', '"userId"=ANY($1::int[])', userIds],
        ['pet', '"ownerId"=ANY($1::int[])', userIds],
        ['post', '"authorUserId"=ANY($1::int[])', userIds],
        ['comment', '"authorUserId"=ANY($1::int[])', userIds],
        ['post_media_upload', '"ownerUserId"=ANY($1::int[])', userIds],
        ['walk_sessions', '"ownerId"=ANY($1::int[])', userIds],
        ['species_requests', '"ownerId"=ANY($1::int[])', userIds],
        ['pet_spots_curated', '"ownerId"=ANY($1::int[])', userIds],
        ['post_pet_link', '"petId"=ANY($1::uuid[])', [...petIds]],
        ['post_like', '"likerPetId"=ANY($1::uuid[])', [...petIds]],
        [
          'pet_follow',
          '"followerPetId"=ANY($1::uuid[]) OR "targetPetId"=ANY($1::uuid[])',
          [...petIds],
        ],
        ['comment', '"postId"=ANY($1::uuid[])', [...postIds]],
        ['post_pet_link', '"postId"=ANY($1::uuid[])', [...postIds]],
        ['post_like', '"postId"=ANY($1::uuid[])', [...postIds]],
        ['safety_report', '"reporterUserId"=ANY($1::int[])', userIds],
        [
          'user_block',
          '"blockerUserId"=ANY($1::int[]) OR "blockedUserId"=ANY($1::int[])',
          userIds,
        ],
      ];
      for (const [table, predicate, ids] of checks)
        equal(
          (
            await rows(
              `SELECT count(*)::int AS n FROM "${table}" WHERE ${predicate}`,
              [ids],
            )
          )[0].n,
          0,
          `${table}: zero fixture residue`,
        );
    } catch {
      await db.query('ROLLBACK').catch(() => {});
      errors.push('DB fixture deletion/zero-residue verification failed');
    }
  }
  if (errors.length) throw new Error(errors.join('; '));
  console.log(
    `PASS cleanup: ${uploadKeys.size} real OSS objects and all DB fixtures removed; zero residue verified`,
  );
}

(async () => {
  let failure;
  try {
    await db.connect();
    if (cleanupRun) {
      await initializeOSS();
      for (const user of await rows(
        'SELECT id FROM "user" WHERE "displayName" = ANY($1::text[])',
        [[`${runId}-a`, `${runId}-b`]],
      ))
        userIds.push(user.id);
    } else await main();
  } catch (error) {
    failure = error;
  } finally {
    try {
      await cleanup();
    } catch (error) {
      failure = new Error(
        `${failure ? `${failure.message}; ` : ''}${error.message}`,
      );
    }
    await db.end().catch(() => {});
    oss?.destroy();
  }
  if (failure) {
    // Do not print response bodies, tokens, config, SDK errors, or presigned URLs.
    console.error(`FAIL ${failure.message}`);
    process.exitCode = 1;
  } else
    console.log(
      `PASS all: ${assertions} assertions, ${requests} HTTP requests, ${((Date.now() - started) / 1000).toFixed(1)}s`,
    );
})();
