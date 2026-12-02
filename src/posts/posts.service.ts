import { MediaService } from '../media/media.service';
import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { PostLikeEntity } from '../interactions/entities/post-like.entity';
import { PetEntity } from '../pets/entities/pet.entity';
import { SafetyService } from '../safety/safety.service';
import { UserEntity } from '../users/infrastructure/persistence/relational/entities/user.entity';
import { WalkSessionEntity } from '../walks/entities/walk-session.entity';
import { CreatePostDto, UpdatePostDto } from './dto/post.dto';
import { PostPetLinkEntity } from './entities/post-pet-link.entity';
import {
  PostEntity,
  PostMediaItem,
  PostMediaKind,
  PostVisibility,
} from './entities/post.entity';
import { HydratedPost, hydratePosts } from './post-hydrator.helper';

@Injectable()
export class PostsService {
  constructor(
    private readonly mediaService: MediaService,
    @InjectRepository(PostEntity)
    private readonly postRepo: Repository<PostEntity>,
    @InjectRepository(PostPetLinkEntity)
    private readonly linkRepo: Repository<PostPetLinkEntity>,
    @InjectRepository(PetEntity)
    private readonly petRepo: Repository<PetEntity>,
    @InjectRepository(PostLikeEntity)
    private readonly likeRepo: Repository<PostLikeEntity>,
    private readonly safetyService: SafetyService,
    private readonly dataSource: DataSource,
  ) {}

  async create(
    authorUserId: number,
    dto: CreatePostDto,
  ): Promise<HydratedPost> {
    const savedPost = await this.dataSource.transaction((manager) =>
      this.createInTransaction(manager, authorUserId, dto),
    );

    const [hydrated] = await hydratePosts({
      posts: [savedPost],
      petRepo: this.petRepo,
      linkRepo: this.linkRepo,
      likeRepo: this.likeRepo,
      viewerPetId: dto.authorPetId,
    });
    return hydrated;
  }

  /** Reuse the same transaction for a walk and its timeline post. */
  async createInTransaction(
    manager: EntityManager,
    authorUserId: number,
    dto: CreatePostDto,
  ): Promise<PostEntity> {
    await this.lockActiveOwner(manager, authorUserId);
    const normalizedLinked = Array.from(
      new Set(dto.linkedPetIds?.length ? dto.linkedPetIds : [dto.authorPetId]),
    );
    await this.verifyOwnedPets(
      Array.from(new Set([dto.authorPetId, ...normalizedLinked])),
      authorUserId,
      manager,
    );
    const post = manager.create(PostEntity, {
      authorUserId,
      authorPetId: dto.authorPetId,
      content: dto.content?.trim() ?? '',
      mediaItems: [],
      visibility: dto.visibility ?? PostVisibility.PUBLIC,
      locationTag: dto.locationTag?.trim() ?? '',
    });
    const persisted = await manager.save(PostEntity, post);
    if (dto.mediaItems?.length) {
      persisted.mediaItems = await this.mediaService.bindPostMedia(
        manager,
        persisted,
        dto.mediaItems,
      );
      await manager.update(PostEntity, persisted.id, {
        mediaItems: persisted.mediaItems,
      });
    }

    const links = normalizedLinked.map((petId) =>
      manager.create(PostPetLinkEntity, {
        postId: persisted.id,
        petId,
      }),
    );
    await manager.save(PostPetLinkEntity, links);
    return persisted;
  }

  async findDetail(
    postId: string,
    viewerUserId?: number | null,
    viewerPetId?: string | null,
  ): Promise<HydratedPost> {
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

    const [hydrated] = await hydratePosts({
      posts: [post],
      petRepo: this.petRepo,
      linkRepo: this.linkRepo,
      likeRepo: this.likeRepo,
      viewerPetId,
    });
    return hydrated;
  }

  async update(
    postId: string,
    authorUserId: number,
    dto: UpdatePostDto,
  ): Promise<HydratedPost> {
    let normalizedLinked: string[] | undefined;
    if (dto.linkedPetIds !== undefined) {
      normalizedLinked = Array.from(new Set(dto.linkedPetIds));
    }

    const updatedPost = await this.dataSource.transaction(async (manager) => {
      // Serialize against account closure before locking pets, posts or uploads.
      await this.lockActiveOwner(manager, authorUserId);
      if (normalizedLinked?.length) {
        await this.verifyOwnedPets(normalizedLinked, authorUserId, manager);
      }
      const post = await manager.findOne(PostEntity, {
        where: { id: postId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!post) {
        throw new NotFoundException('Post not found');
      }
      if (post.authorUserId !== authorUserId) {
        throw new ForbiddenException('You can only modify your own posts');
      }

      const visibilityChanged =
        dto.visibility !== undefined && dto.visibility !== post.visibility;
      if (dto.content !== undefined) {
        post.content = dto.content.trim();
      }
      if (dto.visibility !== undefined) {
        post.visibility = dto.visibility;
      }
      if (dto.locationTag !== undefined) {
        post.locationTag = dto.locationTag.trim();
      }
      let mediaItems = dto.mediaItems ?? post.mediaItems;
      if (post.visibility === PostVisibility.PUBLIC) {
        const walk = await manager.findOneBy(WalkSessionEntity, { postId });
        if (walk) {
          // This allowlist is computed from the full trace even for private walks.
          // Reapply it to explicit media edits as well as visibility changes.
          const allowedPhotos = new Map(
            walk.publicPhotoSpots
              .filter((photo) => photo.objectKey)
              .map((photo) => [photo.objectKey, photo]),
          );
          mediaItems = mediaItems.flatMap((item): PostMediaItem[] => {
            if (item.kind !== PostMediaKind.REMOTE_URL) return [];
            const photo = item.key
              ? allowedPhotos.get(item.key)
              : walk.publicPhotoSpots.find(
                  (candidate) => candidate.mediaUrl === item.value,
                );
            if (!photo?.objectKey) return [];
            return [{ ...item, key: photo.objectKey, value: photo.mediaUrl }];
          });
        }
      }
      if (
        dto.mediaItems !== undefined ||
        visibilityChanged ||
        mediaItems !== post.mediaItems
      ) {
        post.mediaItems = await this.mediaService.bindPostMedia(
          manager,
          post,
          mediaItems,
        );
      }
      const persisted = await manager.save(PostEntity, post);

      if (normalizedLinked !== undefined) {
        await manager.delete(PostPetLinkEntity, { postId });
        if (normalizedLinked.length > 0) {
          const links = normalizedLinked.map((petId) =>
            manager.create(PostPetLinkEntity, { postId, petId }),
          );
          await manager.save(PostPetLinkEntity, links);
        }
      }
      return persisted;
    });

    const [hydrated] = await hydratePosts({
      posts: [updatedPost],
      petRepo: this.petRepo,
      linkRepo: this.linkRepo,
      likeRepo: this.likeRepo,
      viewerPetId: updatedPost.authorPetId,
    });
    return hydrated;
  }

  async unlinkPet(
    postId: string,
    petId: string,
    authorUserId: number,
  ): Promise<void> {
    await this.findOwnedPost(postId, authorUserId);
    await this.linkRepo.delete({ postId, petId });
  }

  async remove(postId: string, authorUserId: number): Promise<void> {
    await this.findOwnedPost(postId, authorUserId);
    await this.postRepo.softDelete({ id: postId });
  }

  private async findOwnedPost(
    postId: string,
    authorUserId: number,
  ): Promise<PostEntity> {
    const post = await this.postRepo.findOne({ where: { id: postId } });
    if (!post) {
      throw new NotFoundException('Post not found');
    }
    if (post.authorUserId !== authorUserId) {
      throw new ForbiddenException('You do not own this post');
    }
    return post;
  }

  private async verifyOwnedPets(
    petIds: string[],
    ownerId: number,
    manager: EntityManager,
  ): Promise<void> {
    if (petIds.length === 0) return;
    const pets = await manager
      .getRepository(PetEntity)
      .createQueryBuilder('pet')
      .where('pet.id IN (:...petIds)', { petIds })
      .orderBy('pet.id', 'ASC')
      .setLock('pessimistic_write')
      .getMany();
    if (pets.length !== petIds.length) {
      throw new NotFoundException('One or more pets were not found');
    }
    const unauthorized = pets.some((pet) => pet.ownerId !== ownerId);
    if (unauthorized) {
      throw new ForbiddenException('You can only post or link your own pets');
    }
  }

  private async lockActiveOwner(
    manager: EntityManager,
    ownerId: number,
  ): Promise<void> {
    const owner = await manager.findOne(UserEntity, {
      where: { id: ownerId },
      loadEagerRelations: false,
      lock: { mode: 'pessimistic_read' },
    });
    if (!owner || owner.deletedAt) {
      throw new NotFoundException('User not found');
    }
  }
}
