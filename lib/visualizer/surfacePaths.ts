import { CutoutShape, Point2D, SurfaceConfig } from "./catalog";

function polygonToSvgPath(points: readonly Point2D[]): string {
  if (points.length === 0) return "";
  const [first, ...rest] = points;
  const segments = rest.map(([x, y]) => `L ${x} ${y}`).join(" ");
  return `M ${first[0]} ${first[1]} ${segments} Z`;
}

function cutoutToSvgPath(cutout: CutoutShape): string {
  if (cutout.kind === "rect") {
    const { x, y, width, height } = cutout;
    return `M ${x} ${y} h ${width} v ${height} h ${-width} Z`;
  }
  if (cutout.kind === "circle") {
    const { cx, cy, r } = cutout;
    return `M ${cx + r} ${cy} A ${r} ${r} 0 1 0 ${cx - r} ${cy} A ${r} ${r} 0 1 0 ${cx + r} ${cy} Z`;
  }
  return polygonToSvgPath(cutout.points);
}

/**
 * Converts a SurfaceConfig (all polygon regions and fixture cutouts in
 * 1280x720 scene space) into an SVG path string suitable for fillRule="evenodd".
 */
export function buildSurfaceSvgPath(surface: SurfaceConfig): string {
  const parts: string[] = [];
  for (const region of surface.regions) {
    parts.push(polygonToSvgPath(region.points));
    if (region.cutouts) {
      for (const cutout of region.cutouts) {
        parts.push(cutoutToSvgPath(cutout));
      }
    }
  }
  return parts.join(" ");
}
