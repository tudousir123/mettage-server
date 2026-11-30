import { MediaModule } from '../media/media.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PostLikeEntity } from '../interactions/entities/post-like.entity';
import { PetEntity } from '../pets/entities/pet.entity';
import { SafetyModule } from '../safety/safety.module';
import { PostPetLinkEntity } from './entities/post-pet-link.entity';
import { PostEntity } from './entities/post.entity';
import { PostsController } from './posts.controller';
import { PostsService } from './posts.service';

@Module({
  imports: [
    MediaModule,
    TypeOrmModule.forFeature([
      PostEntity,
      PostPetLinkEntity,
      PetEntity,
      PostLikeEntity,
    ]),
    SafetyModule,
  ],
  controllers: [PostsController],
  providers: [PostsService],
  exports: [PostsService, TypeOrmModule],
})
export class PostsModule {}
