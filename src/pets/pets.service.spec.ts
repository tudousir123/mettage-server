import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { EntityManager, Repository } from 'typeorm';
import { PetFollowEntity } from '../interactions/entities/pet-follow.entity';
import { PostLikeEntity } from '../interactions/entities/post-like.entity';
import { PostPetLinkEntity } from '../posts/entities/post-pet-link.entity';
import { PostEntity } from '../posts/entities/post.entity';
import { SafetyService } from '../safety/safety.service';
import { CreatePetDto, UpdatePetDto } from './dto/pet.dto';
import {
  PetEntity,
  PetGender,
  PetSocialStatus,
  PetSpecies,
} from './entities/pet.entity';
import { PetsService } from './pets.service';

describe('Pet DTO validation', () => {
  it('should accept valid extended profile fields and http(s) or null avatarUrl', async () => {
    const dto = plainToInstance(CreatePetDto, {
      nickname: 'Mochi',
      species: PetSpecies.CAT,
      tags: ['贪吃', '爱晒太阳'],
      personality: '粘人精',
      socialStatus: PetSocialStatus.FRIENDLY_ALL,
      todayMood: '开心晒太阳',
      avatarUrl:
        'http://127.0.0.1:3000/api/v1/media/local-files/avatars/2026/12/a.jpg',
    });
    const errors = await validate(dto);
    expect(errors).toHaveLength(0);

    const nullDto = plainToInstance(UpdatePetDto, {
      personality: null,
      socialStatus: null,
      todayMood: null,
      avatarUrl: null,
    });
    expect(await validate(nullDto)).toHaveLength(0);
  });

  it('should reject tags exceeding max count or max item length', async () => {
    const tooMany = plainToInstance(CreatePetDto, {
      nickname: 'Mochi',
      tags: Array.from({ length: 11 }, (_, i) => `tag-${i}`),
    });
    const tooManyErrors = await validate(tooMany);
    expect(tooManyErrors.some((e) => e.property === 'tags')).toBe(true);

    const tooLong = plainToInstance(CreatePetDto, {
      nickname: 'Mochi',
      tags: ['a'.repeat(25)],
    });
    const tooLongErrors = await validate(tooLong);
    expect(tooLongErrors.some((e) => e.property === 'tags')).toBe(true);
  });

  it('should reject invalid socialStatus enum and non-http(s) avatarUrl', async () => {
    const invalidSocial = plainToInstance(UpdatePetDto, {
      socialStatus: 'super_friendly',
    });
    const socialErrors = await validate(invalidSocial);
    expect(socialErrors.some((e) => e.property === 'socialStatus')).toBe(true);

    for (const badUrl of [
      'ftp://example.com/a.jpg',
      'javascript:alert(1)',
      '/relative/avatar.jpg',
      '',
    ]) {
      const invalidAvatar = plainToInstance(UpdatePetDto, {
        avatarUrl: badUrl,
      });
      const avatarErrors = await validate(invalidAvatar);
      expect(avatarErrors.some((e) => e.property === 'avatarUrl')).toBe(true);
    }
  });
});

describe('PetsService profile extension', () => {
  function createFixture() {
    const storedPets = new Map<string, PetEntity>();
    const petRepo = {
      create: jest.fn((input: Partial<PetEntity>) =>
        Object.assign(new PetEntity(), input),
      ),
      save: jest.fn((pet: PetEntity) => {
        if (!pet.id) pet.id = 'pet-1';
        storedPets.set(pet.id, pet);
        return Promise.resolve(pet);
      }),
      find: jest.fn(({ where }: { where: { ownerId: number } }) =>
        Promise.resolve(
          Array.from(storedPets.values()).filter(
            (p) => p.ownerId === where.ownerId,
          ),
        ),
      ),
      findOne: jest.fn(({ where }: { where: { id: string } }) =>
        Promise.resolve(storedPets.get(where.id) ?? null),
      ),
      manager: {
        transaction: jest.fn(
          async (work: (manager: EntityManager) => Promise<PetEntity>) => {
            const qb = {
              petId: '',
              where: jest.fn(function (
                this: { petId: string },
                _sql: string,
                params: { petId: string },
              ) {
                this.petId = params.petId;
                return this;
              }),
              setLock: jest.fn().mockReturnThis(),
              getOne: jest.fn(function (this: { petId: string }) {
                return Promise.resolve(storedPets.get(this.petId) ?? null);
              }),
            };
            const manager = {
              getRepository: jest.fn(() => ({
                createQueryBuilder: jest.fn(() => qb),
              })),
              save: jest.fn((_entity: unknown, pet: PetEntity) => {
                storedPets.set(pet.id, pet);
                return Promise.resolve(pet);
              }),
            } as unknown as EntityManager;
            return work(manager);
          },
        ),
      },
    } as unknown as Repository<PetEntity>;

    const postRepo = {
      createQueryBuilder: jest.fn(() => ({
        innerJoin: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getCount: jest.fn().mockResolvedValue(2),
      })),
    } as unknown as Repository<PostEntity>;

    const followRepo = {
      findOne: jest.fn().mockResolvedValue(null),
    } as unknown as Repository<PetFollowEntity>;

    const safetyService = {
      getBlockedUserIds: jest.fn().mockResolvedValue([]),
    } as unknown as SafetyService;

    const service = new PetsService(
      petRepo,
      postRepo,
      {} as Repository<PostPetLinkEntity>,
      {} as Repository<PostLikeEntity>,
      followRepo,
      safetyService,
    );

    return { service, storedPets };
  }

  it('should create a pet with normalized extended fields and auto-set todayMoodUpdatedAt', async () => {
    const { service } = createFixture();
    const before = Date.now();
    const created = await service.create(7, {
      nickname: '  豆包 ',
      species: PetSpecies.DOG,
      breed: '柯基',
      gender: PetGender.MALE,
      tags: [' 贪吃 ', '爱晒太阳', '贪吃', '   '],
      personality: ' 社牛 ',
      socialStatus: PetSocialStatus.FRIENDLY_PEOPLE,
      todayMood: ' 想出去玩 ',
      avatarUrl: 'https://cdn.mettage.com/avatars/2026/12/doubao.jpg',
    });
    const after = Date.now();

    expect(created.tags).toEqual(['贪吃', '爱晒太阳']);
    expect(created.personality).toBe('社牛');
    expect(created.socialStatus).toBe(PetSocialStatus.FRIENDLY_PEOPLE);
    expect(created.todayMood).toBe('想出去玩');
    expect(created.todayMoodUpdatedAt).toBeInstanceOf(Date);
    expect(created.todayMoodUpdatedAt!.getTime()).toBeGreaterThanOrEqual(
      before,
    );
    expect(created.todayMoodUpdatedAt!.getTime()).toBeLessThanOrEqual(after);
    expect(created.avatarUrl).toBe(
      'https://cdn.mettage.com/avatars/2026/12/doubao.jpg',
    );
  });

  it('should default extended fields safely when omitted on create', async () => {
    const { service } = createFixture();
    const created = await service.create(7, { nickname: 'Mochi' });

    expect(created.tags).toEqual([]);
    expect(created.personality).toBeNull();
    expect(created.socialStatus).toBeNull();
    expect(created.todayMood).toBeNull();
    expect(created.todayMoodUpdatedAt).toBeNull();
    expect(created.avatarUrl).toBeNull();
  });

  it('should update todayMood timestamp, clear mood on null/empty, and preserve mood when omitted', async () => {
    const { service } = createFixture();
    const created = await service.create(7, { nickname: 'Mochi' });

    const withMood = await service.update(created.id, 7, {
      tags: ['粘人', '干饭王'],
      personality: '慢热乖巧',
      socialStatus: PetSocialStatus.CAUTIOUS,
      todayMood: '干饭中',
      avatarUrl: 'https://cdn.mettage.com/avatars/2026/12/mochi.jpg',
    });
    expect(withMood.tags).toEqual(['粘人', '干饭王']);
    expect(withMood.personality).toBe('慢热乖巧');
    expect(withMood.socialStatus).toBe(PetSocialStatus.CAUTIOUS);
    expect(withMood.todayMood).toBe('干饭中');
    expect(withMood.todayMoodUpdatedAt).toBeInstanceOf(Date);
    const savedTimestamp = withMood.todayMoodUpdatedAt;

    const untouchedMood = await service.update(created.id, 7, {
      breed: '银渐层',
    });
    expect(untouchedMood.todayMood).toBe('干饭中');
    expect(untouchedMood.todayMoodUpdatedAt).toBe(savedTimestamp);

    const clearedByEmpty = await service.update(created.id, 7, {
      todayMood: '   ',
      avatarUrl: null,
    });
    expect(clearedByEmpty.todayMood).toBeNull();
    expect(clearedByEmpty.todayMoodUpdatedAt).toBeNull();
    expect(clearedByEmpty.avatarUrl).toBeNull();

    await service.update(created.id, 7, { todayMood: '困困' });
    const clearedByNull = await service.update(created.id, 7, {
      todayMood: null,
    });
    expect(clearedByNull.todayMood).toBeNull();
    expect(clearedByNull.todayMoodUpdatedAt).toBeNull();
  });

  it('should return extended fields in findMine and findDetail', async () => {
    const { service } = createFixture();
    const created = await service.create(7, {
      nickname: '豆包',
      tags: ['粘人'],
      personality: '粘人精',
      socialStatus: PetSocialStatus.FRIENDLY_ALL,
      todayMood: '开心晒太阳',
    });

    const mine = await service.findMine(7);
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({
      tags: ['粘人'],
      personality: '粘人精',
      socialStatus: PetSocialStatus.FRIENDLY_ALL,
      todayMood: '开心晒太阳',
    });

    const detail = await service.findDetail(created.id, 7);
    expect(detail).toMatchObject({
      tags: ['粘人'],
      personality: '粘人精',
      socialStatus: PetSocialStatus.FRIENDLY_ALL,
      todayMood: '开心晒太阳',
      postCount: 2,
      isFollowing: false,
    });
  });
});
