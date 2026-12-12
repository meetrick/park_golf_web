import type { GroundPoint, HoleDefinition, SurfaceKind } from '@park-golf/contracts';
import { distance2D, getHeightGridBounds } from '@park-golf/course-engine';

const SURFACE_FILL: Record<SurfaceKind, string> = {
  tee: '#a7d98b',
  fairway: '#6fb35b',
  rough: '#4b8640',
  green: '#84cc6c',
  sand: '#e6d39c',
  water: '#5ca9d6',
};

interface CoursePreviewSvgProps {
  readonly hole: HoleDefinition;
}

function toPointsAttr(points: readonly GroundPoint[]): string {
  return points.map((p) => `${p.x},${p.z}`).join(' ');
}

export function CoursePreviewSvg({ hole }: CoursePreviewSvgProps) {
  const bounds = getHeightGridBounds(hole.terrain);
  const pad = 4;
  const viewX = bounds.minX - pad;
  const viewY = bounds.minZ - pad;
  const viewW = Math.max(10, bounds.maxX - bounds.minX + pad * 2);
  const viewH = Math.max(10, bounds.maxZ - bounds.minZ + pad * 2);
  const teeToCupM = distance2D(hole.teeM, hole.cup.positionM);

  return (
    <figure className="preview-figure">
      <svg
        className="preview-svg"
        viewBox={`${viewX} ${viewY} ${viewW} ${viewH}`}
        role="img"
        aria-label={`${hole.id} 평면 미리보기 (티에서 컵까지 ${teeToCupM.toFixed(1)}m)`}
      >
        {/* 기본 지형 격자 영역 */}
        <rect
          x={bounds.minX}
          y={bounds.minZ}
          width={bounds.maxX - bounds.minX}
          height={bounds.maxZ - bounds.minZ}
          fill={SURFACE_FILL[hole.defaultSurface]}
          stroke="#2d4a28"
          strokeWidth={0.4}
        />

        {/* 표면 영역 (뒤에 정의된 영역이 위에 그려짐) */}
        {hole.surfaceZones.map((zone, index) => (
          <polygon
            key={`${zone.kind}-${index}`}
            points={toPointsAttr(zone.boundaryM)}
            fill={SURFACE_FILL[zone.kind]}
            stroke="#1f351c"
            strokeWidth={0.25}
            fillOpacity={0.92}
          />
        ))}

        {/* 경기 경계(inBoundsM) */}
        <polygon
          points={toPointsAttr(hole.inBoundsM)}
          fill="none"
          stroke="#ffffff"
          strokeWidth={0.45}
          strokeDasharray="1.2 0.8"
        />

        {/* 티 -> 컵 기준선 */}
        <line
          x1={hole.teeM.x}
          y1={hole.teeM.z}
          x2={hole.cup.positionM.x}
          y2={hole.cup.positionM.z}
          stroke="#fff6d6"
          strokeWidth={0.25}
          strokeDasharray="0.8 0.8"
        />

        {/* 티 위치 */}
        <circle cx={hole.teeM.x} cy={hole.teeM.z} r={1.1} fill="#1d4ed8" stroke="#ffffff" strokeWidth={0.3} />
        <text x={hole.teeM.x + 1.5} y={hole.teeM.z + 0.5} fontSize={2.4} fill="#ffffff" fontWeight="bold">
          T
        </text>

        {/* 컵 위치 */}
        <circle
          cx={hole.cup.positionM.x}
          cy={hole.cup.positionM.z}
          r={1.1}
          fill="#dc2626"
          stroke="#ffffff"
          strokeWidth={0.3}
        />
        <text
          x={hole.cup.positionM.x + 1.5}
          y={hole.cup.positionM.z + 0.5}
          fontSize={2.4}
          fill="#ffffff"
          fontWeight="bold"
        >
          C
        </text>
      </svg>
      <figcaption className="preview-caption">
        홀 <strong>{hole.id}</strong> · Par {hole.par} · 티→컵 거리 <strong>{teeToCupM.toFixed(1)}m</strong> ·
        티 고도 {hole.teeM.y}m / 컵 고도 {hole.cup.positionM.y}m
      </figcaption>
    </figure>
  );
}
