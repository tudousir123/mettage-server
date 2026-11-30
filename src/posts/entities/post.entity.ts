import {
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

export enum PostVisibility {
  PUBLIC = 'public',
  PRIVATE = 'private',
}

export enum PostMediaKind {
  REMOTE_URL = 'remoteURL',
  PRESET = 'preset',
  LOCAL_FILE = 'localFile',
}

export interface PostMediaItem {
  id: string;
  kind: PostMediaKind;
  value: string;
  key?: string;
  width?: number;
  height?: number;
}

@Entity({ name: 'post' })
@Index('IDX_post_visibility_created_at', ['visibility', 'createdAt'])
@Index('IDX_post_author_pet_created_at', ['authorPetId', 'createdAt'])
export class PostEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ type: 'integer' })
  authorUserId: number;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'authorUserId' })
  authorUser?: UserEntity;

  @Column({ type: 'uuid' })
  authorPetId: string;

  @ManyToOne(() => PetEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'authorPetId' })
  authorPet?: PetEntity;

  @Column({ type: 'text', default: '' })
  content: string;

  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  mediaItems: PostMediaItem[];

  @Column({ type: 'varchar', length: 16, default: PostVisibility.PUBLIC })
  visibility: PostVisibility;

  @Column({ type: 'varchar', length: 120, default: '' })
  locationTag: string;

  @Column({ type: 'integer', default: 0 })
  likeCount: number;

  @Column({ type: 'integer', default: 0 })
  commentCount: number;

  @CreateDateColumn({ type: 'timestamp', precision: 3 })
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  @DeleteDateColumn()
  deletedAt: Date | null;
}
