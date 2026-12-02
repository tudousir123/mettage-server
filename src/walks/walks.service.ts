import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, EntityManager, In } from 'typeorm';
import { AllConfigType } from '../config/config.type';
import { PostMediaUploadEntity } from '../media/entities/post-media-upload.entity';
import { isManagedPostMediaKey } from '../media/post-media-key';
import { PetEntity } from '../pets/entities/pet.entity';
import {
  PostEntity,
  PostMediaKind,
  PostVisibility,
} from '../posts/entities/post.entity';
import { PostsService } from '../posts/posts.service';
import { SafetyService } from '../safety/safety.service';
import { UserEntity } from '../users/infrastructure/persistence/relational/entities/user.entity';
import { CreateWalkDto, WalkQueryDto } from './dto/walk.dto';
import { WalkSessionEntity } from './entities/walk-session.entity';
import {
  haversine,
  PhotoSpot,
  publicPhotos,
  publicRoute,
  routeLength,
  simplifyRoute,
} from './route-privacy';

@Injectable()
export class WalksService {
  constructor(
    private readonly db: DataSource,
    private readonly posts: PostsService,
    private readonly safety: SafetyService,
    private readonly config: ConfigService<AllConfigType>,
  ) {}

  async create(ownerId: number, dto: CreateWalkDto) {
    const startedAt = new Date(dto.startedAt),
      endedAt = new Date(dto.endedAt);
    const durationSeconds = Math.round(
      (endedAt.getTime() - startedAt.getTime()) / 1000,
    );
    if (durationSeconds < 0 || durationSeconds > 604800)
      throw new BadRequestException(
        'Walk must last between zero and seven days',
      );
    let previousTime = startedAt.getTime();
    for (const point of dto.routePoints) {
      if (point.timestamp) {
        const time = new Date(point.timestamp).getTime();
        if (time < previousTime || time > endedAt.getTime())
          throw new BadRequestException(
            'Route timestamps must be ordered and within the walk',
          );
        previousTime = time;
      }
    }
    const distanceMeters = routeLength(dto.routePoints);
    if (
      distanceMeters > 200000 ||
      dto.routePoints.some(
        (p, i) => i > 0 && haversine(dto.routePoints[i - 1], p) > 2000,
      )
    ) {
      throw new BadRequestException(
        'Route exceeds 200km or contains a GPS gap exceeding 2km',
      );
    }
    const trimHomePrivacy = dto.trimHomePrivacy ?? true;
    // Derive privacy from the original trace, never from client-provided distance or simplified endpoints.
    const publicRoutePoints = publicRoute(dto.routePoints, trimHomePrivacy);
    const routePoints = simplifyRoute(dto.routePoints);
    const saved = await this.db.transaction(async (manager) => {
      const owner = await manager
        .getRepository(UserEntity)
        .createQueryBuilder('owner')
        .where('owner.id = :ownerId', { ownerId })
        .setLock('pessimistic_read')
        .getOne();
      if (!owner)
        throw new UnauthorizedException('Account is no longer active');
      const pets = await manager
        .getRepository(PetEntity)
        .createQueryBuilder('pet')
        .where('pet.id IN (:...ids)', { ids: dto.petIds })
        .orderBy('pet.id', 'ASC')
        .setLock('pessimistic_write')
        .getMany();
      if (pets.length !== dto.petIds.length)
        throw new NotFoundException('One or more pets were not found');
      if (pets.some((p) => p.ownerId !== ownerId))
        throw new ForbiddenException('You can only walk your own pets');
      const photos = await this.normalizePhotos(
        manager,
        ownerId,
        dto.photoSpots ?? [],
      );
      const visiblePhotos = publicPhotos(
        photos,
        dto.routePoints,
        publicRoutePoints,
        trimHomePrivacy,
      );
      const walk = manager.create(WalkSessionEntity, {
        ownerId,
        petIds: dto.petIds,
        startedAt,
        endedAt,
        distanceMeters,
        durationSeconds,
        visibility: dto.visibility,
        trimHomePrivacy,
        routePoints,
        publicRoutePoints,
        photoSpots: photos,
        publicPhotoSpots: visiblePhotos,
        caption: dto.caption?.trim() ?? '',
        postId: null,
      });
      if (dto.createPost) {
        const postPhotos =
          dto.visibility === PostVisibility.PUBLIC ? visiblePhotos : photos;
        const post = await this.posts.createInTransaction(manager, ownerId, {
          authorPetId: dto.petIds[0],
          linkedPetIds: dto.petIds,
          content: walk.caption,
          visibility: dto.visibility,
          mediaItems: postPhotos.map((p, i) => ({
            id: `walk-photo-${i}`,
            kind: PostMediaKind.REMOTE_URL,
            value: p.mediaUrl,
            key: p.objectKey,
          })),
        });
        walk.postId = post.id;
      }
      return manager.save(WalkSessionEntity, walk);
    });
    return this.present(saved, true);
  }

  async findMine(ownerId: number, query: WalkQueryDto) {
    const qb = this.db
      .getRepository(WalkSessionEntity)
      .createQueryBuilder('walk')
      .where('walk.ownerId = :ownerId', { ownerId })
      .orderBy('walk.createdAt', 'DESC')
      .addOrderBy('walk.id', 'DESC')
      .take(query.limit ?? 50);
    if (query.petId)
      qb.andWhere('walk.petIds @> CAST(:petIds AS jsonb)', {
        petIds: JSON.stringify([query.petId]),
      });
    return { items: (await qb.getMany()).map((w) => this.present(w, true)) };
  }

  async findDetail(id: string, viewerId?: number) {
    const walk = await this.db
      .getRepository(WalkSessionEntity)
      .findOneBy({ id });
    if (
      !walk ||
      !(await this.db.getRepository(UserEntity).existsBy({ id: walk.ownerId }))
    )
      throw new NotFoundException('Walk not found');
    if (viewerId === walk.ownerId) return this.present(walk, true);
    if ((await this.safety.getBlockedUserIds(viewerId)).includes(walk.ownerId))
      throw new NotFoundException('Walk not found');
    if (walk.visibility !== PostVisibility.PUBLIC)
      throw new ForbiddenException('This walk is private');
    let photos: PhotoSpot[] = [];
    if (walk.postId) {
      const post = await this.db
        .getRepository(PostEntity)
        .findOneBy({ id: walk.postId, authorUserId: walk.ownerId });
      if (!post) throw new NotFoundException('Walk post not found');
      if (post.visibility !== PostVisibility.PUBLIC)
        throw new ForbiddenException('This walk post is private');
      // A later post edit can remove a photo. Never expose its coordinates or URL again through the walk.
      const mediaKeys = new Set(post.mediaItems.map((item) => item.key));
      photos = walk.publicPhotoSpots.filter((p) => mediaKeys.has(p.objectKey));
    }
    return this.present(walk, false, photos);
  }

  async remove(id: string, ownerId: number): Promise<void> {
    await this.db.transaction(async (manager) => {
      const candidate = await manager.findOneBy(WalkSessionEntity, { id });
      if (!candidate) throw new NotFoundException('Walk not found');
      if (candidate.ownerId !== ownerId)
        throw new ForbiddenException('You can only delete your own walks');
      // Match pet deletion's order: posts before walks.
      if (candidate.postId) {
        await manager.findOne(PostEntity, {
          where: { id: candidate.postId },
          withDeleted: true,
          lock: { mode: 'pessimistic_write' },
        });
      }
      const walk = await manager.findOne(WalkSessionEntity, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!walk) throw new NotFoundException('Walk not found');
      if (walk.postId)
        await manager.softDelete(PostEntity, {
          id: walk.postId,
          authorUserId: ownerId,
        });
      await manager.delete(WalkSessionEntity, { id });
    });
  }

  private present(
    walk: WalkSessionEntity,
    owner: boolean,
    publicPhotoSpots: PhotoSpot[] = [],
  ) {
    return {
      id: walk.id,
      petIds: walk.petIds,
      startedAt: walk.startedAt,
      endedAt: walk.endedAt,
      distanceMeters: walk.distanceMeters,
      durationSeconds: walk.durationSeconds,
      visibility: walk.visibility,
      trimHomePrivacy: walk.trimHomePrivacy,
      routePoints: owner ? walk.routePoints : walk.publicRoutePoints,
      photoSpots: owner ? walk.photoSpots : publicPhotoSpots,
      ...(owner ? { publicRoutePoints: walk.publicRoutePoints } : {}),
      caption: walk.caption,
      postId: walk.postId,
      createdAt: walk.createdAt,
      updatedAt: walk.updatedAt,
    };
  }

  private async normalizePhotos(
    manager: EntityManager,
    ownerId: number,
    photos: PhotoSpot[],
  ): Promise<PhotoSpot[]> {
    const domain = this.config
      .getOrThrow('app.backendDomain', { infer: true })
      .replace(/\/$/, '');
    const prefix = this.config.getOrThrow('app.apiPrefix', { infer: true });
    const base = `${domain}/${prefix}/v1/media/post-files/`;
    const normalized = photos.map((p) => {
      const key =
        p.objectKey ??
        (p.mediaUrl.startsWith(base)
          ? p.mediaUrl.slice(base.length)
          : undefined);
      if (!isManagedPostMediaKey(key))
        throw new BadRequestException('Walk photos require managed post media');
      return { ...p, objectKey: key, mediaUrl: `${base}${key}` };
    });
    const keys = [...new Set(normalized.map((p) => p.objectKey))];
    if (!keys.length) return [];
    const uploads = await manager
      .getRepository(PostMediaUploadEntity)
      .createQueryBuilder('upload')
      .where({ key: In(keys), ownerUserId: ownerId })
      .orderBy('upload.key', 'ASC')
      .setLock('pessimistic_write')
      .getMany();
    if (
      uploads.length !== keys.length ||
      uploads.some((u) => u.postId !== null)
    )
      throw new ForbiddenException(
        'Walk photos must be your unbound post media uploads',
      );
    return normalized;
  }
}
