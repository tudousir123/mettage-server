import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PetFollowEntity } from '../interactions/entities/pet-follow.entity';
import { PostLikeEntity } from '../interactions/entities/post-like.entity';
import { PostPetLinkEntity } from '../posts/entities/post-pet-link.entity';
import { PostEntity } from '../posts/entities/post.entity';
import { SafetyModule } from '../safety/safety.module';
import { PetEntity } from './entities/pet.entity';
import { PetsController } from './pets.controller';
import { PetsService } from './pets.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      PetEntity,
      PostEntity,
      PostPetLinkEntity,
      PostLikeEntity,
      PetFollowEntity,
    ]),
    SafetyModule,
  ],
  controllers: [PetsController],
  providers: [PetsService],
  exports: [PetsService, TypeOrmModule],
})
export class PetsModule {}
