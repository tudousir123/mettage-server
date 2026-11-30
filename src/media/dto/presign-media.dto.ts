import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

export enum MediaScene {
  POST = 'post',
  AVATAR = 'avatar',
}

export class PresignMediaDto {
  @ApiProperty({ example: 'corgi_beach.jpg' })
  @IsString()
  @IsNotEmpty()
  fileName: string;

  @ApiProperty({ example: 'image/jpeg' })
  @IsString()
  @IsNotEmpty()
  mimeType: string;

  @ApiProperty({
    example: 524288,
    description: 'File size in bytes (max 10MB)',
  })
  @IsInt()
  @Min(1)
  @Max(10485760)
  fileSize: number;

  @ApiPropertyOptional({ enum: MediaScene, default: MediaScene.POST })
  @IsOptional()
  @IsEnum(MediaScene)
  scene?: MediaScene = MediaScene.POST;
}

export class PresignMediaResponseDto {
  @ApiProperty()
  uploadUrl: string;

  @ApiProperty()
  objectKey: string;

  @ApiProperty()
  cdnUrl: string;

  @ApiProperty({ example: 300 })
  expiresIn: number;

  @ApiProperty({ example: 's3-presigned' })
  driver: string;
}
