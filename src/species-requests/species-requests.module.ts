import { Module } from '@nestjs/common';
import { SpeciesRequestsController } from './species-requests.controller';
import { SpeciesRequestsService } from './species-requests.service';

@Module({
  controllers: [SpeciesRequestsController],
  providers: [SpeciesRequestsService],
})
export class SpeciesRequestsModule {}
