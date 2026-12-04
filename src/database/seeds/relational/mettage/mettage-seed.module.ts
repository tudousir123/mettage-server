import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CommentEntity } from '../../../../interactions/entities/comment.entity';
import { PetFollowEntity } from '../../../../interactions/entities/pet-follow.entity';
import { PostLikeEntity } from '../../../../interactions/entities/post-like.entity';
import { PetSpotCuratedEntity } from '../../../../map/entities/pet-spot-curated.entity';
import { PetEntity } from '../../../../pets/entities/pet.entity';
import { PostPetLinkEntity } from '../../../../posts/entities/post-pet-link.entity';
import { PostEntity } from '../../../../posts/entities/post.entity';
import { UserEntity } from '../../../../users/infrastructure/persistence/relational/entities/user.entity';
import { MettageSeedService } from './mettage-seed.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      UserEntity,
      PetEntity,
      PostEntity,
      PostPetLinkEntity,
      CommentEntity,
      PostLikeEntity,
      PetFollowEntity,
      PetSpotCuratedEntity,
    ]),
  ],
  providers: [MettageSeedService],
  exports: [MettageSeedService],
})
export class MettageSeedModule {}
