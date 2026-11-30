import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { CursorPaginationQueryDto } from '../../common/dto/cursor-pagination.dto';

export enum DiscoverSpeciesFilter {
  ALL = 'all',
  CAT = 'cat',
  DOG = 'dog',
}

export class RecommendedFeedQueryDto extends CursorPaginationQueryDto {
  @ApiPropertyOptional({
    description: 'Current viewer pet ID to compute isLiked',
  })
  @IsOptional()
  @IsUUID()
  viewerPetId?: string;
}

export class FollowingFeedQueryDto extends CursorPaginationQueryDto {
  @ApiProperty({
    format: 'uuid',
    description: 'Follower pet ID owned by current user',
  })
  @IsUUID()
  petId: string;
}

export class DiscoverQueryDto extends CursorPaginationQueryDto {
  @ApiPropertyOptional({ example: 'salmon' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  q?: string;

  @ApiPropertyOptional({
    enum: DiscoverSpeciesFilter,
    default: DiscoverSpeciesFilter.ALL,
  })
  @IsOptional()
  @IsEnum(DiscoverSpeciesFilter)
  species?: DiscoverSpeciesFilter = DiscoverSpeciesFilter.ALL;

  @ApiPropertyOptional({
    description: 'Current viewer pet ID to compute isLiked',
  })
  @IsOptional()
  @IsUUID()
  viewerPetId?: string;
}
