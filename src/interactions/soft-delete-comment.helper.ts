import { EntityManager } from 'typeorm';
import { PostEntity } from '../posts/entities/post.entity';
import { CommentEntity } from './entities/comment.entity';

export async function softDeleteComment(
  manager: EntityManager,
  postId: string,
  commentId: string,
): Promise<void> {
  const delRes = await manager
    .createQueryBuilder()
    .softDelete()
    .from(CommentEntity)
    .where('id = :commentId AND "postId" = :postId AND "deletedAt" IS NULL', {
      commentId,
      postId,
    })
    .execute();

  if ((delRes.affected ?? 0) > 0) {
    await manager
      .createQueryBuilder()
      .update(PostEntity)
      .set({ commentCount: () => 'GREATEST("commentCount" - 1, 0)' })
      .where('id = :postId', { postId })
      .execute();
  }
}
