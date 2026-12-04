import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import {
  applyKeysetCursor,
  buildCursorPage,
} from '../common/utils/cursor-pagination';
import { PetEntity } from '../pets/entities/pet.entity';
import { PetSpotCuratedEntity } from './entities/pet-spot-curated.entity';
import { PetSpotReviewEntity } from './entities/pet-spot-review.entity';
import {
  CreateSpotReviewDto,
  SpotReviewsQueryDto,
} from './dto/spot-review.dto';
import { CreateSpotDto, SpotCategory, SpotQueryDto } from './dto/spot.dto';

export interface SpotReviewSummary {
  averageRating: number | null;
  reviewCount: number;
}

export interface SpotReviewAuthorPet {
  id: string;
  nickname: string;
  avatarUrl: string | null;
  avatarColorHex: string;
}

export interface HydratedSpotReview {
  id: string;
  spotId: string;
  authorUserId: number;
  authorPetId: string | null;
  authorPet: SpotReviewAuthorPet | null;
  rating: number;
  content: string;
  createdAt: Date;
}

export interface PetSpotDto {
  id: string;
  name: string;
  category: SpotCategory;
  source: 'osm' | 'curated';
  latitude: number;
  longitude: number;
  address: string;
  city: string;
  petFriendlyNotes: string;
  tags: string[];
  attribution: string;
  averageRating: number | null;
  reviewCount: number;
  distanceMeters?: number;
}

@Injectable()
export class MapService {
  constructor(
    private readonly db: DataSource,
    @InjectRepository(PetSpotReviewEntity)
    private readonly reviewRepo: Repository<PetSpotReviewEntity>,
    @InjectRepository(PetEntity)
    private readonly petRepo: Repository<PetEntity>,
  ) {}

  async find(
    query: SpotQueryDto,
    viewer?: number,
  ): Promise<{ items: PetSpotDto[] }> {
    if ((query.lat == null) !== (query.lng == null)) {
      throw new BadRequestException('lat and lng must be supplied together');
    }
    const args: unknown[] = [];
    const bind = (value: unknown) => {
      args.push(value);
      return `$${args.length}`;
    };
    const predicates: string[] = [];
    const curatedPredicate = `(status='approved' OR "ownerId"=${bind(viewer ?? null)})`;
    if (query.category) predicates.push(`category=${bind(query.category)}`);
    if (query.source) predicates.push(`source=${bind(query.source)}`);
    let distance = 'NULL::double precision';
    if (query.lat != null && query.lng != null) {
      const lat = bind(query.lat);
      const lng = bind(query.lng);
      const radius = query.radiusMeters ?? 5000;
      // Conservative indexed bounds: never exclude a point inside the spherical radius.
      const latDelta = radius / 111000;
      predicates.push(
        `latitude BETWEEN ${bind(Math.max(-90, query.lat - latDelta))} AND ${bind(Math.min(90, query.lat + latDelta))}`,
      );
      const maxAbsLat = Math.min(90, Math.abs(query.lat) + latDelta);
      const lngDelta =
        maxAbsLat === 90
          ? 180
          : Math.min(180, latDelta / Math.cos((maxAbsLat * Math.PI) / 180));
      // At the date line or a pole, the latitude bound and exact distance remain valid.
      if (query.lng - lngDelta >= -180 && query.lng + lngDelta <= 180) {
        predicates.push(
          `longitude BETWEEN ${bind(query.lng - lngDelta)} AND ${bind(query.lng + lngDelta)}`,
        );
      }
      distance = `12742017.6 * asin(sqrt(least(1.0,greatest(0.0,power(sin(radians(latitude-${lat})/2),2)+cos(radians(${lat}))*cos(radians(latitude))*power(sin(radians(longitude-${lng})/2),2)))))`;
    }
    const columns =
      'id,name,category,latitude,longitude,address,city,"petFriendlyNotes",tags,attribution';
    const radiusPredicate =
      query.lat != null
        ? `WHERE "distanceMeters" <= ${bind(query.radiusMeters ?? 5000)}`
        : '';
    // Source tables remain separate: a union is a read projection, never an OSM import into curated.
    const sql = `SELECT * FROM (SELECT spots.*,${distance} AS "distanceMeters" FROM (
      SELECT ${columns},'osm' AS source FROM pet_spots_osm UNION ALL
      SELECT ${columns},'curated' AS source FROM pet_spots_curated WHERE ${curatedPredicate}
    ) spots ${predicates.length ? `WHERE ${predicates.join(' AND ')}` : ''}) nearby ${radiusPredicate}
    ORDER BY "distanceMeters" ASC NULLS LAST,city,name,id LIMIT ${bind(query.limit ?? 50)}`;
    const rows: (Omit<
      PetSpotDto,
      'distanceMeters' | 'averageRating' | 'reviewCount'
    > & {
      distanceMeters: number | null;
    })[] = await this.db.query(sql, args);

    const summaryMap = await this.getReviewSummaryMap(
      rows.map((row) => row.id),
    );

    return {
      items: rows.map(({ distanceMeters, ...spot }) => {
        const stats = summaryMap.get(spot.id) ?? {
          averageRating: null,
          reviewCount: 0,
        };
        const base: PetSpotDto = {
          ...spot,
          averageRating: stats.averageRating,
          reviewCount: stats.reviewCount,
        };
        return distanceMeters == null ? base : { ...base, distanceMeters };
      }),
    };
  }

  async create(
    ownerId: number,
    dto: CreateSpotDto,
  ): Promise<PetSpotDto & { status: 'pending' }> {
    return this.db.transaction(async (manager) => {
      // Serialize against account erasure before inserting another personal record.
      const users: { id: number }[] = await manager.query(
        'SELECT id FROM "user" WHERE id=$1 AND "deletedAt" IS NULL FOR SHARE',
        [ownerId],
      );
      if (!users.length) throw new UnauthorizedException();
      const row = await manager.getRepository(PetSpotCuratedEntity).save({
        ...dto,
        ownerId,
        status: 'pending',
        address: dto.address ?? '',
        city: dto.city ?? '',
        petFriendlyNotes: dto.petFriendlyNotes ?? '',
        tags: dto.tags ?? [],
        attribution: 'Mettage community recommendation (pending review)',
      });
      const {
        id,
        name,
        latitude,
        longitude,
        address,
        city,
        petFriendlyNotes,
        tags,
        attribution,
      } = row;
      return {
        id,
        name,
        category: dto.category,
        latitude,
        longitude,
        address,
        city,
        petFriendlyNotes,
        tags,
        attribution,
        source: 'curated',
        status: 'pending',
        averageRating: null,
        reviewCount: 0,
      };
    });
  }

  async listReviews(
    spotId: string,
    query: SpotReviewsQueryDto,
    viewer?: number,
  ): Promise<{
    summary: SpotReviewSummary;
    data: HydratedSpotReview[];
    nextCursor: string | null;
    hasMore: boolean;
  }> {
    await this.ensureSpotAccessible(spotId, viewer);

    const limit = query.limit ?? 20;
    const qb = this.reviewRepo
      .createQueryBuilder('review')
      .where('review.spotId = :spotId', { spotId })
      .andWhere('review.deletedAt IS NULL');

    applyKeysetCursor(qb, 'review', query.cursor, 'DESC');

    const [rows, summary] = await Promise.all([
      qb
        .orderBy('review.createdAt', 'DESC')
        .addOrderBy('review.id', 'DESC')
        .take(limit + 1)
        .getMany(),
      this.getReviewSummary(spotId),
    ]);

    const page = buildCursorPage(rows, limit);
    const petIds = Array.from(
      new Set(
        page.data
          .map((review) => review.authorPetId)
          .filter((id): id is string => Boolean(id)),
      ),
    );
    const pets = petIds.length
      ? await this.petRepo.find({ where: { id: In(petIds) } })
      : [];
    const petMap = new Map<string, SpotReviewAuthorPet>();
    for (const pet of pets) {
      petMap.set(pet.id, this.toAuthorPet(pet));
    }

    return {
      summary,
      data: page.data.map((review) => ({
        id: review.id,
        spotId: review.spotId,
        authorUserId: review.authorUserId,
        authorPetId: review.authorPetId,
        authorPet: review.authorPetId
          ? (petMap.get(review.authorPetId) ?? null)
          : null,
        rating: review.rating,
        content: review.content,
        createdAt: review.createdAt,
      })),
      nextCursor: page.nextCursor,
      hasMore: page.hasMore,
    };
  }

  async createReview(
    spotId: string,
    authorUserId: number,
    dto: CreateSpotReviewDto,
  ): Promise<{
    review: HydratedSpotReview;
    summary: SpotReviewSummary;
  }> {
    await this.ensureSpotAccessible(spotId, authorUserId);

    let authorPet: SpotReviewAuthorPet | null = null;
    if (dto.authorPetId) {
      const pet = await this.petRepo.findOne({
        where: { id: dto.authorPetId },
      });
      if (!pet) {
        throw new NotFoundException('Pet not found');
      }
      if (pet.ownerId !== authorUserId) {
        throw new ForbiddenException('You do not own this pet');
      }
      authorPet = this.toAuthorPet(pet);
    }

    return this.db.transaction(async (manager) => {
      const users: { id: number }[] = await manager.query(
        'SELECT id FROM "user" WHERE id=$1 AND "deletedAt" IS NULL FOR SHARE',
        [authorUserId],
      );
      if (!users.length) throw new UnauthorizedException();

      const reviewRepo = manager.getRepository(PetSpotReviewEntity);
      const saved = await reviewRepo.save(
        reviewRepo.create({
          spotId,
          authorUserId,
          authorPetId: dto.authorPetId ?? null,
          rating: dto.rating,
          content: dto.content,
        }),
      );

      const summary = await this.getReviewSummary(spotId, manager);

      return {
        review: {
          id: saved.id,
          spotId: saved.spotId,
          authorUserId: saved.authorUserId,
          authorPetId: saved.authorPetId,
          authorPet,
          rating: saved.rating,
          content: saved.content,
          createdAt: saved.createdAt,
        },
        summary,
      };
    });
  }

  private async ensureSpotAccessible(
    spotId: string,
    viewer?: number,
  ): Promise<void> {
    const rows: { id: string }[] = await this.db.query(
      `SELECT id FROM pet_spots_osm WHERE id = $1
       UNION ALL
       SELECT id FROM pet_spots_curated WHERE id = $1 AND (status = 'approved' OR "ownerId" = $2)
       LIMIT 1`,
      [spotId, viewer ?? null],
    );
    if (!rows.length) {
      throw new NotFoundException('Spot not found');
    }
  }

  private async getReviewSummaryMap(
    spotIds: string[],
  ): Promise<Map<string, SpotReviewSummary>> {
    const result = new Map<string, SpotReviewSummary>();
    if (!spotIds.length) {
      return result;
    }
    const rows: {
      spotId: string;
      averageRating: number | string | null;
      reviewCount: number | string;
    }[] = await this.db.query(
      `SELECT "spotId",
              ROUND(AVG(rating)::numeric, 1)::double precision AS "averageRating",
              COUNT(*)::int AS "reviewCount"
       FROM pet_spot_reviews
       WHERE "spotId" = ANY($1::uuid[]) AND "deletedAt" IS NULL
       GROUP BY "spotId"`,
      [spotIds],
    );
    for (const row of rows) {
      const reviewCount = Number(row.reviewCount) || 0;
      const averageRating =
        reviewCount > 0 && row.averageRating != null
          ? Number(row.averageRating)
          : null;
      result.set(row.spotId, { averageRating, reviewCount });
    }
    return result;
  }

  private async getReviewSummary(
    spotId: string,
    manager?: EntityManager,
  ): Promise<SpotReviewSummary> {
    const executor = manager ?? this.db;
    const rows: {
      averageRating: number | string | null;
      reviewCount: number | string;
    }[] = await executor.query(
      `SELECT ROUND(AVG(rating)::numeric, 1)::double precision AS "averageRating",
              COUNT(*)::int AS "reviewCount"
       FROM pet_spot_reviews
       WHERE "spotId" = $1 AND "deletedAt" IS NULL`,
      [spotId],
    );
    const row = rows[0];
    const reviewCount = row ? Number(row.reviewCount) || 0 : 0;
    const averageRating =
      reviewCount > 0 && row?.averageRating != null
        ? Number(row.averageRating)
        : null;
    return { averageRating, reviewCount };
  }

  private toAuthorPet(pet: PetEntity): SpotReviewAuthorPet {
    return {
      id: pet.id,
      nickname: pet.nickname,
      avatarUrl: pet.avatarUrl,
      avatarColorHex: pet.avatarColorHex,
    };
  }
}
