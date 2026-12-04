import {
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { PetEntity } from '../pets/entities/pet.entity';
import { PetSpotCuratedEntity } from './entities/pet-spot-curated.entity';
import { PetSpotReviewEntity } from './entities/pet-spot-review.entity';
import { MapService } from './map.service';

describe('MapService', () => {
  const spotId = 'f17d9f10-ec01-4000-8000-000000000013';
  const petId = '11111111-1111-4111-8111-111111111111';

  let db: {
    query: jest.Mock;
    transaction: jest.Mock;
  };
  let reviewRepo: {
    createQueryBuilder: jest.Mock;
  };
  let petRepo: {
    find: jest.Mock;
    findOne: jest.Mock;
  };
  let service: MapService;

  beforeEach(() => {
    db = {
      query: jest.fn(),
      transaction: jest.fn(),
    };
    reviewRepo = {
      createQueryBuilder: jest.fn(),
    };
    petRepo = {
      find: jest.fn(),
      findOne: jest.fn(),
    };
    service = new MapService(
      db as unknown as DataSource,
      reviewRepo as unknown as Repository<PetSpotReviewEntity>,
      petRepo as unknown as Repository<PetEntity>,
    );
  });

  describe('find', () => {
    it('should attach batch-aggregated rating stats and pass viewer id for pending UGC visibility', async () => {
      db.query
        .mockResolvedValueOnce([
          {
            id: spotId,
            name: 'Kimpton Qiantan',
            category: 'hotel',
            source: 'curated',
            latitude: 31.153,
            longitude: 121.482,
            address: '前滩大道199弄9号',
            city: '上海',
            petFriendlyNotes: '欢迎携宠入住',
            tags: ['pet-friendly-hotel'],
            attribution: 'Mettage editorial starter list (curated)',
            distanceMeters: null,
          },
          {
            id: 'f17d9f10-ec01-4000-8000-000000000014',
            name: 'Bellagio Shanghai',
            category: 'hotel',
            source: 'curated',
            latitude: 31.244,
            longitude: 121.487,
            address: '北苏州路188号',
            city: '上海',
            petFriendlyNotes: '宠物友好',
            tags: ['pet-friendly-hotel'],
            attribution: 'Mettage editorial starter list (curated)',
            distanceMeters: 320.5,
          },
        ])
        .mockResolvedValueOnce([
          {
            spotId,
            averageRating: 4.8,
            reviewCount: 3,
          },
        ]);

      const result = await service.find({ category: 'hotel', limit: 50 }, 7);

      expect(db.query).toHaveBeenCalledTimes(2);
      expect(db.query.mock.calls[0][1]).toContain(7);
      expect(db.query.mock.calls[0][1]).toContain('hotel');
      expect(db.query.mock.calls[1][0]).toContain('GROUP BY "spotId"');
      expect(db.query.mock.calls[1][1]).toEqual([
        [spotId, 'f17d9f10-ec01-4000-8000-000000000014'],
      ]);
      expect(result.items).toEqual([
        expect.objectContaining({
          id: spotId,
          category: 'hotel',
          averageRating: 4.8,
          reviewCount: 3,
        }),
        expect.objectContaining({
          id: 'f17d9f10-ec01-4000-8000-000000000014',
          averageRating: null,
          reviewCount: 0,
          distanceMeters: 320.5,
        }),
      ]);
    });

    it('should skip review summary query when no spots match', async () => {
      db.query.mockResolvedValueOnce([]);
      const result = await service.find({ category: 'hotel' });
      expect(result).toEqual({ items: [] });
      expect(db.query).toHaveBeenCalledTimes(1);
    });
  });

  describe('create', () => {
    it('should return newly created pending spot with null averageRating and 0 reviewCount', async () => {
      const saveMock = jest.fn().mockResolvedValue({
        id: spotId,
        name: 'My Pet Hotel',
        category: 'hotel',
        latitude: 31.2,
        longitude: 121.4,
        address: '测试地址',
        city: '上海',
        petFriendlyNotes: '允许大型犬',
        tags: ['dog-friendly'],
        attribution: 'Mettage community recommendation (pending review)',
      });
      const manager = {
        query: jest.fn().mockResolvedValue([{ id: 3 }]),
        getRepository: jest.fn((entity) => {
          if (entity === PetSpotCuratedEntity) {
            return { save: saveMock };
          }
          return {};
        }),
      };
      db.transaction.mockImplementation((cb: (m: EntityManager) => unknown) =>
        Promise.resolve(cb(manager as unknown as EntityManager)),
      );

      const created = await service.create(3, {
        name: 'My Pet Hotel',
        category: 'hotel',
        latitude: 31.2,
        longitude: 121.4,
        address: '测试地址',
        city: '上海',
        petFriendlyNotes: '允许大型犬',
        tags: ['dog-friendly'],
      });

      expect(created).toMatchObject({
        id: spotId,
        name: 'My Pet Hotel',
        category: 'hotel',
        source: 'curated',
        status: 'pending',
        averageRating: null,
        reviewCount: 0,
      });
    });

    it('should throw UnauthorizedException if owner user is missing or deleted', async () => {
      const manager = {
        query: jest.fn().mockResolvedValue([]),
      };
      db.transaction.mockImplementation((cb: (m: EntityManager) => unknown) =>
        Promise.resolve(cb(manager as unknown as EntityManager)),
      );

      await expect(
        service.create(99, {
          name: 'Ghost Spot',
          category: 'park',
          latitude: 31.2,
          longitude: 121.4,
        }),
      ).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('listReviews', () => {
    it('should throw NotFoundException when spot does not exist or is not accessible', async () => {
      db.query.mockResolvedValueOnce([]);
      await expect(service.listReviews(spotId, { limit: 20 })).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should pass the viewer to the spot visibility predicate', async () => {
      db.query.mockResolvedValueOnce([]);

      await expect(
        service.listReviews(spotId, { limit: 20 }, 42),
      ).rejects.toThrow(NotFoundException);

      expect(db.query).toHaveBeenCalledWith(
        expect.stringContaining('ownerId'),
        [spotId, 42],
      );
    });

    it('should return summary, hydrated reviews with authorPet, and cursor pagination metadata', async () => {
      const createdAt1 = new Date('2026-12-04T09:00:00.000Z');
      const createdAt2 = new Date('2026-12-04T08:00:00.000Z');
      db.query
        .mockResolvedValueOnce([{ id: spotId }])
        .mockResolvedValueOnce([{ averageRating: 4.5, reviewCount: 2 }]);

      const qb = {
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        addOrderBy: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue([
          {
            id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
            spotId,
            authorUserId: 3,
            authorPetId: petId,
            rating: 5,
            content: '很棒的宠物友好酒店',
            createdAt: createdAt1,
          },
          {
            id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
            spotId,
            authorUserId: 4,
            authorPetId: null,
            rating: 4,
            content: '设施干净',
            createdAt: createdAt2,
          },
        ]),
      };
      reviewRepo.createQueryBuilder.mockReturnValue(qb);
      petRepo.find.mockResolvedValueOnce([
        {
          id: petId,
          nickname: '豆包',
          avatarUrl: 'https://cdn.example.com/baozi.jpg',
          avatarColorHex: '#5B9A8B',
        },
      ]);

      const res = await service.listReviews(spotId, { limit: 1 }, 3);

      expect(res.summary).toEqual({ averageRating: 4.5, reviewCount: 2 });
      expect(res.hasMore).toBe(true);
      expect(res.nextCursor).toEqual(expect.any(String));
      expect(res.data).toEqual([
        {
          id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
          spotId,
          authorUserId: 3,
          authorPetId: petId,
          authorPet: {
            id: petId,
            nickname: '豆包',
            avatarUrl: 'https://cdn.example.com/baozi.jpg',
            avatarColorHex: '#5B9A8B',
          },
          rating: 5,
          content: '很棒的宠物友好酒店',
          createdAt: createdAt1,
        },
      ]);
    });
  });

  describe('createReview', () => {
    it('should throw NotFoundException when spot does not exist', async () => {
      db.query.mockResolvedValueOnce([]);
      await expect(
        service.createReview(spotId, 3, { rating: 5, content: 'Nice' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw ForbiddenException when authorPetId is owned by another user', async () => {
      db.query.mockResolvedValueOnce([{ id: spotId }]);
      petRepo.findOne.mockResolvedValueOnce({
        id: petId,
        ownerId: 999,
        nickname: '别人的猫',
        avatarUrl: null,
        avatarColorHex: '#E97D3F',
      });

      await expect(
        service.createReview(spotId, 3, {
          rating: 5,
          content: 'Nice',
          authorPetId: petId,
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should create a review with hydrated authorPet and return updated summary', async () => {
      const createdAt = new Date('2026-12-04T10:00:00.000Z');
      db.query.mockResolvedValueOnce([{ id: spotId }]);
      petRepo.findOne.mockResolvedValueOnce({
        id: petId,
        ownerId: 3,
        nickname: '豆包',
        avatarUrl: 'https://cdn.example.com/baozi.jpg',
        avatarColorHex: '#5B9A8B',
      });

      const txReviewRepo = {
        create: jest.fn((input: unknown) => input),
        save: jest.fn().mockResolvedValue({
          id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
          spotId,
          authorUserId: 3,
          authorPetId: petId,
          rating: 5,
          content: '房间有宠物窝和水碗',
          createdAt,
        }),
      };
      const manager = {
        query: jest
          .fn()
          .mockResolvedValueOnce([{ id: 3 }])
          .mockResolvedValueOnce([{ averageRating: 5, reviewCount: 1 }]),
        getRepository: jest.fn(() => txReviewRepo),
      };
      db.transaction.mockImplementation((cb: (m: EntityManager) => unknown) =>
        Promise.resolve(cb(manager as unknown as EntityManager)),
      );

      const res = await service.createReview(spotId, 3, {
        rating: 5,
        content: '房间有宠物窝和水碗',
        authorPetId: petId,
      });

      expect(res).toEqual({
        review: {
          id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
          spotId,
          authorUserId: 3,
          authorPetId: petId,
          authorPet: {
            id: petId,
            nickname: '豆包',
            avatarUrl: 'https://cdn.example.com/baozi.jpg',
            avatarColorHex: '#5B9A8B',
          },
          rating: 5,
          content: '房间有宠物窝和水碗',
          createdAt,
        },
        summary: {
          averageRating: 5,
          reviewCount: 1,
        },
      });
    });
  });
});
