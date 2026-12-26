import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';

const tmpBundle = '/tmp/device-test-bundle.mjs';

try {
  await esbuild.build({
    entryPoints: [path.resolve('src/client/device.ts')],
    outfile: tmpBundle,
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    target: 'es2022'
  });

  const { detectDeviceState } = await import(`${pathToFileURL(tmpBundle).href}?t=${Date.now()}`);

  // 1. Standard desktop browser
  assert.deepEqual(
    detectDeviceState({
      width: 1280,
      height: 720,
      coarsePointer: false,
      hoverNone: false,
      maxTouchPoints: 0,
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0.0.0 Safari/537.36'
    }),
    { device: 'desktop', orientation: 'landscape' }
  );

  // 2. Android / iPhone mobile user agents
  assert.deepEqual(
    detectDeviceState({
      width: 844,
      height: 390,
      coarsePointer: true,
      hoverNone: true,
      maxTouchPoints: 5,
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148'
    }),
    { device: 'mobile', orientation: 'landscape' }
  );
  assert.deepEqual(
    detectDeviceState({
      width: 915,
      height: 412,
      coarsePointer: true,
      hoverNone: true,
      maxTouchPoints: 5,
      userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/130.0.0.0'
    }),
    { device: 'mobile', orientation: 'landscape' }
  );

  // 3. Coarse pointer small landscape viewport without mobile UA
  assert.deepEqual(
    detectDeviceState({
      width: 844,
      height: 390,
      coarsePointer: true,
      hoverNone: false,
      maxTouchPoints: 5,
      userAgent: 'Mozilla/5.0 (X11; Linux aarch64) Safari/537.36'
    }),
    { device: 'mobile', orientation: 'landscape' }
  );

  // 4. Touch-enabled laptop (large viewport, fine pointer, desktop UA) stays desktop
  assert.deepEqual(
    detectDeviceState({
      width: 1440,
      height: 900,
      coarsePointer: false,
      hoverNone: false,
      maxTouchPoints: 10,
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Edg/130.0.0.0'
    }),
    { device: 'desktop', orientation: 'landscape' }
  );

  // 5. Mobile portrait orientation detection
  assert.deepEqual(
    detectDeviceState({
      width: 390,
      height: 844,
      coarsePointer: true,
      hoverNone: true,
      maxTouchPoints: 5,
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148'
    }),
    { device: 'mobile', orientation: 'portrait' }
  );

  // 6. Explicit pref overrides take precedence over environment heuristics
  assert.deepEqual(
    detectDeviceState({
      width: 1920,
      height: 1080,
      coarsePointer: false,
      hoverNone: false,
      maxTouchPoints: 0,
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) Safari/605.1.15',
      pref: 'mobile'
    }),
    { device: 'mobile', orientation: 'landscape' }
  );
  assert.deepEqual(
    detectDeviceState({
      width: 390,
      height: 844,
      coarsePointer: true,
      hoverNone: true,
      maxTouchPoints: 5,
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148',
      pref: 'desktop'
    }),
    { device: 'desktop', orientation: 'portrait' }
  );

  console.log('✓ All 6 device detection test suites passed');
} finally {
  if (fs.existsSync(tmpBundle)) fs.unlinkSync(tmpBundle);
}
