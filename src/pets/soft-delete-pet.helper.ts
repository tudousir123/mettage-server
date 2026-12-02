import {
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { EntityManager, IsNull } from 'typeorm';
import { CommentEntity } from '../interactions/entities/comment.entity';
import { PetFollowEntity } from '../interactions/entities/pet-follow.entity';
import { PostLikeEntity } from '../interactions/entities/post-like.entity';
import { PostPetLinkEntity } from '../posts/entities/post-pet-link.entity';
import { PostEntity } from '../posts/entities/post.entity';
import { PetEntity } from './entities/pet.entity';
import { UserEntity } from '../users/infrastructure/persistence/relational/entities/user.entity';

/** Caller owns the transaction. Lock pets before posts, as post/walk writes do. */
export async function softDeletePet(
  manager: EntityManager,
  petId: string,
  ownerId: number,
): Promise<void> {
  const owner = await manager
    .getRepository(UserEntity)
    .createQueryBuilder('owner')
    .where('owner.id = :ownerId', { ownerId })
    .setLock('pessimistic_read')
    .getOne();
  if (!owner) throw new UnauthorizedException('Account is no longer active');

  // Lock all of this owner's pets in order: two concurrent deletions must not
  // reassign a shared timeline's author to a pet being deleted by the other.
  const pets = await manager
    .getRepository(PetEntity)
    .createQueryBuilder('pet')
    .where('pet.ownerId = :ownerId OR pet.id = :petId', { ownerId, petId })
    .orderBy('pet.id', 'ASC')
    .setLock('pessimistic_write')
    .getMany();
  const pet = pets.find((row) => row.id === petId);
  if (!pet) throw new NotFoundException('Pet not found');
  if (pet.ownerId !== ownerId) {
    throw new ForbiddenException('You do not own this pet');
  }

  const removedFollows = await manager
    .createQueryBuilder()
    .delete()
    .from(PetFollowEntity)
    .where('"followerPetId" = :petId OR "targetPetId" = :petId', { petId })
    .returning(['followerPetId', 'targetPetId'])
    .execute();
  const followCounts = new Map<
    string,
    { followers: number; following: number }
  >();
  for (const edge of removedFollows.raw as PetFollowEntity[]) {
    for (const [id, column] of [
      [edge.followerPetId, 'following'],
      [edge.targetPetId, 'followers'],
    ] as const) {
      const count = followCounts.get(id) ?? { followers: 0, following: 0 };
      count[column]++;
      followCounts.set(id, count);
    }
  }
  for (const id of Array.from(followCounts.keys()).sort()) {
    const count = followCounts.get(id)!;
    await manager
      .createQueryBuilder()
      .update(PetEntity)
      .set({
        followerCount: () => 'GREATEST("followerCount" - :followers, 0)',
        followingCount: () => 'GREATEST("followingCount" - :following, 0)',
      })
      .where('id = :id', { id, ...count })
      .execute();
  }

  const removedLikes = await manager
    .createQueryBuilder()
    .delete()
    .from(PostLikeEntity)
    .where({ likerPetId: petId })
    .returning(['postId'])
    .execute();
  const removedComments = await manager
    .createQueryBuilder()
    .softDelete()
    .from(CommentEntity)
    .where({ authorPetId: petId, deletedAt: IsNull() })
    .returning(['postId'])
    .execute();
  const postCounts = new Map<string, { likes: number; comments: number }>();
  for (const [rows, column] of [
    [removedLikes.raw as Array<{ postId: string }>, 'likes'],
    [removedComments.raw as Array<{ postId: string }>, 'comments'],
  ] as const) {
    for (const { postId } of rows) {
      const count = postCounts.get(postId) ?? { likes: 0, comments: 0 };
      count[column]++;
      postCounts.set(postId, count);
    }
  }
  for (const id of Array.from(postCounts.keys()).sort()) {
    const count = postCounts.get(id)!;
    await manager
      .createQueryBuilder()
      .update(PostEntity)
      .set({
        likeCount: () => 'GREATEST("likeCount" - :likes, 0)',
        commentCount: () => 'GREATEST("commentCount" - :comments, 0)',
      })
      .where('id = :id', { id, ...count })
      .execute();
  }

  const posts = await manager
    .getRepository(PostEntity)
    .createQueryBuilder('post')
    .where('post.authorPetId = :petId', { petId })
    .orderBy('post.id', 'ASC')
    .setLock('pessimistic_write')
    .getMany();
  for (const post of posts) {
    const remaining = await manager
      .getRepository(PostPetLinkEntity)
      .createQueryBuilder('link')
      .innerJoin(PetEntity, 'pet', 'pet.id = link.petId')
      .where('link.postId = :postId AND link.petId != :petId', {
        postId: post.id,
        petId,
      })
      .andWhere('pet.ownerId = :ownerId AND pet.deletedAt IS NULL', { ownerId })
      .orderBy('link.createdAt', 'ASC')
      .addOrderBy('link.petId', 'ASC')
      .getOne();
    if (remaining) {
      await manager.update(
        PostEntity,
        { id: post.id },
        { authorPetId: remaining.petId },
      );
    } else {
      await manager.softDelete(PostEntity, { id: post.id });
    }
  }
  await manager.delete(PostPetLinkEntity, { petId });

  // JSON arrays preserve the caller's multi-pet order. A sole-pet walk is
  // removed entirely rather than retaining location history without a pet.
  await manager.query(
    `DELETE FROM walk_sessions WHERE "ownerId" = $1 AND "petIds" @> $2::jsonb
       AND jsonb_array_length("petIds") = 1`,
    [ownerId, JSON.stringify([petId])],
  );
  await manager.query(
    `UPDATE walk_sessions SET "petIds" = "petIds" - $2::text, "updatedAt" = now()
       WHERE "ownerId" = $1 AND "petIds" @> $3::jsonb`,
    [ownerId, petId, JSON.stringify([petId])],
  );
  await manager.softDelete(PetEntity, { id: petId });
}
