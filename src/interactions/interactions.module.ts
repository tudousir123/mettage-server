import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PetEntity } from '../pets/entities/pet.entity';
import { PostEntity } from '../posts/entities/post.entity';
import { SafetyModule } from '../safety/safety.module';
import { CommentEntity } from './entities/comment.entity';
import { PetFollowEntity } from './entities/pet-follow.entity';
import { PostLikeEntity } from './entities/post-like.entity';
import { InteractionsController } from './interactions.controller';
import { InteractionsService } from './interactions.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      CommentEntity,
      PostLikeEntity,
      PetFollowEntity,
      PostEntity,
      PetEntity,
    ]),
    SafetyModule,
  ],
  controllers: [InteractionsController],
  providers: [InteractionsService],
  exports: [InteractionsService, TypeOrmModule],
})
export class InteractionsModule {}
