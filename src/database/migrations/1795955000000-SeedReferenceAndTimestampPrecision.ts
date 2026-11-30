import { MigrationInterface, QueryRunner } from 'typeorm';

export class SeedReferenceAndTimestampPrecision1795955000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `INSERT INTO "role" ("id", "name") VALUES (1, 'Admin'), (2, 'User') ON CONFLICT ("id") DO NOTHING`,
    );
    await queryRunner.query(
      `INSERT INTO "status" ("id", "name") VALUES (1, 'Active'), (2, 'Inactive') ON CONFLICT ("id") DO NOTHING`,
    );
    for (const table of ['post', 'comment', 'post_pet_link']) {
      await queryRunner.query(
        `ALTER TABLE "${table}" ALTER COLUMN "createdAt" TYPE TIMESTAMP(3)`,
      );
    }
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    for (const table of ['post', 'comment', 'post_pet_link']) {
      await queryRunner.query(
        `ALTER TABLE "${table}" ALTER COLUMN "createdAt" TYPE TIMESTAMP`,
      );
    }
  }
}
