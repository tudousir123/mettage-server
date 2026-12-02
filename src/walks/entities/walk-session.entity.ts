import { UserEntity } from '../../users/infrastructure/persistence/relational/entities/user.entity';
import type { RoutePoint, PhotoSpot } from '../route-privacy';
import { PostEntity, PostVisibility } from '../../posts/entities/post.entity';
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
@Index('IDX_walk_sessions_owner', ['ownerId', 'createdAt'])
@Index('IDX_walk_sessions_post', ['postId'], { unique: true })
@Check('CHK_walk_sessions_visibility', "visibility IN ('public', 'private')")
@Check(
  'CHK_walk_sessions_metrics',
  '"distanceMeters" BETWEEN 0 AND 200000 AND "durationSeconds" BETWEEN 0 AND 604800 AND "endedAt" >= "startedAt"',
)
@Check(
  'CHK_walk_sessions_pets',
  'jsonb_typeof("petIds") = \'array\' AND jsonb_array_length("petIds") BETWEEN 1 AND 10',
)
@Entity({
  name: 'walk_sessions',
})
export class WalkSessionEntity extends EntityRelationalHelper {
  @Column({ type: 'uuid', nullable: true })
  @ForeignKey(() => PostEntity, 'id', { onDelete: 'CASCADE' })
  postId: string | null;
  @Column({ type: 'text' })
  caption: string;
  @Column({ type: 'jsonb' })
  publicPhotoSpots: PhotoSpot[];
  @Column({ type: 'jsonb' })
  photoSpots: PhotoSpot[];
  @Column({ type: 'jsonb' })
  publicRoutePoints: RoutePoint[];
  @Column({ type: 'jsonb' })
  routePoints: RoutePoint[];
  @Column({ type: 'boolean' })
  trimHomePrivacy: boolean;
  @Column({ type: 'varchar' })
  visibility: PostVisibility;
  @Column({ type: 'integer' })
  durationSeconds: number;
  @Column({ type: 'double precision' })
  distanceMeters: number;
  @Column({ type: 'timestamptz' })
  endedAt: Date;
  @Column({ type: 'timestamptz' })
  startedAt: Date;
  @Column({ type: 'jsonb' })
  petIds: string[];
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
