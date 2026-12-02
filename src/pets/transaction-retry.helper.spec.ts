import { ForbiddenException } from '@nestjs/common';
import { EntityManager, QueryFailedError, Repository } from 'typeorm';
import { PetFollowEntity } from '../interactions/entities/pet-follow.entity';
import { PostLikeEntity } from '../interactions/entities/post-like.entity';
import { PostPetLinkEntity } from '../posts/entities/post-pet-link.entity';
import { PostEntity } from '../posts/entities/post.entity';
import { SafetyService } from '../safety/safety.service';
import { PetEntity } from './entities/pet.entity';
import { PetsService } from './pets.service';
import { softDeletePet } from './soft-delete-pet.helper';

jest.mock('./soft-delete-pet.helper');

function postgresError(code: string) {
  return new QueryFailedError(
    'UPDATE pets SET "followerCount" = "followerCount" - 1',
    [],
    Object.assign(new Error('database error'), { code }),
  );
}

describe('PetsService.remove transaction retry', () => {
  const deletePet = jest.mocked(softDeletePet);
  let transaction: jest.Mock;
  let service: PetsService;
  let events: string[];
  let managers: EntityManager[];

  beforeEach(() => {
    jest.useFakeTimers();
    deletePet.mockReset();
    events = [];
    managers = [];
    transaction = jest.fn(
      async (work: (manager: EntityManager) => Promise<void>) => {
        const manager = {} as EntityManager;
        managers.push(manager);
        events.push('begin');
        try {
          await work(manager);
          events.push('commit');
        } catch (error) {
          events.push('rollback');
          throw error;
        }
      },
    );
    service = new PetsService(
      { manager: { transaction } } as unknown as Repository<PetEntity>,
      {} as Repository<PostEntity>,
      {} as Repository<PostPetLinkEntity>,
      {} as Repository<PostLikeEntity>,
      {} as Repository<PetFollowEntity>,
      {} as SafetyService,
    );
  });

  afterEach(() => jest.useRealTimers());

  it('should roll back and rerun the complete deletion in a fresh transaction after a deadlock', async () => {
    deletePet
      .mockRejectedValueOnce(postgresError('40P01'))
      .mockResolvedValueOnce(undefined);
    const result = expect(service.remove('pet', 7)).resolves.toBeUndefined();
    await jest.advanceTimersByTimeAsync(0);
    expect(events).toEqual(['begin', 'rollback']);
    await jest.advanceTimersByTimeAsync(25);
    await result;
    expect(events).toEqual(['begin', 'rollback', 'begin', 'commit']);
    expect(transaction).toHaveBeenCalledTimes(2);
    expect(managers[0]).not.toBe(managers[1]);
    expect(deletePet).toHaveBeenNthCalledWith(1, managers[0], 'pet', 7);
    expect(deletePet).toHaveBeenNthCalledWith(2, managers[1], 'pet', 7);
  });

  it('should stop after three complete transaction attempts and return the last deadlock', async () => {
    const errors = [
      postgresError('40P01'),
      postgresError('40P01'),
      postgresError('40P01'),
    ];
    for (const error of errors) deletePet.mockRejectedValueOnce(error);
    const result = expect(service.remove('pet', 7)).rejects.toBe(errors[2]);
    await jest.runAllTimersAsync();
    await result;
    expect(transaction).toHaveBeenCalledTimes(3);
    expect(deletePet).toHaveBeenCalledTimes(3);
    expect(new Set(managers).size).toBe(3);
    expect(events).toEqual([
      'begin',
      'rollback',
      'begin',
      'rollback',
      'begin',
      'rollback',
    ]);
  });

  it.each([
    new ForbiddenException('You do not own this pet'),
    postgresError('23505'),
    postgresError('40001'),
    new Error('deadlock detected'),
  ])('should not retry non-deadlock errors: %s', async (error) => {
    deletePet.mockRejectedValueOnce(error);
    await expect(service.remove('pet', 7)).rejects.toBe(error);
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(events).toEqual(['begin', 'rollback']);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('should stop retrying if a later fresh transaction fails authorization', async () => {
    const forbidden = new ForbiddenException();
    deletePet
      .mockRejectedValueOnce(postgresError('40P01'))
      .mockRejectedValueOnce(forbidden);
    const result = expect(service.remove('pet', 7)).rejects.toBe(forbidden);
    await jest.runAllTimersAsync();
    await result;
    expect(transaction).toHaveBeenCalledTimes(2);
  });
});
