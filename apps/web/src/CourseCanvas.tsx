import { useEffect, useRef } from 'react';
import type { BallState, HoleDefinition } from '@park-golf/contracts';
import {
  CourseScene,
  type CharacterPose,
  type CourseCameraMode,
} from '@park-golf/renderer';

export interface CourseCanvasProps {
  readonly hole: HoleDefinition;
  readonly ball: BallState;
  readonly cameraMode: CourseCameraMode;
  readonly headingRad: number;
  readonly characterPose: CharacterPose;
  readonly reducedMotion: boolean;
}

export function CourseCanvas({
  hole,
  ball,
  cameraMode,
  headingRad,
  characterPose,
  reducedMotion,
}: CourseCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sceneRef = useRef<CourseScene | null>(null);
  const ballRef = useRef(ball);
  const modeRef = useRef(cameraMode);
  const headingRef = useRef(headingRad);
  const poseRef = useRef(characterPose);
  const motionRef = useRef(reducedMotion);

  ballRef.current = ball;
  modeRef.current = cameraMode;
  headingRef.current = headingRad;
  poseRef.current = characterPose;
  motionRef.current = reducedMotion;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null) {
      return;
    }

    const scene = new CourseScene({
      canvas,
      hole,
      ball: ballRef.current,
      cameraMode: modeRef.current,
      characterPose: poseRef.current,
      reducedMotion: motionRef.current,
    });
    scene.setHeadingRad(headingRef.current);
    scene.start();
    sceneRef.current = scene;

    const resize = (): void => {
      scene.resize();
    };
    resize();
    const observer = new ResizeObserver(resize);
    const host = canvas.parentElement;
    if (host !== null) {
      observer.observe(host);
    }
    window.addEventListener('resize', resize);

    return () => {
      window.removeEventListener('resize', resize);
      observer.disconnect();
      scene.dispose();
      sceneRef.current = null;
    };
  }, [hole]);

  useEffect(() => {
    sceneRef.current?.updateBall(ball);
  }, [ball]);

  useEffect(() => {
    sceneRef.current?.setCameraMode(cameraMode);
  }, [cameraMode]);

  useEffect(() => {
    sceneRef.current?.setHeadingRad(headingRad);
  }, [headingRad]);

  useEffect(() => {
    sceneRef.current?.setCharacterPose(characterPose);
  }, [characterPose]);

  useEffect(() => {
    sceneRef.current?.setReducedMotion(reducedMotion);
  }, [reducedMotion]);

  return (
    <canvas
      ref={canvasRef}
      className="course-canvas"
      role="img"
      aria-label="파크골프 코스 3D 화면"
    />
  );
}
