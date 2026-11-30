import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsOptional,
  MaxLength,
  MinLength,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { lowerCaseTransformer } from '../../utils/transformers/lower-case.transformer';

export class AuthRegisterLoginDto {
  @ApiProperty({ example: 'test1@example.com', type: String })
  @Transform(lowerCaseTransformer)
  @IsEmail()
  email: string;

  @ApiProperty()
  @MinLength(6)
  password: string;

  @ApiProperty({ example: 'John' })
  @IsNotEmpty()
  firstName: string;

  @ApiProperty({ example: 'Doe' })
  @IsNotEmpty()
  lastName: string;

  @ApiPropertyOptional({ example: 'Mochi Mom' })
  @IsOptional()
  @MaxLength(80)
  displayName?: string;

  @ApiPropertyOptional({ example: 'CN', enum: ['CN', 'EU'] })
  @IsOptional()
  @IsIn(['CN', 'EU'])
  region?: string;

  @ApiPropertyOptional({ example: 'zh-Hans', enum: ['zh-Hans', 'en'] })
  @IsOptional()
  @IsIn(['zh-Hans', 'en'])
  locale?: string;
}
