import {
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
  Column,
  Index,
  Check,
} from 'typeorm';
import { EntityRelationalHelper } from '../../utils/relational-entity-helper';
@Index('IDX_pet_spots_osm_latitude', ['latitude'])
@Index('IDX_pet_spots_osm_longitude', ['longitude'])
@Index('IDX_pet_spots_osm_category', ['category'])
@Check(
  'CHK_pet_spots_osm_coordinates',
  '"latitude" BETWEEN -90 AND 90 AND "longitude" BETWEEN -180 AND 180',
)
@Check(
  'CHK_pet_spots_osm_category',
  "category IN ('park', 'cafe', 'hospital', 'shop', 'hotel')",
)
@Entity({
  name: 'pet_spots_osm',
})
export class PetSpotOsmEntity extends EntityRelationalHelper {
  @Column({ type: 'text', unique: true })
  externalId: string;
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
