import type { BallState, HoleDefinition, Vec3 } from '@park-golf/contracts';
import { sampleHeightGridAt } from '@park-golf/course-engine';
import {
  AmbientLight,
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  PerspectiveCamera,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three';
import { renderPalette } from './palette';
import {
  applyCharacterPose,
  createSoftCharacter,
  type CharacterPose,
} from './character';
import { stanceBesideBall, stepStancePosition } from './characterStance';
import {
  createFlagstick,
  createSoftBall,
  createSoftTree,
  createTeeMarker,
  disposeObject3D,
} from './proceduralAssets';
import { createTerrainMeshFromHeightGrid } from './terrain';

export type CourseCameraMode = 'shot' | 'follow' | 'overview';

export interface CourseSceneOptions {
  readonly canvas: HTMLCanvasElement;
  readonly hole: HoleDefinition;
  readonly ball: BallState;
  readonly cameraMode?: CourseCameraMode;
  readonly pixelRatio?: number;
  readonly characterPose?: CharacterPose;
  readonly reducedMotion?: boolean;
}

function toVector3(value: Vec3): Vector3 {
  return new Vector3(value.x, value.y, value.z);
}

/** 티·컵·마커 배치용. course-engine 삼각형 보간과 동일하다. */
export function sampleTerrainHeight(hole: HoleDefinition, x: number, z: number): number {
  const grid = hole.terrain;
  if (grid.columns < 2 || grid.rows < 2 || grid.spacingM <= 0) {
    return 0;
  }
  return sampleHeightGridAt(grid, { x, z });
}

/** 공유 홀·공 상태를 Three.js로 표시하고 카메라·리소스 해제를 담당한다. */
export class CourseScene {
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  readonly renderer: WebGLRenderer;

  private readonly root = new Group();
  private readonly ballMesh: Mesh;
  private readonly character: Group;
  private readonly characterTarget = new Vector3();
  private readonly hole: HoleDefinition;
  private readonly disposables: Array<Group | Mesh> = [];
  private cameraMode: CourseCameraMode;
  private animationId = 0;
  private disposed = false;
  private headingRad = 0;
  private reducedMotion: boolean;
  private characterPose: CharacterPose;
  private ballPhase: BallState['phase'];

  constructor(options: CourseSceneOptions) {
    this.hole = options.hole;
    this.cameraMode = options.cameraMode ?? 'shot';
    this.reducedMotion = options.reducedMotion ?? false;
    this.characterPose = options.characterPose ?? 'idle';
    this.ballPhase = options.ball.phase;
    this.scene = new Scene();
    this.scene.background = new Color(renderPalette.sky);
    this.scene.add(this.root);

    this.camera = new PerspectiveCamera(42, 1, 0.1, 400);
    this.renderer = new WebGLRenderer({
      canvas: options.canvas,
      antialias: true,
      alpha: false,
    });
    this.renderer.setPixelRatio(options.pixelRatio ?? Math.min(window.devicePixelRatio, 2));

    this.scene.add(new AmbientLight(0xffffff, 0.35));
    this.scene.add(new HemisphereLight(0xb7d7ee, 0x6b4f3a, 0.55));
    const sun = new DirectionalLight(0xfff2d8, 0.9);
    sun.position.set(18, 28, 10);
    this.scene.add(sun);

    const terrain = createTerrainMeshFromHeightGrid(options.hole.terrain, {
      hole: options.hole,
      surface: options.hole.defaultSurface,
    });
    this.root.add(terrain);
    this.disposables.push(terrain);

    const tee = createTeeMarker();
    tee.position.set(
      options.hole.teeM.x,
      sampleTerrainHeight(options.hole, options.hole.teeM.x, options.hole.teeM.z) + 0.025,
      options.hole.teeM.z,
    );
    this.root.add(tee);
    this.disposables.push(tee);

    const flag = createFlagstick({ cupRadiusM: options.hole.cup.radiusM });
    flag.position.set(
      options.hole.cup.positionM.x,
      sampleTerrainHeight(
        options.hole,
        options.hole.cup.positionM.x,
        options.hole.cup.positionM.z,
      ),
      options.hole.cup.positionM.z,
    );
    this.root.add(flag);
    this.disposables.push(flag);

    const midZ = (options.hole.teeM.z + options.hole.cup.positionM.z) / 2;
    const treeA = createSoftTree();
    treeA.position.set(options.hole.teeM.x - 6, 0, midZ);
    const treeB = createSoftTree({ foliageRadiusM: 1.05 });
    treeB.position.set(options.hole.teeM.x + 7, 0, midZ - 4);
    this.root.add(treeA, treeB);
    this.disposables.push(treeA, treeB);

    this.ballMesh = createSoftBall();
    this.root.add(this.ballMesh);
    this.disposables.push(this.ballMesh);

    this.character = createSoftCharacter();
    this.root.add(this.character);
    this.disposables.push(this.character);
    applyCharacterPose(this.character, this.characterPose, true);

    this.headingRad = Math.atan2(
      options.hole.cup.positionM.x - options.hole.teeM.x,
      -(options.hole.cup.positionM.z - options.hole.teeM.z),
    );
    this.character.rotation.y = this.headingRad;

    this.updateBall(options.ball);
    this.snapCharacterToStance();
    this.resize();
  }

  /** 렌더 루프를 시작한다. 테스트에서는 호출하지 않아도 된다. */
  start(): void {
    if (this.disposed || this.animationId !== 0) {
      return;
    }
    this.frame();
  }

  setCameraMode(mode: CourseCameraMode): void {
    this.cameraMode = mode;
  }

  getCameraMode(): CourseCameraMode {
    return this.cameraMode;
  }

  setHeadingRad(headingRad: number): void {
    this.headingRad = headingRad;
    this.character.rotation.y = headingRad;
    if (this.ballPhase !== 'in-motion') {
      this.refreshCharacterStanceTarget();
    }
  }

  setReducedMotion(reducedMotion: boolean): void {
    this.reducedMotion = reducedMotion;
  }

  setCharacterPose(pose: CharacterPose): void {
    this.characterPose = pose;
    applyCharacterPose(this.character, pose, this.reducedMotion);
  }

  updateBall(ball: BallState): void {
    this.ballMesh.position.set(ball.positionM.x, ball.positionM.y, ball.positionM.z);
    this.ballPhase = ball.phase;
    if (ball.phase === 'in-motion') {
      const speed = Math.hypot(ball.velocityMps.x, ball.velocityMps.z);
      if (speed > 0.05) {
        this.headingRad = Math.atan2(ball.velocityMps.x, -ball.velocityMps.z);
        this.character.rotation.y = this.headingRad;
      }
      return;
    }
    this.refreshCharacterStanceTarget();
  }

  resize(width?: number, height?: number): void {
    const canvas = this.renderer.domElement;
    const nextWidth = Math.max(
      1,
      width ?? (canvas.clientWidth || canvas.parentElement?.clientWidth || 1),
    );
    const nextHeight = Math.max(
      1,
      height ?? (canvas.clientHeight || canvas.parentElement?.clientHeight || 1),
    );
    this.camera.aspect = nextWidth / nextHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(nextWidth, nextHeight, false);
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    window.cancelAnimationFrame(this.animationId);
    for (const item of this.disposables) {
      disposeObject3D(item);
    }
    this.disposables.length = 0;
    this.scene.clear();
    this.renderer.dispose();
  }

  private frame = (): void => {
    if (this.disposed) {
      return;
    }
    applyCharacterPose(this.character, this.characterPose, this.reducedMotion);
    this.stepCharacterTowardStance();
    this.applyCamera();
    this.renderer.render(this.scene, this.camera);
    this.animationId = window.requestAnimationFrame(this.frame);
  };

  private refreshCharacterStanceTarget(): void {
    const stance = stanceBesideBall(this.ballMesh.position, this.headingRad);
    const y = sampleTerrainHeight(this.hole, stance.x, stance.z);
    this.characterTarget.set(stance.x, y, stance.z);
  }

  private snapCharacterToStance(): void {
    this.refreshCharacterStanceTarget();
    this.character.position.copy(this.characterTarget);
  }

  private stepCharacterTowardStance(): void {
    const next = stepStancePosition(this.character.position, this.characterTarget, {
      ballPhase: this.ballPhase,
      reducedMotion: this.reducedMotion,
    });
    this.character.position.set(next.x, next.y, next.z);
  }

  private applyCamera(): void {
    const ball = this.ballMesh.position;
    const dirX = Math.sin(this.headingRad);
    const dirZ = -Math.cos(this.headingRad);

    if (this.cameraMode === 'overview') {
      const target = new Vector3(ball.x, 0, ball.z);
      this.camera.position.set(ball.x + 8, 28, ball.z + 18);
      this.camera.lookAt(target);
      return;
    }

    const back = this.cameraMode === 'follow' ? 8 : 12;
    const height = this.cameraMode === 'follow' ? 4.5 : 6.5;
    const lookAhead = this.cameraMode === 'follow' ? 4 : 10;
    const desired = new Vector3(ball.x - dirX * back, ball.y + height, ball.z - dirZ * back);
    this.camera.position.lerp(desired, 0.12);
    this.camera.lookAt(ball.x + dirX * lookAhead, ball.y + 0.4, ball.z + dirZ * lookAhead);
  }
}

export function createCourseScene(options: CourseSceneOptions): CourseScene {
  return new CourseScene(options);
}

export function ballStateAt(positionM: Vec3, phase: BallState['phase'] = 'at-rest'): BallState {
  return {
    positionM,
    velocityMps: { x: 0, y: 0, z: 0 },
    phase,
  };
}

export { toVector3 };
