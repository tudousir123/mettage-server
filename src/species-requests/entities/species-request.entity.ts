import { UserEntity } from '../../users/infrastructure/persistence/relational/entities/user.entity';

import {
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
  Column,
  Index,
  Check,
  ForeignKey,
} from 'typeorm';
import { EntityRelationalHelper } from '../../utils/relational-entity-helper';
@Index('IDX_species_requests_owner', ['ownerId', 'createdAt'])
@Check('CHK_species_requests_status', "status = 'pending'")
@Entity({
  name: 'species_requests',
})
export class SpeciesRequestEntity extends EntityRelationalHelper {
  @Column({ type: 'varchar', default: 'pending' })
  status: 'pending';
  @Column({ type: 'text' })
  note: string;
  @Column({ type: 'text' })
  speciesName: string;
  @Column({ type: 'integer' })
  @ForeignKey(() => UserEntity, 'id', { onDelete: 'CASCADE' })
  ownerId: number;
  @PrimaryGeneratedColumn('uuid')
  id: string;
  @CreateDateColumn()
  createdAt: Date;
  @UpdateDateColumn()
  updatedAt: Date;
}
