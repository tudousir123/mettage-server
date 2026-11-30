# Tests

## Table of Contents <!-- omit in toc -->

- [Unit Tests](#unit-tests)
- [E2E Tests](#e2e-tests)
- [Tests in Docker](#tests-in-docker)

## Unit Tests

```bash
npm run test
```

## E2E Tests

The original admin and user suites use the running API, PostgreSQL, and Maildev. Start a test instance with its seeded database and run:

```bash
npm run test:e2e -- --runInBand --testPathPatterns='(admin|user)/'
```

The Mettage suite creates its own API in the test process. It needs a disposable PostgreSQL database and Redis. Run:

```bash
npm run test:e2e:mettage
```

Set `TEST_DATABASE_URL` in the process environment to supply a dedicated connection URL. Otherwise the suite uses `TEST_DATABASE_NAME` (default `mettage_test`) with the configured PostgreSQL host and credentials. The actual database name must end in `_test`. The suite migrates and truncates that database, so reserve it for this test suite. `TEST_REDIS_DB` defaults to 15.

## Tests in Docker

Compose starts PostgreSQL, Maildev, and Redis and provisions the separate Mettage test database.

```bash
npm run test:e2e:relational:docker
```

---

Previous: [File uploading](file-uploading.md)

Next: [Benchmarking](benchmarking.md)
