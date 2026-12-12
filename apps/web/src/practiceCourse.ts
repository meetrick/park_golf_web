import { parseCourseJson } from '@park-golf/course-engine';
import courseJson from '../../../content/courses/practice-1hole.json?raw';

const parsed = parseCourseJson(courseJson);
if (!parsed.ok) throw new Error('연습 코스 데이터를 읽지 못했습니다.');

export const practiceCourse = parsed.course;
const [hole] = practiceCourse.holes;
if (!hole) throw new Error('연습 코스에 플레이 가능한 홀이 없습니다.');

export const practiceHole = hole;
