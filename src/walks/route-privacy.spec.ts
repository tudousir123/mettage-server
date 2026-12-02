import {
  haversine,
  publicPhotos,
  publicRoute,
  routeLength,
  RoutePoint,
  segmentDistance,
  simplifyRoute,
} from './route-privacy';

const point = (east: number, north = 0): RoutePoint => ({
  lat: north / 111195.08,
  lng: east / 111195.08,
});
function expectSafe(points: RoutePoint[], homes: RoutePoint[]) {
  for (const p of points)
    for (const home of homes)
      expect(haversine(home, p)).toBeGreaterThanOrEqual(300);
  for (let i = 1; i < points.length; i++)
    for (const home of homes)
      expect(
        segmentDistance(home, points[i - 1], points[i]),
      ).toBeGreaterThanOrEqual(300);
}

describe('walk route privacy', () => {
  it('should retains endpoints and bends while compressing a straight trace', () => {
    const route = Array.from({ length: 101 }, (_, i) => point(i * 10));
    expect(simplifyRoute(route)).toEqual([route[0], route[100]]);
    expect(
      simplifyRoute([point(0), point(500, 500), point(1000)]),
    ).toHaveLength(3);
  });
  it('should reveals no precise coordinates for a short or stationary walk', () => {
    expect(publicRoute([point(0), point(599)])).toEqual([]);
    expect(publicRoute([point(0), point(0)])).toEqual([]);
    expect(publicRoute([])).toEqual([]);
    expect(publicRoute([point(0)])).toEqual([]);
  });
  it('should trims a sparse trace by actual metres, removes timestamps, keeps the original private trace intact', () => {
    const route = [
      { ...point(0), timestamp: '2026-12-01T00:00:00Z' },
      { ...point(1500), timestamp: '2026-12-01T00:30:00Z' },
    ];
    const visible = publicRoute(route);
    expect(visible.length).toBeGreaterThanOrEqual(2);
    expectSafe(visible, route);
    expect(routeLength(visible)).toBeGreaterThan(800);
    expect(visible.every((p) => !('timestamp' in p))).toBe(true);
    expect(route[0].lng).toBe(0);
  });
  it('should explicit opt-out allows endpoints', () => {
    const route = [point(0), point(500)];
    expect(publicRoute(route, false)).toEqual(route);
  });
  it('should does not connect safe sections across a revisit to the home', () => {
    const route = [point(0), point(1000), point(0), point(-1500), point(-2500)];
    const visible = publicRoute(route);
    expect(visible.length).toBeGreaterThanOrEqual(2);
    expectSafe(visible, [route[0], route[route.length - 1]]);
    expect(visible.every((p) => p.lng < 0)).toBe(true);
  });
  it('should preserves curved safe traces instead of simplifying through the protected circle', () => {
    const circle = Array.from({ length: 41 }, (_, i) =>
      point(
        305 * Math.cos((i * Math.PI) / 40),
        305 * Math.sin((i * Math.PI) / 40),
      ),
    );
    const result = simplifyRoute(circle, 10, [point(0)]);
    expectSafe(result, [point(0)]);
  });
  it('should handles longitude wrapping at the dateline and polar routes', () => {
    for (const route of [
      [
        { lat: 0, lng: 179.995 },
        { lat: 0, lng: -179.99 },
      ],
      [
        { lat: 89.99, lng: -30 },
        { lat: 89.99, lng: 30 },
      ],
    ]) {
      const visible = publicRoute(route);
      expect(visible.length).toBeGreaterThanOrEqual(2);
      expectSafe(visible, route);
      expect(visible.every((p) => p.lng >= -180 && p.lng <= 180)).toBe(true);
    }
  });
  it('should omits home/hidden/off-route photos and all photos on short walks', () => {
    const route = [point(0), point(2000)];
    const photos = [point(0), point(1000), point(2000), point(1000, 200)].map(
      (p, i) => ({ ...p, mediaUrl: `photo-${i}` }),
    );
    expect(
      publicPhotos(photos, route, publicRoute(route), true).map(
        (p) => p.mediaUrl,
      ),
    ).toEqual(['photo-1']);
    expect(publicPhotos(photos, [point(0), point(400)], [], true)).toEqual([]);
    expect(publicPhotos(photos, route, route, false)).toEqual(photos);
  });
});
