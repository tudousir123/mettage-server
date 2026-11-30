import {
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
} from 'typeorm';
import { PetEntity } from '../../pets/entities/pet.entity';

@Entity({ name: 'pet_follow' })
export class PetFollowEntity {
  @PrimaryColumn({ type: 'uuid' })
  followerPetId: string;

  @Index()
  @PrimaryColumn({ type: 'uuid' })
  targetPetId: string;

  @ManyToOne(() => PetEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'followerPetId' })
  followerPet?: PetEntity;

  @ManyToOne(() => PetEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'targetPetId' })
  targetPet?: PetEntity;

  @CreateDateColumn()
  createdAt: Date;
}
