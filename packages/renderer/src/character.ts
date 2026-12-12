import {
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
} from 'three';
import { renderPalette } from './palette';

export type CharacterPose = 'idle' | 'shot' | 'holed';

export interface SoftCharacterOptions {
  readonly heightM?: number;
}

/**
 * 원작 소프트 로우폴리 성인 캐릭터.
 * 대기·샷·홀인 포즈와 모션 감소(즉시 포즈)를 지원한다.
 */
export function createSoftCharacter(options: SoftCharacterOptions = {}): Group {
  const heightM = options.heightM ?? 1.7;
  const scale = heightM / 1.7;
  const root = new Group();
  root.name = 'soft-character';

  const skin = new MeshStandardMaterial({
    color: 0xe8c4a8,
    roughness: 0.75,
    metalness: 0.02,
  });
  const shirt = new MeshStandardMaterial({
    color: renderPalette.grass,
    roughness: 0.7,
  });
  const pants = new MeshStandardMaterial({
    color: renderPalette.earth,
    roughness: 0.85,
  });

  const pelvis = new Mesh(new CylinderGeometry(0.18 * scale, 0.2 * scale, 0.28 * scale, 8), pants);
  pelvis.position.y = 0.55 * scale;
  pelvis.name = 'pelvis';

  const torso = new Mesh(new CylinderGeometry(0.2 * scale, 0.22 * scale, 0.45 * scale, 8), shirt);
  torso.position.y = 0.95 * scale;
  torso.name = 'torso';

  const head = new Mesh(new SphereGeometry(0.16 * scale, 12, 10), skin);
  head.position.y = 1.35 * scale;
  head.name = 'head';

  const leftLeg = new Mesh(new CylinderGeometry(0.07 * scale, 0.08 * scale, 0.45 * scale, 6), pants);
  leftLeg.position.set(-0.1 * scale, 0.25 * scale, 0);
  leftLeg.name = 'left-leg';

  const rightLeg = new Mesh(new CylinderGeometry(0.07 * scale, 0.08 * scale, 0.45 * scale, 6), pants);
  rightLeg.position.set(0.1 * scale, 0.25 * scale, 0);
  rightLeg.name = 'right-leg';

  const leftArm = new Mesh(new CylinderGeometry(0.05 * scale, 0.06 * scale, 0.4 * scale, 6), skin);
  leftArm.position.set(-0.28 * scale, 1.0 * scale, 0);
  leftArm.name = 'left-arm';

  const rightArm = new Mesh(new CylinderGeometry(0.05 * scale, 0.06 * scale, 0.4 * scale, 6), skin);
  rightArm.position.set(0.28 * scale, 1.0 * scale, 0);
  rightArm.name = 'right-arm';

  const club = new Mesh(
    new CylinderGeometry(0.015 * scale, 0.02 * scale, 0.85 * scale, 6),
    new MeshStandardMaterial({ color: 0x888888, metalness: 0.4, roughness: 0.4 }),
  );
  club.position.set(0.35 * scale, 0.75 * scale, 0.05 * scale);
  club.rotation.z = 0.35;
  club.name = 'club';

  root.add(pelvis, torso, head, leftLeg, rightLeg, leftArm, rightArm, club);
  root.userData.pose = 'idle' satisfies CharacterPose;
  root.userData.scaleFactor = scale;
  applyCharacterPose(root, 'idle', true);
  return root;
}

function getMesh(root: Group, name: string): Mesh {
  const child = root.getObjectByName(name);
  if (!(child instanceof Mesh)) {
    throw new Error(`캐릭터 파츠를 찾을 수 없습니다: ${name}`);
  }
  return child;
}

/** 포즈를 적용한다. reducedMotion이면 보간 없이 즉시 전환한다. */
export function applyCharacterPose(
  root: Group,
  pose: CharacterPose,
  reducedMotion = false,
): void {
  const scale = (root.userData.scaleFactor as number | undefined) ?? 1;
  const leftArm = getMesh(root, 'left-arm');
  const rightArm = getMesh(root, 'right-arm');
  const club = getMesh(root, 'club');
  const torso = getMesh(root, 'torso');
  const head = getMesh(root, 'head');

  const targets = {
    idle: {
      leftArm: { rx: 0.15, rz: 0.2 },
      rightArm: { rx: -0.1, rz: -0.25 },
      club: { rz: 0.35, ry: 0 },
      torso: { ry: 0 },
      head: { ry: 0 },
    },
    shot: {
      leftArm: { rx: 0.4, rz: 0.55 },
      rightArm: { rx: -1.1, rz: -0.15 },
      club: { rz: -0.9, ry: 0.2 },
      torso: { ry: -0.25 },
      head: { ry: -0.15 },
    },
    holed: {
      leftArm: { rx: -0.2, rz: 0.9 },
      rightArm: { rx: -0.2, rz: -0.9 },
      club: { rz: 0.1, ry: 0 },
      torso: { ry: 0.1 },
      head: { ry: 0.2 },
    },
  } as const;

  const target = targets[pose];
  const blend = reducedMotion ? 1 : 0.35;

  leftArm.rotation.x += (target.leftArm.rx - leftArm.rotation.x) * blend;
  leftArm.rotation.z += (target.leftArm.rz - leftArm.rotation.z) * blend;
  rightArm.rotation.x += (target.rightArm.rx - rightArm.rotation.x) * blend;
  rightArm.rotation.z += (target.rightArm.rz - rightArm.rotation.z) * blend;
  club.rotation.z += (target.club.rz - club.rotation.z) * blend;
  club.rotation.y += (target.club.ry - club.rotation.y) * blend;
  torso.rotation.y += (target.torso.ry - torso.rotation.y) * blend;
  head.rotation.y += (target.head.ry - head.rotation.y) * blend;

  if (pose === 'shot') {
    club.position.set(0.32 * scale, 0.95 * scale, 0.12 * scale);
  } else if (pose === 'holed') {
    club.position.set(0.2 * scale, 1.15 * scale, 0);
  } else {
    club.position.set(0.35 * scale, 0.75 * scale, 0.05 * scale);
  }

  root.userData.pose = pose;
}

export function getCharacterPose(root: Group): CharacterPose {
  const pose = root.userData.pose;
  if (pose === 'idle' || pose === 'shot' || pose === 'holed') {
    return pose;
  }
  return 'idle';
}
