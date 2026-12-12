export {
  computePolygonSignedArea,
  distance2D,
  distancePointToPolygonBoundary,
  distancePointToSegment,
  getHeightGridBounds,
  hasPolygonSelfIntersection,
  isPointInPolygon,
  isPointWithinBounds,
  sampleHeightGridAt,
  sampleHeightGridWithGradient,
  sampleSurfaceAt,
  type GridBounds,
} from './geometry';
export {
  parseCourseJson,
  validateCourse,
  type CourseValidationIssue,
  type CourseValidationResult,
  type CourseValidationSeverity,
} from './validation';
