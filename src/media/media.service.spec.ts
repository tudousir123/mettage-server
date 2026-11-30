import {
  BadRequestException,
  PayloadTooLargeException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FileDriver } from '../files/config/file-config.type';
import { MediaScene } from './dto/presign-media.dto';
import { MediaService } from './media.service';

function makeConfigService(
  values: Record<string, unknown>,
): ConfigService<any> {
  return {
    get: jest.fn((key: string) => values[key]),
    getOrThrow: jest.fn((key: string) => {
      if (values[key] === undefined) {
        throw new Error(`Missing config key: ${key}`);
      }
      return values[key];
    }),
  } as unknown as ConfigService<any>;
}

describe('MediaService (Alibaba Cloud OSS & Local fallback)', () => {
  it('should configure S3Client for Alibaba Cloud OSS virtual-hosted style and presign without CRC32 checksum params', async () => {
    const configService = makeConfigService({
      'file.driver': FileDriver.S3_PRESIGNED,
      'file.awsS3Region': 'oss-cn-shanghai',
      'file.awsS3Endpoint': 'https://oss-cn-shanghai.aliyuncs.com',
      'file.awsDefaultS3Bucket': 'mettage-media',
      'file.awsS3CdnDomain': 'https://cdn.mettage.com',
      'file.accessKeyId': 'LTAI5tTestKeyId',
      'file.secretAccessKey': 'TestSecretAccessKey123456',
      'file.maxFileSize': 10485760,
    });

    const service = new MediaService(configService);
    const client = service.getS3Client();

    expect(client.config.forcePathStyle).toBe(false);
    expect(await client.config.requestChecksumCalculation()).toBe(
      'WHEN_REQUIRED',
    );
    expect(await client.config.responseChecksumValidation()).toBe(
      'WHEN_REQUIRED',
    );

    const res = await service.createPresignedUpload({
      fileName: 'mochi.jpg',
      mimeType: 'image/jpeg',
      fileSize: 204800,
      scene: MediaScene.POST,
    });

    expect(res.driver).toBe(FileDriver.S3_PRESIGNED);
    expect(res.expiresIn).toBe(300);
    expect(res.objectKey).toMatch(/^posts\/\d{4}\/\d{2}\/[0-9a-f-]+\.jpg$/);
    expect(res.cdnUrl).toBe(`https://cdn.mettage.com/${res.objectKey}`);
    expect(res.uploadUrl).toContain(
      `https://mettage-media.oss-cn-shanghai.aliyuncs.com/${res.objectKey}`,
    );
    expect(res.uploadUrl).toContain('X-Amz-Signature=');
    expect(res.uploadUrl).not.toContain('x-amz-checksum-crc32');
    expect(res.uploadUrl).not.toContain('x-amz-sdk-checksum-algorithm');
  });

  it('should reject unsupported extensions, non-image MIME types, and files over maxFileSize', async () => {
    const configService = makeConfigService({
      'file.driver': FileDriver.LOCAL,
      'file.maxFileSize': 10485760,
      'app.backendDomain': 'http://localhost:3000',
      'app.apiPrefix': 'api',
    });
    const service = new MediaService(configService);

    await expect(
      service.createPresignedUpload({
        fileName: 'malware.exe',
        mimeType: 'image/jpeg',
        fileSize: 1024,
      }),
    ).rejects.toThrow(UnprocessableEntityException);

    await expect(
      service.createPresignedUpload({
        fileName: 'doc.jpg',
        mimeType: 'application/pdf',
        fileSize: 1024,
      }),
    ).rejects.toThrow(UnprocessableEntityException);

    await expect(
      service.createPresignedUpload({
        fileName: 'huge.jpg',
        mimeType: 'image/jpeg',
        fileSize: 10485761,
      }),
    ).rejects.toThrow(PayloadTooLargeException);
  });

  it('should support local fallback presign and prevent path traversal', async () => {
    const configService = makeConfigService({
      'file.driver': FileDriver.LOCAL,
      'file.maxFileSize': 10485760,
      'app.backendDomain': 'http://localhost:3000',
      'app.apiPrefix': 'api',
    });
    const service = new MediaService(configService);

    const res = await service.createPresignedUpload({
      fileName: 'avatar.png',
      mimeType: 'image/png',
      fileSize: 4096,
      scene: MediaScene.AVATAR,
    });

    expect(res.driver).toBe(FileDriver.LOCAL);
    expect(res.uploadUrl).toBe(
      `http://localhost:3000/api/v1/media/local-upload/${res.objectKey}`,
    );
    expect(res.cdnUrl).toBe(
      `http://localhost:3000/api/v1/media/local-files/${res.objectKey}`,
    );

    expect(() => service.resolveSafeLocalPath('..')).toThrow(
      BadRequestException,
    );
  });
});
