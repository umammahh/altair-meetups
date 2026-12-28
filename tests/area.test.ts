import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { closePools, owner } from './helpers.ts';

after(closePools);

type Point = { lat: number; lng: number };
type Area = Point & { radius: number };

// Written separately from the SQL on purpose: haversine distance in metres.
const distance = (a: Point, b: Point) => {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 2 * 6_371_009 * Math.asin(Math.min(1, Math.sqrt(h)));
};

const areasFor = async (points: Point[]): Promise<Area[]> =>
  (await owner.query(
    `select a.center_lat as lat, a.center_lng as lng, a.radius_m as radius
     from unnest($1::float8[], $2::float8[]) with ordinality p(lat, lng, n)
     cross join lateral app.approximate_area(p.lat, p.lng) a order by p.n`,
    [points.map((p) => p.lat), points.map((p) => p.lng)],
  )).rows;

async function check(label: string, points: Point[]) {
  const areas = await areasFor(points);
  assert.equal(areas.length, points.length);
  let nearest = Infinity;
  let farthest = 0;
  points.forEach((point, i) => {
    const area = areas[i]!;
    const d = distance(point, area);
    nearest = Math.min(nearest, d);
    farthest = Math.max(farthest, d);
    const where = `${label} ${JSON.stringify(point)} is ${d.toFixed(1)} m from its centre`;
    assert.ok(area.radius >= 300, where);
    assert.ok(d <= area.radius, `${where}: outside the circle`);
    assert.ok(d >= 49, `${where}: too close to the centre`);
    assert.ok(Math.abs(area.lat) <= 90 && Math.abs(area.lng) <= 180, `${label}: invalid centre`);
  });
  return `${label}: ${points.length} points, ${nearest.toFixed(1)} to ${farthest.toFixed(1)} m`;
}

const between = (min: number, max: number) => min + Math.random() * (max - min);
const random = (n: number, lat: [number, number], lng: [number, number]) =>
  Array.from({ length: n }, () => ({ lat: between(...lat), lng: between(...lng) }));

test('the circle always contains the spot and is never centred on it', async (t) => {
  t.diagnostic(await check('seed places', [
    { lat: 40.012046, lng: -99.984517 }, { lat: 40.003318, lng: -99.979762 },
    { lat: 39.985239, lng: -100.009683 }, { lat: 39.999134, lng: -99.999461 },
  ]));
  t.diagnostic(await check('town', random(20_000, [39.95, 40.05], [-100.05, -99.95])));
  t.diagnostic(await check('world', random(20_000, [-90, 90], [-180, 180])));
  t.diagnostic(await check('far north', random(5_000, [80, 90], [-180, 180])));
  t.diagnostic(await check('last 2 km to the poles', [
    ...random(5_000, [89.98, 90], [-180, 180]), ...random(5_000, [-90, -89.98], [-180, 180]),
  ]));
  t.diagnostic(await check('date line', [
    ...random(2_000, [-60, 60], [179.99, 180]), ...random(2_000, [-60, 60], [-180, -179.99]),
  ]));
  t.diagnostic(await check('exact extremes', [
    { lat: 0, lng: 0 }, { lat: 90, lng: 0 }, { lat: -90, lng: 0 },
    { lat: 0, lng: 180 }, { lat: 0, lng: -180 }, { lat: 45, lng: 180 },
  ]));
});

test('square edges and corners are still inside', async (t) => {
  const row = 600 / 111195;
  const edges = Array.from({ length: 2_000 }, (_, i) => 7_300 + i).flatMap((n) =>
    [-1e-9, 0, 1e-9].map((nudge) => ({ lat: n * row + nudge, lng: between(-180, 180) })));
  t.diagnostic(await check('row edges', edges));
});

test('every spot in a square gives the same circle, so it reveals nothing more', async () => {
  const row = 600 / 111195;
  const south = Math.floor(40 / row) * row;
  const middle = (await areasFor([{ lat: south + row / 2, lng: -100 }]))[0]!;
  const halfWidth = 290 / (111195 * Math.cos(40 * Math.PI / 180));
  const areas = await areasFor(random(
    2_000, [south + row * 0.001, south + row * 0.999],
    [middle.lng - halfWidth, middle.lng + halfWidth],
  ));
  assert.equal(new Set(areas.map((a) => JSON.stringify(a))).size, 1);
});
