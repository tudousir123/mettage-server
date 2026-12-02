import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';

import { FindOptionsWhere, In, IsNull, Repository } from 'typeorm';
import { CommentEntity } from '../../../../../interactions/entities/comment.entity';
import { PetEntity } from '../../../../../pets/entities/pet.entity';
import { PostEntity } from '../../../../../posts/entities/post.entity';
import { SessionEntity } from '../../../../../session/infrastructure/persistence/relational/entities/session.entity';
import { UserEntity } from '../entities/user.entity';
import { NullableType } from '../../../../../utils/types/nullable.type';
import { FilterUserDto, SortUserDto } from '../../../../dto/query-user.dto';
import { User } from '../../../../domain/user';
import { UserRepository } from '../../user.repository';
import { UserMapper } from '../mappers/user.mapper';
import { IPaginationOptions } from '../../../../../utils/types/pagination-options';

@Injectable()
export class UsersRelationalRepository implements UserRepository {
  constructor(
    @InjectRepository(UserEntity)
    private readonly usersRepository: Repository<UserEntity>,
  ) {}

  async create(data: User): Promise<User> {
    const persistenceModel = UserMapper.toPersistence(data);
    const newEntity = await this.usersRepository.save(
      this.usersRepository.create(persistenceModel),
    );
    return UserMapper.toDomain(newEntity);
  }

  async findManyWithPagination({
    filterOptions,
    sortOptions,
    paginationOptions,
  }: {
    filterOptions?: FilterUserDto | null;
    sortOptions?: SortUserDto[] | null;
    paginationOptions: IPaginationOptions;
  }): Promise<User[]> {
    const where: FindOptionsWhere<UserEntity> = {};
    if (filterOptions?.roles?.length) {
      where.role = filterOptions.roles.map((role) => ({
        id: Number(role.id),
      }));
    }

    const entities = await this.usersRepository.find({
      skip: (paginationOptions.page - 1) * paginationOptions.limit,
      take: paginationOptions.limit,
      where: where,
      order: sortOptions?.reduce(
        (accumulator, sort) => ({
          ...accumulator,
          [sort.orderBy]: sort.order,
        }),
        {},
      ),
    });

    return entities.map((user) => UserMapper.toDomain(user));
  }

  async findById(id: User['id']): Promise<NullableType<User>> {
    const entity = await this.usersRepository.findOne({
      where: { id: Number(id) },
    });

    return entity ? UserMapper.toDomain(entity) : null;
  }

  existsById(id: User['id']): Promise<boolean> {
    return this.usersRepository.existsBy({ id, deletedAt: IsNull() });
  }

  findOwnedPets(id: User['id']): Promise<PetEntity[]> {
    return this.usersRepository.manager.find(PetEntity, {
      where: { ownerId: id },
      order: { createdAt: 'ASC' },
    });
  }

  async findByIds(ids: User['id'][]): Promise<User[]> {
    const entities = await this.usersRepository.find({
      where: { id: In(ids) },
    });

    return entities.map((user) => UserMapper.toDomain(user));
  }

  async findByEmail(email: User['email']): Promise<NullableType<User>> {
    if (!email) return null;

    const entity = await this.usersRepository.findOne({
      where: { email },
    });

    return entity ? UserMapper.toDomain(entity) : null;
  }

  async findBySocialIdAndProvider({
    socialId,
    provider,
  }: {
    socialId: User['socialId'];
    provider: User['provider'];
  }): Promise<NullableType<User>> {
    if (!socialId || !provider) return null;

    const entity = await this.usersRepository.findOne({
      where: { socialId, provider },
    });

    return entity ? UserMapper.toDomain(entity) : null;
  }

  async update(id: User['id'], payload: Partial<User>): Promise<User> {
    const entity = await this.usersRepository.findOne({
      where: { id: Number(id) },
    });

    if (!entity) {
      throw new Error('User not found');
    }

    const updatedEntity = await this.usersRepository.save(
      this.usersRepository.create(
        UserMapper.toPersistence({
          ...UserMapper.toDomain(entity),
          ...payload,
        }),
      ),
    );

    return UserMapper.toDomain(updatedEntity);
  }

  async remove(id: User['id']): Promise<void> {
    await this.usersRepository.softDelete(id);
  }

  async softDeleteAccount(id: User['id']): Promise<void> {
    await this.usersRepository.manager.transaction(async (manager) => {
      // The account row serializes concurrent deletions. An already deleted
      // account has completed this transaction, including counter updates.
      const account = await manager.softDelete(UserEntity, {
        id,
        deletedAt: IsNull(),
      });
      if (!account.affected) {
        return;
      }

      const deletedComments = await manager
        .createQueryBuilder()
        .softDelete()
        .from(CommentEntity)
        .where({ authorUserId: id, deletedAt: IsNull() })
        .returning(['postId'])
        .execute();

      const commentCounts = new Map<string, number>();
      for (const { postId } of deletedComments.raw as Array<{
        postId: string;
      }>) {
        commentCounts.set(postId, (commentCounts.get(postId) ?? 0) + 1);
      }
      for (const postId of Array.from(commentCounts.keys()).sort()) {
        await manager
          .createQueryBuilder()
          .update(PostEntity)
          .set({ commentCount: () => 'GREATEST("commentCount" - :count, 0)' })
          .where('id = :postId', { postId, count: commentCounts.get(postId) })
          .execute();
      }

      await manager.softDelete(PostEntity, {
        authorUserId: id,
        deletedAt: IsNull(),
      });
      await manager.softDelete(PetEntity, {
        ownerId: id,
        deletedAt: IsNull(),
      });
      // Erase precise location history and pending submissions on account closure.
      await manager.query('DELETE FROM walk_sessions WHERE "ownerId" = $1', [
        id,
      ]);
      await manager.query('DELETE FROM species_requests WHERE "ownerId" = $1', [
        id,
      ]);
      await manager.query(
        'DELETE FROM pet_spots_curated WHERE "ownerId" = $1',
        [id],
      );
      await manager.softDelete(SessionEntity, {
        user: { id },
        deletedAt: IsNull(),
      });
    });
  }
}
