import {
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
} from 'typeorm';
import { PetEntity } from '../../pets/entities/pet.entity';
import { PostEntity } from '../../posts/entities/post.entity';

@Entity({ name: 'post_like' })
export class PostLikeEntity {
  @PrimaryColumn({ type: 'uuid' })
  postId: string;

  @PrimaryColumn({ type: 'uuid' })
  likerPetId: string;

  @ManyToOne(() => PostEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'postId' })
  post?: PostEntity;

  @ManyToOne(() => PetEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'likerPetId' })
  likerPet?: PetEntity;

  @CreateDateColumn()
  createdAt: Date;
}
