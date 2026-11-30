import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  ValidateIf,
} from 'class-validator';
import { ReportStatus } from '../entities/safety-report.entity';

export class ListSafetyReportsDto {
  @ApiPropertyOptional({ enum: ReportStatus })
  @IsOptional()
  @IsEnum(ReportStatus)
  status?: ReportStatus;
}

export class ReviewSafetyReportDto {
  @ApiProperty({ enum: ReportStatus })
  @IsEnum(ReportStatus)
  status: ReportStatus;

  @ApiPropertyOptional()
  @ValidateIf((_dto, value) => value !== undefined)
  @IsString()
  resolutionNote?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  hideTarget?: boolean;
}
