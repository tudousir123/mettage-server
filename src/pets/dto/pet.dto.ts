import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import { CursorPaginationQueryDto } from '../../common/dto/cursor-pagination.dto';
import { PetGender, PetSocialStatus, PetSpecies } from '../entities/pet.entity';

export class CreatePetDto {
  @ApiProperty({ example: 'Mochi', maxLength: 60 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  nickname: string;

  @ApiPropertyOptional({ enum: PetSpecies, default: PetSpecies.CAT })
  @IsOptional()
  @IsEnum(PetSpecies)
  species?: PetSpecies = PetSpecies.CAT;

  @ApiPropertyOptional({ example: 'British Shorthair', maxLength: 80 })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  breed?: string;

  @ApiPropertyOptional({ enum: PetGender, default: PetGender.UNSPECIFIED })
  @IsOptional()
  @IsEnum(PetGender)
  gender?: PetGender = PetGender.UNSPECIFIED;

  @ApiPropertyOptional({ example: '2024-03-15T00:00:00.000Z', nullable: true })
  @IsOptional()
  @IsDateString()
  birthday?: string | null;

  @ApiPropertyOptional({ example: 'Loves sunbeams and freeze-dried salmon' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  bio?: string;

  @ApiPropertyOptional({
    type: [String],
    example: ['贪吃', '爱晒太阳'],
    maxItems: 10,
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @MaxLength(24, { each: true })
  tags?: string[];

  @ApiPropertyOptional({ example: '粘人精', maxLength: 80, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  personality?: string | null;

  @ApiPropertyOptional({
    enum: PetSocialStatus,
    example: PetSocialStatus.FRIENDLY_ALL,
    nullable: true,
  })
  @IsOptional()
  @IsEnum(PetSocialStatus)
  socialStatus?: PetSocialStatus | null;

  @ApiPropertyOptional({
    example: '开心晒太阳',
    maxLength: 60,
    nullable: true,
  })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  todayMood?: string | null;

  @ApiPropertyOptional({
    example: 'https://cdn.mettage.com/avatars/2026/11/mochi.jpg',
    nullable: true,
  })
  @IsOptional()
  @IsString()
  @MaxLength(512)
  @IsUrl(
    {
      protocols: ['http', 'https'],
      require_protocol: true,
      require_tld: false,
    },
    { message: 'avatarUrl must be a valid http(s) URL' },
  )
  avatarUrl?: string | null;

  @ApiPropertyOptional({ example: '#E97D3F', default: '#E97D3F' })
  @IsOptional()
  @IsString()
  @Matches(/^#[0-9A-Fa-f]{6}$/, {
    message: 'avatarColorHex must be a valid 6-digit hex color',
  })
  avatarColorHex?: string;
}

export class UpdatePetDto extends PartialType(CreatePetDto) {}

export enum TimelineVisibilityFilter {
  ALL = 'all',
  PUBLIC = 'public',
  PRIVATE = 'private',
}

export class PetDetailQueryDto {
  @ApiPropertyOptional({
    description: 'Current viewer pet ID to compute isFollowing',
  })
  @IsOptional()
  @IsUUID()
  viewerPetId?: string;
}

export class PetTimelineQueryDto extends CursorPaginationQueryDto {
  @ApiPropertyOptional({
    enum: TimelineVisibilityFilter,
    default: TimelineVisibilityFilter.ALL,
    description:
      'Only owner can view private/all; non-owners always receive public only',
  })
  @IsOptional()
  @IsEnum(TimelineVisibilityFilter)
  visibility?: TimelineVisibilityFilter = TimelineVisibilityFilter.ALL;

  @ApiPropertyOptional({
    description: 'Current viewer pet ID to compute isLiked',
  })
  @IsOptional()
  @IsUUID()
  viewerPetId?: string;
}
