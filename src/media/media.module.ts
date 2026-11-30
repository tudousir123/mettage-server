import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PostEntity } from '../posts/entities/post.entity';
import { ConfigModule } from '@nestjs/config';
import { PostMediaUploadEntity } from './entities/post-media-upload.entity';
import { MediaController } from './media.controller';
import { MediaService } from './media.service';

@Module({
  imports: [
    ConfigModule,
    TypeOrmModule.forFeature([PostEntity, PostMediaUploadEntity]),
  ],
  controllers: [MediaController],
  providers: [MediaService],
  exports: [MediaService],
})
export class MediaModule {}
