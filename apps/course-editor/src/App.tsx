import { useMemo, useState, type ChangeEvent } from 'react';
import type { CourseDefinition, SurfaceKind } from '@park-golf/contracts';
import { validateCourse, type CourseValidationIssue } from '@park-golf/course-engine';
import { Button, StatusMessage } from '@park-golf/ui';
import { CoursePreviewSvg } from './CoursePreviewSvg';
import {
  addRectangularSurfaceZone,
  clampTerrainCellCoords,
  createDefaultEditorCourse,
  exportCourseJson,
  importCourseJson,
  removeSurfaceZone,
  updateCourseMeta,
  updateCupPosition,
  updateHolePar,
  updateRectangularInBounds,
  updateTeePosition,
  updateTerrainCellHeight,
} from './editorState';

const RECONSTRUCTIONS: readonly CourseDefinition['reconstruction'][] = [
  'fictional',
  'inspired',
  'layout',
  'detailed',
];
const SURFACE_KINDS: readonly SurfaceKind[] = ['tee', 'fairway', 'rough', 'green', 'sand', 'water'];

export function App() {
  const [course, setCourse] = useState<CourseDefinition>(() => createDefaultEditorCourse());
  const [holeIndex, setHoleIndex] = useState(0);
  const [importText, setImportText] = useState('');
  const [importIssues, setImportIssues] = useState<readonly CourseValidationIssue[]>([]);
  const [statusMessage, setStatusMessage] = useState('기본 연습 1홀 코스를 불러왔습니다.');
  const [statusTone, setStatusTone] = useState<'ready' | 'error'>('ready');

  // 지형 셀 편집 상태
  const [cellCol, setCellCol] = useState(2);
  const [cellRow, setCellRow] = useState(3);
  const [cellHeight, setCellHeight] = useState(0.3);

  // 표면 추가 폼 상태
  const [newZoneKind, setNewZoneKind] = useState<SurfaceKind>('sand');
  const [zoneRect, setZoneRect] = useState({ minX: -10, maxX: -4, minZ: -34, maxZ: -26 });

  // 경기 경계 사각형 편집 상태
  const [boundsRect, setBoundsRect] = useState({ minX: -16, maxX: 16, minZ: -58, maxZ: 2 });

  const validation = useMemo(() => validateCourse(course), [course]);
  const hole = course.holes[holeIndex] ?? course.holes[0]!;

  const syncTerrainInputs = (targetHole: CourseDefinition['holes'][number], col: number, row: number): void => {
    const clamped = clampTerrainCellCoords(targetHole, col, row);
    setCellCol(clamped.col);
    setCellRow(clamped.row);
    setCellHeight(clamped.heightM);
  };

  const handleImportText = (text: string): void => {
    const parsed = importCourseJson(text);
    if (!parsed.ok) {
      setImportIssues(parsed.issues);
      setStatusTone('error');
      setStatusMessage(`잘못된 코스 JSON이 거부되었습니다 (오류 ${parsed.issues.length}건).`);
      return;
    }
    setCourse(parsed.course);
    setHoleIndex(0);
    const firstHole = parsed.course.holes[0];
    if (firstHole) {
      syncTerrainInputs(firstHole, cellCol, cellRow);
    }
    setImportIssues([]);
    setStatusTone('ready');
    setStatusMessage(`코스 "${parsed.course.name}" (${parsed.course.ref.id}@${parsed.course.ref.version})을 불러왔습니다.`);
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = event.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setImportText(text);
    handleImportText(text);
  };

  const handleExport = (): void => {
    const exported = exportCourseJson(course);
    if (!exported.ok) {
      setStatusTone('error');
      setStatusMessage(`검증 오류 ${exported.issues.length}건이 있어 내보낼 수 없습니다.`);
      return;
    }
    const blob = new Blob([exported.json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${course.ref.id}.json`;
    link.click();
    URL.revokeObjectURL(url);
    setImportText(exported.json);
    setStatusTone('ready');
    setStatusMessage(`"${course.ref.id}.json"을 검증 후 내보냈습니다.`);
  };

  return (
    <div className="editor-shell">
      <header className="editor-header pg-panel">
        <div>
          <h1>파크골프 코스 편집기 MVP</h1>
          <p className="lede">지형·표면·티·컵·경계 편집 및 실시간 스키마 검증</p>
        </div>
        <StatusMessage status={validation.ok && statusTone === 'ready' ? 'ready' : 'error'}>
          {statusMessage}
        </StatusMessage>
      </header>

      <main className="editor-layout">
        <section className="editor-preview pg-panel" aria-label="코스 미리보기 및 검증">
          <CoursePreviewSvg hole={hole} />

          <div className="validation-box" aria-live="polite">
            <h2>실시간 스키마 검증</h2>
            {validation.ok ? (
              <p className="valid-ok">통과 — 모든 계약·기하·배치 검증을 만족합니다.</p>
            ) : (
              <ul className="issue-list">
                {validation.issues.map((issue, idx) => (
                  <li key={`${issue.path}-${issue.code}-${idx}`} className={`issue-${issue.severity}`}>
                    <code>{issue.path}</code> [{issue.code}] {issue.message}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <aside className="editor-controls pg-panel" aria-label="코스 편집 컨트롤">
          <section className="control-section">
            <h2>1. 코스 정보</h2>
            <label className="field">
              코스 이름
              <input
                type="text"
                value={course.name}
                onChange={(e) => setCourse((c) => updateCourseMeta(c, { name: e.target.value }))}
              />
            </label>
            <div className="field-row">
              <label className="field">
                코스 ID
                <input
                  type="text"
                  value={course.ref.id}
                  onChange={(e) => setCourse((c) => updateCourseMeta(c, { id: e.target.value }))}
                />
              </label>
              <label className="field">
                버전
                <input
                  type="text"
                  value={course.ref.version}
                  onChange={(e) => setCourse((c) => updateCourseMeta(c, { version: e.target.value }))}
                />
              </label>
            </div>
            <label className="field">
              재현 수준
              <select
                value={course.reconstruction}
                onChange={(e) =>
                  setCourse((c) =>
                    updateCourseMeta(c, {
                      reconstruction: e.target.value as CourseDefinition['reconstruction'],
                    }),
                  )
                }
              >
                {RECONSTRUCTIONS.map((level) => (
                  <option key={level} value={level}>
                    {level}
                  </option>
                ))}
              </select>
            </label>
          </section>

          <section className="control-section">
            <h2>2. 홀 · 티 · 컵 위치</h2>
            <div className="field-row">
              <label className="field">
                홀 선택
                <select
                  value={holeIndex}
                  onChange={(e) => {
                    const nextIdx = Number(e.target.value);
                    setHoleIndex(nextIdx);
                    const nextHole = course.holes[nextIdx];
                    if (nextHole) {
                      syncTerrainInputs(nextHole, cellCol, cellRow);
                    }
                  }}
                >
                  {course.holes.map((item, idx) => (
                    <option key={item.id} value={idx}>
                      {item.id} (Par {item.par})
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                파(Par)
                <input
                  type="number"
                  min={3}
                  max={5}
                  value={hole.par}
                  onChange={(e) => setCourse((c) => updateHolePar(c, holeIndex, Number(e.target.value)))}
                />
              </label>
            </div>
            <div className="field-row">
              <label className="field">
                티 X (m)
                <input
                  type="number"
                  step={1}
                  value={hole.teeM.x}
                  onChange={(e) =>
                    setCourse((c) =>
                      updateTeePosition(c, holeIndex, { x: Number(e.target.value), z: hole.teeM.z }),
                    )
                  }
                />
              </label>
              <label className="field">
                티 Z (m)
                <input
                  type="number"
                  step={1}
                  value={hole.teeM.z}
                  onChange={(e) =>
                    setCourse((c) =>
                      updateTeePosition(c, holeIndex, { x: hole.teeM.x, z: Number(e.target.value) }),
                    )
                  }
                />
              </label>
            </div>
            <div className="field-row">
              <label className="field">
                컵 X (m)
                <input
                  type="number"
                  step={1}
                  value={hole.cup.positionM.x}
                  onChange={(e) =>
                    setCourse((c) =>
                      updateCupPosition(c, holeIndex, {
                        x: Number(e.target.value),
                        z: hole.cup.positionM.z,
                      }),
                    )
                  }
                />
              </label>
              <label className="field">
                컵 Z (m)
                <input
                  type="number"
                  step={1}
                  value={hole.cup.positionM.z}
                  onChange={(e) =>
                    setCourse((c) =>
                      updateCupPosition(c, holeIndex, {
                        x: hole.cup.positionM.x,
                        z: Number(e.target.value),
                      }),
                    )
                  }
                />
              </label>
            </div>
          </section>

          <section className="control-section">
            <h2>3. 지형 고도 편집</h2>
            <div className="field-row">
              <label className="field">
                열(0~{hole.terrain.columns - 1})
                <input
                  type="number"
                  min={0}
                  max={hole.terrain.columns - 1}
                  value={cellCol}
                  onChange={(e) => setCellCol(Number(e.target.value))}
                />
              </label>
              <label className="field">
                행(0~{hole.terrain.rows - 1})
                <input
                  type="number"
                  min={0}
                  max={hole.terrain.rows - 1}
                  value={cellRow}
                  onChange={(e) => setCellRow(Number(e.target.value))}
                />
              </label>
              <label className="field">
                고도(m)
                <input
                  type="number"
                  step={0.05}
                  value={cellHeight}
                  onChange={(e) => setCellHeight(Number(e.target.value))}
                />
              </label>
            </div>
            <Button
              variant="secondary"
              onClick={() => {
                const result = updateTerrainCellHeight(course, holeIndex, cellCol, cellRow, cellHeight);
                if (!result.ok) {
                  setStatusTone('error');
                  setStatusMessage(result.message);
                  return;
                }
                setCourse(result.course);
                setStatusTone('ready');
                setStatusMessage(`지형 격자 (${cellCol}, ${cellRow}) 고도를 ${cellHeight}m로 적용했습니다.`);
              }}
            >
              고도 적용
            </Button>
          </section>

          <section className="control-section">
            <h2>4. 표면 및 경기 경계</h2>
            <div className="field-row">
              <label className="field">
                표면 종류
                <select
                  value={newZoneKind}
                  onChange={(e) => setNewZoneKind(e.target.value as SurfaceKind)}
                >
                  {SURFACE_KINDS.map((kind) => (
                    <option key={kind} value={kind}>
                      {kind}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                X 최소 (m)
                <input
                  type="number"
                  value={zoneRect.minX}
                  onChange={(e) => setZoneRect((r) => ({ ...r, minX: Number(e.target.value) }))}
                />
              </label>
              <label className="field">
                X 최대 (m)
                <input
                  type="number"
                  value={zoneRect.maxX}
                  onChange={(e) => setZoneRect((r) => ({ ...r, maxX: Number(e.target.value) }))}
                />
              </label>
            </div>
            <div className="field-row">
              <label className="field">
                Z 최소 (m)
                <input
                  type="number"
                  value={zoneRect.minZ}
                  onChange={(e) => setZoneRect((r) => ({ ...r, minZ: Number(e.target.value) }))}
                />
              </label>
              <label className="field">
                Z 최대 (m)
                <input
                  type="number"
                  value={zoneRect.maxZ}
                  onChange={(e) => setZoneRect((r) => ({ ...r, maxZ: Number(e.target.value) }))}
                />
              </label>
            </div>
            <Button
              variant="secondary"
              onClick={() => {
                setCourse((c) => addRectangularSurfaceZone(c, holeIndex, newZoneKind, zoneRect));
                setStatusTone('ready');
                setStatusMessage(
                  `${newZoneKind} 표면 영역(X ${zoneRect.minX}~${zoneRect.maxX}m, Z ${zoneRect.minZ}~${zoneRect.maxZ}m)을 추가했습니다.`,
                );
              }}
            >
              표면 영역 추가
            </Button>
            <ul className="zone-list">
              {hole.surfaceZones.map((zone, idx) => (
                <li key={`${zone.kind}-${idx}`}>
                  <span>
                    #{idx + 1} {zone.kind} ({zone.boundaryM.length}점)
                  </span>
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => setCourse((c) => removeSurfaceZone(c, holeIndex, idx))}
                  >
                    삭제
                  </button>
                </li>
              ))}
            </ul>
            <div className="field-row">
              <label className="field">
                경계 minX
                <input
                  type="number"
                  value={boundsRect.minX}
                  onChange={(e) => setBoundsRect((r) => ({ ...r, minX: Number(e.target.value) }))}
                />
              </label>
              <label className="field">
                maxX
                <input
                  type="number"
                  value={boundsRect.maxX}
                  onChange={(e) => setBoundsRect((r) => ({ ...r, maxX: Number(e.target.value) }))}
                />
              </label>
              <label className="field">
                minZ
                <input
                  type="number"
                  value={boundsRect.minZ}
                  onChange={(e) => setBoundsRect((r) => ({ ...r, minZ: Number(e.target.value) }))}
                />
              </label>
              <label className="field">
                maxZ
                <input
                  type="number"
                  value={boundsRect.maxZ}
                  onChange={(e) => setBoundsRect((r) => ({ ...r, maxZ: Number(e.target.value) }))}
                />
              </label>
            </div>
            <Button
              variant="secondary"
              onClick={() => {
                setCourse((c) => updateRectangularInBounds(c, holeIndex, boundsRect));
                setStatusMessage('경기 경계(inBoundsM)를 업데이트했습니다.');
              }}
            >
              경계 적용
            </Button>
          </section>

          <section className="control-section">
            <h2>5. JSON 가져오기 · 내보내기</h2>
            <input type="file" accept=".json,application/json" onChange={handleFileChange} aria-label="코스 JSON 파일 선택" />
            <textarea
              className="json-textarea"
              rows={5}
              placeholder="코스 JSON을 붙여넣거나 파일을 선택하세요."
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
            />
            <div className="field-row">
              <Button variant="secondary" onClick={() => handleImportText(importText)}>
                JSON 가져오기
              </Button>
              <Button disabled={!validation.ok} onClick={handleExport}>
                JSON 내보내기
              </Button>
            </div>
            {importIssues.length > 0 ? (
              <ul className="issue-list">
                {importIssues.map((issue, idx) => (
                  <li key={`${issue.path}-${idx}`} className="issue-error">
                    <code>{issue.path}</code> [{issue.code}] {issue.message}
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        </aside>
      </main>
    </div>
  );
}
