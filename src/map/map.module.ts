import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PetEntity } from '../pets/entities/pet.entity';
import { PetSpotCuratedEntity } from './entities/pet-spot-curated.entity';
import { PetSpotOsmEntity } from './entities/pet-spot-osm.entity';
import { PetSpotReviewEntity } from './entities/pet-spot-review.entity';
import { MapController } from './map.controller';
import { MapService } from './map.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      PetSpotCuratedEntity,
      PetSpotOsmEntity,
      PetSpotReviewEntity,
      PetEntity,
    ]),
  ],
  controllers: [MapController],
  providers: [MapService],
})
export class MapModule {}
