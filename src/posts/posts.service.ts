import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { PostLikeEntity } from '../interactions/entities/post-like.entity';
import { PetEntity } from '../pets/entities/pet.entity';
import { SafetyService } from '../safety/safety.service';
import { CreatePostDto, UpdatePostDto } from './dto/post.dto';
import { PostPetLinkEntity } from './entities/post-pet-link.entity';
import { PostEntity, PostVisibility } from './entities/post.entity';
import { HydratedPost, hydratePosts } from './post-hydrator.helper';

@Injectable()
export class PostsService {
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
    private readonly dataSource: DataSource,
  ) {}

  async create(
    authorUserId: number,
    dto: CreatePostDto,
  ): Promise<HydratedPost> {
    const normalizedLinked = Array.from(
      new Set(
        dto.linkedPetIds && dto.linkedPetIds.length > 0
          ? dto.linkedPetIds
          : [dto.authorPetId],
      ),
    );

    const petsToVerify = Array.from(
      new Set([dto.authorPetId, ...normalizedLinked]),
    );
    await this.verifyOwnedPets(petsToVerify, authorUserId);

    const savedPost = await this.dataSource.transaction(async (manager) => {
      const post = manager.create(PostEntity, {
        authorUserId,
        authorPetId: dto.authorPetId,
        content: dto.content?.trim() ?? '',
        mediaItems: dto.mediaItems ?? [],
        visibility: dto.visibility ?? PostVisibility.PUBLIC,
        locationTag: dto.locationTag?.trim() ?? '',
      });
      const persisted = await manager.save(PostEntity, post);

      const links = normalizedLinked.map((petId) =>
        manager.create(PostPetLinkEntity, {
          postId: persisted.id,
          petId,
        }),
      );
      await manager.save(PostPetLinkEntity, links);
      return persisted;
    });

    const [hydrated] = await hydratePosts({
      posts: [savedPost],
      petRepo: this.petRepo,
      linkRepo: this.linkRepo,
      likeRepo: this.likeRepo,
      viewerPetId: dto.authorPetId,
    });
    return hydrated;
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
    const post = await this.findOwnedPost(postId, authorUserId);

    let normalizedLinked: string[] | undefined;
    if (dto.linkedPetIds !== undefined) {
      normalizedLinked = Array.from(new Set(dto.linkedPetIds));
      if (normalizedLinked.length > 0) {
        await this.verifyOwnedPets(normalizedLinked, authorUserId);
      }
    }

    const updatedPost = await this.dataSource.transaction(async (manager) => {
      if (dto.content !== undefined) {
        post.content = dto.content.trim();
      }
      if (dto.visibility !== undefined) {
        post.visibility = dto.visibility;
      }
      if (dto.locationTag !== undefined) {
        post.locationTag = dto.locationTag.trim();
      }
      if (dto.mediaItems !== undefined) {
        post.mediaItems = dto.mediaItems;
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
  ): Promise<void> {
    if (petIds.length === 0) return;
    const pets = await this.petRepo.find({ where: { id: In(petIds) } });
    if (pets.length !== petIds.length) {
      throw new NotFoundException('One or more pets were not found');
    }
    const unauthorized = pets.some((pet) => pet.ownerId !== ownerId);
    if (unauthorized) {
      throw new ForbiddenException('You can only post or link your own pets');
    }
  }
}
