import { DataSource, EntityManager, Repository } from 'typeorm';
import { PetEntity, PetGender, PetSpecies } from '../pets/entities/pet.entity';
import { PostEntity, PostVisibility } from '../posts/entities/post.entity';
import { SafetyService } from '../safety/safety.service';
import { UserEntity } from '../users/infrastructure/persistence/relational/entities/user.entity';
import { CommentEntity } from './entities/comment.entity';
import { InteractionsService } from './interactions.service';

describe('InteractionsService authorPet serialization', () => {
  const samplePet = Object.assign(new PetEntity(), {
    id: 'pet-1',
    ownerId: 7,
    nickname: '豆包',
    species: PetSpecies.DOG,
    breed: '柯基',
    gender: PetGender.MALE,
    avatarUrl: 'https://cdn.mettage.com/avatars/2026/12/doubao.jpg',
    avatarColorHex: '#5B9A8B',
    todayMood: '开心晒太阳',
  });

  const samplePost = Object.assign(new PostEntity(), {
    id: 'post-1',
    authorUserId: 7,
    authorPetId: 'pet-1',
    visibility: PostVisibility.PUBLIC,
  });

  function createService() {
    const commentRow = Object.assign(new CommentEntity(), {
      id: 'comment-1',
      postId: 'post-1',
      authorUserId: 7,
      authorPetId: 'pet-1',
      content: '好可爱！',
      createdAt: new Date('2026-12-04T08:00:00.000Z'),
    });

    const commentQb = {
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      addOrderBy: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([commentRow]),
    };

    const commentRepo = {
      createQueryBuilder: jest.fn(() => commentQb),
    } as unknown as Repository<CommentEntity>;

    const postRepo = {
      findOne: jest.fn().mockResolvedValue(samplePost),
    } as unknown as Repository<PostEntity>;

    const petRepo = {
      findOne: jest.fn().mockResolvedValue(samplePet),
      find: jest.fn().mockResolvedValue([samplePet]),
    } as unknown as Repository<PetEntity>;

    const safetyService = {
      getBlockedUserIds: jest.fn().mockResolvedValue([]),
    } as unknown as SafetyService;

    const dataSource = {
      transaction: jest.fn(
        async (work: (manager: EntityManager) => Promise<CommentEntity>) => {
          const manager = {
            getRepository: jest.fn((entity: unknown) => {
              if (entity === UserEntity) {
                return {
                  createQueryBuilder: jest.fn(() => ({
                    where: jest.fn().mockReturnThis(),
                    setLock: jest.fn().mockReturnThis(),
                    getOne: jest.fn().mockResolvedValue({ id: 7 }),
                  })),
                };
              }
              return {
                createQueryBuilder: jest.fn(() => ({
                  where: jest.fn().mockReturnThis(),
                  orderBy: jest.fn().mockReturnThis(),
                  setLock: jest.fn().mockReturnThis(),
                  getMany: jest.fn().mockResolvedValue([samplePet]),
                })),
              };
            }),
            create: jest.fn((_entity: unknown, data: Partial<CommentEntity>) =>
              Object.assign(new CommentEntity(), data),
            ),
            save: jest.fn((_entity: unknown, comment: CommentEntity) =>
              Promise.resolve(
                Object.assign(comment, {
                  id: 'comment-2',
                  createdAt: new Date('2026-12-04T08:01:00.000Z'),
                }),
              ),
            ),
            createQueryBuilder: jest.fn(() => ({
              update: jest.fn().mockReturnThis(),
              set: jest.fn().mockReturnThis(),
              where: jest.fn().mockReturnThis(),
              execute: jest.fn().mockResolvedValue({ affected: 1 }),
            })),
          } as unknown as EntityManager;
          return work(manager);
        },
      ),
    } as unknown as DataSource;

    return new InteractionsService(
      commentRepo,
      postRepo,
      petRepo,
      safetyService,
      dataSource,
    );
  }

  it('should include complete authorPet fields including todayMood in listComments', async () => {
    const service = createService();
    const res = await service.listComments('post-1', 7, { limit: 20 });

    expect(res.data).toHaveLength(1);
    expect(res.data[0].authorPet).toEqual({
      id: 'pet-1',
      ownerId: 7,
      nickname: '豆包',
      species: PetSpecies.DOG,
      breed: '柯基',
      gender: PetGender.MALE,
      avatarUrl: 'https://cdn.mettage.com/avatars/2026/12/doubao.jpg',
      avatarColorHex: '#5B9A8B',
      todayMood: '开心晒太阳',
    });
  });

  it('should include complete authorPet fields including todayMood in addComment', async () => {
    const service = createService();
    const comment = await service.addComment('post-1', 7, {
      petId: 'pet-1',
      content: '一起去草坪玩！',
    });

    expect(comment.authorPet).toEqual({
      id: 'pet-1',
      ownerId: 7,
      nickname: '豆包',
      species: PetSpecies.DOG,
      breed: '柯基',
      gender: PetGender.MALE,
      avatarUrl: 'https://cdn.mettage.com/avatars/2026/12/doubao.jpg',
      avatarColorHex: '#5B9A8B',
      todayMood: '开心晒太阳',
    });
  });
});
