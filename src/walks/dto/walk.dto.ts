import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { PostVisibility } from '../../posts/entities/post.entity';

export class RoutePointDto {
  @ApiProperty() @IsNumber() @Min(-90) @Max(90) lat: number;
  @ApiProperty() @IsNumber() @Min(-180) @Max(180) lng: number;
  @ApiPropertyOptional() @IsOptional() @IsDateString() timestamp?: string;
}
export class PhotoSpotDto {
  @ApiProperty() @IsNumber() @Min(-90) @Max(90) lat: number;
  @ApiProperty() @IsNumber() @Min(-180) @Max(180) lng: number;
  @ApiProperty({
    description: 'Managed post media URL returned by /media/presign',
  })
  @IsString()
  @MaxLength(2048)
  mediaUrl: string;
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(96)
  objectKey?: string;
}
export class CreateWalkDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  petIds: string[];
  @ApiProperty() @IsDateString() startedAt: string;
  @ApiProperty() @IsDateString() endedAt: string;
  @ApiProperty({
    description:
      'Client estimate; canonical distance is measured from the submitted trace',
  })
  @IsNumber()
  @Min(0)
  @Max(200000)
  distanceMeters: number;
  @ApiProperty() @IsInt() @Min(0) @Max(604800) durationSeconds: number;
  @ApiProperty({ enum: PostVisibility })
  @IsEnum(PostVisibility)
  visibility: PostVisibility;
  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  trimHomePrivacy?: boolean = true;
  @ApiProperty({ type: [RoutePointDto] })
  @IsArray()
  @ArrayMaxSize(10000)
  @ValidateNested({ each: true })
  @Type(() => RoutePointDto)
  routePoints: RoutePointDto[];
  @ApiPropertyOptional({ type: [PhotoSpotDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(9)
  @ValidateNested({ each: true })
  @Type(() => PhotoSpotDto)
  photoSpots?: PhotoSpotDto[];
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  caption?: string;
  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  createPost?: boolean;
}
export class WalkQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsUUID() petId?: string;
  @ApiPropertyOptional({ default: 50, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 50;
}
