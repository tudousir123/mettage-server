import {
  Check,
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { PetEntity } from '../../pets/entities/pet.entity';
import { UserEntity } from '../../users/infrastructure/persistence/relational/entities/user.entity';
import { EntityRelationalHelper } from '../../utils/relational-entity-helper';

@Index('IDX_pet_spot_reviews_spot', ['spotId'])
@Index('IDX_pet_spot_reviews_spot_created', ['spotId', 'createdAt'])
@Check('CHK_pet_spot_reviews_rating', '"rating" BETWEEN 1 AND 5')
@Check(
  'CHK_pet_spot_reviews_content_length',
  'char_length("content") BETWEEN 1 AND 500',
)
@Entity({
  name: 'pet_spot_reviews',
})
export class PetSpotReviewEntity extends EntityRelationalHelper {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  spotId: string;

  @Column({ type: 'integer' })
  authorUserId: number;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'authorUserId' })
  authorUser?: UserEntity;

  @Column({ type: 'uuid', nullable: true })
  authorPetId: string | null;

  @ManyToOne(() => PetEntity, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'authorPetId' })
  authorPet?: PetEntity | null;

  @Column({ type: 'smallint' })
  rating: number;

  @Column({ type: 'text' })
  content: string;

  @CreateDateColumn({ type: 'timestamp', precision: 3 })
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  @DeleteDateColumn()
  deletedAt: Date | null;
}
