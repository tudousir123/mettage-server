#!/usr/bin/env bash
set -e

/opt/wait-for-it.sh postgres:5432 --strict
/opt/wait-for-it.sh redis:6379 --strict
/opt/wait-for-it.sh maildev:1080
npm install
node test/provision-test-database.cjs
npm run migration:run
npm run seed:run:relational
npm run start:dev
