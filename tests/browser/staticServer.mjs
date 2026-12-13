#!/usr/bin/env node
/**
 * GitHub Pages 배포 경로(/park_golf_web/)를 그대로 재현하는 로컬 루프백 정적 서버.
 * /park_golf_web/ 외부 경로 요청이나 빌드 디렉터리 경계 이탈 요청은 모두 404를 반환합니다.
 */
import { createServer } from 'node:http';
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_DIST_DIR = resolve(import.meta.dirname, '../../apps/web/dist');
const DEFAULT_BASE_PATH = '/park_golf_web';
const HOST = '127.0.0.1';
const PORT = Number(process.env.E2E_PORT ?? 4175);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

/**
 * 경로 구성 요소(path segment) 기준으로 candidatePath가 rootDir 내부에 있는지 검사한다.
 * 단순 문자열 접두사 비교(startsWith)와 달리 형제 디렉터리(예: dist-secret) 우회를 차단한다.
 */
export function isPathInsideDirectory(rootDir, candidatePath) {
  const rel = relative(resolve(rootDir), resolve(candidatePath));
  if (rel === '' || isAbsolute(rel)) {
    return false;
  }
  const segments = rel.split(sep);
  return segments[0] !== '..' && !segments.includes('..');
}

/**
 * 요청 URL 경로를 distDir 내부의 실제 파일 경로로 안전하게 해석한다.
 * 경계 이탈, 잘못된 인코딩, 디렉터리, 심볼릭 링크 탈출 등은 모두 null을 반환한다.
 */
export function resolveStaticAssetPath(distDir, rawUrlPath, basePath = DEFAULT_BASE_PATH) {
  const urlPath = (rawUrlPath ?? '/').split('?')[0] ?? '/';
  if (!urlPath.startsWith(`${basePath}/`)) {
    return null;
  }

  const encodedRelative = urlPath.slice(basePath.length + 1);
  let decodedRelative = 'index.html';
  if (encodedRelative.length > 0) {
    try {
      decodedRelative = decodeURIComponent(encodedRelative);
    } catch {
      return null;
    }
  }

  if (
    decodedRelative.includes('\0') ||
    decodedRelative.includes('\\') ||
    decodedRelative.startsWith('/')
  ) {
    return null;
  }

  const urlSegments = decodedRelative.split('/');
  if (urlSegments.some((segment) => segment === '' || segment === '.' || segment === '..')) {
    return null;
  }

  if (!existsSync(distDir)) {
    return null;
  }

  const canonicalRoot = realpathSync(distDir);
  const candidatePath = resolve(canonicalRoot, ...urlSegments);
  if (!isPathInsideDirectory(canonicalRoot, candidatePath) || !existsSync(candidatePath)) {
    return null;
  }

  const canonicalFile = realpathSync(candidatePath);
  if (!isPathInsideDirectory(canonicalRoot, canonicalFile)) {
    return null;
  }

  if (!statSync(canonicalFile).isFile()) {
    return null;
  }

  return canonicalFile;
}

export function createStaticRequestHandler({
  distDir = DEFAULT_DIST_DIR,
  basePath = DEFAULT_BASE_PATH,
} = {}) {
  return (req, res) => {
    const urlPath = (req.url ?? '/').split('?')[0] ?? '/';
    if (urlPath === basePath) {
      res.writeHead(302, { Location: `${basePath}/` });
      res.end();
      return;
    }

    if (!urlPath.startsWith(`${basePath}/`)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(`Not Found (expected prefix ${basePath}/)`);
      return;
    }

    const fullPath = resolveStaticAssetPath(distDir, urlPath, basePath);
    if (!fullPath) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(`Asset not found: ${urlPath}`);
      return;
    }

    const contentType = MIME_TYPES[extname(fullPath)] ?? 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': contentType });
    res.end(readFileSync(fullPath));
  };
}

export function createStaticServer(options = {}) {
  return createServer(createStaticRequestHandler(options));
}

const isEntrypoint =
  process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  if (!existsSync(join(DEFAULT_DIST_DIR, 'index.html'))) {
    console.error(
      `빌드 산출물이 없습니다: ${DEFAULT_DIST_DIR}. 먼저 PAGES_BASE_PATH=/park_golf_web/ pnpm build를 실행하세요.`,
    );
    process.exit(1);
  }

  const server = createStaticServer({ distDir: DEFAULT_DIST_DIR, basePath: DEFAULT_BASE_PATH });
  server.listen(PORT, HOST, () => {
    console.log(`Serving ${DEFAULT_DIST_DIR} at http://${HOST}:${PORT}${DEFAULT_BASE_PATH}/`);
  });
}
