// Interactive HiDPI Canvas K-Line Chart (TradingView / Binance / 东方财富 style)
// Supports wheel/pinch zoom, drag-to-pan history, jump-to-latest pill, MA5/MA10/MA20,
// volume sub-pane, high/low markers, live price tag, and full crosshair inspection.
// Chinese convention: Red Up (#f06568), Green Down (#4ec985).

export interface KlineBar {
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
  day?: number;
  ts?: number;
}

export interface KlineViewportState {
  visibleCount: number;
  rightOffset: number;
}

function barKey(b: KlineBar): number | string | null {
  if (b.ts != null) return b.ts;
  if (b.day != null) return `D${b.day}`;
  return null;
}

function formatAxisTime(b: KlineBar, interval: string): string {
  if (interval === 'day' || b.ts == null) {
    return b.day != null ? `D${b.day}` : '--';
  }
  const d = new Date(b.ts);
  const pad = (x: number) => (x < 10 ? '0' + x : String(x));
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export class KlineChartRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private bars: KlineBar[] = [];
  private label = '';
  private interval = '1s';

  private visibleCount = 56;
  private rightOffset = 0; // floating bar offset from newest bar (0 = pinned to latest)
  private crossX: number | null = null;
  private crossY: number | null = null;

  private activePointers = new Map<number, { x: number; y: number; startX: number; startY: number }>();
  private isDragging = false;
  private dragStartX = 0;
  private dragStartOffset = 0;
  private dragMoved = false;
  private pinchLastDist: number | null = null;
  private jumpPillRect: { x: number; y: number; w: number; h: number } | null = null;
  private lastPlotRect = { padL: 8, padR: 58, padT: 28, padB: 22, w: 400, h: 240 };

  private resizeObserver: ResizeObserver | null = null;
  private cleanups: Array<() => void> = [];
  private disposed = false;

  constructor(canvas: HTMLCanvasElement, initialViewport?: Partial<KlineViewportState>) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    if (initialViewport) this.setViewport(initialViewport);
    this._bindEvents();
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        if (!this.disposed) this.draw();
      });
      this.resizeObserver.observe(canvas);
    }
  }

  private _bindEvents(): void {
    const on = <K extends keyof HTMLElementEventMap>(
      type: K,
      handler: (ev: HTMLElementEventMap[K]) => void,
      opts?: AddEventListenerOptions
    ) => {
      this.canvas.addEventListener(type, handler as EventListener, opts);
      this.cleanups.push(() => this.canvas.removeEventListener(type, handler as EventListener, opts));
    };

    on('wheel', e => {
      if (!this.bars.length) return;
      e.preventDefault();
      const rect = this.canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const plotW = Math.max(1, this.lastPlotRect.w - this.lastPlotRect.padL - this.lastPlotRect.padR);
      const anchor = Math.max(0, Math.min(1, (x - this.lastPlotRect.padL) / plotW));
      const factor = e.deltaY > 0 ? 1.18 : 0.85;
      this.zoomBy(factor, anchor);
    }, { passive: false });

    on('dblclick', () => {
      this.resetView();
    });

    on('pointerdown', e => {
      const rect = this.canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;

      // Check jump-to-latest pill hit before starting drag
      if (this.jumpPillRect && this.activePointers.size === 0) {
        const r = this.jumpPillRect;
        if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
          e.stopPropagation();
          e.preventDefault();
          this.resetView();
          return;
        }
      }

      e.stopPropagation();
      try { this.canvas.setPointerCapture(e.pointerId); } catch {}
      this.activePointers.set(e.pointerId, { x, y, startX: x, startY: y });

      if (this.activePointers.size === 1) {
        this.isDragging = true;
        this.dragStartX = x;
        this.dragStartOffset = this.rightOffset;
        this.dragMoved = false;
        this.pinchLastDist = null;
        this.canvas.style.cursor = 'grabbing';
      } else if (this.activePointers.size === 2) {
        this.isDragging = false;
        const pts = [...this.activePointers.values()];
        this.pinchLastDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      }
    });

    on('pointermove', e => {
      const rect = this.canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;

      if (this.activePointers.has(e.pointerId)) {
        const p = this.activePointers.get(e.pointerId)!;
        p.x = x;
        p.y = y;

        if (this.activePointers.size === 2) {
          e.stopPropagation();
          e.preventDefault();
          const pts = [...this.activePointers.values()];
          const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
          if (this.pinchLastDist && dist > 6) {
            const midX = (pts[0].x + pts[1].x) * 0.5;
            const plotW = Math.max(1, this.lastPlotRect.w - this.lastPlotRect.padL - this.lastPlotRect.padR);
            const anchor = Math.max(0, Math.min(1, (midX - this.lastPlotRect.padL) / plotW));
            const factor = this.pinchLastDist / dist;
            this.zoomBy(factor, anchor);
          }
          this.pinchLastDist = dist;
          return;
        }

        if (this.isDragging) {
          const dx = x - this.dragStartX;
          if (Math.abs(dx) > 4 || Math.abs(y - p.startY) > 4) {
            this.dragMoved = true;
          }
          if (this.dragMoved && this.bars.length) {
            e.stopPropagation();
            e.preventDefault();
            const plotW = Math.max(1, this.lastPlotRect.w - this.lastPlotRect.padL - this.lastPlotRect.padR);
            const barsPerPx = this.visibleCount / plotW;
            this.rightOffset = this._clampOffset(this.dragStartOffset + dx * barsPerPx);
            this.crossX = null;
            this.crossY = null;
            this.draw();
            return;
          }
        }
      }

      if (!this.isDragging && e.pointerType !== 'touch') {
        this.crossX = x;
        this.crossY = y;
        if (this.jumpPillRect) {
          const r = this.jumpPillRect;
          this.canvas.style.cursor = x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h ? 'pointer' : 'grab';
        } else {
          this.canvas.style.cursor = 'grab';
        }
        this.draw();
      }
    });

    const endPointer = (e: PointerEvent) => {
      const p = this.activePointers.get(e.pointerId);
      if (p && !this.dragMoved && this.activePointers.size === 1 && e.pointerType === 'touch') {
        // Single touch tap toggles crosshair inspection bar at tapped point
        if (this.crossX != null && Math.abs(this.crossX - p.x) < 16 && Math.abs((this.crossY ?? 0) - p.y) < 16) {
          this.crossX = null;
          this.crossY = null;
        } else {
          this.crossX = p.x;
          this.crossY = p.y;
        }
      }
      this.activePointers.delete(e.pointerId);
      try { this.canvas.releasePointerCapture(e.pointerId); } catch {}
      if (this.activePointers.size === 0) {
        this.isDragging = false;
        this.dragMoved = false;
        this.pinchLastDist = null;
        this.canvas.style.cursor = 'grab';
      } else if (this.activePointers.size === 1) {
        const remain = [...this.activePointers.values()][0];
        this.isDragging = true;
        this.dragStartX = remain.x;
        this.dragStartOffset = this.rightOffset;
        this.pinchLastDist = null;
      }
      this.draw();
    };

    on('pointerup', endPointer);
    on('pointercancel', endPointer);
    on('pointerleave', e => {
      if (e.pointerType !== 'touch' && !this.isDragging) {
        this.crossX = null;
        this.crossY = null;
        this.draw();
      }
    });
  }

  private _maxVisible(): number {
    return Math.max(60, this.bars.length || 60);
  }

  private _clampVisible(v: number): number {
    return Math.max(12, Math.min(this._maxVisible(), Math.round(v * 10) / 10));
  }

  private _clampOffset(off: number): number {
    const maxOff = Math.max(0, this.bars.length - 6);
    return Math.max(0, Math.min(maxOff, off));
  }

  getViewport(): KlineViewportState {
    return { visibleCount: this.visibleCount, rightOffset: this.rightOffset };
  }

  setViewport(v: Partial<KlineViewportState>): void {
    if (typeof v.visibleCount === 'number' && Number.isFinite(v.visibleCount)) {
      this.visibleCount = Math.max(12, Math.min(400, v.visibleCount));
    }
    if (typeof v.rightOffset === 'number' && Number.isFinite(v.rightOffset)) {
      this.rightOffset = Math.max(0, v.rightOffset);
    }
    this.draw();
  }

  zoomBy(factor: number, anchorRatio = 0.7): void {
    if (!this.bars.length) return;
    const oldCount = this.visibleCount;
    const newCount = this._clampVisible(oldCount * factor);
    if (Math.abs(newCount - oldCount) < 0.01) return;
    // Preserve the bar under anchorRatio (0 = left edge, 1 = right edge)
    const barsFromRight = this.rightOffset + (1 - anchorRatio) * oldCount;
    this.visibleCount = newCount;
    this.rightOffset = this._clampOffset(barsFromRight - (1 - anchorRatio) * newCount);
    this.draw();
  }

  resetView(): void {
    this.visibleCount = 56;
    this.rightOffset = 0;
    this.crossX = null;
    this.crossY = null;
    this.draw();
  }

  setData(bars: KlineBar[], label = '', interval = '1s'): void {
    const contextChanged = label !== this.label || interval !== this.interval;
    const prevLastKey = this.bars.length ? barKey(this.bars[this.bars.length - 1]) : null;
    const next = Array.isArray(bars) ? bars : [];

    if (!contextChanged && this.rightOffset > 0.25 && prevLastKey != null && next.length > 0) {
      // Shift rightOffset forward by newly appended bars so inspecting history never jumps
      const idx = next.findIndex(b => barKey(b) === prevLastKey);
      if (idx >= 0 && idx < next.length - 1) {
        this.rightOffset += (next.length - 1) - idx;
      }
    } else if (contextChanged) {
      this.rightOffset = 0;
      this.crossX = null;
      this.crossY = null;
    }

    this.bars = next;
    this.label = label;
    this.interval = interval;
    this.visibleCount = Math.max(12, Math.min(Math.max(60, next.length), this.visibleCount));
    this.rightOffset = this._clampOffset(this.rightOffset);
    this.draw();
  }

  dispose(): void {
    this.disposed = true;
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    for (const fn of this.cleanups) fn();
    this.cleanups.length = 0;
  }

  draw(): void {
    if (this.disposed) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(220, this.canvas.clientWidth || 400);
    const h = Math.max(160, this.canvas.clientHeight || 240);
    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
    }

    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#081410';
    ctx.fillRect(0, 0, w, h);
    this.jumpPillRect = null;

    if (!this.bars.length) {
      ctx.fillStyle = '#7ea393';
      ctx.font = '12px system-ui';
      ctx.textAlign = 'center';
      ctx.fillText('等待云端行情快照...', w / 2, h / 2);
      return;
    }

    const padL = 8;
    const padR = 58;
    const padT = w < 380 ? 34 : 28;
    const padB = 22;
    this.lastPlotRect = { padL, padR, padT, padB, w, h };

    const plotW = Math.max(60, w - padL - padR);
    const plotH = Math.max(80, h - padT - padB);
    const priceH = Math.floor(plotH * 0.74);
    const gap = 8;
    const volTop = padT + priceH + gap;
    const volH = Math.max(24, plotH - priceH - gap);

    const total = this.bars.length;
    const visCount = Math.min(total, Math.max(1, Math.round(this.visibleCount)));
    const endFloat = total - this.rightOffset;
    const endIdx = Math.max(1, Math.min(total, Math.round(endFloat)));
    const startIdx = Math.max(0, endIdx - visCount);
    const view = this.bars.slice(startIdx, endIdx);
    const n = view.length;
    if (!n) return;

    // Precompute MAs across full array so moving averages remain continuous while panning left
    const calcMA = (period: number, absIdx: number): number | null => {
      if (absIdx < period - 1) return null;
      let sum = 0;
      for (let k = absIdx - period + 1; k <= absIdx; k++) sum += this.bars[k].close;
      return sum / period;
    };

    let minP = Infinity;
    let maxP = -Infinity;
    let minLowIdx = 0;
    let maxHighIdx = 0;
    let maxV = 1;
    for (let i = 0; i < n; i++) {
      const b = view[i];
      if (b.low < minP) { minP = b.low; minLowIdx = i; }
      if (b.high > maxP) { maxP = b.high; maxHighIdx = i; }
      if ((b.volume || 0) > maxV) maxV = b.volume || 1;
    }
    const rawMin = minP;
    const rawMax = maxP;
    const range = Math.max(0.05, maxP - minP);
    minP -= range * 0.09;
    maxP += range * 0.09;
    const py = (p: number) => padT + ((maxP - p) / Math.max(0.01, maxP - minP)) * priceH;
    const yp = (y: number) => maxP - ((y - padT) / Math.max(1, priceH)) * (maxP - minP);

    const visSlots = Math.max(1, Math.max(n, this.visibleCount > total ? total : n));
    const step = plotW / visSlots;
    const barLeft = (i: number) => Math.round(padL + i * step);
    const barRight = (i: number) => Math.round(padL + (i + 1) * step);
    const barCenterX = (i: number) => {
      const xl = barLeft(i);
      const bw = Math.max(1, barRight(i) - xl);
      return Math.floor(xl + bw * 0.5) + 0.5;
    };

    // Horizontal dashed price gridlines & right Y-axis labels
    ctx.strokeStyle = 'rgba(130, 195, 165, 0.11)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.font = '10px ui-monospace, monospace';
    ctx.fillStyle = '#86ad9c';
    ctx.textAlign = 'left';
    for (let i = 0; i <= 4; i++) {
      const y = padT + (i / 4) * priceH;
      const pVal = maxP - (i / 4) * (maxP - minP);
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(w - padR, y);
      ctx.stroke();
      ctx.fillText(pVal.toFixed(2), w - padR + 5, y + 3);
    }

    // Subtle volume divider & VOL label
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(130, 195, 165, 0.16)';
    ctx.beginPath();
    ctx.moveTo(padL, volTop - 3);
    ctx.lineTo(w - padR, volTop - 3);
    ctx.moveTo(w - padR, padT);
    ctx.lineTo(w - padR, h - padB);
    ctx.stroke();

    // Vertical grid & X-axis time ticks
    const tickCount = w < 380 ? 3 : w < 640 ? 4 : 6;
    ctx.fillStyle = '#7da392';
    ctx.textAlign = 'center';
    ctx.font = '9.5px ui-monospace, monospace';
    for (let t = 0; t < tickCount; t++) {
      const idx = Math.round((t / (tickCount - 1)) * (n - 1));
      const cx = barCenterX(idx);
      ctx.strokeStyle = 'rgba(130, 195, 165, 0.08)';
      ctx.beginPath();
      ctx.moveTo(cx, padT);
      ctx.lineTo(cx, h - padB);
      ctx.stroke();
      ctx.fillText(formatAxisTime(view[idx], this.interval), Math.max(padL + 22, Math.min(w - padR - 22, cx)), h - 7);
    }

    // Clip candlesticks & volume to plot region
    ctx.save();
    ctx.beginPath();
    ctx.rect(padL, padT, plotW, plotH);
    ctx.clip();

    // Candles & Volume bars (seamless edge-to-edge touching [xLeft, xRight) with zero gap)
    for (let i = 0; i < n; i++) {
      const b = view[i];
      const xLeft = barLeft(i);
      const xRight = barRight(i);
      const barW = Math.max(1, xRight - xLeft);
      const cx = Math.floor(xLeft + barW * 0.5) + 0.5;
      const isUp = b.close >= b.open;
      const color = isUp ? '#f06568' : '#4ec985';
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = 1;

      ctx.beginPath();
      ctx.moveTo(cx, py(b.high));
      ctx.lineTo(cx, py(b.low));
      ctx.stroke();

      const y1 = py(Math.max(b.open, b.close));
      const y2 = py(Math.min(b.open, b.close));
      const bodyH = Math.max(1.2, y2 - y1);
      ctx.fillRect(xLeft, y1, barW, bodyH);
      if (barW >= 5 && bodyH >= 3) {
        // Ultra-subtle inset seam keeps adjacent same-color candles readable while flush
        ctx.fillStyle = 'rgba(8, 20, 16, 0.20)';
        ctx.fillRect(xRight - 1, y1, 1, bodyH);
        ctx.fillStyle = color;
      }

      const vh = Math.max(1, ((b.volume || 0) / maxV) * (volH - 4));
      ctx.globalAlpha = 0.42;
      ctx.fillRect(xLeft, volTop + volH - vh, barW, vh);
      ctx.globalAlpha = 1;
    }

    // MA5 / MA10 / MA20
    const drawMA = (period: number, color: string) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < n; i++) {
        const val = calcMA(period, startIdx + i);
        if (val == null) continue;
        const cx = barCenterX(i);
        const y = py(val);
        if (!started) { ctx.moveTo(cx, y); started = true; } else ctx.lineTo(cx, y);
      }
      ctx.stroke();
    };
    drawMA(5, '#f4c86b');
    drawMA(10, '#6cc4ee');
    drawMA(20, '#c792ea');

    // Viewport High / Low pointer markers
    ctx.font = 'bold 9.5px ui-monospace, monospace';
    const drawExtreme = (idx: number, price: number, isHigh: boolean) => {
      const cx = barCenterX(idx);
      const y = py(price);
      const txt = price.toFixed(2);
      const rightSide = cx > padL + plotW * 0.55;
      ctx.fillStyle = isHigh ? '#ff9ea0' : '#8ef0b8';
      ctx.textAlign = rightSide ? 'right' : 'left';
      const labelTxt = rightSide ? `${txt} →` : `← ${txt}`;
      ctx.fillText(labelTxt, rightSide ? cx - 4 : cx + 4, isHigh ? Math.max(padT + 10, y - 3) : Math.min(padT + priceH - 4, y + 10));
    };
    drawExtreme(maxHighIdx, rawMax, true);
    if (minLowIdx !== maxHighIdx || rawMax > rawMin) {
      drawExtreme(minLowIdx, rawMin, false);
    }

    ctx.restore();

    // VOL tag
    ctx.fillStyle = '#739a88';
    ctx.font = '9.5px ui-monospace, monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`VOL`, padL + 2, volTop + 9);

    // Live current price dashed line & colored right-axis tag pill
    const latest = this.bars[total - 1];
    const latestUp = latest.close >= latest.open;
    const latestColor = latestUp ? '#f06568' : '#4ec985';
    const latestY = py(latest.close);
    if (latestY >= padT && latestY <= padT + priceH) {
      ctx.strokeStyle = latestColor;
      ctx.globalAlpha = 0.72;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(padL, latestY);
      ctx.lineTo(w - padR, latestY);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;

      ctx.fillStyle = latestColor;
      ctx.fillRect(w - padR + 1, latestY - 8, padR - 3, 16);
      ctx.fillStyle = '#07140f';
      ctx.font = 'bold 10px ui-monospace, monospace';
      ctx.textAlign = 'left';
      ctx.fillText(latest.close.toFixed(2), w - padR + 4, latestY + 3.5);
    }

    // Active inspection bar (hovered or latest)
    let hoverIdx: number | null = null;
    if (this.crossX != null && this.crossX >= padL && this.crossX <= w - padR) {
      hoverIdx = Math.max(0, Math.min(n - 1, Math.floor((this.crossX - padL) / step)));
    }
    const activeAbsIdx = hoverIdx != null ? startIdx + hoverIdx : total - 1;
    const activeBar = this.bars[activeAbsIdx];
    const prevClose = activeAbsIdx > 0 ? this.bars[activeAbsIdx - 1].close : activeBar.open;
    const chgPct = prevClose > 0 ? ((activeBar.close - prevClose) / prevClose) * 100 : 0;
    const chgUp = chgPct >= 0;

    // Top OHLCV & MA5/10/20 legend strip
    ctx.textAlign = 'left';
    const ma5 = calcMA(5, activeAbsIdx);
    const ma10 = calcMA(10, activeAbsIdx);
    const ma20 = calcMA(20, activeAbsIdx);
    ctx.font = 'bold 10px ui-monospace, monospace';
    let lx = padL;
    ctx.fillStyle = '#d9ede3';
    const titleStr = this.label ? `${this.label} ` : '';
    ctx.fillText(titleStr, lx, 11);
    lx += ctx.measureText(titleStr).width;

    const drawSeg = (txt: string, col: string) => {
      ctx.fillStyle = col;
      ctx.fillText(txt, lx, 11);
      lx += ctx.measureText(txt).width + 5;
    };
    const ohlcCol = chgUp ? '#f06568' : '#4ec985';
    if (w >= 430) {
      drawSeg(`开:${activeBar.open.toFixed(2)}`, ohlcCol);
      drawSeg(`高:${activeBar.high.toFixed(2)}`, ohlcCol);
      drawSeg(`低:${activeBar.low.toFixed(2)}`, ohlcCol);
      drawSeg(`收:${activeBar.close.toFixed(2)}`, ohlcCol);
      drawSeg(`${chgUp ? '+' : ''}${chgPct.toFixed(2)}%`, ohlcCol);
    } else {
      drawSeg(`${activeBar.close.toFixed(2)}`, ohlcCol);
      drawSeg(`${chgUp ? '+' : ''}${chgPct.toFixed(2)}%`, ohlcCol);
      drawSeg(`V:${Math.round(activeBar.volume || 0)}`, '#91b5a4');
    }

    // Second compact legend row: MA5 / MA10 / MA20 + range count
    ctx.font = '9.5px ui-monospace, monospace';
    lx = padL;
    const maY = 23;
    const drawMaSeg = (txt: string, col: string) => {
      ctx.fillStyle = col;
      ctx.fillText(txt, lx, maY);
      lx += ctx.measureText(txt).width + 8;
    };
    drawMaSeg(`MA5:${ma5 != null ? ma5.toFixed(2) : '--'}`, '#f4c86b');
    drawMaSeg(`MA10:${ma10 != null ? ma10.toFixed(2) : '--'}`, '#6cc4ee');
    drawMaSeg(`MA20:${ma20 != null ? ma20.toFixed(2) : '--'}`, '#c792ea');
    ctx.fillStyle = '#739a88';
    ctx.textAlign = 'right';
    ctx.fillText(`${startIdx + 1}-${endIdx}/${total}`, w - padR - 2, maY);

    // Jump-to-latest pill when viewing history
    if (this.rightOffset > 1) {
      const pillW = 78;
      const pillH = 20;
      const pillX = w - padR - pillW - 6;
      const pillY = padT + priceH - pillH - 6;
      this.jumpPillRect = { x: pillX, y: pillY, w: pillW, h: pillH };
      ctx.fillStyle = 'rgba(20, 52, 40, 0.92)';
      ctx.strokeStyle = '#4ec985';
      ctx.lineWidth = 1;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(pillX, pillY, pillW, pillH, 99);
      else ctx.rect(pillX, pillY, pillW, pillH);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#e7f8ef';
      ctx.font = 'bold 10px system-ui';
      ctx.textAlign = 'center';
      ctx.fillText('回到最新 ⏭', pillX + pillW / 2, pillY + 13.5);
    }

    // Crosshair lines, axis badges & floating OHLCV card
    if (hoverIdx != null && this.crossY != null && this.crossY >= padT && this.crossY <= h - padB) {
      const cx = barCenterX(hoverIdx);
      ctx.strokeStyle = 'rgba(220, 245, 235, 0.38)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(cx, padT);
      ctx.lineTo(cx, h - padB);
      ctx.moveTo(padL, this.crossY);
      ctx.lineTo(w - padR, this.crossY);
      ctx.stroke();
      ctx.setLineDash([]);

      // Right-axis price badge
      if (this.crossY <= padT + priceH) {
        const hoverPx = yp(this.crossY);
        ctx.fillStyle = '#1f4938';
        ctx.fillRect(w - padR + 1, this.crossY - 8, padR - 3, 16);
        ctx.fillStyle = '#f2fff8';
        ctx.font = 'bold 10px ui-monospace, monospace';
        ctx.textAlign = 'left';
        ctx.fillText(hoverPx.toFixed(2), w - padR + 4, this.crossY + 3.5);
      }

      // Bottom-axis time badge
      const tStr = formatAxisTime(activeBar, this.interval);
      const tW = Math.max(38, ctx.measureText(tStr).width + 10);
      const tX = Math.max(padL, Math.min(w - padR - tW, cx - tW / 2));
      ctx.fillStyle = '#1f4938';
      ctx.fillRect(tX, h - padB + 2, tW, 17);
      ctx.fillStyle = '#f2fff8';
      ctx.font = '9.5px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(tStr, tX + tW / 2, h - padB + 14);

      // Floating OHLCV card positioned away from cursor
      const boxW = 128;
      const boxH = 74;
      const bx = cx > padL + plotW * 0.5 ? padL + 6 : w - padR - boxW - 6;
      const by = padT + 6;
      ctx.fillStyle = 'rgba(7, 20, 15, 0.90)';
      ctx.strokeStyle = 'rgba(130, 210, 170, 0.35)';
      ctx.lineWidth = 1;
      ctx.fillRect(bx, by, boxW, boxH);
      ctx.strokeRect(bx, by, boxW, boxH);
      ctx.font = '10px ui-monospace, monospace';
      ctx.textAlign = 'left';
      const rows: Array<[string, string, string]> = [
        ['时间', tStr, '#cde6da'],
        ['开盘', activeBar.open.toFixed(2), '#e8f5ef'],
        ['最高', activeBar.high.toFixed(2), '#ff9ea0'],
        ['最低', activeBar.low.toFixed(2), '#8ef0b8'],
        ['收盘', `${activeBar.close.toFixed(2)} (${chgUp ? '+' : ''}${chgPct.toFixed(1)}%)`, ohlcCol],
        ['成交', `${Math.round(activeBar.volume || 0)}`, '#f4c86b']
      ];
      rows.forEach(([k, v, col], idx) => {
        ctx.fillStyle = '#89b09f';
        ctx.fillText(k, bx + 6, by + 12 + idx * 11.5);
        ctx.fillStyle = col;
        ctx.fillText(v, bx + 34, by + 12 + idx * 11.5);
      });
    }
  }
}
