# Mettage Server (V1)

NestJS + TypeORM + PostgreSQL + Redis + Alibaba Cloud OSS (S3-compatible) backend for **Mettage** — pet social & lifecycle timeline iOS app for China & Europe.

## Architecture Overview

- **Auth & Users** (`/api/v1/auth/*`, `/api/v1/users/me`): Sign in with Apple, Google, Facebook, email registration/login, JWT access + refresh token rotation, and GDPR/App Store account deletion (`DELETE /api/v1/auth/me` or `DELETE /api/v1/users/me`).
- **Pets** (`/api/v1/pets/*`): Multi-pet human accounts (only `nickname` mandatory), pet profile CRUD, and pet timelines with strict owner-only visibility enforcement for `private` posts.
- **Posts** (`/api/v1/posts/*`): Image+text publishing under `authorPetId`, `public` / `private` visibility, multi-pet `post_pet_link` timelines, and historical pet unlinking (`DELETE /api/v1/posts/:postId/pets/:petId`).
- **Interactions** (`/api/v1/posts/:postId/like`, `/comments`, `/pets/:targetPetId/follow`): Pet-perspective likes, comments, and follows with transactional counter updates.
- **Feed & Discover** (`/api/v1/feed/recommended`, `/feed/following`, `/discover`): Cursor-paginated feeds (`createdAt DESC, id DESC`), guest-browsable recommendations, and keyword/species discovery.
- **Safety** (`/api/v1/safety/reports`, `/blocks`): App Store Guideline 1.2 UGC reporting and immediate user blocking across feeds, timelines, comments, and discover.
- **Media** (`/api/v1/media/presign`): Presigned direct upload URLs configured for **Alibaba Cloud OSS** (`forcePathStyle: false`, virtual-hosted style, `requestChecksumCalculation: 'WHEN_REQUIRED'`) with local disk fallback when `FILE_DRIVER=local`.

## Local Development (Homebrew on macOS)

1. Start PostgreSQL 17 and Redis:
   ```bash
   brew services start postgresql@17
   brew services start redis
   ```
2. Install dependencies & configure `.env`:
   ```bash
   npm install
   cp .env.example .env
   ```
3. Run migrations & bilingual demo seed:
   ```bash
   npm run migration:run
   npm run seed:run:relational
   ```
4. Start the API server & inspect Swagger docs:
   ```bash
   npm run start:dev
   # Swagger UI: http://localhost:3000/docs
   # Health Check: http://localhost:3000/api/v1/health
   ```

For fresh production deployments, run `npm run migration:run` to initialize the schema and required `role` and `status` rows. Use `npm run seed:run:relational` only to populate local or demo data.

## Alibaba Cloud OSS Configuration (Staging / Production)

Switch `FILE_DRIVER` from `local` to `s3-presigned` in `.env` and fill in your RAM access keys and OSS bucket details:

```env
FILE_DRIVER=s3-presigned
ACCESS_KEY_ID=your_aliyun_access_key_id
SECRET_ACCESS_KEY=your_aliyun_access_key_secret
AWS_S3_REGION=oss-cn-shanghai
AWS_S3_ENDPOINT=https://oss-cn-shanghai.aliyuncs.com
AWS_DEFAULT_S3_BUCKET=mettage-media
AWS_POST_MEDIA_BUCKET=mettage-post-media
AWS_S3_CDN_DOMAIN=https://cdn.mettage.com
FILE_MAX_SIZE=10485760
```

> **Note**: Do not include the bucket name in `AWS_S3_ENDPOINT`. The server configures `@aws-sdk/client-s3` with `forcePathStyle: false` (virtual-hosted style) and `requestChecksumCalculation: 'WHEN_REQUIRED'` as required by Alibaba Cloud OSS. Remember to configure CORS on your OSS bucket to allow `PUT` from the iOS client.

Use a separate private bucket for `AWS_POST_MEDIA_BUCKET` and keep it outside the public CDN configuration. For post uploads, the returned `cdnUrl` points to the API. The iOS image loader must send the owner's Bearer token for private images and unpublished previews. See [Post media storage and access](docs/post-media.md) for setup and legacy URL migration.

## Production Deployment (Docker Compose)

1. Prepare `.env` with strong `AUTH_*` secrets, `DATABASE_PASSWORD`, and Alibaba Cloud OSS variables.
2. Launch PostgreSQL, Redis, and the API container:
   ```bash
   docker compose -f docker-compose.prod.yml up -d --build
   ```

## Verification Commands

```bash
npm run build
npm run lint
npm test
npm run test:e2e
```
