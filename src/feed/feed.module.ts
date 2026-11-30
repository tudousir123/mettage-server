import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PetFollowEntity } from '../interactions/entities/pet-follow.entity';
import { PostLikeEntity } from '../interactions/entities/post-like.entity';
import { PetEntity } from '../pets/entities/pet.entity';
import { PostPetLinkEntity } from '../posts/entities/post-pet-link.entity';
import { PostEntity } from '../posts/entities/post.entity';
import { SafetyModule } from '../safety/safety.module';
import { FeedController } from './feed.controller';
import { FeedService } from './feed.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      PostEntity,
      PostPetLinkEntity,
      PetEntity,
      PostLikeEntity,
      PetFollowEntity,
    ]),
    SafetyModule,
  ],
  controllers: [FeedController],
  providers: [FeedService],
})
export class FeedModule {}
