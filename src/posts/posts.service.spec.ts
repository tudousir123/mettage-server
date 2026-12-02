import { NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { PostLikeEntity } from '../interactions/entities/post-like.entity';
import { MediaService } from '../media/media.service';
import { PetEntity } from '../pets/entities/pet.entity';
import { SafetyService } from '../safety/safety.service';
import { UserEntity } from '../users/infrastructure/persistence/relational/entities/user.entity';
import { WalkSessionEntity } from '../walks/entities/walk-session.entity';
import { PostPetLinkEntity } from './entities/post-pet-link.entity';
import {
  PostEntity,
  PostMediaItem,
  PostMediaKind,
  PostVisibility,
} from './entities/post.entity';
import { PostsService } from './posts.service';

jest.mock('./post-hydrator.helper', () => ({
  hydratePosts: jest.fn(({ posts }: { posts: PostEntity[] }) =>
    Promise.resolve(posts),
  ),
}));

const homePhoto: PostMediaItem = {
  id: 'home',
  kind: PostMediaKind.REMOTE_URL,
  key: 'post-media/2026/12/14635ff4-c81b-419c-8a9e-de661e560af1.jpg',
  value: 'https://api.test/media/home',
};
const parkPhoto: PostMediaItem = {
  id: 'park',
  kind: PostMediaKind.REMOTE_URL,
  key: 'post-media/2026/12/24635ff4-c81b-419c-8a9e-de661e560af1.jpg',
  value: 'https://api.test/media/park',
};

function fixture() {
  const events: string[] = [];
  const state = {
    owner: { id: 1 } as Partial<UserEntity> | null,
    post: Object.assign(new PostEntity(), {
      id: 'post',
      authorUserId: 1,
      authorPetId: 'pet',
      content: 'walk',
      mediaItems: [homePhoto, parkPhoto],
      visibility: PostVisibility.PRIVATE,
    }),
    walk: Object.assign(new WalkSessionEntity(), {
      id: 'walk',
      postId: 'post',
      ownerId: 1,
      visibility: PostVisibility.PRIVATE,
      trimHomePrivacy: true,
      publicPhotoSpots: [
        { objectKey: parkPhoto.key, mediaUrl: parkPhoto.value, lat: 0, lng: 1 },
      ],
    }) as WalkSessionEntity | null,
  };
  const petQuery = {
    where: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    setLock: jest.fn().mockReturnThis(),
    getMany: jest.fn(() => {
      events.push('pets:lock');
      return Promise.resolve([{ id: 'pet', ownerId: 1 }]);
    }),
  };
  const manager = {
    findOne: jest.fn((entity: unknown) => {
      if (entity === UserEntity) {
        events.push('owner:lock');
        return Promise.resolve(state.owner);
      }
      if (entity === PostEntity) {
        events.push('post:lock');
        return Promise.resolve(state.post);
      }
      throw new Error('Unexpected entity');
    }),
    findOneBy: jest.fn(() => Promise.resolve(state.walk)),
    getRepository: jest.fn(() => ({
      createQueryBuilder: jest.fn(() => petQuery),
    })),
    create: jest.fn((_entity: unknown, value: unknown) => value),
    save: jest.fn((entity: unknown, value: unknown) => {
      if (entity === PostEntity) events.push('post:save');
      return Promise.resolve(value);
    }),
    update: jest.fn().mockResolvedValue({ affected: 1 }),
    delete: jest.fn().mockResolvedValue({ affected: 1 }),
  };
  const bindPostMedia = jest.fn(
    (_manager: EntityManager, _post: PostEntity, items: PostMediaItem[]) => {
      events.push('media:bind');
      return Promise.resolve(items);
    },
  );
  const service = new PostsService(
    { bindPostMedia } as unknown as MediaService,
    {} as Repository<PostEntity>,
    {} as Repository<PostPetLinkEntity>,
    {} as Repository<PetEntity>,
    {} as Repository<PostLikeEntity>,
    {} as SafetyService,
    {
      transaction: (work: (tx: EntityManager) => Promise<unknown>) =>
        work(manager as unknown as EntityManager),
    } as DataSource,
  );
  return { service, state, events, manager, petQuery, bindPostMedia };
}

describe('PostsService walk media privacy', () => {
  it('should detach home photos before publishing a private walk post without publishing the walk', async () => {
    const { service, state, bindPostMedia } = fixture();
    const result = await service.update('post', 1, {
      visibility: PostVisibility.PUBLIC,
    });
    expect(result.mediaItems).toEqual([parkPhoto]);
    expect(bindPostMedia.mock.calls[0][2]).toEqual([parkPhoto]);
    expect(state.walk?.visibility).toBe(PostVisibility.PRIVATE);
  });

  it('should filter explicit media edits and prevent forged keys, URLs and media kinds from bypassing the public allowlist', async () => {
    const { service, state } = fixture();
    state.post.visibility = PostVisibility.PUBLIC;
    const result = await service.update('post', 1, {
      mediaItems: [
        homePhoto,
        { ...homePhoto, value: parkPhoto.value },
        { ...homePhoto, kind: PostMediaKind.PRESET, key: parkPhoto.key },
        { ...homePhoto, kind: PostMediaKind.LOCAL_FILE, key: parkPhoto.key },
        { ...parkPhoto, value: homePhoto.value },
        { ...parkPhoto, id: 'url-only', key: undefined },
      ],
    });
    expect(result.mediaItems).toEqual([
      parkPhoto,
      { ...parkPhoto, id: 'url-only' },
    ]);
  });

  it('should enforce the same allowlist for media supplied while changing visibility', async () => {
    const { service } = fixture();
    const result = await service.update('post', 1, {
      visibility: PostVisibility.PUBLIC,
      mediaItems: [homePhoto, parkPhoto],
    });
    expect(result.mediaItems).toEqual([parkPhoto]);
  });

  it('should publish a text-only post when the whole walk is inside the privacy area', async () => {
    const { service, state, bindPostMedia } = fixture();
    state.walk!.publicPhotoSpots = [];
    const result = await service.update('post', 1, {
      visibility: PostVisibility.PUBLIC,
    });
    expect(result.mediaItems).toEqual([]);
    expect(bindPostMedia.mock.calls[0][2]).toEqual([]);
  });

  it('should allow caption edits on public walk posts and retain allowed photos', async () => {
    const { service, state } = fixture();
    state.post.visibility = PostVisibility.PUBLIC;
    state.post.mediaItems = [parkPhoto];
    const result = await service.update('post', 1, {
      content: ' new caption ',
    });
    expect(result.content).toBe('new caption');
    expect(result.mediaItems).toEqual([parkPhoto]);
  });

  it('should retain all media on private walk posts and ordinary posts', async () => {
    const { service, state } = fixture();
    const privatePost = await service.update('post', 1, {
      mediaItems: [homePhoto, parkPhoto],
    });
    expect(privatePost.mediaItems).toEqual([homePhoto, parkPhoto]);
    state.walk = null;
    const ordinaryPost = await service.update('post', 1, {
      visibility: PostVisibility.PUBLIC,
    });
    expect(ordinaryPost.mediaItems).toEqual([homePhoto, parkPhoto]);
  });
});

describe('PostsService account closure serialization', () => {
  it('should lock the active owner before pets, post insertion and uploads when creating', async () => {
    const { service, manager, events, petQuery } = fixture();
    await service.create(1, {
      authorPetId: 'pet',
      mediaItems: [parkPhoto],
    });
    expect(events).toEqual([
      'owner:lock',
      'pets:lock',
      'post:save',
      'media:bind',
    ]);
    expect(manager.findOne).toHaveBeenCalledWith(UserEntity, {
      where: { id: 1 },
      loadEagerRelations: false,
      lock: { mode: 'pessimistic_read' },
    });
    expect(petQuery.setLock).toHaveBeenCalledWith('pessimistic_write');
  });

  it('should lock the active owner before pets, post and uploads when updating', async () => {
    const { service, manager, events } = fixture();
    await service.update('post', 1, {
      linkedPetIds: ['pet'],
      visibility: PostVisibility.PUBLIC,
    });
    expect(events).toEqual([
      'owner:lock',
      'pets:lock',
      'post:lock',
      'media:bind',
      'post:save',
    ]);
    expect(manager.findOne).toHaveBeenNthCalledWith(1, UserEntity, {
      where: { id: 1 },
      loadEagerRelations: false,
      lock: { mode: 'pessimistic_read' },
    });
  });

  it.each(['missing', 'deleted'] as const)(
    'should reject a %s owner before locking children or writing in either entry point',
    async (status) => {
      const { service, state, manager, events, bindPostMedia } = fixture();
      state.owner =
        status === 'missing' ? null : { id: 1, deletedAt: new Date() };
      await expect(
        service.createInTransaction(manager as unknown as EntityManager, 1, {
          authorPetId: 'pet',
          mediaItems: [parkPhoto],
        }),
      ).rejects.toBeInstanceOf(NotFoundException);
      await expect(
        service.update('post', 1, {
          linkedPetIds: ['pet'],
          content: 'changed',
        }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(events).toEqual(['owner:lock', 'owner:lock']);
      expect(manager.save).not.toHaveBeenCalled();
      expect(bindPostMedia).not.toHaveBeenCalled();
    },
  );
});
