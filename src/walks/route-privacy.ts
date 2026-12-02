/** WGS-84 coordinates throughout; no GCJ-02 transformation on the server. */
export interface RoutePoint {
  lat: number;
  lng: number;
  timestamp?: string;
}
export interface PhotoSpot {
  lat: number;
  lng: number;
  mediaUrl: string;
  objectKey?: string;
}
const R = 6371008.8;
const rad = (n: number) => (n * Math.PI) / 180;
const deltaLng = (n: number) => ((n + 540) % 360) - 180;
export function haversine(a: RoutePoint, b: RoutePoint): number {
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) *
      Math.cos(rad(b.lat)) *
      Math.sin(rad(deltaLng(b.lng - a.lng)) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(Math.min(1, Math.max(0, h))));
}
export function routeLength(points: RoutePoint[]): number {
  return points.slice(1).reduce((d, p, i) => d + haversine(points[i], p), 0);
}
function bearing(a: RoutePoint, b: RoutePoint): number {
  const dl = rad(deltaLng(b.lng - a.lng));
  return Math.atan2(
    Math.sin(dl) * Math.cos(rad(b.lat)),
    Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) -
      Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(dl),
  );
}
/** Shortest spherical distance to a geodesic segment, including polar/dateline traces. */
export function segmentDistance(
  p: RoutePoint,
  a: RoutePoint,
  b: RoutePoint,
): number {
  const length = haversine(a, b) / R;
  const d = haversine(a, p) / R;
  if (length < 1e-12) return d * R;
  const angle = bearing(a, p) - bearing(a, b);
  const along = Math.atan2(Math.sin(d) * Math.cos(angle), Math.cos(d));
  if (along < 0 || along > length)
    return Math.min(haversine(p, a), haversine(p, b));
  return (
    Math.abs(
      Math.asin(Math.max(-1, Math.min(1, Math.sin(d) * Math.sin(angle)))),
    ) * R
  );
}
/** Iterative Ramer-Douglas-Peucker, metre tolerance; keeps endpoints and turns. */
export function simplifyRoute(
  points: RoutePoint[],
  tolerance = 5,
  homes: RoutePoint[] = [],
): RoutePoint[] {
  if (points.length < 3) return points.map((p) => ({ ...p }));
  const keep = new Set([0, points.length - 1]);
  const stack: [number, number][] = [[0, points.length - 1]];
  let calculations = 0;
  while (stack.length) {
    const [a, b] = stack.pop()!;
    if (b - a < 2) continue;
    // Bound adversarial zigzag cost; retaining points is always privacy-safe.
    if (calculations + b - a > 250000) {
      for (let i = a; i <= b; i++) keep.add(i);
      continue;
    }
    calculations += b - a;
    let max = tolerance,
      at = -1;
    for (let i = a + 1; i < b; i++) {
      const d = segmentDistance(points[i], points[a], points[b]);
      if (d > max) {
        max = d;
        at = i;
      }
    }
    // Never draw a simplification shortcut through a protected home circle.
    if (
      at < 0 &&
      homes.some((h) => segmentDistance(h, points[a], points[b]) < 301)
    )
      at = Math.floor((a + b) / 2);
    if (at >= 0) {
      keep.add(at);
      stack.push([a, at], [at, b]);
    }
  }
  return [...keep].sort((a, b) => a - b).map((i) => ({ ...points[i] }));
}
function interpolate(a: RoutePoint, b: RoutePoint, t: number): RoutePoint {
  const distance = haversine(a, b) / R;
  if (distance < 1e-12) return { lat: a.lat, lng: a.lng };
  const angle = bearing(a, b),
    step = distance * t;
  const lat = Math.asin(
    Math.max(
      -1,
      Math.min(
        1,
        Math.sin(rad(a.lat)) * Math.cos(step) +
          Math.cos(rad(a.lat)) * Math.sin(step) * Math.cos(angle),
      ),
    ),
  );
  const lng =
    rad(a.lng) +
    Math.atan2(
      Math.sin(angle) * Math.sin(step) * Math.cos(rad(a.lat)),
      Math.cos(step) - Math.sin(rad(a.lat)) * Math.sin(lat),
    );
  return { lat: (lat * 180) / Math.PI, lng: deltaLng((lng * 180) / Math.PI) };
}
/** Trim by travelled distance, and suppress revisits to either endpoint's 300m circle.
 * Return one contiguous safe section, never join across hidden segments. Short
 * walks expose no coordinates (a precise centre would also reveal the home).
 */
export function publicRoute(points: RoutePoint[], trim = true): RoutePoint[] {
  if (!trim) return simplifyRoute(points).map(({ lat, lng }) => ({ lat, lng }));
  const total = routeLength(points);
  if (
    total <= 600 ||
    total > 200000 ||
    points.length < 2 ||
    points.length > 10000
  )
    return [];
  const homes = [points[0], points[points.length - 1]];
  let travelled = 0,
    best: RoutePoint[] = [],
    current: RoutePoint[] = [];
  let bestLength = 0;
  const finish = () => {
    const length = routeLength(current);
    if (length > bestLength) {
      best = current;
      bestLength = length;
    }
    current = [];
  };
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i],
      distance = haversine(a, b);
    // Interpolation also handles sparse client traces without disclosing endpoints.
    const steps = Math.max(1, Math.ceil(distance / 25));
    for (let j = i === 1 ? 0 : 1; j <= steps; j++) {
      const p = interpolate(a, b, j / steps),
        d = travelled + (distance * j) / steps;
      const safe =
        d >= 301 &&
        d <= total - 301 &&
        homes.every((h) => haversine(h, p) >= 301) &&
        (!current.length ||
          homes.every(
            (h) => segmentDistance(h, current[current.length - 1], p) >= 301,
          ));
      if (safe) current.push(p);
      else finish();
    }
    travelled += distance;
  }
  finish();
  return simplifyRoute(best, 5, homes);
}
export function publicPhotos(
  photos: PhotoSpot[],
  route: RoutePoint[],
  visible: RoutePoint[],
  trim: boolean,
): PhotoSpot[] {
  if (!trim) return photos.map((p) => ({ ...p }));
  if (visible.length < 2 || route.length < 2) return [];
  return photos.filter(
    (p) =>
      haversine(p, route[0]) >= 301 &&
      haversine(p, route[route.length - 1]) >= 301 &&
      visible.slice(1).some((b, i) => segmentDistance(p, visible[i], b) <= 50),
  );
}
