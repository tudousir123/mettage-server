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
import { UserEntity } from '../../users/infrastructure/persistence/relational/entities/user.entity';

export enum PetSpecies {
  CAT = 'cat',
  DOG = 'dog',
}

export enum PetGender {
  UNSPECIFIED = 'unspecified',
  MALE = 'male',
  FEMALE = 'female',
}

export enum PetSocialStatus {
  FRIENDLY_ALL = 'friendly_all',
  FRIENDLY_PEOPLE = 'friendly_people',
  FRIENDLY_PETS = 'friendly_pets',
  CAUTIOUS = 'cautious',
}

@Entity({ name: 'pet' })
export class PetEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ type: 'integer' })
  ownerId: number;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'ownerId' })
  owner?: UserEntity;

  @Column({ type: 'varchar', length: 60 })
  nickname: string;

  @Column({ type: 'varchar', length: 16, default: PetSpecies.CAT })
  species: PetSpecies;

  @Column({ type: 'varchar', length: 80, default: '' })
  breed: string;

  @Column({ type: 'varchar', length: 16, default: PetGender.UNSPECIFIED })
  gender: PetGender;

  @Column({ type: 'timestamptz', nullable: true })
  birthday: Date | null;

  @Column({ type: 'text', default: '' })
  bio: string;

  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  tags: string[];

  @Column({ type: 'varchar', length: 80, nullable: true })
  personality: string | null;

  @Column({ type: 'varchar', length: 32, nullable: true })
  socialStatus: PetSocialStatus | null;

  @Column({ type: 'varchar', length: 60, nullable: true })
  todayMood: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  todayMoodUpdatedAt: Date | null;

  @Column({ type: 'varchar', length: 512, nullable: true })
  avatarUrl: string | null;

  @Column({ type: 'varchar', length: 16, default: '#E97D3F' })
  avatarColorHex: string;

  @Column({ type: 'integer', default: 0 })
  followerCount: number;

  @Column({ type: 'integer', default: 0 })
  followingCount: number;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  @DeleteDateColumn()
  deletedAt: Date | null;
}
