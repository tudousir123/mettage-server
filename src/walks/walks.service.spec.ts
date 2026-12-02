import {
  ForbiddenException,
  NotFoundException,
  BadRequestException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, EntityManager } from 'typeorm';
import { AllConfigType } from '../config/config.type';
import { PetEntity } from '../pets/entities/pet.entity';
import { PostEntity, PostVisibility } from '../posts/entities/post.entity';
import { PostsService } from '../posts/posts.service';
import { SafetyService } from '../safety/safety.service';
import { UserEntity } from '../users/infrastructure/persistence/relational/entities/user.entity';
import { CreateWalkDto } from './dto/walk.dto';
import { WalkSessionEntity } from './entities/walk-session.entity';
import { WalksService } from './walks.service';

describe('WalksService.create owner lock', () => {
  const dto: CreateWalkDto = {
    petIds: ['pet'],
    startedAt: '2026-12-01T00:00:00Z',
    endedAt: '2026-12-01T01:00:00Z',
    durationSeconds: 3600,
    distanceMeters: 0,
    visibility: PostVisibility.PRIVATE,
    routePoints: [],
  };

  function setup(owner: { id: number } | null) {
    const ownerQuery = {
      where: jest.fn().mockReturnThis(),
      setLock: jest.fn().mockReturnThis(),
      getOne: jest.fn().mockResolvedValue(owner),
    };
    const petQuery = {
      where: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      setLock: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([{ id: 'pet', ownerId: 1 }]),
    };
    const manager = {
      getRepository: jest.fn((entity: unknown) => ({
        createQueryBuilder: jest.fn(() =>
          entity === UserEntity ? ownerQuery : petQuery,
        ),
      })),
      create: jest.fn((_entity: unknown, value: unknown) => value),
      save: jest.fn((_entity: unknown, value: unknown) =>
        Promise.resolve(value),
      ),
    };
    const service = new WalksService(
      {
        transaction: (work: (manager: EntityManager) => Promise<unknown>) =>
          work(manager as unknown as EntityManager),
      } as unknown as DataSource,
      {} as PostsService,
      {} as SafetyService,
      {
        getOrThrow: (key: string) =>
          key === 'app.backendDomain' ? 'http://localhost' : 'api',
      } as unknown as ConfigService<AllConfigType>,
    );
    return { service, manager, ownerQuery };
  }

  it('should create a walk using an owner-only query builder lock without eager relation joins', async () => {
    const { service, manager, ownerQuery } = setup({ id: 1 });
    await expect(service.create(1, dto)).resolves.toMatchObject({
      petIds: ['pet'],
    });
    expect(manager.getRepository).toHaveBeenNthCalledWith(1, UserEntity);
    expect(ownerQuery.where).toHaveBeenCalledWith('owner.id = :ownerId', {
      ownerId: 1,
    });
    expect(ownerQuery.setLock).toHaveBeenCalledWith('pessimistic_read');
    expect(manager.getRepository).toHaveBeenNthCalledWith(2, PetEntity);
    expect(manager.save).toHaveBeenCalledTimes(1);
  });

  it('should return 401 without writing when the owner is deleted', async () => {
    const { service, manager } = setup(null);
    await expect(service.create(1, dto)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(manager.getRepository).toHaveBeenCalledTimes(1);
    expect(manager.save).not.toHaveBeenCalled();
  });
});

describe('WalksService read privacy', () => {
  const full = [
    { lat: 0, lng: 0 },
    { lat: 0, lng: 0.02 },
  ];
  const visible = [
    { lat: 0, lng: 0.003 },
    { lat: 0, lng: 0.017 },
  ];
  const photo = {
    lat: 0,
    lng: 0.01,
    mediaUrl: 'managed-url',
    objectKey: 'managed-key',
  };
  let walk: WalkSessionEntity;
  let service: WalksService;
  let ownerExists: jest.Mock;
  let postLookup: jest.Mock;
  let blocked: jest.Mock;
  beforeEach(() => {
    walk = Object.assign(new WalkSessionEntity(), {
      id: 'walk',
      ownerId: 1,
      petIds: ['pet'],
      visibility: PostVisibility.PUBLIC,
      routePoints: full,
      publicRoutePoints: visible,
      photoSpots: [photo],
      publicPhotoSpots: [photo],
      trimHomePrivacy: true,
      postId: 'post',
    });
    ownerExists = jest.fn().mockResolvedValue(true);
    postLookup = jest.fn().mockResolvedValue({
      visibility: PostVisibility.PUBLIC,
      mediaItems: [{ key: photo.objectKey }],
    });
    blocked = jest.fn().mockResolvedValue([]);
    const db = {
      getRepository: jest.fn((entity: unknown) => {
        if (entity === UserEntity) return { existsBy: ownerExists };
        if (entity === PostEntity) return { findOneBy: postLookup };
        return { findOneBy: jest.fn().mockResolvedValue(walk) };
      }),
    };
    service = new WalksService(
      db as unknown as DataSource,
      {} as PostsService,
      { getBlockedUserIds: blocked } as unknown as SafetyService,
      {} as ConfigService<AllConfigType>,
    );
  });
  it('should return full author trace and public preview only to the author', async () => {
    const own = await service.findDetail('walk', 1);
    expect(own.routePoints).toEqual(full);
    expect(own.publicRoutePoints).toEqual(visible);
    const guest = await service.findDetail('walk');
    expect(guest.routePoints).toEqual(visible);
    expect(guest).not.toHaveProperty('publicRoutePoints');
  });
  it('should deny private walks to guests and other users', async () => {
    walk.visibility = PostVisibility.PRIVATE;
    await expect(service.findDetail('walk')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(service.findDetail('walk', 2)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
  it('should immediately apply linked post privacy and deletion to public route reads', async () => {
    postLookup.mockResolvedValueOnce({ visibility: PostVisibility.PRIVATE });
    await expect(service.findDetail('walk')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    postLookup.mockResolvedValueOnce(null);
    await expect(service.findDetail('walk')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
  it('should suppress removed photos and all unbound public photos', async () => {
    expect((await service.findDetail('walk')).photoSpots).toEqual([photo]);
    postLookup.mockResolvedValueOnce({
      visibility: PostVisibility.PUBLIC,
      mediaItems: [],
    });
    expect((await service.findDetail('walk')).photoSpots).toEqual([]);
    walk.postId = null;
    expect((await service.findDetail('walk')).photoSpots).toEqual([]);
  });
  it('should hide walks belonging to deleted or blocked users', async () => {
    ownerExists.mockResolvedValueOnce(false);
    await expect(service.findDetail('walk')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    blocked.mockResolvedValueOnce([1]);
    await expect(service.findDetail('walk', 2)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
  it('should reject reversed times, unordered timestamps, and unsafe GPS gaps before writing', async () => {
    const dto: CreateWalkDto = {
      petIds: ['pet'],
      startedAt: '2026-12-01T00:00:00Z',
      endedAt: '2026-12-01T01:00:00Z',
      durationSeconds: 3600,
      distanceMeters: 1000,
      visibility: PostVisibility.PUBLIC,
      routePoints: [],
    };
    await expect(
      service.create(1, { ...dto, endedAt: '2026-11-30T00:00:00Z' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.create(1, {
        ...dto,
        routePoints: [{ lat: 0, lng: 0, timestamp: '2026-11-30T00:00:00Z' }],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.create(1, {
        ...dto,
        routePoints: [
          { lat: 0, lng: 0 },
          { lat: 0, lng: 1 },
        ],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
