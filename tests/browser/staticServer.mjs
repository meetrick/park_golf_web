#!/usr/bin/env node
/**
 * GitHub Pages 배포 경로(/park_golf_web/)를 그대로 재현하는 로컬 루프백 정적 서버.
 * /park_golf_web/ 외부 경로 요청은 404를 반환하여 잘못된 절대 경로 에셋 참조를 즉시 검출합니다.
 */
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';

const DIST_DIR = resolve(import.meta.dirname, '../../apps/web/dist');
const BASE_PATH = '/park_golf_web';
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

if (!existsSync(join(DIST_DIR, 'index.html'))) {
  console.error(`빌드 산출물이 없습니다: ${DIST_DIR}. 먼저 PAGES_BASE_PATH=/park_golf_web/ pnpm build를 실행하세요.`);
  process.exit(1);
}

const server = createServer((req, res) => {
  const urlPath = (req.url ?? '/').split('?')[0] ?? '/';
  if (urlPath === BASE_PATH) {
    res.writeHead(302, { Location: `${BASE_PATH}/` });
    res.end();
    return;
  }

  if (!urlPath.startsWith(`${BASE_PATH}/`)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(`Not Found (expected prefix ${BASE_PATH}/)`);
    return;
  }

  const relativePath = urlPath.slice(BASE_PATH.length + 1) || 'index.html';
  const safePath = normalize(relativePath).replace(/^(\.\.(\/|\\|$))+/, '');
  const fullPath = resolve(DIST_DIR, safePath);
  if (!fullPath.startsWith(DIST_DIR) || !existsSync(fullPath) || statSync(fullPath).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(`Asset not found: ${urlPath}`);
    return;
  }

  const contentType = MIME_TYPES[extname(fullPath)] ?? 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': contentType });
  res.end(readFileSync(fullPath));
});

server.listen(PORT, HOST, () => {
  console.log(`Serving ${DIST_DIR} at http://${HOST}:${PORT}${BASE_PATH}/`);
});
