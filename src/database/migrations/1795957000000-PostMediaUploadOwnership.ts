import { MigrationInterface, QueryRunner } from 'typeorm';

export class PostMediaUploadOwnership1795957000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "post_media_upload" (
        "key" varchar(96) NOT NULL,
        "ownerUserId" integer NOT NULL,
        "postId" uuid,
        CONSTRAINT "PK_post_media_upload" PRIMARY KEY ("key"),
        CONSTRAINT "FK_post_media_upload_owner" FOREIGN KEY ("ownerUserId")
          REFERENCES "user"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_post_media_upload_post" FOREIGN KEY ("postId")
          REFERENCES "post"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      'CREATE INDEX "IDX_post_media_upload_post" ON "post_media_upload" ("postId")',
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "post_media_upload"');
  }
}
