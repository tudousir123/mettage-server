import { Repository } from 'typeorm';
import { PostLikeEntity } from '../interactions/entities/post-like.entity';
import { PetEntity, PetGender, PetSpecies } from '../pets/entities/pet.entity';
import { PostPetLinkEntity } from './entities/post-pet-link.entity';
import { PostEntity, PostVisibility } from './entities/post.entity';
import { hydratePosts, toPetSummary } from './post-hydrator.helper';

describe('post-hydrator authorPet serialization', () => {
  it('should map todayMood and nullable avatarUrl in toPetSummary', () => {
    const pet = Object.assign(new PetEntity(), {
      id: 'pet-1',
      ownerId: 3,
      nickname: 'Mochi',
      species: PetSpecies.CAT,
      breed: '银渐层',
      gender: PetGender.FEMALE,
      avatarUrl: null,
      avatarColorHex: '#E97D3F',
      todayMood: '干饭中',
    });

    expect(toPetSummary(pet)).toEqual({
      id: 'pet-1',
      ownerId: 3,
      nickname: 'Mochi',
      species: PetSpecies.CAT,
      breed: '银渐层',
      gender: PetGender.FEMALE,
      avatarUrl: null,
      avatarColorHex: '#E97D3F',
      todayMood: '干饭中',
    });

    const petWithoutMood = Object.assign(new PetEntity(), {
      ...pet,
      todayMood: undefined,
    });
    expect(toPetSummary(petWithoutMood).todayMood).toBeNull();
  });

  it('should hydrate posts with authorPet containing todayMood for feed/posts', async () => {
    const pet = Object.assign(new PetEntity(), {
      id: 'pet-1',
      ownerId: 3,
      nickname: 'Mochi',
      species: PetSpecies.CAT,
      breed: '银渐层',
      gender: PetGender.FEMALE,
      avatarUrl: 'https://cdn.mettage.com/avatars/2026/12/mochi.jpg',
      avatarColorHex: '#E97D3F',
      todayMood: '开心晒太阳',
    });
    const post = Object.assign(new PostEntity(), {
      id: 'post-1',
      authorUserId: 3,
      authorPetId: 'pet-1',
      content: '晒太阳',
      mediaItems: [],
      visibility: PostVisibility.PUBLIC,
      locationTag: '',
      likeCount: 1,
      commentCount: 0,
      createdAt: new Date('2026-12-04T08:00:00.000Z'),
      updatedAt: new Date('2026-12-04T08:00:00.000Z'),
    });

    const petRepo = {
      find: jest.fn().mockResolvedValue([pet]),
      manager: {
        getRepository: jest.fn(() => ({
          find: jest.fn().mockResolvedValue([]),
        })),
      },
    } as unknown as Repository<PetEntity>;
    const linkRepo = {
      find: jest.fn().mockResolvedValue([{ postId: 'post-1', petId: 'pet-1' }]),
    } as unknown as Repository<PostPetLinkEntity>;
    const likeRepo = {
      find: jest.fn().mockResolvedValue([]),
    } as unknown as Repository<PostLikeEntity>;

    const [hydrated] = await hydratePosts({
      posts: [post],
      petRepo,
      linkRepo,
      likeRepo,
      viewerPetId: null,
    });

    expect(hydrated.authorPet).toEqual({
      id: 'pet-1',
      ownerId: 3,
      nickname: 'Mochi',
      species: PetSpecies.CAT,
      breed: '银渐层',
      gender: PetGender.FEMALE,
      avatarUrl: 'https://cdn.mettage.com/avatars/2026/12/mochi.jpg',
      avatarColorHex: '#E97D3F',
      todayMood: '开心晒太阳',
    });
  });
});
