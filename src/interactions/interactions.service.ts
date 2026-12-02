import { softDeleteComment } from './soft-delete-comment.helper';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import {
  applyKeysetCursor,
  buildCursorPage,
} from '../common/utils/cursor-pagination';
import { PetEntity } from '../pets/entities/pet.entity';
import { UserEntity } from '../users/infrastructure/persistence/relational/entities/user.entity';
import { PostEntity, PostVisibility } from '../posts/entities/post.entity';
import {
  HydratedPetSummary,
  toPetSummary,
} from '../posts/post-hydrator.helper';
import { SafetyService } from '../safety/safety.service';
import {
  CommentsQueryDto,
  CreateCommentDto,
  ToggleFollowDto,
  ToggleLikeDto,
} from './dto/interactions.dto';
import { CommentEntity } from './entities/comment.entity';
import { PetFollowEntity } from './entities/pet-follow.entity';
import { PostLikeEntity } from './entities/post-like.entity';

export interface HydratedComment {
  id: string;
  postId: string;
  authorUserId: number;
  authorPetId: string;
  authorPet: HydratedPetSummary | null;
  content: string;
  createdAt: Date;
}

@Injectable()
export class InteractionsService {
  constructor(
    @InjectRepository(CommentEntity)
    private readonly commentRepo: Repository<CommentEntity>,
    @InjectRepository(PostEntity)
    private readonly postRepo: Repository<PostEntity>,
    @InjectRepository(PetEntity)
    private readonly petRepo: Repository<PetEntity>,
    private readonly safetyService: SafetyService,
    private readonly dataSource: DataSource,
  ) {}

  async toggleLike(postId: string, userId: number, dto: ToggleLikeDto) {
    const pet = await this.verifyOwnedPet(dto.petId, userId);
    await this.verifyAccessiblePost(postId, userId);

    return this.dataSource.transaction(async (manager) => {
      await this.lockActivePets(manager, [pet.id], userId);
      const delRes = await manager.delete(PostLikeEntity, {
        postId,
        likerPetId: pet.id,
      });
      const liked = (delRes.affected ?? 0) === 0;
      const inserted = liked
        ? await manager.query<{ postId: string }[]>(
            'INSERT INTO "post_like" ("postId", "likerPetId") VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING "postId"',
            [postId, pet.id],
          )
        : [];

      if (!liked || inserted.length > 0) {
        await manager
          .createQueryBuilder()
          .update(PostEntity)
          .set({
            likeCount: () =>
              liked ? '"likeCount" + 1' : 'GREATEST("likeCount" - 1, 0)',
          })
          .where('id = :postId', { postId })
          .execute();
      }

      const refreshed = await manager.findOneOrFail(PostEntity, {
        where: { id: postId },
        select: ['id', 'likeCount'],
      });
      return { liked, likeCount: refreshed.likeCount };
    });
  }

  async listComments(
    postId: string,
    viewerUserId: number | null | undefined,
    query: CommentsQueryDto,
  ): Promise<{
    data: HydratedComment[];
    nextCursor: string | null;
    hasMore: boolean;
  }> {
    await this.verifyAccessiblePost(postId, viewerUserId);
    const blockedIds = await this.safetyService.getBlockedUserIds(viewerUserId);
    const limit = query.limit ?? 20;

    const qb = this.commentRepo
      .createQueryBuilder('comment')
      .where('comment.postId = :postId', { postId })
      .andWhere('comment.deletedAt IS NULL');

    if (blockedIds.length > 0) {
      qb.andWhere('comment.authorUserId NOT IN (:...blockedIds)', {
        blockedIds,
      });
    }

    applyKeysetCursor(qb, 'comment', query.cursor, 'ASC');

    const rows = await qb
      .orderBy('comment.createdAt', 'ASC')
      .addOrderBy('comment.id', 'ASC')
      .take(limit + 1)
      .getMany();

    const page = buildCursorPage(rows, limit);
    const petIds = Array.from(new Set(page.data.map((c) => c.authorPetId)));
    const pets = petIds.length
      ? await this.petRepo.find({ where: { id: In(petIds) } })
      : [];
    const petMap = new Map<string, HydratedPetSummary>();
    for (const pet of pets) {
      petMap.set(pet.id, toPetSummary(pet));
    }

    return {
      data: page.data.map((c) => ({
        id: c.id,
        postId: c.postId,
        authorUserId: c.authorUserId,
        authorPetId: c.authorPetId,
        authorPet: petMap.get(c.authorPetId) ?? null,
        content: c.content,
        createdAt: c.createdAt,
      })),
      nextCursor: page.nextCursor,
      hasMore: page.hasMore,
    };
  }

  async addComment(
    postId: string,
    userId: number,
    dto: CreateCommentDto,
  ): Promise<HydratedComment> {
    const pet = await this.verifyOwnedPet(dto.petId, userId);
    await this.verifyAccessiblePost(postId, userId);

    const saved = await this.dataSource.transaction(async (manager) => {
      await this.lockActivePets(manager, [pet.id], userId);
      const comment = manager.create(CommentEntity, {
        postId,
        authorUserId: userId,
        authorPetId: pet.id,
        content: dto.content.trim(),
      });
      const persisted = await manager.save(CommentEntity, comment);
      await manager
        .createQueryBuilder()
        .update(PostEntity)
        .set({ commentCount: () => '"commentCount" + 1' })
        .where('id = :postId', { postId })
        .execute();
      return persisted;
    });

    return {
      id: saved.id,
      postId: saved.postId,
      authorUserId: saved.authorUserId,
      authorPetId: saved.authorPetId,
      authorPet: toPetSummary(pet),
      content: saved.content,
      createdAt: saved.createdAt,
    };
  }

  async deleteComment(
    postId: string,
    commentId: string,
    userId: number,
  ): Promise<void> {
    const [post, comment] = await Promise.all([
      this.postRepo.findOne({ where: { id: postId } }),
      this.commentRepo.findOne({ where: { id: commentId, postId } }),
    ]);

    if (!post || !comment) {
      throw new NotFoundException('Comment not found');
    }

    if (comment.authorUserId !== userId && post.authorUserId !== userId) {
      throw new ForbiddenException('You cannot delete this comment');
    }

    await this.dataSource.transaction(async (manager) => {
      await softDeleteComment(manager, postId, commentId);
    });
  }

  async toggleFollow(
    targetPetId: string,
    userId: number,
    dto: ToggleFollowDto,
  ) {
    if (dto.followerPetId === targetPetId) {
      throw new BadRequestException('A pet cannot follow itself');
    }

    const [followerPet, targetPet] = await Promise.all([
      this.verifyOwnedPet(dto.followerPetId, userId),
      this.petRepo.findOne({ where: { id: targetPetId } }),
    ]);

    if (!targetPet) {
      throw new NotFoundException('Target pet not found');
    }

    return this.dataSource.transaction(async (manager) => {
      await this.lockActivePets(manager, [followerPet.id, targetPetId], userId);
      const followerPetId = followerPet.id;
      const delRes = await manager.delete(PetFollowEntity, {
        followerPetId,
        targetPetId,
      });
      const following = (delRes.affected ?? 0) === 0;
      const inserted = following
        ? await manager.query<{ followerPetId: string }[]>(
            'INSERT INTO "pet_follow" ("followerPetId", "targetPetId") VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING "followerPetId"',
            [followerPetId, targetPetId],
          )
        : [];

      if (!following || inserted.length > 0) {
        // Lock pet rows in the same order for reciprocal follows.
        for (const id of [followerPetId, targetPetId].sort()) {
          const column =
            id === targetPetId ? 'followerCount' : 'followingCount';
          await manager
            .createQueryBuilder()
            .update(PetEntity)
            .set({
              [column]: () =>
                following ? `"${column}" + 1` : `GREATEST("${column}" - 1, 0)`,
            })
            .where('id = :id', { id })
            .execute();
        }
      }

      const [updatedTarget, updatedFollower] = await Promise.all([
        manager.findOneOrFail(PetEntity, {
          where: { id: targetPetId },
          select: ['id', 'followerCount'],
        }),
        manager.findOneOrFail(PetEntity, {
          where: { id: followerPet.id },
          select: ['id', 'followingCount'],
        }),
      ]);

      return {
        following,
        followerCount: updatedTarget.followerCount,
        followingCount: updatedFollower.followingCount,
      };
    });
  }

  private async lockActivePets(
    manager: EntityManager,
    petIds: string[],
    ownerId: number,
  ) {
    const owner = await manager
      .getRepository(UserEntity)
      .createQueryBuilder('owner')
      .where('owner.id = :ownerId', { ownerId })
      .setLock('pessimistic_read')
      .getOne();
    if (!owner) throw new UnauthorizedException('Account is no longer active');
    // The profile deletion transaction acquires these locks before removing
    // relations. Recheck after waiting so an in-flight request cannot restore
    // a like, follow, or comment for a now-deleted pet.
    const pets = await manager
      .getRepository(PetEntity)
      .createQueryBuilder('pet')
      .where('pet.id IN (:...petIds)', { petIds })
      .orderBy('pet.id', 'ASC')
      .setLock('pessimistic_write')
      .getMany();
    if (pets.length !== new Set(petIds).size) {
      throw new NotFoundException('Pet not found');
    }
  }

  private async verifyOwnedPet(
    petId: string,
    ownerId: number,
  ): Promise<PetEntity> {
    const pet = await this.petRepo.findOne({ where: { id: petId } });
    if (!pet) {
      throw new NotFoundException('Pet not found');
    }
    if (pet.ownerId !== ownerId) {
      throw new ForbiddenException('You can only act as your own pet');
    }
    return pet;
  }

  private async verifyAccessiblePost(
    postId: string,
    viewerUserId?: number | null,
  ): Promise<PostEntity> {
    const post = await this.postRepo.findOne({ where: { id: postId } });
    if (!post) {
      throw new NotFoundException('Post not found');
    }

    const blockedIds = await this.safetyService.getBlockedUserIds(viewerUserId);
    if (blockedIds.includes(post.authorUserId)) {
      throw new NotFoundException('Post not found');
    }

    if (
      post.visibility === PostVisibility.PRIVATE &&
      viewerUserId !== post.authorUserId
    ) {
      throw new ForbiddenException('This post is private');
    }

    return post;
  }
}
