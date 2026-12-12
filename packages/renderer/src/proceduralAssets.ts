import {
  BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  type Material,
} from 'three';
import { renderPalette } from './palette';

function disposeMaterial(material: Material | Material[]): void {
  if (Array.isArray(material)) {
    for (const item of material) {
      item.dispose();
    }
    return;
  }
  material.dispose();
}

export function disposeObject3D(root: Group | Mesh): void {
  root.traverse((child) => {
    if (child instanceof Mesh) {
      child.geometry.dispose();
      disposeMaterial(child.material);
    }
  });
}

export interface SoftBallOptions {
  readonly radiusM?: number;
}

/** 부드럽게 읽히는 밝은 공. */
export function createSoftBall(options: SoftBallOptions = {}): Mesh {
  const radiusM = options.radiusM ?? 0.043;
  const geometry = new SphereGeometry(radiusM, 16, 12);
  const material = new MeshStandardMaterial({
    color: renderPalette.ball,
    roughness: 0.45,
    metalness: 0.05,
  });
  const mesh = new Mesh(geometry, material);
  mesh.name = 'soft-ball';
  mesh.castShadow = true;
  return mesh;
}

export interface FlagstickOptions {
  readonly heightM?: number;
  readonly cupRadiusM?: number;
}

/** 컵 + 흰 폴 + 적색 깃발. */
export function createFlagstick(options: FlagstickOptions = {}): Group {
  const heightM = options.heightM ?? 2.2;
  const cupRadiusM = options.cupRadiusM ?? 0.1;
  const group = new Group();
  group.name = 'flagstick';

  const cup = new Mesh(
    new CylinderGeometry(cupRadiusM, cupRadiusM, 0.04, 20),
    new MeshStandardMaterial({ color: renderPalette.cup, roughness: 0.9 }),
  );
  cup.position.y = 0.02;
  cup.name = 'cup';

  const pole = new Mesh(
    new CylinderGeometry(0.015, 0.015, heightM, 8),
    new MeshStandardMaterial({ color: renderPalette.pole, roughness: 0.55 }),
  );
  pole.position.y = heightM / 2;
  pole.name = 'pole';

  const flag = new Mesh(
    new ConeGeometry(0.28, 0.45, 4),
    new MeshStandardMaterial({ color: renderPalette.flag, roughness: 0.7 }),
  );
  flag.rotation.z = Math.PI / 2;
  flag.position.set(0.22, heightM - 0.15, 0);
  flag.name = 'flag';

  group.add(cup, pole, flag);
  return group;
}

export interface SoftTreeOptions {
  readonly trunkHeightM?: number;
  readonly foliageRadiusM?: number;
}

/** 둥근 수관 로우폴리 나무. */
export function createSoftTree(options: SoftTreeOptions = {}): Group {
  const trunkHeightM = options.trunkHeightM ?? 1.4;
  const foliageRadiusM = options.foliageRadiusM ?? 0.9;
  const group = new Group();
  group.name = 'soft-tree';

  const trunk = new Mesh(
    new CylinderGeometry(0.12, 0.18, trunkHeightM, 6),
    new MeshStandardMaterial({ color: renderPalette.trunk, roughness: 0.95 }),
  );
  trunk.position.y = trunkHeightM / 2;

  const foliage = new Mesh(
    new SphereGeometry(foliageRadiusM, 10, 8),
    new MeshStandardMaterial({ color: renderPalette.foliage, roughness: 0.85 }),
  );
  foliage.position.y = trunkHeightM + foliageRadiusM * 0.55;
  foliage.scale.y = 0.85;

  group.add(trunk, foliage);
  return group;
}

export interface TeeMarkerOptions {
  readonly widthM?: number;
}

export function createTeeMarker(options: TeeMarkerOptions = {}): Mesh {
  const widthM = options.widthM ?? 0.35;
  const geometry = new CylinderGeometry(widthM, widthM, 0.05, 6);
  const material = new MeshStandardMaterial({ color: renderPalette.tee, roughness: 0.9 });
  const mesh = new Mesh(geometry, material);
  mesh.position.y = 0.025;
  mesh.name = 'tee-marker';
  return mesh;
}

export const proceduralAssetCatalog = [
  { id: 'soft-ball', create: createSoftBall },
  { id: 'flagstick', create: createFlagstick },
  { id: 'soft-tree', create: createSoftTree },
  { id: 'tee-marker', create: createTeeMarker },
] as const;

export type ProceduralAssetId = (typeof proceduralAssetCatalog)[number]['id'];

export function estimateGeometryVertices(geometry: BufferGeometry): number {
  const position = geometry.getAttribute('position');
  return position?.count ?? 0;
}
