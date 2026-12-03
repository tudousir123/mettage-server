import {
  BadRequestException,
  ForbiddenException,
  HttpStatus,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, Repository } from 'typeorm';
import {
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { createHmac, randomUUID, timingSafeEqual } from 'crypto';
import * as fs from 'fs/promises';
import * as path from 'path';
import { AllConfigType } from '../config/config.type';
import { FileDriver } from '../files/config/file-config.type';
import {
  PostEntity,
  PostMediaItem,
  PostMediaKind,
  PostVisibility,
} from '../posts/entities/post.entity';
import { PostMediaUploadEntity } from './entities/post-media-upload.entity';
import { isManagedPostMediaKey } from './post-media-key';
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

  constructor(
    private readonly configService: ConfigService<AllConfigType>,
    @InjectRepository(PostMediaUploadEntity)
    private readonly uploadRepo: Repository<PostMediaUploadEntity>,
    @InjectRepository(PostEntity)
    private readonly postRepo: Repository<PostEntity>,
  ) {}

  async createPresignedUpload(
    dto: PresignMediaDto,
    userId: number,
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

    const maxFileSize = this.maxFileSize;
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
    const isPost = scene === MediaScene.POST;
    const prefix = isPost ? 'post-media' : 'avatars';
    const objectKey = `${prefix}/${year}/${month}/${randomUUID()}.${ext}`;
    const expiresIn = 300;

    const driver = this.driver;

    if (driver === FileDriver.S3_PRESIGNED || driver === FileDriver.S3) {
      const s3 = this.getS3Client();
      const bucket = isPost
        ? this.postMediaBucket
        : this.configService.getOrThrow('file.awsDefaultS3Bucket', {
            infer: true,
          });

      const command = new PutObjectCommand({
        Bucket: bucket,
        Key: objectKey,
        ContentType: dto.mimeType,
        ContentLength: dto.fileSize,
      });

      const uploadUrl = await getSignedUrl(s3, command, { expiresIn });
      const cdnUrl = isPost
        ? this.postMediaUrl(objectKey)
        : this.buildCdnUrl(bucket, objectKey);
      if (isPost) {
        await this.uploadRepo.insert({ key: objectKey, ownerUserId: userId });
      }

      return {
        uploadUrl,
        objectKey,
        cdnUrl,
        expiresIn,
        driver,
      };
    }

    const exp = Math.floor(now.getTime() / 1000) + expiresIn;
    const size = dto.fileSize;
    const sig = this.signLocalUpload(objectKey, exp, size).toString('hex');

    if (isPost) {
      await this.uploadRepo.insert({ key: objectKey, ownerUserId: userId });
    }

    return {
      uploadUrl: `${this.mediaUrl('local-upload', objectKey)}?exp=${exp}&size=${size}&sig=${sig}`,
      objectKey,
      cdnUrl: isPost
        ? this.postMediaUrl(objectKey)
        : this.mediaUrl('local-files', objectKey),
      expiresIn,
      driver: FileDriver.LOCAL,
    };
  }

  get driver(): FileDriver {
    return (
      this.configService.get('file.driver', { infer: true }) ?? FileDriver.LOCAL
    );
  }

  get maxFileSize(): number {
    return (
      this.configService.get('file.maxFileSize', { infer: true }) ?? 10485760
    );
  }

  async bindPostMedia(
    manager: EntityManager,
    post: PostEntity,
    items: PostMediaItem[],
  ): Promise<PostMediaItem[]> {
    const managedKeys = new Set<string>();
    const normalized = items.map((item) => {
      const key =
        item.kind === PostMediaKind.REMOTE_URL
          ? this.getManagedKey(item)
          : undefined;
      if (key) {
        managedKeys.add(key);
        return { ...item, key, value: this.postMediaUrl(key) };
      }

      if (
        post.visibility === PostVisibility.PRIVATE &&
        item.kind !== PostMediaKind.PRESET
      ) {
        throw new BadRequestException(
          'Private posts require photos uploaded through the post media endpoint',
        );
      }
      return item;
    });

    const keys = Array.from(managedKeys);
    const uploads = manager.getRepository(PostMediaUploadEntity);
    if (keys.length) {
      const owned = await uploads
        .createQueryBuilder('upload')
        .where('upload.key IN (:...keys)', { keys })
        .andWhere('upload.ownerUserId = :ownerUserId', {
          ownerUserId: post.authorUserId,
        })
        .orderBy('upload.key', 'ASC')
        .setLock('pessimistic_write')
        .getMany();
      if (
        owned.length !== keys.length ||
        owned.some((upload) => upload.postId && upload.postId !== post.id)
      ) {
        throw new ForbiddenException('Post media is unavailable for this post');
      }
      await uploads.update({ key: In(keys) }, { postId: post.id });
    }

    const detach = uploads
      .createQueryBuilder()
      .update()
      .set({ postId: null })
      .where('"postId" = :postId', { postId: post.id });
    if (keys.length) {
      detach.andWhere('"key" NOT IN (:...keys)', { keys });
    }
    await detach.execute();
    return normalized;
  }

  async authorizePostMediaRead(
    key: string,
    viewerUserId?: number,
  ): Promise<void> {
    if (!isManagedPostMediaKey(key)) {
      throw new NotFoundException();
    }
    const upload = await this.uploadRepo.findOneBy({ key });
    if (!upload) {
      throw new NotFoundException();
    }
    if (upload.postId) {
      const post = await this.postRepo.findOneBy({
        id: upload.postId,
        authorUserId: upload.ownerUserId,
      });
      if (!post) {
        throw new NotFoundException();
      }
      if (post.visibility === PostVisibility.PUBLIC) {
        return;
      }
    }
    if (upload.ownerUserId !== viewerUserId) {
      throw new ForbiddenException('This media is private');
    }
  }

  async createPresignedPostMediaRead(
    key: string,
    variant?: unknown,
  ): Promise<string> {
    // Managed post media only permits image extensions; never process arbitrary files.
    if (!isManagedPostMediaKey(key)) {
      throw new NotFoundException();
    }
    if (
      variant !== undefined &&
      variant !== 'original' &&
      variant !== 'thumb'
    ) {
      throw new BadRequestException('Unsupported media variant');
    }
    const command = new GetObjectCommand({
      Bucket: this.postMediaBucket,
      Key: key,
    });
    if (variant === 'thumb') {
      // Build runs before the presigner's awsAuthMiddleware interception. OSS
      // requires x-oss-process in the canonical query, never appended after signing.
      command.middlewareStack.add(
        (next) => (args) => {
          const request = args.request as {
            query?: Record<string, string | string[]>;
          };
          request.query = {
            ...request.query,
            'x-oss-process':
              'image/resize,w_720,m_lfit/quality,q_82/auto-orient,1',
          };
          return next(args);
        },
        { step: 'build', name: 'postMediaThumbnail' },
      );
    }
    // Existing URLs remain bearer capabilities until this expiry even if the
    // post becomes private/deleted after authorization.
    return getSignedUrl(this.getS3Client(), command, { expiresIn: 300 });
  }

  private getManagedKey(item: PostMediaItem): string | undefined {
    if (isManagedPostMediaKey(item.key)) {
      return item.key;
    }
    const baseUrl = this.postMediaUrl('');
    if (item.value.startsWith(baseUrl)) {
      const key = item.value.slice(baseUrl.length);
      if (isManagedPostMediaKey(key)) {
        return key;
      }
      throw new BadRequestException('Invalid post media URL');
    }
    return undefined;
  }

  private postMediaUrl(key: string): string {
    return this.mediaUrl('post-files', key);
  }

  private get postMediaBucket(): string {
    return this.configService.getOrThrow('file.awsPostMediaBucket', {
      infer: true,
    });
  }

  verifyLocalUploadSignature(
    objectKey: string,
    exp: unknown,
    size: unknown,
    sig: unknown,
  ): number {
    const expiresAt =
      typeof exp === 'string' && /^\d+$/.test(exp) ? Number(exp) : NaN;
    const signedSize =
      typeof size === 'string' && /^\d+$/.test(size) ? Number(size) : NaN;

    if (
      !Number.isSafeInteger(expiresAt) ||
      expiresAt <= Math.floor(Date.now() / 1000) ||
      !Number.isSafeInteger(signedSize) ||
      signedSize <= 0 ||
      signedSize > this.maxFileSize ||
      typeof sig !== 'string' ||
      !/^[0-9a-f]{64}$/i.test(sig) ||
      !timingSafeEqual(
        this.signLocalUpload(objectKey, expiresAt, signedSize),
        Buffer.from(sig, 'hex'),
      )
    ) {
      throw new ForbiddenException('Invalid or expired local upload signature');
    }

    return signedSize;
  }

  private signLocalUpload(
    objectKey: string,
    exp: number,
    size: number,
  ): Buffer {
    return createHmac(
      'sha256',
      this.configService.getOrThrow('auth.secret', { infer: true }),
    )
      .update(`${objectKey}:${exp}:${size}`)
      .digest();
  }

  private mediaUrl(
    route: 'local-upload' | 'local-files' | 'post-files',
    objectKey: string,
  ): string {
    const backendDomain = (
      this.configService.get('app.backendDomain', { infer: true }) ??
      'http://localhost:3000'
    ).replace(/\/+$/, '');
    const apiPrefix =
      this.configService.get('app.apiPrefix', { infer: true }) ?? 'api';

    return `${backendDomain}/${apiPrefix}/v1/media/${route}/${objectKey}`;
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
    const fullPath = path.resolve(this.localRootDir, objectKey);
    if (
      path.relative(this.localRootDir, fullPath) !== objectKey ||
      !fullPath.startsWith(this.localRootDir + path.sep)
    ) {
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
