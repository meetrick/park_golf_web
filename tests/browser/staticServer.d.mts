import type { IncomingMessage, Server, ServerResponse } from 'node:http';

export interface StaticServerOptions {
  readonly distDir?: string;
  readonly basePath?: string;
}

export function isPathInsideDirectory(rootDir: string, candidatePath: string): boolean;

export function resolveStaticAssetPath(
  distDir: string,
  rawUrlPath: string | undefined,
  basePath?: string,
): string | null;

export function createStaticRequestHandler(
  options?: StaticServerOptions,
): (
  req: Pick<IncomingMessage, 'url'>,
  res: Pick<ServerResponse, 'writeHead' | 'end'>,
) => void;

export function createStaticServer(options?: StaticServerOptions): Server;
