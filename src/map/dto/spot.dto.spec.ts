import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateSpotReviewDto, SpotReviewsQueryDto } from './spot-review.dto';
import { CreateSpotDto, SpotQueryDto } from './spot.dto';

describe('Map spot request validation', () => {
  it('should accept boundary WGS-84 coordinates, hotel category, and bounded query defaults', async () => {
    const query = plainToInstance(SpotQueryDto, {
      lat: '90',
      lng: '-180',
      category: 'hotel',
    });
    expect(await validate(query)).toEqual([]);
    expect(query).toMatchObject({
      lat: 90,
      lng: -180,
      category: 'hotel',
      radiusMeters: 5000,
      limit: 50,
    });
  });

  it.each([
    { lat: '', lng: '0' },
    { lat: ' ', lng: '0' },
    { lat: 'NaN', lng: '0' },
    { lat: '91', lng: '0' },
    { lat: '0', lng: '181' },
    { radiusMeters: '50001' },
    { radiusMeters: '0' },
    { limit: '101' },
    { limit: '0' },
    { limit: '2.5' },
    { category: 'arbitrary' },
    { source: 'untrusted' },
  ])('should reject invalid or excessive query %j', async (value) => {
    expect(
      (await validate(plainToInstance(SpotQueryDto, value))).length,
    ).toBeGreaterThan(0);
  });

  it('should trim a recommendation name without coercing submitted coordinates', async () => {
    const payload = {
      name: '  Example  ',
      category: 'park',
      latitude: 31.2,
      longitude: 121.4,
    };
    const dto = plainToInstance(CreateSpotDto, payload);
    expect(await validate(dto)).toEqual([]);
    expect(dto.name).toBe('Example');
    expect(
      (
        await validate(
          plainToInstance(CreateSpotDto, { ...payload, latitude: '31.2' }),
        )
      ).length,
    ).toBeGreaterThan(0);
  });

  it.each([
    { name: '   ' },
    { name: 'x'.repeat(121) },
    { latitude: Infinity },
    { tags: Array.from({ length: 21 }, () => 'tag') },
    { tags: ['x'.repeat(61)] },
    { tags: [false] },
    { petFriendlyNotes: 'x'.repeat(1001) },
  ])('should reject malformed recommendation fields %j', async (value) => {
    const dto = plainToInstance(CreateSpotDto, {
      name: 'Example',
      category: 'park',
      latitude: 31.2,
      longitude: 121.4,
      ...value,
    });
    expect((await validate(dto)).length).toBeGreaterThan(0);
  });

  it('should accept hotel category when creating a spot', async () => {
    const dto = plainToInstance(CreateSpotDto, {
      name: 'Kimpton Qiantan',
      category: 'hotel',
      latitude: 31.153,
      longitude: 121.482,
    });
    expect(await validate(dto)).toEqual([]);
  });
});

describe('Map spot review validation', () => {
  it('should accept valid review creation payload and trim content', async () => {
    const dto = plainToInstance(CreateSpotReviewDto, {
      rating: 5,
      content: '  草坪很大，对中型犬非常友好。  ',
      authorPetId: 'f17d9f10-ec01-4000-8000-000000000099',
    });
    expect(await validate(dto)).toEqual([]);
    expect(dto.content).toBe('草坪很大，对中型犬非常友好。');
  });

  it.each([
    { rating: 0, content: 'ok' },
    { rating: 6, content: 'ok' },
    { rating: 4.5, content: 'ok' },
    { rating: 5, content: '   ' },
    { rating: 5, content: 'x'.repeat(501) },
    { rating: 5, content: 'ok', authorPetId: 'not-a-uuid' },
  ])('should reject invalid review payload %j', async (payload) => {
    const dto = plainToInstance(CreateSpotReviewDto, payload);
    expect((await validate(dto)).length).toBeGreaterThan(0);
  });

  it('should reject a review whose trimmed content exceeds the database limit', async () => {
    const dto = plainToInstance(CreateSpotReviewDto, {
      rating: 5,
      content: ` ${'x'.repeat(501)} `,
    });
    expect((await validate(dto)).length).toBeGreaterThan(0);
  });

  it('should apply default pagination limit for review queries', async () => {
    const query = plainToInstance(SpotReviewsQueryDto, {});
    expect(await validate(query)).toEqual([]);
    expect(query.limit).toBe(20);
  });
});
