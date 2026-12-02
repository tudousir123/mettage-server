import { ApiProperty } from '@nestjs/swagger';

import type { PetGender, PetSpecies } from '../../pets/entities/pet.entity';
import type {
  PostMediaItem,
  PostVisibility,
} from '../../posts/entities/post.entity';
import type { PhotoSpot, RoutePoint } from '../../walks/route-privacy';

// GDPR Article 20 data-portability archive. Every section is scoped to the
// authenticated user only and intentionally excludes password hashes,
// session/refresh tokens and any other account's private data.
export class UserDataExportUserDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  email: string | null;

  @ApiProperty()
  provider: string | null;

  @ApiProperty()
  socialId: string | null;

  @ApiProperty()
  firstName: string | null;

  @ApiProperty()
  lastName: string | null;

  @ApiProperty()
  displayName: string | null;

  @ApiProperty()
  handle: string | null;

  @ApiProperty()
  region: string | null;

  @ApiProperty()
  locale: string | null;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

export class UserDataExportPetDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  nickname: string;

  @ApiProperty()
  species: PetSpecies;

  @ApiProperty()
  breed: string;

  @ApiProperty()
  gender: PetGender;

  @ApiProperty()
  birthday: Date | null;

  @ApiProperty()
  bio: string;

  @ApiProperty()
  avatarUrl: string | null;

  @ApiProperty()
  avatarColorHex: string;

  @ApiProperty()
  followerCount: number;

  @ApiProperty()
  followingCount: number;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

export class UserDataExportPostDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  authorPetId: string;

  @ApiProperty()
  content: string;

  @ApiProperty()
  mediaItems: PostMediaItem[];

  @ApiProperty()
  visibility: PostVisibility;

  @ApiProperty()
  locationTag: string;

  @ApiProperty()
  likeCount: number;

  @ApiProperty()
  commentCount: number;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

export class UserDataExportWalkDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  petIds: string[];

  @ApiProperty()
  postId: string | null;

  @ApiProperty()
  startedAt: Date;

  @ApiProperty()
  endedAt: Date;

  @ApiProperty()
  distanceMeters: number;

  @ApiProperty()
  durationSeconds: number;

  @ApiProperty()
  visibility: PostVisibility;

  @ApiProperty()
  trimHomePrivacy: boolean;

  @ApiProperty()
  routePoints: RoutePoint[];

  @ApiProperty()
  photoSpots: PhotoSpot[];

  @ApiProperty()
  caption: string;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

// Only outgoing blocks (accounts this user chose to block); who blocked this
// user stays private to the blocking account.
export class UserDataExportBlockDto {
  @ApiProperty()
  blockedUserId: number;

  @ApiProperty()
  createdAt: Date;
}

export class UserDataExportSpeciesRequestDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  speciesName: string;

  @ApiProperty()
  note: string;

  @ApiProperty()
  status: string;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

export class UserDataExportDto {
  @ApiProperty()
  exportedAt: string;

  @ApiProperty()
  user: UserDataExportUserDto;

  @ApiProperty({ type: [UserDataExportPetDto] })
  pets: UserDataExportPetDto[];

  @ApiProperty({ type: [UserDataExportPostDto] })
  posts: UserDataExportPostDto[];

  @ApiProperty({ type: [UserDataExportWalkDto] })
  walks: UserDataExportWalkDto[];

  @ApiProperty({ type: [UserDataExportBlockDto] })
  blocks: UserDataExportBlockDto[];

  @ApiProperty({ type: [UserDataExportSpeciesRequestDto] })
  speciesRequests: UserDataExportSpeciesRequestDto[];
}

export type UserDataExportData = Omit<UserDataExportDto, 'exportedAt'>;
