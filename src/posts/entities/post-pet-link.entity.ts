import {
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
} from 'typeorm';
import { PetEntity } from '../../pets/entities/pet.entity';
import { PostEntity } from './post.entity';

@Entity({ name: 'post_pet_link' })
@Index('IDX_post_pet_link_pet_created_at', ['petId', 'createdAt'])
export class PostPetLinkEntity {
  @PrimaryColumn({ type: 'uuid' })
  postId: string;

  @PrimaryColumn({ type: 'uuid' })
  petId: string;

  @ManyToOne(() => PostEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'postId' })
  post?: PostEntity;

  @ManyToOne(() => PetEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'petId' })
  pet?: PetEntity;

  @CreateDateColumn({ type: 'timestamp', precision: 3 })
  createdAt: Date;
}
