import {
  BadRequestException,
  HttpStatus,
  Injectable,
  PayloadTooLargeException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { randomUUID } from 'crypto';
import * as fs from 'fs/promises';
import * as path from 'path';
import { AllConfigType } from '../config/config.type';
import { FileDriver } from '../files/config/file-config.type';
import {
  MediaScene,
  PresignMediaDto,
  PresignMediaResponseDto,
} from './dto/presign-media.dto';

const ALLOWED_EXTENSIONS = new Set([
  'jpg',
  'jpeg',
  'png',
  'webp',
  'heic',
  'gif',
]);

@Injectable()
export class MediaService {
  private s3Client: S3Client | null = null;
  private readonly localRootDir = path.resolve(process.cwd(), 'files', 'media');

  constructor(private readonly configService: ConfigService<AllConfigType>) {}

  async createPresignedUpload(
    dto: PresignMediaDto,
  ): Promise<PresignMediaResponseDto> {
    const ext = dto.fileName.split('.').pop()?.toLowerCase() ?? '';
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      throw new UnprocessableEntityException({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errors: {
          fileName: 'unsupportedImageExtension',
        },
      });
    }

    if (!dto.mimeType.toLowerCase().startsWith('image/')) {
      throw new UnprocessableEntityException({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errors: {
          mimeType: 'unsupportedMimeType',
        },
      });
    }

    const maxFileSize =
      this.configService.get('file.maxFileSize', { infer: true }) ?? 10485760;
    if (dto.fileSize > maxFileSize) {
      throw new PayloadTooLargeException({
        statusCode: HttpStatus.PAYLOAD_TOO_LARGE,
        error: 'Payload Too Large',
        message: `File exceeds maximum allowed size of ${maxFileSize} bytes`,
      });
    }

    const now = new Date();
    const year = now.getUTCFullYear();
    const month = String(now.getUTCMonth() + 1).padStart(2, '0');
    const scene = dto.scene ?? MediaScene.POST;
    const objectKey = `${scene}s/${year}/${month}/${randomUUID()}.${ext}`;
    const expiresIn = 300;

    const driver =
      this.configService.get('file.driver', { infer: true }) ??
      FileDriver.LOCAL;

    if (driver === FileDriver.S3_PRESIGNED || driver === FileDriver.S3) {
      const s3 = this.getS3Client();
      const bucket = this.configService.getOrThrow('file.awsDefaultS3Bucket', {
        infer: true,
      });

      const command = new PutObjectCommand({
        Bucket: bucket,
        Key: objectKey,
        ContentType: dto.mimeType,
      });

      const uploadUrl = await getSignedUrl(s3, command, { expiresIn });
      const cdnUrl = this.buildCdnUrl(bucket, objectKey);

      return {
        uploadUrl,
        objectKey,
        cdnUrl,
        expiresIn,
        driver,
      };
    }

    const backendDomain = (
      this.configService.get('app.backendDomain', { infer: true }) ??
      'http://localhost:3000'
    ).replace(/\/+$/, '');
    const apiPrefix =
      this.configService.get('app.apiPrefix', { infer: true }) ?? 'api';

    return {
      uploadUrl: `${backendDomain}/${apiPrefix}/v1/media/local-upload/${objectKey}`,
      objectKey,
      cdnUrl: `${backendDomain}/${apiPrefix}/v1/media/local-files/${objectKey}`,
      expiresIn,
      driver: FileDriver.LOCAL,
    };
  }

  getS3Client(): S3Client {
    if (this.s3Client) {
      return this.s3Client;
    }

    const region = this.configService.getOrThrow('file.awsS3Region', {
      infer: true,
    });
    const endpoint = this.configService.get('file.awsS3Endpoint', {
      infer: true,
    });
    const accessKeyId = this.configService.getOrThrow('file.accessKeyId', {
      infer: true,
    });
    const secretAccessKey = this.configService.getOrThrow(
      'file.secretAccessKey',
      { infer: true },
    );

    // Alibaba Cloud OSS requires virtual-hosted style (forcePathStyle: false)
    // and WHEN_REQUIRED checksum calculation to avoid SignatureDoesNotMatch / 403.
    this.s3Client = new S3Client({
      region,
      ...(endpoint ? { endpoint } : {}),
      forcePathStyle: false,
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
      credentials: {
        accessKeyId,
        secretAccessKey,
      },
    });

    return this.s3Client;
  }

  buildCdnUrl(bucket: string, objectKey: string): string {
    const cdnDomain = this.configService.get('file.awsS3CdnDomain', {
      infer: true,
    });
    if (cdnDomain) {
      return `${cdnDomain.replace(/\/+$/, '')}/${objectKey}`;
    }

    const endpoint = this.configService.get('file.awsS3Endpoint', {
      infer: true,
    });
    if (endpoint) {
      const parsed = new URL(endpoint);
      return `${parsed.protocol}//${bucket}.${parsed.host}/${objectKey}`;
    }

    const region =
      this.configService.get('file.awsS3Region', { infer: true }) ??
      'oss-cn-shanghai';
    return `https://${bucket}.${region}.aliyuncs.com/${objectKey}`;
  }

  resolveSafeLocalPath(objectKey: string): string {
    const normalized = path
      .normalize(objectKey)
      .replace(/^(\.\.(\/|\\|$))+/, '');
    const fullPath = path.resolve(this.localRootDir, normalized);
    if (!fullPath.startsWith(this.localRootDir + path.sep)) {
      throw new BadRequestException('Invalid media object key');
    }
    return fullPath;
  }

  async saveLocalFile(objectKey: string, data: Buffer): Promise<void> {
    const fullPath = this.resolveSafeLocalPath(objectKey);
    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.writeFile(fullPath, data);
  }
}
