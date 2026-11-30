import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { UserEntity } from '../../users/infrastructure/persistence/relational/entities/user.entity';

export enum ReportTargetType {
  POST = 'post',
  COMMENT = 'comment',
  PET = 'pet',
  USER = 'user',
}

export enum ReportStatus {
  PENDING = 'pending',
  REVIEWED = 'reviewed',
  RESOLVED = 'resolved',
}

@Entity({ name: 'safety_report' })
export class SafetyReportEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ type: 'integer' })
  reporterUserId: number;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'reporterUserId' })
  reporterUser?: UserEntity;

  @Column({ type: 'varchar', length: 24 })
  targetType: ReportTargetType;

  @Column({ type: 'varchar', length: 120 })
  targetId: string;

  @Column({ type: 'varchar', length: 100 })
  reason: string;

  @Column({ type: 'text', default: '' })
  details: string;

  @Column({ type: 'varchar', length: 24, default: ReportStatus.PENDING })
  status: ReportStatus;

  @Column({ type: 'integer', nullable: true })
  reviewedByUserId: number | null;

  @Column({ type: 'timestamptz', nullable: true })
  reviewedAt: Date | null;

  @Column({ type: 'text', nullable: true })
  resolutionNote: string | null;

  @CreateDateColumn()
  createdAt: Date;
}
