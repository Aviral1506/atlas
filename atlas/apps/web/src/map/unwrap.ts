import type { Feature, MultiPolygon, Polygon } from "geojson";

/**
 * Shapes over the date line arrive with longitudes that leap from 180 to -180,
 * which draws as a smear across the map. Let them run past 180 instead.
 */
export function unwrapDateLine<P>(shape: Feature<Polygon | MultiPolygon, P>): Feature<Polygon | MultiPolygon, P> {
  const { geometry } = shape;
  const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  const coordinates = polygons.map((rings) => {
    let start: number | undefined;
    return rings.map((ring) => {
      let previous = start;
      return ring.map((point) => {
        let lng = point[0]!;
        if (previous !== undefined) lng -= Math.round((lng - previous) / 360) * 360;
        previous = lng;
        start ??= lng;
        return [lng, point[1]!];
      });
    });
  });
  // Pick the copy whose centre is on the ordinary map.
  for (const rings of coordinates) {
    const lngs = rings[0]!.map(([lng]) => lng!);
    const middle = (Math.min(...lngs) + Math.max(...lngs)) / 2;
    const shift = -Math.round(middle / 360) * 360;
    if (shift) for (const ring of rings) for (const point of ring) point[0]! += shift;
  }
  return { ...shape, geometry: { type: "MultiPolygon", coordinates } };
}
