import { Injectable, UnauthorizedException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { UserEntity } from '../users/infrastructure/persistence/relational/entities/user.entity';
import { CreateSpeciesRequestDto } from './dto/create-species-request.dto';
import { SpeciesRequestEntity } from './entities/species-request.entity';

@Injectable()
export class SpeciesRequestsService {
  constructor(private readonly dataSource: DataSource) {}

  create(ownerId: number, dto: CreateSpeciesRequestDto) {
    return this.dataSource.transaction(async (manager) => {
      const owner = await manager
        .getRepository(UserEntity)
        .createQueryBuilder('owner')
        .where('owner.id = :ownerId', { ownerId })
        .setLock('pessimistic_read')
        .getOne();
      if (!owner)
        throw new UnauthorizedException('Account is no longer active');
      const row = await manager.save(
        SpeciesRequestEntity,
        manager.create(SpeciesRequestEntity, {
          ownerId,
          speciesName: dto.speciesName.trim(),
          note: dto.note?.trim() ?? '',
          status: 'pending',
        }),
      );
      return {
        id: row.id,
        speciesName: row.speciesName,
        status: row.status,
        createdAt: row.createdAt,
      };
    });
  }
}
