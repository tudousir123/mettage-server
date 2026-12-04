import { Transform } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export const SPOT_CATEGORIES = [
  'park',
  'cafe',
  'hospital',
  'shop',
  'hotel',
] as const;
export type SpotCategory = (typeof SPOT_CATEGORIES)[number];
const queryNumber = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim()
    ? Number(value)
    : typeof value === 'number'
      ? value
      : NaN;

export class CreateSpotDto {
  @ApiProperty({ maxLength: 120 })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name: string;

  @ApiProperty({ enum: SPOT_CATEGORIES })
  @IsIn(SPOT_CATEGORIES)
  category: SpotCategory;

  @ApiProperty({ minimum: -90, maximum: 90, description: 'WGS-84 latitude' })
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude: number;

  @ApiProperty({ minimum: -180, maximum: 180, description: 'WGS-84 longitude' })
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude: number;

  @ApiPropertyOptional({ maxLength: 300 })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  address?: string;

  @ApiPropertyOptional({ maxLength: 80 })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  city?: string;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  petFriendlyNotes?: string;

  @ApiPropertyOptional({ type: [String], maxItems: 20 })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(60, { each: true })
  tags?: string[];
}

export class SpotQueryDto {
  @ApiPropertyOptional({ minimum: -90, maximum: 90 })
  @IsOptional()
  @Transform(queryNumber)
  @IsNumber()
  @Min(-90)
  @Max(90)
  lat?: number;

  @ApiPropertyOptional({ minimum: -180, maximum: 180 })
  @IsOptional()
  @Transform(queryNumber)
  @IsNumber()
  @Min(-180)
  @Max(180)
  lng?: number;

  @ApiPropertyOptional({ default: 5000, minimum: 1, maximum: 50000 })
  @IsOptional()
  @Transform(queryNumber)
  @IsInt()
  @Min(1)
  @Max(50000)
  radiusMeters?: number = 5000;

  @ApiPropertyOptional({ enum: SPOT_CATEGORIES })
  @IsOptional()
  @IsIn(SPOT_CATEGORIES)
  category?: SpotCategory;

  @ApiPropertyOptional({ enum: ['osm', 'curated'] })
  @IsOptional()
  @IsIn(['osm', 'curated'])
  source?: 'osm' | 'curated';

  @ApiPropertyOptional({ default: 50, minimum: 1, maximum: 100 })
  @IsOptional()
  @Transform(queryNumber)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 50;
}
