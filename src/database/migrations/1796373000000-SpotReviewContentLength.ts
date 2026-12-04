import { MigrationInterface, QueryRunner } from 'typeorm';

/** Keep review length enforced for writes that bypass the HTTP DTO layer. */
export class SpotReviewContentLength1796373000000 implements MigrationInterface {
  name = 'SpotReviewContentLength1796373000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "pet_spot_reviews"
       ADD CONSTRAINT "CHK_pet_spot_reviews_content_length"
       CHECK (char_length("content") BETWEEN 1 AND 500)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "pet_spot_reviews"
       DROP CONSTRAINT IF EXISTS "CHK_pet_spot_reviews_content_length"`,
    );
  }
}
