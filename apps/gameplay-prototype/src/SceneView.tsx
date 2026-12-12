import { useEffect, useRef } from 'react';
import {
  AmbientLight,
  Color,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  WebGLRenderer,
} from 'three';
import {
  createFlagstick,
  createSoftBall,
  createSoftTree,
  createTeeMarker,
  disposeObject3D,
  renderPalette,
} from '@park-golf/renderer';
import type { MockPlayState } from './mockPlay';
import { CUP_POSITION, TEE_POSITION, headingToDirection } from './mockPlay';

export interface SceneViewProps {
  readonly play: MockPlayState;
  readonly reducedMotion: boolean;
}

export function SceneView({ play, reducedMotion }: SceneViewProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const ballRef = useRef<Mesh | null>(null);
  const playRef = useRef(play);
  const reducedRef = useRef(reducedMotion);

  playRef.current = play;
  reducedRef.current = reducedMotion;

  useEffect(() => {
    const host = hostRef.current;
    if (host === null) {
      return;
    }

    const scene = new Scene();
    scene.background = new Color(renderPalette.sky);

    const camera = new PerspectiveCamera(42, 1, 0.1, 200);
    camera.position.set(0, 8, 14);

    const renderer = new WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    host.appendChild(renderer.domElement);

    const ground = new Mesh(
      new PlaneGeometry(80, 80),
      new MeshStandardMaterial({ color: renderPalette.fairway, roughness: 0.95 }),
    );
    ground.rotation.x = -Math.PI / 2;
    scene.add(ground);

    const green = new Mesh(
      new PlaneGeometry(10, 10),
      new MeshStandardMaterial({ color: renderPalette.green, roughness: 0.92 }),
    );
    green.rotation.x = -Math.PI / 2;
    green.position.set(CUP_POSITION.x, 0.01, CUP_POSITION.z);
    scene.add(green);

    const tee = createTeeMarker();
    tee.position.set(TEE_POSITION.x, 0, TEE_POSITION.z);
    scene.add(tee);

    const flag = createFlagstick();
    flag.position.set(CUP_POSITION.x, 0, CUP_POSITION.z);
    scene.add(flag);

    const treeLeft = createSoftTree();
    treeLeft.position.set(-8, 0, -18);
    scene.add(treeLeft);

    const treeRight = createSoftTree({ foliageRadiusM: 1.1 });
    treeRight.position.set(9, 0, -22);
    scene.add(treeRight);

    const ball = createSoftBall();
    ball.position.set(play.ball.x, play.ball.y, play.ball.z);
    scene.add(ball);
    ballRef.current = ball;

    scene.add(new AmbientLight(0xffffff, 0.35));
    scene.add(new HemisphereLight(0xb7d7ee, 0x6b4f3a, 0.55));
    const sun = new DirectionalLight(0xfff2d8, 0.85);
    sun.position.set(12, 20, 8);
    scene.add(sun);

    const resize = (): void => {
      const width = host.clientWidth || 1;
      const height = host.clientHeight || 1;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
    };

    resize();
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(host);

    let frameId = 0;
    const renderFrame = (): void => {
      const current = playRef.current;
      const mesh = ballRef.current;
      if (mesh !== null) {
        mesh.position.set(current.ball.x, current.ball.y, current.ball.z);
      }

      const direction = headingToDirection(current.headingRad);
      const lookX = current.ball.x + direction.x * 8;
      const lookZ = current.ball.z + direction.z * 8;
      const camX = current.ball.x - direction.x * 10;
      const camZ = current.ball.z - direction.z * 10;
      const camY = 6.5 + current.power * 1.5;

      if (reducedRef.current) {
        camera.position.set(camX, camY, camZ);
      } else {
        camera.position.x += (camX - camera.position.x) * 0.08;
        camera.position.y += (camY - camera.position.y) * 0.08;
        camera.position.z += (camZ - camera.position.z) * 0.08;
      }
      camera.lookAt(lookX, 0.5, lookZ);

      renderer.render(scene, camera);
      frameId = window.requestAnimationFrame(renderFrame);
    };

    frameId = window.requestAnimationFrame(renderFrame);

    return () => {
      window.cancelAnimationFrame(frameId);
      resizeObserver.disconnect();
      disposeObject3D(ball);
      disposeObject3D(flag);
      disposeObject3D(treeLeft);
      disposeObject3D(treeRight);
      disposeObject3D(tee);
      ground.geometry.dispose();
      green.geometry.dispose();
      (ground.material as MeshStandardMaterial).dispose();
      (green.material as MeshStandardMaterial).dispose();
      renderer.dispose();
      host.removeChild(renderer.domElement);
      ballRef.current = null;
    };
  }, []);

  return <div ref={hostRef} className="scene-host" aria-hidden="true" />;
}
