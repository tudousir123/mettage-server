import { IsNull } from 'typeorm';

import { PetEntity } from '../../../../../pets/entities/pet.entity';
import { PostEntity } from '../../../../../posts/entities/post.entity';
import { SpeciesRequestEntity } from '../../../../../species-requests/entities/species-request.entity';
import { UserBlockEntity } from '../../../../../safety/entities/user-block.entity';
import { WalkSessionEntity } from '../../../../../walks/entities/walk-session.entity';
import { UserEntity } from '../entities/user.entity';
import { UsersRelationalRepository } from './user.repository';

describe('UsersRelationalRepository exportMyData', () => {
  const buildManager = (userEntity: unknown) => ({
    findOne: jest.fn().mockResolvedValue(userEntity),
    find: jest.fn().mockResolvedValue([]),
  });

  const buildRepository = (manager: ReturnType<typeof buildManager>) =>
    new UsersRelationalRepository({ manager } as never);

  it('should scopes the account lookup to active users only', async () => {
    const manager = buildManager({ id: 7, email: 'a@b.c' });
    await buildRepository(manager).exportMyData(7);

    expect(manager.findOne).toHaveBeenCalledTimes(1);
    const [entity, options] = manager.findOne.mock.calls[0];
    expect(entity).toBe(UserEntity);
    expect(options.where).toEqual({ id: 7, deletedAt: IsNull() });
  });

  it('should selects a whitelist without password, role, status or session columns', async () => {
    const manager = buildManager({ id: 7 });
    await buildRepository(manager).exportMyData(7);

    const options = manager.findOne.mock.calls[0][1];
    expect(options.select).toEqual({
      id: true,
      email: true,
      provider: true,
      socialId: true,
      firstName: true,
      lastName: true,
      displayName: true,
      handle: true,
      region: true,
      locale: true,
      createdAt: true,
      updatedAt: true,
    });
  });

  it('should queries every archive section scoped to the requesting user', async () => {
    const manager = buildManager({
      id: 7,
      email: 'a@b.c',
      provider: 'email',
      handle: '@pixel',
      region: 'CN',
      locale: 'zh-Hans',
      createdAt: new Date(0),
      updatedAt: new Date(0),
    });
    const result = await buildRepository(manager).exportMyData(7);

    expect(manager.find).toHaveBeenCalledTimes(5);
    const byEntity = new Map(
      manager.find.mock.calls.map(([entity, options]) => [
        entity,
        options.where,
      ]),
    );
    expect(byEntity.get(PetEntity)).toEqual({
      ownerId: 7,
      deletedAt: IsNull(),
    });
    expect(byEntity.get(PostEntity)).toEqual({
      authorUserId: 7,
      deletedAt: IsNull(),
    });
    expect(byEntity.get(WalkSessionEntity)).toEqual({ ownerId: 7 });
    // Outgoing blocks only: incoming blocks belong to other accounts.
    expect(byEntity.get(UserBlockEntity)).toEqual({ blockerUserId: 7 });
    expect(byEntity.get(SpeciesRequestEntity)).toEqual({ ownerId: 7 });

    expect(result).toEqual({
      user: {
        id: 7,
        email: 'a@b.c',
        provider: 'email',
        socialId: null,
        firstName: null,
        lastName: null,
        displayName: null,
        handle: '@pixel',
        region: 'CN',
        locale: 'zh-Hans',
        createdAt: new Date(0),
        updatedAt: new Date(0),
      },
      pets: [],
      posts: [],
      walks: [],
      blocks: [],
      speciesRequests: [],
    });
  });

  it('should omits derived public route columns from the walk selection', async () => {
    const manager = buildManager({ id: 7 });
    await buildRepository(manager).exportMyData(7);

    const walkOptions = manager.find.mock.calls.find(
      ([entity]) => entity === WalkSessionEntity,
    )?.[1];
    expect(walkOptions.select).not.toHaveProperty('publicRoutePoints');
    expect(walkOptions.select).not.toHaveProperty('publicPhotoSpots');
  });

  it('should return null and skip section queries for a missing account', async () => {
    const manager = buildManager(null);
    await expect(
      buildRepository(manager).exportMyData(404),
    ).resolves.toBeNull();
    expect(manager.find).not.toHaveBeenCalled();
  });
});
