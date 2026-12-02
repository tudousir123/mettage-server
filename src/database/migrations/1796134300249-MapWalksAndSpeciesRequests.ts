import { MigrationInterface, QueryRunner } from 'typeorm';
import { REPRESENTATIVE_SPOTS } from '../../map/data/representative-spots';

export class MapWalksAndSpeciesRequests1796134300249 implements MigrationInterface {
  name = 'MapWalksAndSpeciesRequests1796134300249';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "walk_sessions" ("postId" uuid, "caption" text NOT NULL, "publicPhotoSpots" jsonb NOT NULL, "photoSpots" jsonb NOT NULL, "publicRoutePoints" jsonb NOT NULL, "routePoints" jsonb NOT NULL, "trimHomePrivacy" boolean NOT NULL, "visibility" character varying NOT NULL, "durationSeconds" integer NOT NULL, "distanceMeters" double precision NOT NULL, "endedAt" TIMESTAMP WITH TIME ZONE NOT NULL, "startedAt" TIMESTAMP WITH TIME ZONE NOT NULL, "petIds" jsonb NOT NULL, "ownerId" integer NOT NULL, "id" uuid NOT NULL DEFAULT uuid_generate_v4(), "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "CHK_walk_sessions_pets" CHECK (jsonb_typeof("petIds") = 'array' AND jsonb_array_length("petIds") BETWEEN 1 AND 10), CONSTRAINT "CHK_walk_sessions_metrics" CHECK ("distanceMeters" BETWEEN 0 AND 200000 AND "durationSeconds" BETWEEN 0 AND 604800 AND "endedAt" >= "startedAt"), CONSTRAINT "CHK_walk_sessions_visibility" CHECK (visibility IN ('public', 'private')), CONSTRAINT "PK_2bb7cf78c7db6c1a1fc7f127f17" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_walk_sessions_post" ON "walk_sessions" ("postId") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_walk_sessions_owner" ON "walk_sessions" ("ownerId", "createdAt") `,
    );
    await queryRunner.query(
      `CREATE TABLE "species_requests" ("status" character varying NOT NULL DEFAULT 'pending', "note" text NOT NULL, "speciesName" text NOT NULL, "ownerId" integer NOT NULL, "id" uuid NOT NULL DEFAULT uuid_generate_v4(), "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "CHK_species_requests_status" CHECK (status = 'pending'), CONSTRAINT "PK_b9396d3a3c1d653a6015598720b" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_species_requests_owner" ON "species_requests" ("ownerId", "createdAt") `,
    );
    await queryRunner.query(
      `CREATE TABLE "pet_spots_osm" ("externalId" text NOT NULL, "attribution" text NOT NULL, "tags" jsonb NOT NULL DEFAULT '[]'::jsonb, "petFriendlyNotes" text NOT NULL, "city" text NOT NULL, "address" text NOT NULL, "longitude" double precision NOT NULL, "latitude" double precision NOT NULL, "category" text NOT NULL, "name" text NOT NULL, "id" uuid NOT NULL DEFAULT uuid_generate_v4(), "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_a2eb56f24ea1b4eefd73a7af50a" UNIQUE ("externalId"), CONSTRAINT "CHK_pet_spots_osm_category" CHECK (category IN ('park', 'cafe', 'hospital', 'shop')), CONSTRAINT "CHK_pet_spots_osm_coordinates" CHECK ("latitude" BETWEEN -90 AND 90 AND "longitude" BETWEEN -180 AND 180), CONSTRAINT "PK_edf02a954fb220e704b55da6eb5" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_pet_spots_osm_category" ON "pet_spots_osm" ("category") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_pet_spots_osm_longitude" ON "pet_spots_osm" ("longitude") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_pet_spots_osm_latitude" ON "pet_spots_osm" ("latitude") `,
    );
    await queryRunner.query(
      `CREATE TABLE "pet_spots_curated" ("status" character varying NOT NULL DEFAULT 'pending', "ownerId" integer, "attribution" text NOT NULL, "tags" jsonb NOT NULL DEFAULT '[]'::jsonb, "petFriendlyNotes" text NOT NULL, "city" text NOT NULL, "address" text NOT NULL, "longitude" double precision NOT NULL, "latitude" double precision NOT NULL, "category" text NOT NULL, "name" text NOT NULL, "id" uuid NOT NULL DEFAULT uuid_generate_v4(), "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "CHK_pet_spots_curated_status" CHECK (status IN ('pending', 'approved')), CONSTRAINT "CHK_pet_spots_curated_category" CHECK (category IN ('park', 'cafe', 'hospital', 'shop')), CONSTRAINT "CHK_pet_spots_curated_coordinates" CHECK ("latitude" BETWEEN -90 AND 90 AND "longitude" BETWEEN -180 AND 180), CONSTRAINT "PK_6b388455f8846e6d38d2e10cbc7" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_pet_spots_curated_owner" ON "pet_spots_curated" ("ownerId", "createdAt") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_pet_spots_curated_category" ON "pet_spots_curated" ("category") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_pet_spots_curated_longitude" ON "pet_spots_curated" ("longitude") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_pet_spots_curated_latitude" ON "pet_spots_curated" ("latitude") `,
    );
    await queryRunner.query(
      `ALTER TABLE "walk_sessions" ADD CONSTRAINT "FK_832960fd093142920f2856ebccc" FOREIGN KEY ("postId") REFERENCES "post"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "walk_sessions" ADD CONSTRAINT "FK_7901d96329b3eb0b21945de29ea" FOREIGN KEY ("ownerId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "species_requests" ADD CONSTRAINT "FK_48453f623852b26d31923af99e9" FOREIGN KEY ("ownerId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "pet_spots_curated" ADD CONSTRAINT "FK_ba230734d4a9999b0a006b9c309" FOREIGN KEY ("ownerId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    // Immutable, independently sourced curated starter data. No OSM imports.
    for (const spot of REPRESENTATIVE_SPOTS) {
      await queryRunner.query(
        `INSERT INTO "pet_spots_curated"
          ("id", "name", "category", "latitude", "longitude", "address", "city",
           "petFriendlyNotes", "tags", "attribution", "ownerId", "status")
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,NULL,'approved')`,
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
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "pet_spots_curated" DROP CONSTRAINT "FK_ba230734d4a9999b0a006b9c309"`,
    );
    await queryRunner.query(
      `ALTER TABLE "species_requests" DROP CONSTRAINT "FK_48453f623852b26d31923af99e9"`,
    );
    await queryRunner.query(
      `ALTER TABLE "walk_sessions" DROP CONSTRAINT "FK_7901d96329b3eb0b21945de29ea"`,
    );
    await queryRunner.query(
      `ALTER TABLE "walk_sessions" DROP CONSTRAINT "FK_832960fd093142920f2856ebccc"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_pet_spots_curated_latitude"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_pet_spots_curated_longitude"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_pet_spots_curated_category"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_pet_spots_curated_owner"`,
    );
    await queryRunner.query(`DROP TABLE "pet_spots_curated"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_pet_spots_osm_latitude"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_pet_spots_osm_longitude"`,
    );
    await queryRunner.query(`DROP INDEX "public"."IDX_pet_spots_osm_category"`);
    await queryRunner.query(`DROP TABLE "pet_spots_osm"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_species_requests_owner"`);
    await queryRunner.query(`DROP TABLE "species_requests"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_walk_sessions_owner"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_walk_sessions_post"`);
    await queryRunner.query(`DROP TABLE "walk_sessions"`);
  }
}
