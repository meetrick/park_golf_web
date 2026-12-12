import { parseCourseJson } from '@park-golf/course-engine';
import practiceJson from '../../../content/courses/practice-1hole.json?raw';
import songdoJson from '../../../content/courses/songdo-inspired-3hole.json?raw';

function loadPlayableCourse(json: string) {
  const parsed = parseCourseJson(json);
  if (!parsed.ok) throw new Error('코스 데이터를 읽지 못했습니다.');
  return parsed.course;
}

export const practice = loadPlayableCourse(practiceJson);
export const playableCourses = [practice, loadPlayableCourse(songdoJson)];
