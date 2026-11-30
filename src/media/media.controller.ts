import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Post,
  Put,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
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
import { AllConfigType } from '../config/config.type';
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
    private readonly configService: ConfigService<AllConfigType>,
  ) {}

  @ApiBearerAuth()
  @UseGuards(AuthGuard('jwt'))
  @Post('presign')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Generate OSS / S3 presigned PUT URL for client-direct upload',
  })
  @ApiOkResponse({ type: PresignMediaResponseDto })
  presign(@Body() dto: PresignMediaDto): Promise<PresignMediaResponseDto> {
    return this.mediaService.createPresignedUpload(dto);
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

    const chunks: Buffer[] = [];
    if (Buffer.isBuffer(req.body)) {
      chunks.push(req.body);
    } else {
      for await (const chunk of req) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      }
    }
    const buffer = Buffer.concat(chunks);
    await this.mediaService.saveLocalFile(objectKey, buffer);
    return { ok: true };
  }

  @ApiExcludeEndpoint()
  @Get('local-files/*objectKey')
  serveLocal(@Req() req: Request, @Res() res: Response): void {
    this.ensureLocalDriver();
    const marker = '/media/local-files/';
    const idx = req.path.indexOf(marker);
    if (idx === -1) {
      throw new NotFoundException();
    }
    const objectKey = decodeURIComponent(req.path.slice(idx + marker.length));
    const fullPath = this.mediaService.resolveSafeLocalPath(objectKey);
    if (!fs.existsSync(fullPath)) {
      throw new NotFoundException();
    }
    res.sendFile(fullPath);
  }

  private ensureLocalDriver(): void {
    const driver = this.configService.get('file.driver', { infer: true });
    if (driver !== FileDriver.LOCAL) {
      throw new ForbiddenException('Local media endpoints are disabled');
    }
  }
}
