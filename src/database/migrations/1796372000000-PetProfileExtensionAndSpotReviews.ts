import { MigrationInterface, QueryRunner } from 'typeorm';
import { HOTEL_REPRESENTATIVE_SPOTS } from '../../map/data/representative-spots';

export class PetProfileExtensionAndSpotReviews1796372000000 implements MigrationInterface {
  name = 'PetProfileExtensionAndSpotReviews1796372000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Pet profile extended fields (backward-compatible)
    await queryRunner.query(
      `ALTER TABLE "pet" ADD COLUMN IF NOT EXISTS "tags" jsonb NOT NULL DEFAULT '[]'::jsonb`,
    );
    await queryRunner.query(
      `ALTER TABLE "pet" ADD COLUMN IF NOT EXISTS "personality" character varying(80)`,
    );
    await queryRunner.query(
      `ALTER TABLE "pet" ADD COLUMN IF NOT EXISTS "socialStatus" character varying(32)`,
    );
    await queryRunner.query(
      `ALTER TABLE "pet" ADD COLUMN IF NOT EXISTS "todayMood" character varying(60)`,
    );
    await queryRunner.query(
      `ALTER TABLE "pet" ADD COLUMN IF NOT EXISTS "todayMoodUpdatedAt" TIMESTAMP WITH TIME ZONE`,
    );

    // 2. Allow 'hotel' category on curated & osm pet spots
    await queryRunner.query(
      `ALTER TABLE "pet_spots_curated" DROP CONSTRAINT IF EXISTS "CHK_pet_spots_curated_category"`,
    );
    await queryRunner.query(
      `ALTER TABLE "pet_spots_curated" ADD CONSTRAINT "CHK_pet_spots_curated_category" CHECK (category IN ('park', 'cafe', 'hospital', 'shop', 'hotel'))`,
    );
    await queryRunner.query(
      `ALTER TABLE "pet_spots_osm" DROP CONSTRAINT IF EXISTS "CHK_pet_spots_osm_category"`,
    );
    await queryRunner.query(
      `ALTER TABLE "pet_spots_osm" ADD CONSTRAINT "CHK_pet_spots_osm_category" CHECK (category IN ('park', 'cafe', 'hospital', 'shop', 'hotel'))`,
    );

    // 3. Seed representative pet-friendly hotels idempotently
    for (const spot of HOTEL_REPRESENTATIVE_SPOTS) {
      await queryRunner.query(
        `INSERT INTO "pet_spots_curated"
          ("id", "name", "category", "latitude", "longitude", "address", "city",
           "petFriendlyNotes", "tags", "attribution", "ownerId", "status")
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,NULL,'approved')
         ON CONFLICT ("id") DO NOTHING`,
        [
          spot.id,
          spot.name,
          spot.category,
          spot.latitude,
          spot.longitude,
          spot.address,
          spot.city,
          spot.petFriendlyNotes,
          JSON.stringify(spot.tags),
          spot.attribution,
        ],
      );
    }

    // 4. Create pet_spot_reviews table
    await queryRunner.query(
      `CREATE TABLE "pet_spot_reviews" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "spotId" uuid NOT NULL,
        "authorUserId" integer NOT NULL,
        "authorPetId" uuid,
        "rating" smallint NOT NULL,
        "content" text NOT NULL,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        "deletedAt" TIMESTAMP,
        CONSTRAINT "CHK_pet_spot_reviews_rating" CHECK ("rating" BETWEEN 1 AND 5),
        CONSTRAINT "PK_pet_spot_reviews_id" PRIMARY KEY ("id")
      )`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_pet_spot_reviews_spot" ON "pet_spot_reviews" ("spotId")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_pet_spot_reviews_spot_created" ON "pet_spot_reviews" ("spotId", "createdAt")`,
    );
    await queryRunner.query(
      `ALTER TABLE "pet_spot_reviews" ADD CONSTRAINT "FK_pet_spot_reviews_author_user" FOREIGN KEY ("authorUserId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "pet_spot_reviews" ADD CONSTRAINT "FK_pet_spot_reviews_author_pet" FOREIGN KEY ("authorPetId") REFERENCES "pet"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "pet_spot_reviews" DROP CONSTRAINT IF EXISTS "FK_pet_spot_reviews_author_pet"`,
    );
    await queryRunner.query(
      `ALTER TABLE "pet_spot_reviews" DROP CONSTRAINT IF EXISTS "FK_pet_spot_reviews_author_user"`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "public"."IDX_pet_spot_reviews_spot_created"`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "public"."IDX_pet_spot_reviews_spot"`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "pet_spot_reviews"`);

    for (const spot of HOTEL_REPRESENTATIVE_SPOTS) {
      await queryRunner.query(
        `DELETE FROM "pet_spots_curated" WHERE "id" = $1`,
        [spot.id],
      );
    }

    await queryRunner.query(
      `ALTER TABLE "pet_spots_osm" DROP CONSTRAINT IF EXISTS "CHK_pet_spots_osm_category"`,
    );
    await queryRunner.query(
      `ALTER TABLE "pet_spots_osm" ADD CONSTRAINT "CHK_pet_spots_osm_category" CHECK (category IN ('park', 'cafe', 'hospital', 'shop'))`,
    );
    await queryRunner.query(
      `ALTER TABLE "pet_spots_curated" DROP CONSTRAINT IF EXISTS "CHK_pet_spots_curated_category"`,
    );
    await queryRunner.query(
      `ALTER TABLE "pet_spots_curated" ADD CONSTRAINT "CHK_pet_spots_curated_category" CHECK (category IN ('park', 'cafe', 'hospital', 'shop'))`,
    );

    await queryRunner.query(
      `ALTER TABLE "pet" DROP COLUMN IF EXISTS "todayMoodUpdatedAt"`,
    );
    await queryRunner.query(
      `ALTER TABLE "pet" DROP COLUMN IF EXISTS "todayMood"`,
    );
    await queryRunner.query(
      `ALTER TABLE "pet" DROP COLUMN IF EXISTS "socialStatus"`,
    );
    await queryRunner.query(
      `ALTER TABLE "pet" DROP COLUMN IF EXISTS "personality"`,
    );
    await queryRunner.query(`ALTER TABLE "pet" DROP COLUMN IF EXISTS "tags"`);
  }
}
