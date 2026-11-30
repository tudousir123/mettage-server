import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { PostMediaKind, PostVisibility } from '../entities/post.entity';

export class PostMediaItemDto {
  @ApiProperty({ example: 'media-1' })
  @IsString()
  @IsNotEmpty()
  id: string;

  @ApiProperty({ enum: PostMediaKind, example: PostMediaKind.REMOTE_URL })
  @IsEnum(PostMediaKind)
  kind: PostMediaKind;

  @ApiProperty({
    example: 'https://cdn.mettage.com/posts/2026/11/sunny_nap.jpg',
  })
  @IsString()
  @IsNotEmpty()
  value: string;

  @ApiPropertyOptional({ example: 'posts/2026/11/sunny_nap.jpg' })
  @IsOptional()
  @IsString()
  key?: string;

  @ApiPropertyOptional({ example: 1080 })
  @IsOptional()
  @IsInt()
  @Min(1)
  width?: number;

  @ApiPropertyOptional({ example: 1350 })
  @IsOptional()
  @IsInt()
  @Min(1)
  height?: number;
}

export class CreatePostDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  authorPetId: string;

  @ApiPropertyOptional({ type: [String], format: 'uuid' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsUUID('all', { each: true })
  linkedPetIds?: string[];

  @ApiPropertyOptional({ example: 'Afternoon sunbeams by the window!' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  content?: string;

  @ApiPropertyOptional({ type: [PostMediaItemDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(9)
  @ValidateNested({ each: true })
  @Type(() => PostMediaItemDto)
  mediaItems?: PostMediaItemDto[];

  @ApiPropertyOptional({ enum: PostVisibility, default: PostVisibility.PUBLIC })
  @IsOptional()
  @IsEnum(PostVisibility)
  visibility?: PostVisibility = PostVisibility.PUBLIC;

  @ApiPropertyOptional({ example: 'Shanghai · JingAn', maxLength: 120 })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  locationTag?: string;
}

export class UpdatePostDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  content?: string;

  @ApiPropertyOptional({ enum: PostVisibility })
  @IsOptional()
  @IsEnum(PostVisibility)
  visibility?: PostVisibility;

  @ApiPropertyOptional({ type: [String], format: 'uuid' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsUUID('all', { each: true })
  linkedPetIds?: string[];

  @ApiPropertyOptional({ maxLength: 120 })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  locationTag?: string;

  @ApiPropertyOptional({ type: [PostMediaItemDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(9)
  @ValidateNested({ each: true })
  @Type(() => PostMediaItemDto)
  mediaItems?: PostMediaItemDto[];
}

export class PostDetailQueryDto {
  @ApiPropertyOptional({
    description: 'Current viewer pet ID to compute isLiked',
  })
  @IsOptional()
  @IsUUID()
  viewerPetId?: string;
}
