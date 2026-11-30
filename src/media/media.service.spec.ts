import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  PayloadTooLargeException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { createHmac } from 'crypto';
import { ConfigService } from '@nestjs/config';
import { FileDriver } from '../files/config/file-config.type';
import { MediaScene } from './dto/presign-media.dto';
import { MediaService } from './media.service';
import { EntityManager, Repository } from 'typeorm';
import {
  PostEntity,
  PostMediaKind,
  PostVisibility,
} from '../posts/entities/post.entity';
import { PostMediaUploadEntity } from './entities/post-media-upload.entity';

function makeConfigService(
  values: Record<string, unknown>,
): ConfigService<any> {
  return {
    get: jest.fn((key: string) => values[key]),
    getOrThrow: jest.fn((key: string) => {
      if (key === 'auth.secret') return 'test-upload-signing-key';
      if (values[key] === undefined) {
        throw new Error(`Missing config key: ${key}`);
      }
      return values[key];
    }),
  } as unknown as ConfigService<any>;
}

function makeService(config: Record<string, unknown>) {
  const uploadRepo = { insert: jest.fn(), findOneBy: jest.fn() };
  const postRepo = { findOneBy: jest.fn() };
  const service = new MediaService(
    makeConfigService(config),
    uploadRepo as unknown as Repository<PostMediaUploadEntity>,
    postRepo as unknown as Repository<PostEntity>,
  );
  return { service, uploadRepo, postRepo };
}

describe('MediaService (Alibaba Cloud OSS & Local fallback)', () => {
  it('should configure S3Client for Alibaba Cloud OSS virtual-hosted style and presign without CRC32 checksum params', async () => {
    const { service, uploadRepo } = makeService({
      'file.driver': FileDriver.S3_PRESIGNED,
      'file.awsS3Region': 'oss-cn-shanghai',
      'file.awsS3Endpoint': 'https://oss-cn-shanghai.aliyuncs.com',
      'file.awsDefaultS3Bucket': 'mettage-media',
      'file.awsPostMediaBucket': 'mettage-post-media',
      'app.backendDomain': 'https://api.mettage.test',
      'file.awsS3CdnDomain': 'https://cdn.mettage.com',
      'file.accessKeyId': 'LTAI5tTestKeyId',
      'file.secretAccessKey': 'TestSecretAccessKey123456',
      'file.maxFileSize': 10485760,
    });

    const client = service.getS3Client();

    expect(client.config.forcePathStyle).toBe(false);
    expect(await client.config.requestChecksumCalculation()).toBe(
      'WHEN_REQUIRED',
    );
    expect(await client.config.responseChecksumValidation()).toBe(
      'WHEN_REQUIRED',
    );

    const res = await service.createPresignedUpload(
      {
        fileName: 'mochi.jpg',
        mimeType: 'image/jpeg',
        fileSize: 204800,
        scene: MediaScene.POST,
      },
      1,
    );

    expect(res.driver).toBe(FileDriver.S3_PRESIGNED);
    expect(res.expiresIn).toBe(300);
    expect(res.objectKey).toMatch(
      /^post-media\/\d{4}\/\d{2}\/[0-9a-f-]+\.jpg$/,
    );
    expect(res.cdnUrl).toBe(
      `https://api.mettage.test/api/v1/media/post-files/${res.objectKey}`,
    );
    expect(res.uploadUrl).toContain(
      `https://mettage-post-media.oss-cn-shanghai.aliyuncs.com/${res.objectKey}`,
    );
    expect(uploadRepo.insert).toHaveBeenCalledWith({
      key: res.objectKey,
      ownerUserId: 1,
    });
    expect(res.uploadUrl).toContain('X-Amz-Signature=');
    expect(res.uploadUrl).not.toContain('x-amz-checksum-crc32');
    expect(res.uploadUrl).not.toContain('x-amz-sdk-checksum-algorithm');
    const upload = new URL(res.uploadUrl);
    expect(
      upload.searchParams.get('X-Amz-SignedHeaders')?.split(';'),
    ).toContain('content-length');
  });

  it('should reject unsupported extensions, non-image MIME types, and files over maxFileSize', async () => {
    const { service } = makeService({
      'file.driver': FileDriver.LOCAL,
      'file.maxFileSize': 10485760,
      'app.backendDomain': 'http://localhost:3000',
      'app.apiPrefix': 'api',
    });

    await expect(
      service.createPresignedUpload(
        {
          fileName: 'malware.exe',
          mimeType: 'image/jpeg',
          fileSize: 1024,
        },
        1,
      ),
    ).rejects.toThrow(UnprocessableEntityException);

    await expect(
      service.createPresignedUpload(
        {
          fileName: 'doc.jpg',
          mimeType: 'application/pdf',
          fileSize: 1024,
        },
        1,
      ),
    ).rejects.toThrow(UnprocessableEntityException);

    await expect(
      service.createPresignedUpload(
        {
          fileName: 'huge.jpg',
          mimeType: 'image/jpeg',
          fileSize: 10485761,
        },
        1,
      ),
    ).rejects.toThrow(PayloadTooLargeException);
  });

  it('should support local fallback presign and prevent path traversal', async () => {
    const { service } = makeService({
      'file.driver': FileDriver.LOCAL,
      'file.maxFileSize': 10485760,
      'app.backendDomain': 'http://localhost:3000',
      'app.apiPrefix': 'api',
    });

    const res = await service.createPresignedUpload(
      {
        fileName: 'avatar.png',
        mimeType: 'image/png',
        fileSize: 4096,
        scene: MediaScene.AVATAR,
      },
      1,
    );

    expect(res.driver).toBe(FileDriver.LOCAL);
    const upload = new URL(res.uploadUrl);
    expect(upload.pathname).toBe(`/api/v1/media/local-upload/${res.objectKey}`);
    const exp = upload.searchParams.get('exp');
    const size = upload.searchParams.get('size');
    const sig = upload.searchParams.get('sig');
    expect(size).toBe('4096');
    expect(sig).toBe(
      createHmac('sha256', 'test-upload-signing-key')
        .update(`${res.objectKey}:${exp}:${size}`)
        .digest('hex'),
    );
    expect(
      service.verifyLocalUploadSignature(res.objectKey, exp, size, sig),
    ).toBe(4096);
    expect(() =>
      service.verifyLocalUploadSignature(res.objectKey, exp, '4097', sig),
    ).toThrow(ForbiddenException);
    expect(() =>
      service.verifyLocalUploadSignature(res.objectKey, exp, size, null),
    ).toThrow(ForbiddenException);
    const expired = String(Math.floor(Date.now() / 1000) - 1);
    const expiredSig = createHmac('sha256', 'test-upload-signing-key')
      .update(`${res.objectKey}:${expired}:${size}`)
      .digest('hex');
    expect(() =>
      service.verifyLocalUploadSignature(
        res.objectKey,
        expired,
        size,
        expiredSig,
      ),
    ).toThrow(ForbiddenException);
    const tooLarge = String(service.maxFileSize + 1);
    const oversizedSig = createHmac('sha256', 'test-upload-signing-key')
      .update(`${res.objectKey}:${exp}:${tooLarge}`)
      .digest('hex');
    expect(() =>
      service.verifyLocalUploadSignature(
        res.objectKey,
        exp,
        tooLarge,
        oversizedSig,
      ),
    ).toThrow(ForbiddenException);
    expect(res.cdnUrl).toBe(
      `http://localhost:3000/api/v1/media/local-files/${res.objectKey}`,
    );

    expect(() => service.resolveSafeLocalPath('..')).toThrow(
      BadRequestException,
    );
  });
  it('should check current post visibility for an unchanged image URL', async () => {
    const { service, uploadRepo, postRepo } = makeService({});
    const key = 'post-media/2026/11/14635ff4-c81b-419c-8a9e-de661e560af1.jpg';
    uploadRepo.findOneBy.mockResolvedValue({
      key,
      ownerUserId: 1,
      postId: 'p1',
    });
    postRepo.findOneBy.mockResolvedValueOnce({
      visibility: PostVisibility.PUBLIC,
    });
    await expect(service.authorizePostMediaRead(key)).resolves.toBeUndefined();

    postRepo.findOneBy.mockResolvedValue({
      visibility: PostVisibility.PRIVATE,
    });
    await expect(service.authorizePostMediaRead(key)).rejects.toThrow(
      ForbiddenException,
    );
    await expect(
      service.authorizePostMediaRead(key, 1),
    ).resolves.toBeUndefined();

    postRepo.findOneBy.mockResolvedValue(null);
    await expect(service.authorizePostMediaRead(key, 1)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('should only bind verified uploads and keep public legacy media compatible', async () => {
    const { service } = makeService({
      'app.backendDomain': 'https://api.mettage.test',
    });
    const query = {
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      setLock: jest.fn().mockReturnThis(),
      getMany: jest.fn(),
      update: jest.fn().mockReturnThis(),
      set: jest.fn().mockReturnThis(),
      execute: jest.fn(),
    };
    const uploads = {
      createQueryBuilder: jest.fn().mockReturnValue(query),
      update: jest.fn(),
    };
    const manager = {
      getRepository: jest.fn().mockReturnValue(uploads),
    } as unknown as EntityManager;
    const post = Object.assign(new PostEntity(), {
      id: 'post1',
      authorUserId: 1,
      visibility: PostVisibility.PRIVATE,
    });
    const key = 'post-media/2026/11/14635ff4-c81b-419c-8a9e-de661e560af1.jpg';
    const managed = {
      id: 'm1',
      kind: PostMediaKind.REMOTE_URL,
      value: `https://api.mettage.test/api/v1/media/post-files/${key}`,
    };

    query.getMany.mockResolvedValueOnce([]);
    await expect(
      service.bindPostMedia(manager, post, [managed]),
    ).rejects.toThrow(ForbiddenException);
    expect(uploads.update).not.toHaveBeenCalled();

    query.getMany.mockResolvedValueOnce([{ key, postId: 'post2' }]);
    await expect(
      service.bindPostMedia(manager, post, [managed]),
    ).rejects.toThrow(ForbiddenException);

    query.getMany.mockResolvedValueOnce([{ key, postId: null }]);
    await expect(
      service.bindPostMedia(manager, post, [managed]),
    ).resolves.toEqual([{ ...managed, key }]);
    expect(uploads.update).toHaveBeenCalledWith(expect.any(Object), {
      postId: 'post1',
    });

    const legacy = { ...managed, value: 'https://photos.example/legacy.jpg' };
    await expect(
      service.bindPostMedia(manager, post, [legacy]),
    ).rejects.toThrow(BadRequestException);
    post.visibility = PostVisibility.PUBLIC;
    await expect(
      service.bindPostMedia(manager, post, [legacy]),
    ).resolves.toEqual([legacy]);
  });
});
