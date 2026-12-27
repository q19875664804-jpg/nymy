import { FarmRoomDO, type Env } from './farm-do.js';

export { FarmRoomDO };

const ORIGIN_DIST_BASE = 'https://raw.githubusercontent.com/q19875664804-jpg/nymy/main/dist';

function safeFarmId(raw: string | null): string {
  const cleaned = (raw || 'default-farm').trim();
  if (/^[a-zA-Z0-9_-]{3,48}$/.test(cleaned)) return cleaned;
  return 'default-farm';
}

function contentTypeFor(pathname: string): string {
  if (pathname.endsWith('.html')) return 'text/html; charset=utf-8';
  if (pathname.endsWith('.js') || pathname.endsWith('.mjs')) return 'application/javascript; charset=utf-8';
  if (pathname.endsWith('.css')) return 'text/css; charset=utf-8';
  if (pathname.endsWith('.json')) return 'application/json; charset=utf-8';
  if (pathname.endsWith('.glb')) return 'model/gltf-binary';
  if (pathname.endsWith('.svg')) return 'image/svg+xml';
  if (pathname.endsWith('.png')) return 'image/png';
  return 'application/octet-stream';
}

async function serveEdgeCachedStatic(request: Request, url: URL, ctx: ExecutionContext): Promise<Response> {
  let pathname = url.pathname;
  if (pathname === '/' || !pathname.includes('.')) pathname = '/index.html';
  // Strict traversal & allowlist check
  if (pathname.includes('..') || !/^\/(index\.html|assets\/[a-zA-Z0-9_./-]+)$/.test(pathname)) {
    return new Response('Not Found', { status: 404 });
  }

  const isImmutable = pathname.startsWith('/assets/models/') || /-[a-zA-Z0-9_-]{8}\.(js|css)$/.test(pathname);
  const cacheControl = isImmutable ? 'public, max-age=31536000, immutable' : 'public, max-age=300';
  const cacheKey = new Request(url.origin + pathname, { method: 'GET' });
  const edgeCache = (caches as unknown as { default: Cache }).default;

  const cached = await edgeCache.match(cacheKey);
  if (cached) return cached;

  const originRes = await fetch(`${ORIGIN_DIST_BASE}${pathname}`, {
    cf: { cacheEverything: true, cacheTtl: isImmutable ? 31536000 : 300 }
  } as RequestInit);
  if (!originRes.ok) {
    return new Response('Asset Not Found', { status: originRes.status });
  }

  const headers = new Headers();
  headers.set('Content-Type', contentTypeFor(pathname));
  headers.set('Cache-Control', cacheControl);
  headers.set('Access-Control-Allow-Origin', '*');
  const resp = new Response(originRes.body, { status: 200, headers });
  if (request.method === 'GET') {
    ctx.waitUntil(edgeCache.put(cacheKey, resp.clone()));
  }
  return resp;
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname.startsWith('/api/') || url.pathname === '/ws') {
      console.log(JSON.stringify({
        event: 'request',
        path: url.pathname,
        method: request.method,
        ts: Date.now()
      }));
    }

    if (url.pathname === '/api/health') {
      return Response.json({
        ok: true,
        service: 'nymy-3d-cloud',
        version: '6.0.0',
        syncMode: 'do-sqlite-ws-hibernation-delta',
        models: 132,
        ts: Date.now()
      });
    }

    // WebSocket upgrade -> player's isolated SQLite Durable Object
    if (url.pathname === '/ws') {
      if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
        return new Response('Expected WebSocket upgrade', { status: 426 });
      }
      const farmId = safeFarmId(url.searchParams.get('farmId'));
      const stub = env.FARM_DO.getByName(farmId);
      const fwdUrl = new URL(request.url);
      fwdUrl.searchParams.set('farmId', farmId);
      return stub.fetch(new Request(fwdUrl.toString(), request));
    }

    // Reject internal DO routes from public edge traffic
    if (url.pathname.startsWith('/__internal/')) {
      return new Response('Not Found', { status: 404 });
    }

    // Global server reset endpoint (admin-password protected) -> __auth_registry__ DO
    if (url.pathname === '/api/admin/reset-all' && request.method === 'POST') {
      const authStub = env.FARM_DO.getByName('__auth_registry__');
      return authStub.fetch(request);
    }

    // Authentication & sliding session registry -> singleton SQLite Durable Object
    if (/^\/api\/auth\/(register|login|me|logout)$/.test(url.pathname)) {
      const authStub = env.FARM_DO.getByName('__auth_registry__');
      return authStub.fetch(request);
    }

    // REST fallback API -> player's isolated SQLite Durable Object
    const apiMatch = url.pathname.match(/^\/api\/farm\/([a-zA-Z0-9_-]{3,48})\/(snapshot|action|query)$/);
    if (apiMatch) {
      const farmId = safeFarmId(apiMatch[1]);
      const stub = env.FARM_DO.getByName(farmId);
      return stub.fetch(request);
    }

    // Primary: Workers Static Assets binding (when deployed with cf/wrangler)
    if (env.ASSETS) {
      const res = await env.ASSETS.fetch(request);
      if (res.ok) {
        if (url.pathname.startsWith('/assets/models/')) {
          const headers = new Headers(res.headers);
          headers.set('Cache-Control', 'public, max-age=31536000, immutable');
          if (url.pathname.endsWith('.glb')) headers.set('Content-Type', 'model/gltf-binary');
          return new Response(res.body, { status: res.status, headers });
        }
        return res;
      }
    }

    // Secondary: Cloudflare Edge-Cached immutable origin fallback serving exact built dist/
    return serveEdgeCachedStatic(request, url, ctx);
  }
} satisfies ExportedHandler<Env>;
