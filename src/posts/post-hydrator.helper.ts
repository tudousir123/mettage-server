import { In, Repository } from 'typeorm';
import { WalkSessionEntity } from '../walks/entities/walk-session.entity';
import { isManagedPostMediaKey } from '../media/post-media-key';
import { PostLikeEntity } from '../interactions/entities/post-like.entity';
import { PetEntity } from '../pets/entities/pet.entity';
import { PostPetLinkEntity } from './entities/post-pet-link.entity';
import {
  PostEntity,
  PostMediaItem,
  PostMediaKind,
  PostVisibility,
} from './entities/post.entity';

export interface HydratedPetSummary {
  id: string;
  ownerId: number;
  nickname: string;
  species: string;
  breed: string;
  gender: string;
  avatarUrl: string | null;
  avatarColorHex: string;
  todayMood: string | null;
}

export interface HydratedPost {
  id: string;
  walkId?: string;
  authorUserId: number;
  authorPetId: string;
  authorPet: HydratedPetSummary | null;
  linkedPetIds: string[];
  content: string;
  mediaItems: PostMediaItem[];
  visibility: PostVisibility;
  locationTag: string;
  likeCount: number;
  commentCount: number;
  isLiked: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export function toPetSummary(pet: PetEntity): HydratedPetSummary {
  return {
    id: pet.id,
    ownerId: pet.ownerId,
    nickname: pet.nickname,
    species: pet.species,
    breed: pet.breed,
    gender: pet.gender,
    avatarUrl: pet.avatarUrl ?? null,
    avatarColorHex: pet.avatarColorHex,
    todayMood: pet.todayMood ?? null,
  };
}

export async function hydratePosts(options: {
  posts: PostEntity[];
  petRepo: Repository<PetEntity>;
  linkRepo: Repository<PostPetLinkEntity>;
  likeRepo: Repository<PostLikeEntity>;
  viewerPetId?: string | null;
}): Promise<HydratedPost[]> {
  const { posts, petRepo, linkRepo, likeRepo, viewerPetId } = options;
  if (posts.length === 0) {
    return [];
  }

  const postIds = posts.map((p) => p.id);
  const authorPetIds = Array.from(new Set(posts.map((p) => p.authorPetId)));

  const [pets, links, likes, walks] = await Promise.all([
    petRepo.find({ where: { id: In(authorPetIds) } }),
    linkRepo.find({ where: { postId: In(postIds) } }),
    viewerPetId
      ? likeRepo.find({
          where: { postId: In(postIds), likerPetId: viewerPetId },
        })
      : Promise.resolve([]),
    petRepo.manager.getRepository(WalkSessionEntity).find({
      where: { postId: In(postIds) },
      select: { id: true, postId: true },
    }),
  ]);

  const petMap = new Map<string, HydratedPetSummary>();
  for (const pet of pets) {
    petMap.set(pet.id, toPetSummary(pet));
  }

  const linkMap = new Map<string, string[]>();
  for (const link of links) {
    const arr = linkMap.get(link.postId) ?? [];
    arr.push(link.petId);
    linkMap.set(link.postId, arr);
  }

  const walkMap = new Map(walks.map((walk) => [walk.postId, walk.id]));
  const likedPostSet = new Set(likes.map((l) => l.postId));

  return posts.map((post) => ({
    id: post.id,
    ...(walkMap.has(post.id) ? { walkId: walkMap.get(post.id) } : {}),
    authorUserId: post.authorUserId,
    authorPetId: post.authorPetId,
    authorPet: petMap.get(post.authorPetId) ?? null,
    linkedPetIds: linkMap.get(post.id) ?? [],
    content: post.content,
    mediaItems:
      post.visibility === PostVisibility.PRIVATE
        ? (post.mediaItems ?? []).filter(
            (item) =>
              item.kind === PostMediaKind.PRESET ||
              (item.kind === PostMediaKind.REMOTE_URL &&
                isManagedPostMediaKey(item.key)),
          )
        : (post.mediaItems ?? []),
    visibility: post.visibility,
    locationTag: post.locationTag,
    likeCount: post.likeCount,
    commentCount: post.commentCount,
    isLiked: likedPostSet.has(post.id),
    createdAt: post.createdAt,
    updatedAt: post.updatedAt,
  }));
}
