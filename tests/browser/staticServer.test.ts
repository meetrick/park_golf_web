import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createStaticRequestHandler,
  isPathInsideDirectory,
  resolveStaticAssetPath,
} from './staticServer.mjs';

interface MockResponse {
  status: number;
  headers: Record<string, string>;
  body: string;
}

function invokeHandler(
  handler: ReturnType<typeof createStaticRequestHandler>,
  url: string,
): MockResponse {
  let status = 0;
  let headers: Record<string, string> = {};
  let body = '';

  const res = {
    writeHead(code: number, responseHeaders?: Record<string, string>) {
      status = code;
      headers = responseHeaders ?? {};
      return res;
    },
    end(chunk?: string | Buffer) {
      if (chunk !== undefined) {
        body = Buffer.isBuffer(chunk) ? chunk.toString('utf8') : chunk;
      }
      return res;
    },
  };

  handler({ url }, res as unknown as Parameters<typeof handler>[1]);
  return { status, headers, body };
}

describe('브라우저 테스트 정적 서버 디렉터리 경계 보강 (#68)', () => {
  let tempRoot: string;
  let distDir: string;
  let siblingDir: string;

  beforeEach(() => {
    tempRoot = mkdtempSync(join(tmpdir(), 'pg-static-server-'));
    distDir = join(tempRoot, 'dist');
    siblingDir = join(tempRoot, 'dist-secret');

    mkdirSync(join(distDir, 'assets'), { recursive: true });
    mkdirSync(siblingDir, { recursive: true });

    writeFileSync(join(distDir, 'index.html'), '<!doctype html><title>ok</title>', 'utf8');
    writeFileSync(join(distDir, 'assets', 'app.js'), 'console.log("ok");', 'utf8');
    writeFileSync(join(siblingDir, 'secret.txt'), 'TOP_SECRET', 'utf8');
    symlinkSync(join(siblingDir, 'secret.txt'), join(distDir, 'leak-link.txt'));
  });

  afterEach(() => {
    rmSync(tempRoot, { recursive: true, force: true });
  });

  it('경로 구성 요소 기준으로 빌드 디렉터리 내부 파일만 허용하고 형제 접두사 디렉터리를 거부한다', () => {
    expect(isPathInsideDirectory(distDir, join(distDir, 'index.html'))).toBe(true);
    expect(isPathInsideDirectory(distDir, join(distDir, 'assets', 'app.js'))).toBe(true);

    // 빌드 디렉터리 자체, 상위 디렉터리, 형제 접두사 디렉터리(dist-secret) 모두 거부
    expect(isPathInsideDirectory(distDir, distDir)).toBe(false);
    expect(isPathInsideDirectory(distDir, join(tempRoot, 'package.json'))).toBe(false);
    expect(isPathInsideDirectory(distDir, join(siblingDir, 'secret.txt'))).toBe(false);
  });

  it('상위 탐색, 인코딩 우회, 이중 슬래시, 백슬래시, 널 바이트, 디렉터리, 심볼릭 링크 탈출을 모두 차단한다', () => {
    expect(resolveStaticAssetPath(distDir, '/park_golf_web/')).toMatch(/index\.html$/);
    expect(resolveStaticAssetPath(distDir, '/park_golf_web/assets/app.js?v=1')).toMatch(/app\.js$/);

    const blockedPaths = [
      '/index.html',
      '/park_golf_web/../dist-secret/secret.txt',
      '/park_golf_web/%2e%2e/dist-secret/secret.txt',
      '/park_golf_web/assets/../../dist-secret/secret.txt',
      '/park_golf_web//etc/passwd',
      '/park_golf_web/assets%5capp.js',
      '/park_golf_web/index.html%00.js',
      '/park_golf_web/%E0%A4%A',
      '/park_golf_web/assets',
      '/park_golf_web/leak-link.txt',
    ];

    for (const candidate of blockedPaths) {
      expect(resolveStaticAssetPath(distDir, candidate), candidate).toBeNull();
    }
  });

  it('HTTP 요청 핸들러가 /park_golf_web/ 마운트와 정상 자산 제공을 유지하면서 경계 이탈을 404로 거부한다', () => {
    const handler = createStaticRequestHandler({ distDir, basePath: '/park_golf_web' });

    const redirectRes = invokeHandler(handler, '/park_golf_web');
    expect(redirectRes.status).toBe(302);
    expect(redirectRes.headers.Location).toBe('/park_golf_web/');

    const indexRes = invokeHandler(handler, '/park_golf_web/');
    expect(indexRes.status).toBe(200);
    expect(indexRes.headers['Content-Type']).toBe('text/html; charset=utf-8');
    expect(indexRes.body).toContain('<title>ok</title>');

    const assetRes = invokeHandler(handler, '/park_golf_web/assets/app.js');
    expect(assetRes.status).toBe(200);
    expect(assetRes.headers['Content-Type']).toBe('application/javascript; charset=utf-8');

    const escapeRes = invokeHandler(handler, '/park_golf_web/%2e%2e/dist-secret/secret.txt');
    expect(escapeRes.status).toBe(404);
    expect(escapeRes.body).not.toContain('TOP_SECRET');

    const symlinkRes = invokeHandler(handler, '/park_golf_web/leak-link.txt');
    expect(symlinkRes.status).toBe(404);
    expect(symlinkRes.body).not.toContain('TOP_SECRET');

    const outsideBaseRes = invokeHandler(handler, '/assets/app.js');
    expect(outsideBaseRes.status).toBe(404);
  });
});
