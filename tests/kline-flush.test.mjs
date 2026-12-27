import assert from 'node:assert';
import fs from 'node:fs';
import esbuild from 'esbuild';

await esbuild.build({
  entryPoints: ['src/client/kline-chart.ts'],
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile: '/tmp/kline-flush-test-bundle.mjs'
});
const { KlineChartRenderer } = await import('/tmp/kline-flush-test-bundle.mjs');

globalThis.window = {
  devicePixelRatio: 2,
  addEventListener() {},
  removeEventListener() {}
};

function makeMockCanvas(width, height) {
  const fillRects = [];
  let fillStyle = '';
  let globalAlpha = 1;
  const ctx = {
    setTransform() {},
    clearRect() {},
    fillRect(x, y, w, h) {
      fillRects.push({ x, y, w, h, fillStyle, globalAlpha });
    },
    beginPath() {},
    moveTo() {},
    lineTo() {},
    stroke() {},
    setLineDash() {},
    fillText() {},
    measureText(s) { return { width: String(s).length * 6 }; },
    rect() {},
    clip() {},
    save() {},
    restore() {},
    strokeRect() {},
    roundRect() {},
    fill() {},
    get fillStyle() { return fillStyle; },
    set fillStyle(v) { fillStyle = v; },
    get globalAlpha() { return globalAlpha; },
    set globalAlpha(v) { globalAlpha = v; },
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'left'
  };
  const canvas = {
    width,
    height,
    clientWidth: width,
    clientHeight: height,
    getContext() { return ctx; },
    addEventListener() {},
    removeEventListener() {},
    getBoundingClientRect() { return { left: 0, top: 0, width, height }; }
  };
  return { canvas, fillRects };
}

const bars = Array.from({ length: 120 }, (_, i) => {
  const base = 10 + Math.sin(i * 0.15) * 1.5;
  return {
    day: i + 1,
    ts: 1700000000000 + i * 86400000,
    open: base,
    high: base + 0.6,
    low: base - 0.5,
    close: base + (i % 2 === 0 ? 0.35 : -0.3),
    volume: 100 + (i % 10) * 20
  };
});

let passed = 0;
for (const [w, h] of [[360, 200], [520, 220], [780, 280], [1120, 320]]) {
  for (const visCount of [12, 24, 56, 120]) {
    const { canvas, fillRects } = makeMockCanvas(w, h);
    const chart = new KlineChartRenderer(canvas, { visibleCount: visCount, rightOffset: 0 });
    chart.setData(bars, '测试小麦', 'day');
    // Filter solid candle body rects (alpha === 1, color red or green, inside plot width, excluding right-axis pill)
    const candleBodies = fillRects.filter(
      r => r.globalAlpha === 1 && (r.fillStyle === '#f06568' || r.fillStyle === '#4ec985') && r.x < w - 58
    );
    assert.strictEqual(candleBodies.length, visCount, `Expected ${visCount} candle bodies at ${w}x${h}, got ${candleBodies.length}`);
    for (let i = 1; i < candleBodies.length; i++) {
      const prev = candleBodies[i - 1];
      const curr = candleBodies[i];
      assert.strictEqual(
        curr.x,
        prev.x + prev.w,
        `Gap/overlap between candle ${i - 1} (${prev.x}+${prev.w}=${prev.x + prev.w}) and ${i} (${curr.x}) at ${w}x${h} vis=${visCount}`
      );
    }
    // Also verify volume bars touch flush edge-to-edge
    const volBars = fillRects.filter(
      r => Math.abs(r.globalAlpha - 0.42) < 1e-6 && (r.fillStyle === '#f06568' || r.fillStyle === '#4ec985')
    );
    assert.strictEqual(volBars.length, visCount);
    for (let i = 1; i < volBars.length; i++) {
      assert.strictEqual(volBars[i].x, volBars[i - 1].x + volBars[i - 1].w);
    }
    chart.dispose();
    passed++;
  }
}

console.log(`  PASS  All ${passed} K-line flush geometry checks passed (zero gap/overlap across viewports & zoom levels)`);
fs.rmSync('/tmp/kline-flush-test-bundle.mjs', { force: true });
