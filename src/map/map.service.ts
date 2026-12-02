import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { PetSpotCuratedEntity } from './entities/pet-spot-curated.entity';
import { CreateSpotDto, SpotQueryDto, SpotCategory } from './dto/spot.dto';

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
  distanceMeters?: number;
}

@Injectable()
export class MapService {
  constructor(private readonly db: DataSource) {}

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
    const rows: (Omit<PetSpotDto, 'distanceMeters'> & {
      distanceMeters: number | null;
    })[] = await this.db.query(sql, args);
    return {
      items: rows.map(({ distanceMeters, ...spot }) =>
        distanceMeters == null ? spot : { ...spot, distanceMeters },
      ),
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
      };
    });
  }
}
