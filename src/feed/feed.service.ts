import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, Repository, SelectQueryBuilder } from 'typeorm';
import {
  buildCursorPage,
  decodeCursor,
} from '../common/utils/cursor-pagination';
import { PetFollowEntity } from '../interactions/entities/pet-follow.entity';
import { PostLikeEntity } from '../interactions/entities/post-like.entity';
import { PetEntity } from '../pets/entities/pet.entity';
import { PostPetLinkEntity } from '../posts/entities/post-pet-link.entity';
import { PostEntity, PostVisibility } from '../posts/entities/post.entity';
import { hydratePosts } from '../posts/post-hydrator.helper';
import { SafetyService } from '../safety/safety.service';
import {
  DiscoverQueryDto,
  DiscoverSpeciesFilter,
  FollowingFeedQueryDto,
  RecommendedFeedQueryDto,
} from './dto/feed.dto';

@Injectable()
export class FeedService {
  constructor(
    @InjectRepository(PostEntity)
    private readonly postRepo: Repository<PostEntity>,
    @InjectRepository(PostPetLinkEntity)
    private readonly linkRepo: Repository<PostPetLinkEntity>,
    @InjectRepository(PetEntity)
    private readonly petRepo: Repository<PetEntity>,
    @InjectRepository(PostLikeEntity)
    private readonly likeRepo: Repository<PostLikeEntity>,
    private readonly safetyService: SafetyService,
  ) {}

  async getRecommended(
    viewerUserId: number | null | undefined,
    query: RecommendedFeedQueryDto,
  ) {
    const blockedIds = await this.safetyService.getBlockedUserIds(viewerUserId);
    const limit = query.limit ?? 20;

    const qb = this.postRepo
      .createQueryBuilder('post')
      .where('post.visibility = :visibility', {
        visibility: PostVisibility.PUBLIC,
      })
      .andWhere('post.deletedAt IS NULL');

    if (blockedIds.length > 0) {
      qb.andWhere('post.authorUserId NOT IN (:...blockedIds)', { blockedIds });
    }

    this.applyPostCursor(qb, query.cursor);

    const rows = await qb
      .orderBy('post.createdAt', 'DESC')
      .addOrderBy('post.id', 'DESC')
      .take(limit + 1)
      .getMany();

    const page = buildCursorPage(rows, limit);
    const hydrated = await hydratePosts({
      posts: page.data,
      petRepo: this.petRepo,
      linkRepo: this.linkRepo,
      likeRepo: this.likeRepo,
      viewerPetId: query.viewerPetId,
    });

    return {
      data: hydrated,
      nextCursor: page.nextCursor,
      hasMore: page.hasMore,
    };
  }

  async getFollowing(userId: number, query: FollowingFeedQueryDto) {
    const pet = await this.petRepo.findOne({ where: { id: query.petId } });
    if (!pet) {
      throw new NotFoundException('Pet not found');
    }
    if (pet.ownerId !== userId) {
      throw new ForbiddenException('You do not own this pet');
    }

    const blockedIds = await this.safetyService.getBlockedUserIds(userId);
    const limit = query.limit ?? 20;

    const qb = this.postRepo
      .createQueryBuilder('post')
      .innerJoin(
        PetFollowEntity,
        'follow',
        'follow.targetPetId = post.authorPetId AND follow.followerPetId = :followerPetId',
        { followerPetId: query.petId },
      )
      .where('post.visibility = :visibility', {
        visibility: PostVisibility.PUBLIC,
      })
      .andWhere('post.deletedAt IS NULL');

    if (blockedIds.length > 0) {
      qb.andWhere('post.authorUserId NOT IN (:...blockedIds)', { blockedIds });
    }

    this.applyPostCursor(qb, query.cursor);

    const rows = await qb
      .orderBy('post.createdAt', 'DESC')
      .addOrderBy('post.id', 'DESC')
      .take(limit + 1)
      .getMany();

    const page = buildCursorPage(rows, limit);
    const hydrated = await hydratePosts({
      posts: page.data,
      petRepo: this.petRepo,
      linkRepo: this.linkRepo,
      likeRepo: this.likeRepo,
      viewerPetId: query.petId,
    });

    return {
      data: hydrated,
      nextCursor: page.nextCursor,
      hasMore: page.hasMore,
    };
  }

  async discover(
    viewerUserId: number | null | undefined,
    query: DiscoverQueryDto,
  ) {
    const blockedIds = await this.safetyService.getBlockedUserIds(viewerUserId);
    const limit = query.limit ?? 20;
    const search = query.q?.trim();
    const species =
      query.species && query.species !== DiscoverSpeciesFilter.ALL
        ? query.species
        : null;

    // 1. Matching pets
    const petQb = this.petRepo
      .createQueryBuilder('pet')
      .where('pet.deletedAt IS NULL');

    if (blockedIds.length > 0) {
      petQb.andWhere('pet.ownerId NOT IN (:...blockedIds)', { blockedIds });
    }
    if (species) {
      petQb.andWhere('pet.species = :species', { species });
    }
    if (search) {
      petQb.andWhere(
        new Brackets((sub) => {
          sub
            .where('pet.nickname ILIKE :q', { q: `%${search}%` })
            .orWhere('pet.breed ILIKE :q', { q: `%${search}%` })
            .orWhere('pet.bio ILIKE :q', { q: `%${search}%` });
        }),
      );
    }

    // 2. Matching public posts
    const postQb = this.postRepo
      .createQueryBuilder('post')
      .innerJoin(PetEntity, 'authorPet', 'authorPet.id = post.authorPetId')
      .where('post.visibility = :visibility', {
        visibility: PostVisibility.PUBLIC,
      })
      .andWhere('post.deletedAt IS NULL')
      .andWhere('authorPet.deletedAt IS NULL');

    if (blockedIds.length > 0) {
      postQb.andWhere('post.authorUserId NOT IN (:...blockedIds)', {
        blockedIds,
      });
    }
    if (species) {
      postQb.andWhere('authorPet.species = :species', { species });
    }
    if (search) {
      postQb.andWhere(
        new Brackets((sub) => {
          sub
            .where('post.content ILIKE :q', { q: `%${search}%` })
            .orWhere('post.locationTag ILIKE :q', { q: `%${search}%` })
            .orWhere('authorPet.nickname ILIKE :q', { q: `%${search}%` })
            .orWhere('authorPet.breed ILIKE :q', { q: `%${search}%` });
        }),
      );
    }

    this.applyPostCursor(postQb, query.cursor);

    const [pets, postRows] = await Promise.all([
      petQb
        .orderBy('pet.followerCount', 'DESC')
        .addOrderBy('pet.createdAt', 'DESC')
        .take(12)
        .getMany(),
      postQb
        .orderBy('post.createdAt', 'DESC')
        .addOrderBy('post.id', 'DESC')
        .take(limit + 1)
        .getMany(),
    ]);

    const page = buildCursorPage(postRows, limit);
    const hydratedPosts = await hydratePosts({
      posts: page.data,
      petRepo: this.petRepo,
      linkRepo: this.linkRepo,
      likeRepo: this.likeRepo,
      viewerPetId: query.viewerPetId,
    });

    return {
      pets,
      posts: {
        data: hydratedPosts,
        nextCursor: page.nextCursor,
        hasMore: page.hasMore,
      },
    };
  }

  private applyPostCursor(
    qb: SelectQueryBuilder<PostEntity>,
    cursor?: string,
  ): void {
    if (!cursor) return;
    const decoded = decodeCursor(cursor);
    qb.andWhere(
      new Brackets((sub) => {
        sub
          .where('post.createdAt < :cursorDate', {
            cursorDate: decoded.createdAt,
          })
          .orWhere('post.createdAt = :cursorDate AND post.id < :cursorId', {
            cursorDate: decoded.createdAt,
            cursorId: decoded.id,
          });
      }),
    );
  }
}
