import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
} from 'typeorm';
import { PostEntity } from '../../posts/entities/post.entity';
import { UserEntity } from '../../users/infrastructure/persistence/relational/entities/user.entity';

@Entity({ name: 'post_media_upload' })
export class PostMediaUploadEntity {
  @PrimaryColumn({
    type: 'varchar',
    length: 96,
    primaryKeyConstraintName: 'PK_post_media_upload',
  })
  key: string;

  @Column({ type: 'integer' })
  ownerUserId: number;

  @ManyToOne(() => UserEntity, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'ownerUserId',
    foreignKeyConstraintName: 'FK_post_media_upload_owner',
  })
  owner?: UserEntity;

  @Index('IDX_post_media_upload_post')
  @Column({ type: 'uuid', nullable: true })
  postId: string | null;

  @ManyToOne(() => PostEntity, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'postId',
    foreignKeyConstraintName: 'FK_post_media_upload_post',
  })
  post?: PostEntity;
}
