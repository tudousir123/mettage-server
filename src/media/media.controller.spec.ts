import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import { Repository } from 'typeorm';
import { AllConfigType } from '../config/config.type';
import { FileDriver } from '../files/config/file-config.type';
import { PostEntity, PostVisibility } from '../posts/entities/post.entity';
import { PostMediaUploadEntity } from './entities/post-media-upload.entity';
import { MediaController } from './media.controller';
import { MediaService } from './media.service';

describe('MediaController post-files', () => {
  const key = 'post-media/2026/11/14635ff4-c81b-419c-8a9e-de661e560af1.jpg';

  function setup(driver = FileDriver.S3_PRESIGNED) {
    const values: Record<string, unknown> = {
      'file.driver': driver,
      'file.awsS3Region': 'oss-cn-hongkong',
      'file.awsS3Endpoint': 'https://oss-cn-hongkong.aliyuncs.com',
      'file.awsPostMediaBucket': 'mettage-post-media',
      'file.accessKeyId': 'TestAccessKey',
      'file.secretAccessKey': 'TestSecretKey',
    };
    const config = {
      get: jest.fn((name: string) => values[name]),
      getOrThrow: jest.fn((name: string) => values[name]),
    } as unknown as ConfigService<AllConfigType>;
    const uploadRepo = {
      findOneBy: jest
        .fn()
        .mockResolvedValue({ key, ownerUserId: 1, postId: 'p1' }),
    };
    const postRepo = {
      findOneBy: jest
        .fn()
        .mockResolvedValue({ visibility: PostVisibility.PUBLIC }),
    };
    const service = new MediaService(
      config,
      uploadRepo as unknown as Repository<PostMediaUploadEntity>,
      postRepo as unknown as Repository<PostEntity>,
    );
    const controller = new MediaController(
      service,
      postRepo as unknown as Repository<PostEntity>,
    );
    const response = {
      setHeader: jest.fn(),
      redirect: jest.fn(),
      sendFile: jest.fn(),
      type: jest.fn(),
    };
    const read = (userId?: number, variant?: unknown) =>
      controller.servePostMedia(
        {
          params: { objectKey: key.split('/') },
          query: { variant },
          ...(userId ? { user: { id: userId } } : {}),
        } as unknown as Request & { user?: { id: number } },
        response as unknown as Response,
      );
    return { service, uploadRepo, postRepo, response, read };
  }

  it.each([FileDriver.S3, FileDriver.S3_PRESIGNED])(
    'should redirect anonymous public reads for %s only after authorization',
    async (driver) => {
      const { service, response, read } = setup(driver);
      const authorize = jest.spyOn(service, 'authorizePostMediaRead');
      const sign = jest.spyOn(service, 'createPresignedPostMediaRead');
      await read();
      expect(authorize).toHaveBeenCalledWith(key, undefined);
      expect(authorize.mock.invocationCallOrder[0]).toBeLessThan(
        sign.mock.invocationCallOrder[0],
      );
      expect(response.setHeader).toHaveBeenCalledWith(
        'Cache-Control',
        'private, no-store',
      );
      expect(response.redirect).toHaveBeenCalledWith(
        302,
        expect.stringContaining('X-Amz-Signature='),
      );
      expect(response.sendFile).not.toHaveBeenCalled();
    },
  );

  it.each([undefined, 2])(
    'should deny private reads by viewer %s before issuing any URL',
    async (viewer) => {
      const { service, postRepo, response, read } = setup();
      postRepo.findOneBy.mockResolvedValue({
        visibility: PostVisibility.PRIVATE,
      });
      const sign = jest.spyOn(service, 'createPresignedPostMediaRead');
      await expect(read(viewer, 'thumb')).rejects.toThrow(ForbiddenException);
      expect(sign).not.toHaveBeenCalled();
      expect(response.redirect).not.toHaveBeenCalled();
      expect(response.sendFile).not.toHaveBeenCalled();
    },
  );

  it.each([undefined, 'original', 'thumb'])(
    'should allow private authors to redirect with variant %s',
    async (variant) => {
      const { postRepo, response, read } = setup();
      postRepo.findOneBy.mockResolvedValue({
        visibility: PostVisibility.PRIVATE,
      });
      await read(1, variant);
      const url = new URL(response.redirect.mock.calls[0][1] as string);
      expect(response.redirect.mock.calls[0][0]).toBe(302);
      expect(url.searchParams.get('X-Amz-Expires')).toBe('300');
      expect(url.searchParams.get('x-oss-process')).toBe(
        variant === 'thumb'
          ? 'image/resize,w_720,m_lfit/quality,q_82/auto-orient,1'
          : null,
      );
    },
  );

  it('should keep unattached uploads owner-only and deny deleted posts and unknown uploads', async () => {
    const { uploadRepo, postRepo, response, read } = setup();
    uploadRepo.findOneBy.mockResolvedValue({
      key,
      ownerUserId: 1,
      postId: null,
    });
    await expect(read()).rejects.toThrow(ForbiddenException);
    await expect(read(2)).rejects.toThrow(ForbiddenException);
    await read(1);
    expect(response.redirect).toHaveBeenCalledTimes(1);
    response.redirect.mockClear();
    uploadRepo.findOneBy.mockResolvedValue({
      key,
      ownerUserId: 1,
      postId: 'p1',
    });
    postRepo.findOneBy.mockResolvedValue(null);
    await expect(read(1)).rejects.toThrow(NotFoundException);
    uploadRepo.findOneBy.mockResolvedValue(null);
    await expect(read(1)).rejects.toThrow(NotFoundException);
    expect(response.redirect).not.toHaveBeenCalled();
  });

  it.each([undefined, 'original', 'thumb'])(
    'should retain local file delivery for variant %s',
    async (variant) => {
      const { service, response, read } = setup(FileDriver.LOCAL);
      const sign = jest.spyOn(service, 'createPresignedPostMediaRead');
      await read(undefined, variant);
      expect(response.sendFile).toHaveBeenCalledWith(
        service.resolveSafeLocalPath(key),
      );
      expect(response.type).toHaveBeenCalledWith('.jpg');
      expect(response.setHeader).toHaveBeenCalledWith(
        'Cache-Control',
        'private, no-store',
      );
      expect(sign).not.toHaveBeenCalled();
      expect(response.redirect).not.toHaveBeenCalled();
    },
  );

  it('should enforce private authorization before local file delivery', async () => {
    const { postRepo, response, read } = setup(FileDriver.LOCAL);
    postRepo.findOneBy.mockResolvedValue({
      visibility: PostVisibility.PRIVATE,
    });
    await expect(read(undefined, 'thumb')).rejects.toThrow(ForbiddenException);
    expect(response.sendFile).not.toHaveBeenCalled();
    await read(1, 'thumb');
    expect(response.sendFile).toHaveBeenCalledTimes(1);
  });
});
