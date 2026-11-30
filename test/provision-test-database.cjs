const { Client } = require('pg');

async function createTestDatabase() {
  const client = new Client({
    host: process.env.DATABASE_HOST,
    port: Number(process.env.DATABASE_PORT),
    user: process.env.DATABASE_USERNAME,
    password: process.env.DATABASE_PASSWORD,
    database: process.env.DATABASE_NAME,
  });
  await client.connect();
  try {
    const result = await client.query(
      "SELECT 1 FROM pg_database WHERE datname = 'mettage_test'",
    );
    if (result.rowCount === 0) await client.query('CREATE DATABASE mettage_test');
  } finally {
    await client.end();
  }
}

createTestDatabase().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
