import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  applyKeysetCursor,
  buildCursorPage,
} from '../common/utils/cursor-pagination';
import { PetFollowEntity } from '../interactions/entities/pet-follow.entity';
import { PostLikeEntity } from '../interactions/entities/post-like.entity';
import { PostPetLinkEntity } from '../posts/entities/post-pet-link.entity';
import { PostEntity, PostVisibility } from '../posts/entities/post.entity';
import { hydratePosts } from '../posts/post-hydrator.helper';
import { SafetyService } from '../safety/safety.service';
import {
  CreatePetDto,
  PetTimelineQueryDto,
  TimelineVisibilityFilter,
  UpdatePetDto,
} from './dto/pet.dto';
import { PetEntity, PetGender, PetSpecies } from './entities/pet.entity';
import { softDeletePet } from './soft-delete-pet.helper';
import { transactionWithDeadlockRetry } from './transaction-retry.helper';

@Injectable()
export class PetsService {
  constructor(
    @InjectRepository(PetEntity)
    private readonly petRepo: Repository<PetEntity>,
    @InjectRepository(PostEntity)
    private readonly postRepo: Repository<PostEntity>,
    @InjectRepository(PostPetLinkEntity)
    private readonly linkRepo: Repository<PostPetLinkEntity>,
    @InjectRepository(PostLikeEntity)
    private readonly likeRepo: Repository<PostLikeEntity>,
    @InjectRepository(PetFollowEntity)
    private readonly followRepo: Repository<PetFollowEntity>,
    private readonly safetyService: SafetyService,
  ) {}

  async create(ownerId: number, dto: CreatePetDto): Promise<PetEntity> {
    const pet = this.petRepo.create({
      ownerId,
      nickname: dto.nickname.trim(),
      species: dto.species ?? PetSpecies.CAT,
      breed: dto.breed?.trim() ?? '',
      gender: dto.gender ?? PetGender.UNSPECIFIED,
      birthday: dto.birthday ? new Date(dto.birthday) : null,
      bio: dto.bio?.trim() ?? '',
      avatarUrl: dto.avatarUrl ?? null,
      avatarColorHex: dto.avatarColorHex ?? '#E97D3F',
    });
    return this.petRepo.save(pet);
  }

  async findMine(ownerId: number): Promise<PetEntity[]> {
    return this.petRepo.find({
      where: { ownerId },
      order: { createdAt: 'ASC' },
    });
  }

  async findDetail(
    petId: string,
    viewerUserId?: number | null,
    viewerPetId?: string | null,
  ) {
    const pet = await this.petRepo.findOne({ where: { id: petId } });
    if (!pet) {
      throw new NotFoundException('Pet not found');
    }

    const blockedIds = await this.safetyService.getBlockedUserIds(viewerUserId);
    if (blockedIds.includes(pet.ownerId)) {
      throw new NotFoundException('Pet not found');
    }

    const isOwner =
      viewerUserId !== null &&
      viewerUserId !== undefined &&
      viewerUserId === pet.ownerId;

    const postCountQb = this.postRepo
      .createQueryBuilder('post')
      .innerJoin(PostPetLinkEntity, 'link', 'link.postId = post.id')
      .where('link.petId = :petId', { petId })
      .andWhere('post.deletedAt IS NULL');

    if (!isOwner) {
      postCountQb.andWhere('post.visibility = :visibility', {
        visibility: PostVisibility.PUBLIC,
      });
    }

    const [postCount, follow] = await Promise.all([
      postCountQb.getCount(),
      viewerPetId
        ? this.followRepo.findOne({
            where: { followerPetId: viewerPetId, targetPetId: petId },
          })
        : Promise.resolve(null),
    ]);

    return {
      ...pet,
      postCount,
      isFollowing: Boolean(follow),
    };
  }

  async update(
    petId: string,
    ownerId: number,
    dto: UpdatePetDto,
  ): Promise<PetEntity> {
    return this.petRepo.manager.transaction(async (manager) => {
      const pet = await manager
        .getRepository(PetEntity)
        .createQueryBuilder('pet')
        .where('pet.id = :petId', { petId })
        .setLock('pessimistic_write')
        .getOne();
      if (!pet) throw new NotFoundException('Pet not found');
      if (pet.ownerId !== ownerId)
        throw new ForbiddenException('You do not own this pet');

      if (dto.nickname !== undefined) {
        pet.nickname = dto.nickname.trim();
      }
      if (dto.species !== undefined) {
        pet.species = dto.species;
      }
      if (dto.breed !== undefined) {
        pet.breed = dto.breed.trim();
      }
      if (dto.gender !== undefined) {
        pet.gender = dto.gender;
      }
      if (dto.birthday !== undefined) {
        pet.birthday = dto.birthday ? new Date(dto.birthday) : null;
      }
      if (dto.bio !== undefined) {
        pet.bio = dto.bio.trim();
      }
      if (dto.avatarUrl !== undefined) {
        pet.avatarUrl = dto.avatarUrl;
      }
      if (dto.avatarColorHex !== undefined) {
        pet.avatarColorHex = dto.avatarColorHex;
      }

      return manager.save(PetEntity, pet);
    });
  }

  async remove(petId: string, ownerId: number): Promise<void> {
    await transactionWithDeadlockRetry(this.petRepo.manager, (manager) =>
      softDeletePet(manager, petId, ownerId),
    );
  }

  async getTimeline(
    petId: string,
    viewerUserId: number | null | undefined,
    query: PetTimelineQueryDto,
  ) {
    const pet = await this.petRepo.findOne({ where: { id: petId } });
    if (!pet) {
      throw new NotFoundException('Pet not found');
    }

    const blockedIds = await this.safetyService.getBlockedUserIds(viewerUserId);
    if (blockedIds.includes(pet.ownerId)) {
      return { data: [], nextCursor: null, hasMore: false };
    }

    const isOwner =
      viewerUserId !== null &&
      viewerUserId !== undefined &&
      viewerUserId === pet.ownerId;

    const limit = query.limit ?? 20;
    const qb = this.postRepo
      .createQueryBuilder('post')
      .innerJoin(PostPetLinkEntity, 'link', 'link.postId = post.id')
      .where('link.petId = :petId', { petId })
      .andWhere('post.deletedAt IS NULL');

    // Enforce visibility boundary strictly: non-owners NEVER see private posts.
    if (!isOwner) {
      qb.andWhere('post.visibility = :visibility', {
        visibility: PostVisibility.PUBLIC,
      });
    } else if (
      query.visibility &&
      query.visibility !== TimelineVisibilityFilter.ALL
    ) {
      qb.andWhere('post.visibility = :visibility', {
        visibility: query.visibility,
      });
    }

    applyKeysetCursor(qb, 'post', query.cursor);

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

  async findOwnedPet(petId: string, ownerId: number): Promise<PetEntity> {
    const pet = await this.petRepo.findOne({ where: { id: petId } });
    if (!pet) {
      throw new NotFoundException('Pet not found');
    }
    if (pet.ownerId !== ownerId) {
      throw new ForbiddenException('You do not own this pet');
    }
    return pet;
  }
}
