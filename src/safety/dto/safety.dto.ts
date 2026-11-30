import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { ReportTargetType } from '../entities/safety-report.entity';

export class CreateReportDto {
  @ApiProperty({ enum: ReportTargetType, example: ReportTargetType.POST })
  @IsEnum(ReportTargetType)
  targetType: ReportTargetType;

  @ApiProperty({ example: '8a1c3f4d-0000-0000-0000-000000000001' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  targetId: string;

  @ApiProperty({ example: 'spam' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  reason: string;

  @ApiPropertyOptional({ example: 'Repeated commercial ads in comments' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  details?: string;
}

export class BlockUserDto {
  @ApiProperty({ example: 2 })
  @IsInt()
  @Min(1)
  blockedUserId: number;
}
