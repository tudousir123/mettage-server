import { MigrationInterface, QueryRunner } from 'typeorm';

export class SafetyReportModeration1795956000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "safety_report"
        ADD COLUMN "reviewedByUserId" integer,
        ADD COLUMN "reviewedAt" timestamptz,
        ADD COLUMN "resolutionNote" text
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "safety_report"
        DROP COLUMN "resolutionNote",
        DROP COLUMN "reviewedAt",
        DROP COLUMN "reviewedByUserId"
    `);
  }
}
