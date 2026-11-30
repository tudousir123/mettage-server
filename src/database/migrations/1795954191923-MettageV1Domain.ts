import { MigrationInterface, QueryRunner } from 'typeorm';

export class MettageV1Domain1795954191923 implements MigrationInterface {
  name = 'MettageV1Domain1795954191923';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "user_block" ("blockerUserId" integer NOT NULL, "blockedUserId" integer NOT NULL, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_55a05ef02abff882a20db98f101" PRIMARY KEY ("blockerUserId", "blockedUserId"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "safety_report" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "reporterUserId" integer NOT NULL, "targetType" character varying(24) NOT NULL, "targetId" character varying(120) NOT NULL, "reason" character varying(100) NOT NULL, "details" text NOT NULL DEFAULT '', "status" character varying(24) NOT NULL DEFAULT 'pending', "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_724b9639fbc076d750f9273deeb" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_960da41f33387e8037e40ac3af" ON "safety_report" ("reporterUserId") `,
    );
    await queryRunner.query(
      `CREATE TABLE "pet" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "ownerId" integer NOT NULL, "nickname" character varying(60) NOT NULL, "species" character varying(16) NOT NULL DEFAULT 'cat', "breed" character varying(80) NOT NULL DEFAULT '', "gender" character varying(16) NOT NULL DEFAULT 'unspecified', "birthday" TIMESTAMP WITH TIME ZONE, "bio" text NOT NULL DEFAULT '', "avatarUrl" character varying(512), "avatarColorHex" character varying(16) NOT NULL DEFAULT '#E97D3F', "followerCount" integer NOT NULL DEFAULT '0', "followingCount" integer NOT NULL DEFAULT '0', "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "deletedAt" TIMESTAMP, CONSTRAINT "PK_b1ac2e88e89b9480e0c5b53fa60" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_20acc45f799c122ec3735a3b8b" ON "pet" ("ownerId") `,
    );
    await queryRunner.query(
      `CREATE TABLE "post" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "authorUserId" integer NOT NULL, "authorPetId" uuid NOT NULL, "content" text NOT NULL DEFAULT '', "mediaItems" jsonb NOT NULL DEFAULT '[]'::jsonb, "visibility" character varying(16) NOT NULL DEFAULT 'public', "locationTag" character varying(120) NOT NULL DEFAULT '', "likeCount" integer NOT NULL DEFAULT '0', "commentCount" integer NOT NULL DEFAULT '0', "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "deletedAt" TIMESTAMP, CONSTRAINT "PK_be5fda3aac270b134ff9c21cdee" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_e98ab4feed338171694c77fdcb" ON "post" ("authorUserId") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_post_author_pet_created_at" ON "post" ("authorPetId", "createdAt") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_post_visibility_created_at" ON "post" ("visibility", "createdAt") `,
    );
    await queryRunner.query(
      `CREATE TABLE "post_pet_link" ("postId" uuid NOT NULL, "petId" uuid NOT NULL, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_381284a104f8246f4500a97487f" PRIMARY KEY ("postId", "petId"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_post_pet_link_pet_created_at" ON "post_pet_link" ("petId", "createdAt") `,
    );
    await queryRunner.query(
      `CREATE TABLE "post_like" ("postId" uuid NOT NULL, "likerPetId" uuid NOT NULL, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_b1ea9dc5103b89dc17ac3195741" PRIMARY KEY ("postId", "likerPetId"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "pet_follow" ("followerPetId" uuid NOT NULL, "targetPetId" uuid NOT NULL, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_00f6185c641f2114baba5e7f037" PRIMARY KEY ("followerPetId", "targetPetId"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_c5429d6d0e7834696b4d4f24f5" ON "pet_follow" ("targetPetId") `,
    );
    await queryRunner.query(
      `CREATE TABLE "comment" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "postId" uuid NOT NULL, "authorUserId" integer NOT NULL, "authorPetId" uuid NOT NULL, "content" text NOT NULL, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "deletedAt" TIMESTAMP, CONSTRAINT "PK_0b0e4bbc8415ec426f87f3a88e2" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_comment_post_created_at" ON "comment" ("postId", "createdAt") `,
    );
    await queryRunner.query(
      `ALTER TABLE "user" ADD "displayName" character varying(80)`,
    );
    await queryRunner.query(
      `ALTER TABLE "user" ADD "handle" character varying(64)`,
    );
    await queryRunner.query(
      `ALTER TABLE "user" ADD CONSTRAINT "UQ_53197e5dba5dbaf94d29c8edbd3" UNIQUE ("handle")`,
    );
    await queryRunner.query(
      `ALTER TABLE "user" ADD "region" character varying(16) NOT NULL DEFAULT 'CN'`,
    );
    await queryRunner.query(
      `ALTER TABLE "user" ADD "locale" character varying(16) NOT NULL DEFAULT 'zh-Hans'`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_block" ADD CONSTRAINT "FK_2fdf581f9708cf6c2c68bfabcd9" FOREIGN KEY ("blockerUserId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_block" ADD CONSTRAINT "FK_f8d3ed19d5a271bb6025aedb8e7" FOREIGN KEY ("blockedUserId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "safety_report" ADD CONSTRAINT "FK_960da41f33387e8037e40ac3afa" FOREIGN KEY ("reporterUserId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "pet" ADD CONSTRAINT "FK_20acc45f799c122ec3735a3b8b1" FOREIGN KEY ("ownerId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "post" ADD CONSTRAINT "FK_e98ab4feed338171694c77fdcbd" FOREIGN KEY ("authorUserId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "post" ADD CONSTRAINT "FK_3dbfef23029ac213ca43764018a" FOREIGN KEY ("authorPetId") REFERENCES "pet"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "post_pet_link" ADD CONSTRAINT "FK_f0efcca81e042a26547352bf29e" FOREIGN KEY ("postId") REFERENCES "post"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "post_pet_link" ADD CONSTRAINT "FK_d325112a77edb7e571af1a897f7" FOREIGN KEY ("petId") REFERENCES "pet"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "post_like" ADD CONSTRAINT "FK_789b3f929eb3d8760419f87c8a9" FOREIGN KEY ("postId") REFERENCES "post"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "post_like" ADD CONSTRAINT "FK_f6bd3e780296678d0f8e0cbe629" FOREIGN KEY ("likerPetId") REFERENCES "pet"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "pet_follow" ADD CONSTRAINT "FK_2c02ec2a9de689f54a635f9ea73" FOREIGN KEY ("followerPetId") REFERENCES "pet"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "pet_follow" ADD CONSTRAINT "FK_c5429d6d0e7834696b4d4f24f58" FOREIGN KEY ("targetPetId") REFERENCES "pet"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "comment" ADD CONSTRAINT "FK_94a85bb16d24033a2afdd5df060" FOREIGN KEY ("postId") REFERENCES "post"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "comment" ADD CONSTRAINT "FK_4281174f108641dbdbe8ec124c2" FOREIGN KEY ("authorUserId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "comment" ADD CONSTRAINT "FK_fa1ba162c5007abe05a32840877" FOREIGN KEY ("authorPetId") REFERENCES "pet"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "comment" DROP CONSTRAINT "FK_fa1ba162c5007abe05a32840877"`,
    );
    await queryRunner.query(
      `ALTER TABLE "comment" DROP CONSTRAINT "FK_4281174f108641dbdbe8ec124c2"`,
    );
    await queryRunner.query(
      `ALTER TABLE "comment" DROP CONSTRAINT "FK_94a85bb16d24033a2afdd5df060"`,
    );
    await queryRunner.query(
      `ALTER TABLE "pet_follow" DROP CONSTRAINT "FK_c5429d6d0e7834696b4d4f24f58"`,
    );
    await queryRunner.query(
      `ALTER TABLE "pet_follow" DROP CONSTRAINT "FK_2c02ec2a9de689f54a635f9ea73"`,
    );
    await queryRunner.query(
      `ALTER TABLE "post_like" DROP CONSTRAINT "FK_f6bd3e780296678d0f8e0cbe629"`,
    );
    await queryRunner.query(
      `ALTER TABLE "post_like" DROP CONSTRAINT "FK_789b3f929eb3d8760419f87c8a9"`,
    );
    await queryRunner.query(
      `ALTER TABLE "post_pet_link" DROP CONSTRAINT "FK_d325112a77edb7e571af1a897f7"`,
    );
    await queryRunner.query(
      `ALTER TABLE "post_pet_link" DROP CONSTRAINT "FK_f0efcca81e042a26547352bf29e"`,
    );
    await queryRunner.query(
      `ALTER TABLE "post" DROP CONSTRAINT "FK_3dbfef23029ac213ca43764018a"`,
    );
    await queryRunner.query(
      `ALTER TABLE "post" DROP CONSTRAINT "FK_e98ab4feed338171694c77fdcbd"`,
    );
    await queryRunner.query(
      `ALTER TABLE "pet" DROP CONSTRAINT "FK_20acc45f799c122ec3735a3b8b1"`,
    );
    await queryRunner.query(
      `ALTER TABLE "safety_report" DROP CONSTRAINT "FK_960da41f33387e8037e40ac3afa"`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_block" DROP CONSTRAINT "FK_f8d3ed19d5a271bb6025aedb8e7"`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_block" DROP CONSTRAINT "FK_2fdf581f9708cf6c2c68bfabcd9"`,
    );
    await queryRunner.query(`ALTER TABLE "user" DROP COLUMN "locale"`);
    await queryRunner.query(`ALTER TABLE "user" DROP COLUMN "region"`);
    await queryRunner.query(
      `ALTER TABLE "user" DROP CONSTRAINT "UQ_53197e5dba5dbaf94d29c8edbd3"`,
    );
    await queryRunner.query(`ALTER TABLE "user" DROP COLUMN "handle"`);
    await queryRunner.query(`ALTER TABLE "user" DROP COLUMN "displayName"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_comment_post_created_at"`,
    );
    await queryRunner.query(`DROP TABLE "comment"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_c5429d6d0e7834696b4d4f24f5"`,
    );
    await queryRunner.query(`DROP TABLE "pet_follow"`);
    await queryRunner.query(`DROP TABLE "post_like"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_post_pet_link_pet_created_at"`,
    );
    await queryRunner.query(`DROP TABLE "post_pet_link"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_post_visibility_created_at"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_post_author_pet_created_at"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_e98ab4feed338171694c77fdcb"`,
    );
    await queryRunner.query(`DROP TABLE "post"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_20acc45f799c122ec3735a3b8b"`,
    );
    await queryRunner.query(`DROP TABLE "pet"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_960da41f33387e8037e40ac3af"`,
    );
    await queryRunner.query(`DROP TABLE "safety_report"`);
    await queryRunner.query(`DROP TABLE "user_block"`);
  }
}
