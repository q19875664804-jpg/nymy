// Typed Cloudflare configuration for `cf` CLI (compatible with Workers + SQLite DO + Static Assets)
import { bindings, defineConfig, exports } from 'cf/config';
import * as entrypoint from './src/worker/index.ts' with { type: 'cf-worker' };

export default defineConfig({
  worker: {
    name: 'nymy-3d-cloud',
    entrypoint,
    compatibilityDate: '2026-12-25',
    observability: {
      enabled: true,
      traces: {
        enabled: true
      }
    },
    assets: {
      notFoundHandling: 'single-page-application',
      runWorkerFirst: ['/api/*', '/ws']
    },
    exports: {
      FarmRoomDO: exports.durableObject({ storage: 'sqlite' })
    },
    env: {
      FARM_DO: bindings.durableObject({ exportName: 'FarmRoomDO' }),
      ASSETS: bindings.assets(),
      APP_ENV: 'production'
    }
  }
});
