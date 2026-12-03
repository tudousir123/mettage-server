process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || '';
process.env.DATABASE_NAME = process.env.TEST_DATABASE_NAME || 'mettage_test';
process.env.DATABASE_SYNCHRONIZE = 'false';
process.env.REDIS_DB = process.env.TEST_REDIS_DB || '15';
process.env.FILE_DRIVER = 'local';
process.env.AUTH_SKIP_EMAIL_CONFIRM = 'false';

import 'dotenv/config';
import {
  ClassSerializerInterceptor,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { configureMediaBodyParsing } from '../src/media/configure-media-body-parsing';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import { useContainer } from 'class-validator';
import * as fs from 'fs/promises';
import * as path from 'path';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { AllConfigType } from '../src/config/config.type';
import { RoleEnum } from '../src/roles/roles.enum';
import { StatusEnum } from '../src/statuses/statuses.enum';
import { UserEntity } from '../src/users/infrastructure/persistence/relational/entities/user.entity';
import { ResolvePromisesInterceptor } from '../src/utils/serializer.interceptor';
import validationOptions from '../src/utils/validation-options';

describe('Mettage V1 API (E2E)', () => {
  let app: NestExpressApplication;
  let dataSource: DataSource;
  let uploadedKeyToCleanup: string | null = null;

  let userAToken: string;
  let userARefreshToken: string;
  let userAId: number;

  let userBToken: string;
  let userBId: number;

  let petA1Id: string;
  let petA2Id: string;
  let petB1Id: string;

  let publicPostId: string;
  let privatePostId: string;
  let postBId: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication<NestExpressApplication>({
      bodyParser: false,
    });
    useContainer(app.select(AppModule), { fallbackOnErrors: true });
    const configService = app.get(ConfigService<AllConfigType>);

    const apiPrefix = configService.getOrThrow('app.apiPrefix', {
      infer: true,
    });
    configureMediaBodyParsing(app, apiPrefix);
    app.setGlobalPrefix(apiPrefix, { exclude: ['/'] });
    app.enableVersioning({ type: VersioningType.URI });
    app.useGlobalPipes(new ValidationPipe(validationOptions));
    app.useGlobalInterceptors(
      new ResolvePromisesInterceptor(),
      new ClassSerializerInterceptor(app.get(Reflector)),
    );

    const swaggerConfig = new DocumentBuilder()
      .setTitle('Mettage API')
      .setVersion('1.0')
      .addBearerAuth()
      .build();
    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('docs', app, document);

    await app.init();

    dataSource = app.get(DataSource);
    const [{ db }] = (await dataSource.query(
      'SELECT current_database() AS db',
    )) as Array<{ db: string }>;
    if (!db || !db.endsWith('_test')) {
      throw new Error(
        `Refusing to run destructive E2E setup against non-test database: ${db}`,
      );
    }
    await dataSource.runMigrations();

    await dataSource.query(`
      TRUNCATE TABLE
        "user_block",
        "safety_report",
        "comment",
        "post_like",
        "pet_follow",
        "post_pet_link",
        "post",
        "pet",
        "session",
        "user"
      CONTINUE IDENTITY CASCADE
    `);
  }, 30000);

  afterAll(async () => {
    if (uploadedKeyToCleanup) {
      const target = path.resolve(
        process.cwd(),
        'files',
        'media',
        uploadedKeyToCleanup,
      );
      await fs.rm(target, { force: true }).catch(() => undefined);
    }
    if (app) {
      await app.close();
    }
  });

  it('should return 200 OK for health check and Swagger UI', async () => {
    const healthRes = await request(app.getHttpServer())
      .get('/api/v1/health')
      .expect(200);
    expect(healthRes.body).toEqual({
      status: 'ok',
      postgres: 'up',
      redis: 'up',
    });

    await request(app.getHttpServer()).get('/docs').expect(200);
  });

  it('should support auth lifecycle: register, require activation, login, profile update, refresh rotation, and /users/me', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/email/register')
      .send({
        email: 'usera@mettage.test',
        password: 'password123',
        firstName: 'Xiaoman',
        lastName: 'Lin',
        displayName: '林小满',
        region: 'CN',
        locale: 'zh-Hans',
      })
      .expect(204);

    await request(app.getHttpServer())
      .post('/api/v1/auth/email/register')
      .send({
        email: 'userb@mettage.test',
        password: 'password123',
        firstName: 'Clara',
        lastName: 'Weber',
        displayName: 'Clara Weber',
        region: 'EU',
        locale: 'en',
      })
      .expect(204);

    const users = dataSource.getRepository(UserEntity);
    for (const email of ['usera@mettage.test', 'userb@mettage.test']) {
      const user = await users.findOneByOrFail({ email });
      expect(user.status?.id).toBe(StatusEnum.inactive);
      const unconfirmedLogin = await request(app.getHttpServer())
        .post('/api/v1/auth/email/login')
        .send({ email, password: 'password123' })
        .expect(422);
      expect(unconfirmedLogin.body.errors).toEqual({
        email: 'emailNotConfirmed',
      });
      expect(unconfirmedLogin.body.token).toBeUndefined();

      // Activate fixtures in the guarded test database without bypassing the gate.
      await users.update(user.id, { status: { id: StatusEnum.active } });
    }

    const loginA = await request(app.getHttpServer())
      .post('/api/v1/auth/email/login')
      .send({ email: 'usera@mettage.test', password: 'password123' })
      .expect(200);

    userAToken = loginA.body.token;
    userARefreshToken = loginA.body.refreshToken;
    userAId = loginA.body.user.id;
    expect(userAToken).toEqual(expect.any(String));
    expect(userARefreshToken).toEqual(expect.any(String));
    expect(loginA.body.user.displayName).toBe('林小满');
    expect(loginA.body.user.handle).toMatch(/^@user_/);

    const loginB = await request(app.getHttpServer())
      .post('/api/v1/auth/email/login')
      .send({ email: 'userb@mettage.test', password: 'password123' })
      .expect(200);

    userBToken = loginB.body.token;
    userBId = loginB.body.user.id;
    expect(userBToken).toEqual(expect.any(String));

    const patchRes = await request(app.getHttpServer())
      .patch('/api/v1/auth/me')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ displayName: '林小满 · 上海', region: 'CN', locale: 'zh-Hans' })
      .expect(200);
    expect(patchRes.body.displayName).toBe('林小满 · 上海');

    const refreshRes = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Authorization', `Bearer ${userARefreshToken}`)
      .expect(200);
    expect(refreshRes.body.token).toBeTruthy();
    expect(refreshRes.body.refreshToken).toBeTruthy();
    userAToken = refreshRes.body.token;
    userARefreshToken = refreshRes.body.refreshToken;

    const usersMeRes = await request(app.getHttpServer())
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);
    expect(usersMeRes.body.password).toBeUndefined();
    expect(usersMeRes.body.id).toBe(userAId);
    expect(Array.isArray(usersMeRes.body.pets)).toBe(true);
  });

  it('should support pets nickname-only creation, update, and cross-owner 403', async () => {
    const createA1 = await request(app.getHttpServer())
      .post('/api/v1/pets')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ nickname: 'Mochi' })
      .expect(201);
    petA1Id = createA1.body.id;
    expect(createA1.body.species).toBe('cat');

    const createA2 = await request(app.getHttpServer())
      .post('/api/v1/pets')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ nickname: 'Baozi', species: 'dog', breed: 'Shiba Inu' })
      .expect(201);
    petA2Id = createA2.body.id;

    const updateA1 = await request(app.getHttpServer())
      .patch(`/api/v1/pets/${petA1Id}`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ breed: 'British Shorthair', bio: 'Window sunbather' })
      .expect(200);
    expect(updateA1.body.breed).toBe('British Shorthair');

    await request(app.getHttpServer())
      .patch(`/api/v1/pets/${petA1Id}`)
      .set('Authorization', `Bearer ${userBToken}`)
      .send({ nickname: 'Hijacked' })
      .expect(403);

    const createB1 = await request(app.getHttpServer())
      .post('/api/v1/pets')
      .set('Authorization', `Bearer ${userBToken}`)
      .send({ nickname: 'Luna', species: 'cat', breed: 'Ragdoll' })
      .expect(201);
    petB1Id = createB1.body.id;
  });

  it('should enforce posts & privacy isolation: private posts hidden from guests and non-owners', async () => {
    const pubRes = await request(app.getHttpServer())
      .post('/api/v1/posts')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        authorPetId: petA1Id,
        linkedPetIds: [petA1Id, petA2Id],
        content: 'Mochi and Baozi sunny afternoon!',
        visibility: 'public',
        locationTag: 'Shanghai',
        mediaItems: [
          {
            id: 'm1',
            kind: 'preset',
            value: 'sunny_nap',
          },
        ],
      })
      .expect(201);
    publicPostId = pubRes.body.id;
    expect(pubRes.body.linkedPetIds).toEqual(
      expect.arrayContaining([petA1Id, petA2Id]),
    );

    const privRes = await request(app.getHttpServer())
      .post('/api/v1/posts')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        authorPetId: petA1Id,
        linkedPetIds: [petA1Id],
        content: 'Private vet weight log: 4.3kg',
        visibility: 'private',
      })
      .expect(201);
    privatePostId = privRes.body.id;

    // Owner sees both on timeline?visibility=all
    const ownerTimeline = await request(app.getHttpServer())
      .get(`/api/v1/pets/${petA1Id}/timeline?visibility=all`)
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);
    expect(ownerTimeline.body.data.map((p: { id: string }) => p.id)).toEqual(
      expect.arrayContaining([publicPostId, privatePostId]),
    );

    // Guest only sees public even when passing visibility=all
    const guestTimeline = await request(app.getHttpServer())
      .get(`/api/v1/pets/${petA1Id}/timeline?visibility=all`)
      .expect(200);
    expect(guestTimeline.body.data.map((p: { id: string }) => p.id)).toEqual([
      publicPostId,
    ]);

    // User B only sees public even when passing visibility=private
    const otherTimeline = await request(app.getHttpServer())
      .get(`/api/v1/pets/${petA1Id}/timeline?visibility=private`)
      .set('Authorization', `Bearer ${userBToken}`)
      .expect(200);
    expect(otherTimeline.body.data.map((p: { id: string }) => p.id)).toEqual([
      publicPostId,
    ]);

    // Direct detail on private post is forbidden for guest and User B
    await request(app.getHttpServer())
      .get(`/api/v1/posts/${privatePostId}`)
      .expect(403);
    await request(app.getHttpServer())
      .get(`/api/v1/posts/${privatePostId}`)
      .set('Authorization', `Bearer ${userBToken}`)
      .expect(403);
  });

  it('should unlink pet historically only from unlinked pet timeline', async () => {
    await request(app.getHttpServer())
      .delete(`/api/v1/posts/${publicPostId}/pets/${petA2Id}`)
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(204);

    const pet2Timeline = await request(app.getHttpServer())
      .get(`/api/v1/pets/${petA2Id}/timeline`)
      .expect(200);
    expect(pet2Timeline.body.data).toHaveLength(0);

    const pet1Timeline = await request(app.getHttpServer())
      .get(`/api/v1/pets/${petA1Id}/timeline`)
      .expect(200);
    expect(pet1Timeline.body.data.map((p: { id: string }) => p.id)).toContain(
      publicPostId,
    );
  });

  it('should handle interactions: like toggle, comment add/delete, follow toggle & self-follow 400', async () => {
    const likeOn = await request(app.getHttpServer())
      .post(`/api/v1/posts/${publicPostId}/like`)
      .set('Authorization', `Bearer ${userBToken}`)
      .send({ petId: petB1Id })
      .expect(200);
    expect(likeOn.body).toEqual({ liked: true, likeCount: 1 });

    const likeOff = await request(app.getHttpServer())
      .post(`/api/v1/posts/${publicPostId}/like`)
      .set('Authorization', `Bearer ${userBToken}`)
      .send({ petId: petB1Id })
      .expect(200);
    expect(likeOff.body).toEqual({ liked: false, likeCount: 0 });

    const commentRes = await request(app.getHttpServer())
      .post(`/api/v1/posts/${publicPostId}/comments`)
      .set('Authorization', `Bearer ${userBToken}`)
      .send({ petId: petB1Id, content: 'Mochi looks so cozy!' })
      .expect(201);
    const commentId = commentRes.body.id;
    expect(commentRes.body.authorPet.nickname).toBe('Luna');

    const commentsList = await request(app.getHttpServer())
      .get(`/api/v1/posts/${publicPostId}/comments`)
      .expect(200);
    expect(commentsList.body.data).toHaveLength(1);

    const survivor = await request(app.getHttpServer())
      .post(`/api/v1/posts/${publicPostId}/comments`)
      .set('Authorization', `Bearer ${userBToken}`)
      .send({ petId: petB1Id, content: 'Another comment' })
      .expect(201);

    const deleteComment = (id: string) =>
      request(app.getHttpServer())
        .delete(`/api/v1/posts/${publicPostId}/comments/${id}`)
        .set('Authorization', `Bearer ${userBToken}`);

    const results = await Promise.all([
      deleteComment(commentId),
      deleteComment(commentId),
    ]);
    expect(results.some((result) => result.status === 204)).toBe(true);
    expect(results.every((result) => [204, 404].includes(result.status))).toBe(
      true,
    );

    const afterConcurrentDelete = await request(app.getHttpServer())
      .get(`/api/v1/posts/${publicPostId}`)
      .expect(200);
    expect(afterConcurrentDelete.body.commentCount).toBe(1);

    await deleteComment(survivor.body.id).expect(204);

    const postDetail = await request(app.getHttpServer())
      .get(`/api/v1/posts/${publicPostId}`)
      .expect(200);
    expect(postDetail.body.commentCount).toBe(0);

    await request(app.getHttpServer())
      .post(`/api/v1/pets/${petB1Id}/follow`)
      .set('Authorization', `Bearer ${userBToken}`)
      .send({ followerPetId: petB1Id })
      .expect(400);

    const followOn = await request(app.getHttpServer())
      .post(`/api/v1/pets/${petA1Id}/follow`)
      .set('Authorization', `Bearer ${userBToken}`)
      .send({ followerPetId: petB1Id })
      .expect(200);
    expect(followOn.body).toEqual({
      following: true,
      followerCount: 1,
      followingCount: 1,
    });
  });

  it('should paginate recommended feed, following feed, and filter discover by species', async () => {
    const postBRes = await request(app.getHttpServer())
      .post('/api/v1/posts')
      .set('Authorization', `Bearer ${userBToken}`)
      .send({
        authorPetId: petB1Id,
        content: 'Luna blanket burrito in Berlin',
        visibility: 'public',
      })
      .expect(201);
    postBId = postBRes.body.id;

    const page1 = await request(app.getHttpServer())
      .get('/api/v1/feed/recommended?limit=1')
      .expect(200);
    expect(page1.body.data).toHaveLength(1);
    expect(page1.body.hasMore).toBe(true);
    expect(page1.body.nextCursor).toBeTruthy();

    const page2 = await request(app.getHttpServer())
      .get(`/api/v1/feed/recommended?limit=1&cursor=${page1.body.nextCursor}`)
      .expect(200);
    expect(page2.body.data).toHaveLength(1);
    expect(page2.body.data[0].id).not.toBe(page1.body.data[0].id);
    const seenIds = [page1.body.data[0].id, page2.body.data[0].id];
    expect(seenIds).not.toContain(privatePostId);

    const followingFeed = await request(app.getHttpServer())
      .get(`/api/v1/feed/following?petId=${petB1Id}`)
      .set('Authorization', `Bearer ${userBToken}`)
      .expect(200);
    expect(followingFeed.body.data.map((p: { id: string }) => p.id)).toEqual([
      publicPostId,
    ]);

    const discoverRes = await request(app.getHttpServer())
      .get('/api/v1/discover?species=cat&q=Mochi')
      .expect(200);
    expect(discoverRes.body.pets.map((p: { id: string }) => p.id)).toEqual([
      petA1Id,
    ]);
    expect(
      discoverRes.body.posts.data.map((p: { id: string }) => p.id),
    ).toEqual([publicPostId]);
  });

  it('should record safety reports and immediately hide blocked user posts and comments', async () => {
    const reportRes = await request(app.getHttpServer())
      .post('/api/v1/safety/reports')
      .set('Authorization', `Bearer ${userBToken}`)
      .send({
        targetType: 'post',
        targetId: publicPostId,
        reason: 'spam',
        details: 'Test App Store moderation report',
      })
      .expect(201);
    expect(reportRes.body.status).toBe('pending');

    await request(app.getHttpServer())
      .post('/api/v1/posts/' + postBId + '/comments')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ petId: petA1Id, content: 'Comment from User A' })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/safety/blocks')
      .set('Authorization', `Bearer ${userBToken}`)
      .send({ blockedUserId: userAId })
      .expect(201);

    const feedAfterBlock = await request(app.getHttpServer())
      .get('/api/v1/feed/recommended')
      .set('Authorization', `Bearer ${userBToken}`)
      .expect(200);
    expect(
      feedAfterBlock.body.data.map((p: { id: string }) => p.id),
    ).not.toContain(publicPostId);

    const commentsAfterBlock = await request(app.getHttpServer())
      .get(`/api/v1/posts/${postBId}/comments`)
      .set('Authorization', `Bearer ${userBToken}`)
      .expect(200);
    expect(commentsAfterBlock.body.data).toHaveLength(0);

    await request(app.getHttpServer())
      .delete(`/api/v1/safety/blocks/${userAId}`)
      .set('Authorization', `Bearer ${userBToken}`)
      .expect(204);

    const feedAfterUnblock = await request(app.getHttpServer())
      .get('/api/v1/feed/recommended')
      .set('Authorization', `Bearer ${userBToken}`)
      .expect(200);
    expect(
      feedAfterUnblock.body.data.map((p: { id: string }) => p.id),
    ).toContain(publicPostId);
  });

  it('should presign media upload and round-trip local upload', async () => {
    const presignRes = await request(app.getHttpServer())
      .post('/api/v1/media/presign')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        fileName: 'test_photo.jpg',
        mimeType: 'image/jpeg',
        fileSize: 128,
        scene: 'post',
      })
      .expect(200);

    expect(presignRes.body.driver).toBe('local');
    expect(presignRes.body.expiresIn).toBe(300);
    uploadedKeyToCleanup = presignRes.body.objectKey;

    const upload = new URL(presignRes.body.uploadUrl);
    const uploadPath = upload.pathname + upload.search;
    const tampered = new URL(upload);
    tampered.searchParams.set('size', '129');
    const servePath = new URL(presignRes.body.cdnUrl).pathname;
    const fakeJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

    await request(app.getHttpServer())
      .put(upload.pathname)
      .set('Content-Type', 'application/json')
      .send('invalid JSON')
      .expect(403);

    await request(app.getHttpServer())
      .put(tampered.pathname + tampered.search)
      .set('Content-Type', 'image/jpeg')
      .send(fakeJpeg)
      .expect(403);

    await request(app.getHttpServer())
      .put(uploadPath)
      .set('Content-Type', 'image/jpeg')
      .send(Buffer.alloc(129))
      .expect(413);

    await request(app.getHttpServer())
      .put(uploadPath)
      .set('Content-Type', 'image/jpeg')
      .send(fakeJpeg)
      .expect(200);

    await request(app.getHttpServer()).get(servePath).expect(403);
    const fetched = await request(app.getHttpServer())
      .get(servePath)
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);
    expect(Buffer.compare(fetched.body, fakeJpeg)).toBe(0);

    await request(app.getHttpServer())
      .patch(`/api/v1/posts/${privatePostId}`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        visibility: 'public',
        mediaItems: [
          {
            id: 'private-media',
            kind: 'remoteURL',
            value: presignRes.body.cdnUrl,
          },
        ],
      })
      .expect(200);

    await request(app.getHttpServer()).get(servePath).expect(200);
    await request(app.getHttpServer())
      .patch(`/api/v1/posts/${privatePostId}`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ visibility: 'private' })
      .expect(200);
    await request(app.getHttpServer()).get(servePath).expect(403);
    await request(app.getHttpServer())
      .get(servePath)
      .set('Authorization', `Bearer ${userBToken}`)
      .expect(403);
    const ownerDownload = await request(app.getHttpServer())
      .get(servePath)
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);
    expect(ownerDownload.body).toEqual(fakeJpeg);
    await request(app.getHttpServer())
      .get(
        `/api/v1/files/${encodeURIComponent('media/' + uploadedKeyToCleanup)}`,
      )
      .expect(404);
  });

  it('should restrict report moderation to admins and hide reported posts and comments', async () => {
    const reportsPath = '/api/v1/admin/safety/reports';
    const userAuthorization = `Bearer ${userBToken}`;
    await request(app.getHttpServer())
      .get(reportsPath)
      .set('Authorization', userAuthorization)
      .expect(403);

    const adminCredentials = {
      email: 'moderator@mettage.test',
      password: 'password123',
    };
    await request(app.getHttpServer())
      .post('/api/v1/auth/email/register')
      .send({ ...adminCredentials, firstName: 'Safety', lastName: 'Moderator' })
      .expect(204);
    const users = dataSource.getRepository(UserEntity);
    const admin = await users.findOneByOrFail({
      email: adminCredentials.email,
    });
    await users.update(admin.id, { role: { id: RoleEnum.admin } });
    expect(admin.status?.id).toBe(StatusEnum.inactive);
    const unconfirmedAdminLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/email/login')
      .send(adminCredentials)
      .expect(422);
    expect(unconfirmedAdminLogin.body.errors).toEqual({
      email: 'emailNotConfirmed',
    });
    expect(unconfirmedAdminLogin.body.token).toBeUndefined();
    await users.update(admin.id, { status: { id: StatusEnum.active } });
    const adminLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/email/login')
      .send(adminCredentials)
      .expect(200);
    expect(adminLogin.body.token).toEqual(expect.any(String));
    const adminAuthorization = `Bearer ${adminLogin.body.token}`;
    const post = await request(app.getHttpServer())
      .post('/api/v1/posts')
      .set('Authorization', userAuthorization)
      .send({ authorPetId: petB1Id, content: 'Reported post' })
      .expect(201);
    const postPath = `/api/v1/posts/${post.body.id}`;
    const comment = await request(app.getHttpServer())
      .post(`${postPath}/comments`)
      .set('Authorization', userAuthorization)
      .send({ petId: petB1Id, content: 'Reported comment' })
      .expect(201);
    const createReport = (targetType: string, targetId: string) =>
      request(app.getHttpServer())
        .post('/api/v1/safety/reports')
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ targetType, targetId, reason: 'spam' })
        .expect(201);
    const postReport = await createReport('post', post.body.id);
    const commentReport = await createReport('comment', comment.body.id);

    const pending = await request(app.getHttpServer())
      .get(`${reportsPath}?status=pending`)
      .set('Authorization', adminAuthorization)
      .expect(200);
    expect(pending.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: postReport.body.id, status: 'pending' }),
        expect.objectContaining({
          id: commentReport.body.id,
          status: 'pending',
        }),
      ]),
    );

    const resolve = (reportId: string) =>
      request(app.getHttpServer())
        .patch(`${reportsPath}/${reportId}`)
        .set('Authorization', adminAuthorization)
        .send({
          status: 'resolved',
          resolutionNote: 'Confirmed spam',
          hideTarget: true,
        })
        .expect(200);
    await resolve(commentReport.body.id);
    await resolve(commentReport.body.id);
    const moderatedPost = await request(app.getHttpServer())
      .get(postPath)
      .expect(200);
    expect(moderatedPost.body.commentCount).toBe(0);
    const comments = await request(app.getHttpServer())
      .get(`${postPath}/comments`)
      .expect(200);
    expect(comments.body.data).toEqual([]);

    const resolved = await resolve(postReport.body.id);
    expect(resolved.body).toMatchObject({
      id: postReport.body.id,
      status: 'resolved',
      resolutionNote: 'Confirmed spam',
      reviewedByUserId: admin.id,
      reviewedAt: expect.any(String),
    });
    await request(app.getHttpServer()).get(postPath).expect(404);
  });

  it('should revoke sessions and hide user content on account deletion', async () => {
    const comment = await request(app.getHttpServer())
      .post(`/api/v1/posts/${postBId}/comments`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ petId: petA1Id, content: 'Comment before deleting account' })
      .expect(201);

    const postBeforeDeletion = await request(app.getHttpServer())
      .get(`/api/v1/posts/${postBId}`)
      .set('Authorization', `Bearer ${userBToken}`)
      .expect(200);
    expect(postBeforeDeletion.body.commentCount).toBe(2);

    await request(app.getHttpServer())
      .delete('/api/v1/users/me')
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(204);

    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Authorization', `Bearer ${userARefreshToken}`)
      .expect(401);

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(401);

    const comments = await request(app.getHttpServer())
      .get(`/api/v1/posts/${postBId}/comments`)
      .set('Authorization', `Bearer ${userBToken}`)
      .expect(200);
    expect(
      comments.body.data.map((item: { id: string }) => item.id),
    ).not.toContain(comment.body.id);
    expect(comments.body.data).toHaveLength(0);

    const postAfterDeletion = await request(app.getHttpServer())
      .get(`/api/v1/posts/${postBId}`)
      .set('Authorization', `Bearer ${userBToken}`)
      .expect(200);
    expect(postAfterDeletion.body.commentCount).toBe(0);

    const guestFeed = await request(app.getHttpServer())
      .get('/api/v1/feed/recommended')
      .expect(200);
    expect(guestFeed.body.data.map((p: { id: string }) => p.id)).not.toContain(
      publicPostId,
    );
    expect(guestFeed.body.data.map((p: { id: string }) => p.id)).toContain(
      postBId,
    );

    expect(userBId).toBeGreaterThan(0);
  });
});
