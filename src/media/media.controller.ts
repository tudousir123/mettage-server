import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  PayloadTooLargeException,
  Post,
  Put,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuthGuard } from '@nestjs/passport';
import {
  ApiBearerAuth,
  ApiExcludeEndpoint,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import * as fs from 'fs';
import { extname } from 'node:path';
import { isManagedPostMediaKey } from './post-media-key';
import { OptionalJwtAuthGuard } from '../common/guards/optional-jwt-auth.guard';
import { PostEntity, PostVisibility } from '../posts/entities/post.entity';
import { FileDriver } from '../files/config/file-config.type';
import { MediaService } from './media.service';
import {
  PresignMediaDto,
  PresignMediaResponseDto,
} from './dto/presign-media.dto';

@ApiTags('Media')
@Controller({
  path: 'media',
  version: '1',
})
export class MediaController {
  constructor(
    private readonly mediaService: MediaService,
    @InjectRepository(PostEntity)
    private readonly postRepo: Repository<PostEntity>,
  ) {}

  @ApiBearerAuth()
  @UseGuards(AuthGuard('jwt'))
  @Post('presign')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Generate OSS / S3 presigned PUT URL for client-direct upload',
  })
  @ApiOkResponse({ type: PresignMediaResponseDto })
  presign(
    @Body() dto: PresignMediaDto,
    @Req() req: Request & { user: { id: number } },
  ): Promise<PresignMediaResponseDto> {
    return this.mediaService.createPresignedUpload(dto, req.user.id);
  }

  @ApiExcludeEndpoint()
  @Put('local-upload/*objectKey')
  @HttpCode(HttpStatus.OK)
  async uploadLocal(@Req() req: Request): Promise<{ ok: true }> {
    this.ensureLocalDriver();
    const marker = '/media/local-upload/';
    const idx = req.path.indexOf(marker);
    if (idx === -1) {
      throw new BadRequestException('Invalid upload path');
    }
    const objectKey = decodeURIComponent(req.path.slice(idx + marker.length));

    const { exp, size, sig } = req.query;
    const signedSize = this.mediaService.verifyLocalUploadSignature(
      objectKey,
      exp,
      size,
      sig,
    );
    const limit = Math.min(signedSize, this.mediaService.maxFileSize);
    const chunks: Buffer[] = [];
    let totalBytes = 0;

    // Stop consuming on overflow while keeping the socket open for the 413 response.
    for await (const chunk of req.iterator({ destroyOnReturn: false })) {
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += bytes.length;
      if (totalBytes > limit) {
        req.res?.setHeader('Connection', 'close');
        throw new PayloadTooLargeException();
      }
      chunks.push(bytes);
    }
    const buffer = Buffer.concat(chunks, totalBytes);
    await this.mediaService.saveLocalFile(objectKey, buffer);
    return { ok: true };
  }

  @ApiExcludeEndpoint()
  @Get('post-files/*objectKey')
  @UseGuards(OptionalJwtAuthGuard)
  async servePostMedia(
    @Req() req: Request & { user?: { id: number } },
    @Res() res: Response,
  ): Promise<void> {
    const segments = req.params.objectKey;
    const key = Array.isArray(segments) ? segments.join('/') : segments;
    await this.mediaService.authorizePostMediaRead(key, req.user?.id);

    res.setHeader('Cache-Control', 'private, no-store');
    if (this.mediaService.driver === FileDriver.LOCAL) {
      // Determine the MIME type from the managed extension, not upload metadata.
      res.type(extname(key));
      res.sendFile(this.mediaService.resolveSafeLocalPath(key));
      return;
    }
    const url = await this.mediaService.createPresignedPostMediaRead(
      key,
      req.query.variant,
    );
    res.redirect(HttpStatus.FOUND, url);
  }

  @ApiExcludeEndpoint()
  @Get('local-files/*objectKey')
  @UseGuards(OptionalJwtAuthGuard)
  async serveLocal(
    @Req() req: Request & { user?: { id: number } },
    @Res() res: Response,
  ): Promise<void> {
    this.ensureLocalDriver();
    const marker = '/media/local-files/';
    const idx = req.path.indexOf(marker);
    if (idx === -1) {
      throw new NotFoundException();
    }
    const objectKey = decodeURIComponent(req.path.slice(idx + marker.length));
    if (isManagedPostMediaKey(objectKey)) {
      throw new NotFoundException();
    }
    const fullPath = this.mediaService.resolveSafeLocalPath(objectKey);
    const matchingPrivatePosts = await this.postRepo
      .createQueryBuilder('post')
      .withDeleted()
      .select(['post.id', 'post.authorUserId'])
      .where('post.visibility = :visibility', {
        visibility: PostVisibility.PRIVATE,
      })
      .andWhere('post."mediaItems"::text LIKE :pattern', {
        pattern: `%${objectKey.replace(/[\\%_]/g, (character) => '\\' + character)}%`,
      })
      .getMany();

    if (
      matchingPrivatePosts.some(
        (post) => post.authorUserId !== Number(req.user?.id),
      )
    ) {
      throw new ForbiddenException('This media belongs to a private post');
    }

    if (!fs.existsSync(fullPath)) {
      throw new NotFoundException();
    }

    res.setHeader('Cache-Control', 'private, no-store');
    res.sendFile(fullPath);
  }

  private ensureLocalDriver(): void {
    const driver = this.mediaService.driver;
    if (driver !== FileDriver.LOCAL) {
      throw new ForbiddenException('Local media endpoints are disabled');
    }
  }
}
