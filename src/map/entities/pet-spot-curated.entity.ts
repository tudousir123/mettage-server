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
@Index('IDX_pet_spots_curated_latitude', ['latitude'])
@Index('IDX_pet_spots_curated_longitude', ['longitude'])
@Index('IDX_pet_spots_curated_category', ['category'])
@Check(
  'CHK_pet_spots_curated_coordinates',
  '"latitude" BETWEEN -90 AND 90 AND "longitude" BETWEEN -180 AND 180',
)
@Check(
  'CHK_pet_spots_curated_category',
  "category IN ('park', 'cafe', 'hospital', 'shop', 'hotel')",
)
@Index('IDX_pet_spots_curated_owner', ['ownerId', 'createdAt'])
@Check('CHK_pet_spots_curated_status', "status IN ('pending', 'approved')")
@Entity({
  name: 'pet_spots_curated',
})
export class PetSpotCuratedEntity extends EntityRelationalHelper {
  @Column({ type: 'varchar', default: 'pending' })
  status: 'pending' | 'approved';
  @Column({ type: 'integer', nullable: true })
  @ForeignKey(() => UserEntity, 'id', { onDelete: 'CASCADE' })
  ownerId: number | null;
  @Column({ type: 'text' })
  attribution: string;
  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  tags: string[];
  @Column({ type: 'text' })
  petFriendlyNotes: string;
  @Column({ type: 'text' })
  city: string;
  @Column({ type: 'text' })
  address: string;
  @Column({ type: 'double precision' })
  longitude: number;
  @Column({ type: 'double precision' })
  latitude: number;
  @Column({ type: 'text' })
  category: string;
  @Column({ type: 'text' })
  name: string;
  @PrimaryGeneratedColumn('uuid')
  id: string;
  @CreateDateColumn()
  createdAt: Date;
  @UpdateDateColumn()
  updatedAt: Date;
}
