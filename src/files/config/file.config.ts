import { registerAs } from '@nestjs/config';

import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Min,
  ValidateIf,
} from 'class-validator';
import validateConfig from '../../utils/validate-config';
import { FileDriver, FileConfig } from './file-config.type';

class EnvironmentVariablesValidator {
  @IsEnum(FileDriver)
  FILE_DRIVER: FileDriver;

  @ValidateIf((envValues) =>
    [FileDriver.S3, FileDriver.S3_PRESIGNED].includes(envValues.FILE_DRIVER),
  )
  @IsString()
  ACCESS_KEY_ID: string;

  @ValidateIf((envValues) =>
    [FileDriver.S3, FileDriver.S3_PRESIGNED].includes(envValues.FILE_DRIVER),
  )
  @IsString()
  SECRET_ACCESS_KEY: string;

  @ValidateIf((envValues) =>
    [FileDriver.S3, FileDriver.S3_PRESIGNED].includes(envValues.FILE_DRIVER),
  )
  @IsString()
  AWS_DEFAULT_S3_BUCKET: string;

  @ValidateIf((envValues) =>
    [FileDriver.S3, FileDriver.S3_PRESIGNED].includes(envValues.FILE_DRIVER),
  )
  @IsString()
  @IsNotEmpty()
  AWS_POST_MEDIA_BUCKET: string;

  @ValidateIf((envValues) =>
    [FileDriver.S3, FileDriver.S3_PRESIGNED].includes(envValues.FILE_DRIVER),
  )
  @IsString()
  AWS_S3_REGION: string;

  @IsString()
  @IsOptional()
  AWS_S3_ENDPOINT: string;

  @IsString()
  @IsOptional()
  AWS_S3_CDN_DOMAIN: string;

  @IsInt()
  @Min(1)
  @IsOptional()
  FILE_MAX_SIZE: number;
}

export default registerAs<FileConfig>('file', () => {
  validateConfig(process.env, EnvironmentVariablesValidator);

  if (
    process.env.FILE_DRIVER !== FileDriver.LOCAL &&
    process.env.AWS_POST_MEDIA_BUCKET &&
    process.env.AWS_POST_MEDIA_BUCKET === process.env.AWS_DEFAULT_S3_BUCKET
  ) {
    throw new Error(
      'AWS_POST_MEDIA_BUCKET must be separate from AWS_DEFAULT_S3_BUCKET',
    );
  }

  const parsedMaxSize = process.env.FILE_MAX_SIZE
    ? parseInt(process.env.FILE_MAX_SIZE, 10)
    : 10485760;

  return {
    driver:
      (process.env.FILE_DRIVER as FileDriver | undefined) ?? FileDriver.LOCAL,
    accessKeyId: process.env.ACCESS_KEY_ID,
    secretAccessKey: process.env.SECRET_ACCESS_KEY,
    awsDefaultS3Bucket: process.env.AWS_DEFAULT_S3_BUCKET,
    awsPostMediaBucket: process.env.AWS_POST_MEDIA_BUCKET,
    awsS3Region: process.env.AWS_S3_REGION,
    awsS3Endpoint: process.env.AWS_S3_ENDPOINT || undefined,
    awsS3CdnDomain: process.env.AWS_S3_CDN_DOMAIN || undefined,
    maxFileSize: Number.isFinite(parsedMaxSize) ? parsedMaxSize : 10485760,
  };
});
