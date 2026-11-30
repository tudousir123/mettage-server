import {
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
} from 'typeorm';
import { UserEntity } from '../../users/infrastructure/persistence/relational/entities/user.entity';

@Entity({ name: 'user_block' })
export class UserBlockEntity {
  @PrimaryColumn({ type: 'integer' })
  blockerUserId: number;

  @PrimaryColumn({ type: 'integer' })
  blockedUserId: number;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'blockerUserId' })
  blockerUser?: UserEntity;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'blockedUserId' })
  blockedUser?: UserEntity;

  @CreateDateColumn()
  createdAt: Date;
}
