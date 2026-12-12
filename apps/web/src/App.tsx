import { useState } from 'react';
import { Button, StatusMessage } from '@park-golf/ui';
import {
  ballStateAt,
  createDemoCourse,
  createDemoHole,
  type CourseCameraMode,
} from '@park-golf/renderer';
import { CourseCanvas } from './CourseCanvas';

const cameraModes: ReadonlyArray<{ id: CourseCameraMode; label: string }> = [
  { id: 'shot', label: '샷 카메라' },
  { id: 'follow', label: '공 추적' },
  { id: 'overview', label: '코스 개요' },
];

const course = createDemoCourse();
const hole = createDemoHole();

export function App() {
  const [cameraMode, setCameraMode] = useState<CourseCameraMode>('shot');
  const [ballAtCup, setBallAtCup] = useState(false);

  const ball = ballAtCup ? ballStateAt(hole.cup.positionM, 'holed') : ballStateAt(hole.teeM);
  const headingRad = Math.atan2(
    hole.cup.positionM.x - hole.teeM.x,
    -(hole.cup.positionM.z - hole.teeM.z),
  );

  return (
    <div className="app-shell">
      <header className="app-header pg-panel">
        <div>
          <p className="eyebrow">가상 코스 렌더링</p>
          <h1>파크골프 웹</h1>
          <p className="lede">
            {course.name} · {hole.id} · Par {hole.par} · 재현 등급 {course.reconstruction}
          </p>
        </div>
        <StatusMessage status={ballAtCup ? 'holed' : 'ready'}>
          {ballAtCup ? '컵 위치의 공 상태를 표시 중입니다.' : '티 위치의 공 상태를 표시 중입니다.'}
        </StatusMessage>
      </header>

      <div className="app-stage">
        <div className="canvas-host">
          <CourseCanvas
            hole={hole}
            ball={ball}
            cameraMode={cameraMode}
            headingRad={headingRad}
          />
        </div>

        <aside className="hud pg-panel" aria-label="카메라 및 상태">
          <div className="control-stack" role="group" aria-label="카메라 전환">
            {cameraModes.map((mode) => (
              <Button
                key={mode.id}
                variant={cameraMode === mode.id ? 'primary' : 'secondary'}
                aria-pressed={cameraMode === mode.id}
                onClick={() => setCameraMode(mode.id)}
              >
                {mode.label}
              </Button>
            ))}
          </div>

          <div className="control-stack">
            <Button variant="secondary" onClick={() => setBallAtCup(false)}>
              공을 티로
            </Button>
            <Button variant="secondary" onClick={() => setBallAtCup(true)}>
              공을 컵으로
            </Button>
          </div>

          <p className="hint">
            화면 크기를 바꾸면 캔버스가 다시 맞춰지고, 화면을 벗어나면 GPU 리소스를 정리합니다.
          </p>
        </aside>
      </div>
    </div>
  );
}
