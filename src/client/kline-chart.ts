// HiDPI Canvas K-Line Chart with MA5, MA15, Volume, Crosshair HUD (Chinese convention: Red Up, Green Down)

export interface KlineBar {
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
  day?: number;
  ts?: number;
}

export class KlineChartRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private bars: KlineBar[] = [];
  private crossX: number | null = null;
  private crossY: number | null = null;
  private label = '';

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    canvas.addEventListener('pointermove', e => {
      const rect = canvas.getBoundingClientRect();
      this.crossX = e.clientX - rect.left;
      this.crossY = e.clientY - rect.top;
      this.draw();
    });
    canvas.addEventListener('pointerleave', () => {
      this.crossX = null;
      this.crossY = null;
      this.draw();
    });
  }

  setData(bars: KlineBar[], label = ''): void {
    this.bars = bars.slice(-48);
    this.label = label;
    this.draw();
  }

  draw(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(220, this.canvas.clientWidth || 400);
    const h = Math.max(150, this.canvas.clientHeight || 200);
    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
    }
    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#091511';
    ctx.fillRect(0, 0, w, h);

    if (!this.bars.length) {
      ctx.fillStyle = '#7ea393';
      ctx.font = '12px system-ui';
      ctx.textAlign = 'center';
      ctx.fillText('等待云端行情快照...', w / 2, h / 2);
      return;
    }

    const padL = 8, padR = 54, padT = 20, padB = 34;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;
    const priceH = plotH * 0.74;
    const volTop = padT + priceH + 8;
    const volH = plotH - priceH - 8;

    let minP = Infinity, maxP = -Infinity, maxV = 1;
    for (const b of this.bars) {
      if (b.low < minP) minP = b.low;
      if (b.high > maxP) maxP = b.high;
      if ((b.volume || 0) > maxV) maxV = b.volume || 1;
    }
    const range = Math.max(0.05, maxP - minP);
    minP -= range * 0.08;
    maxP += range * 0.08;
    const py = (p: number) => padT + ((maxP - p) / Math.max(0.01, maxP - minP)) * priceH;

    // Grid
    ctx.strokeStyle = 'rgba(130, 195, 165, 0.12)';
    ctx.lineWidth = 1;
    ctx.font = '10px ui-monospace, monospace';
    ctx.fillStyle = '#89b09f';
    ctx.textAlign = 'left';
    for (let i = 0; i <= 4; i++) {
      const y = padT + (i / 4) * priceH;
      const pVal = maxP - (i / 4) * (maxP - minP);
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(w - padR, y);
      ctx.stroke();
      ctx.fillText(`¥${pVal.toFixed(2)}`, w - padR + 5, y + 3);
    }

    const n = this.bars.length;
    const step = plotW / Math.max(1, n);
    const bodyW = Math.max(2, Math.min(10, step * 0.65));

    // Candles & Volume
    this.bars.forEach((b, i) => {
      const cx = padL + i * step + step * 0.5;
      const isUp = b.close >= b.open;
      const color = isUp ? '#f06568' : '#4ec985';
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(cx, py(b.high));
      ctx.lineTo(cx, py(b.low));
      ctx.stroke();

      const y1 = py(Math.max(b.open, b.close));
      const y2 = py(Math.min(b.open, b.close));
      ctx.fillRect(cx - bodyW / 2, y1, bodyW, Math.max(1.5, y2 - y1));

      const vh = ((b.volume || 0) / maxV) * volH;
      ctx.globalAlpha = 0.45;
      ctx.fillRect(cx - bodyW / 2, volTop + volH - vh, bodyW, vh);
      ctx.globalAlpha = 1;
    });

    // MA5 & MA15
    const drawMA = (period: number, color: string) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      let started = false;
      for (let i = period - 1; i < n; i++) {
        let sum = 0;
        for (let k = i - period + 1; k <= i; k++) sum += this.bars[k].close;
        const cx = padL + i * step + step * 0.5;
        const y = py(sum / period);
        if (!started) { ctx.moveTo(cx, y); started = true; } else ctx.lineTo(cx, y);
      }
      ctx.stroke();
    };
    drawMA(5, '#f4c86b');
    drawMA(15, '#70c4e8');

    // Header legend
    const last = this.bars[n - 1];
    ctx.fillStyle = '#d9ede3';
    ctx.font = 'bold 11px system-ui';
    ctx.fillText(`${this.label}  收:¥${last.close.toFixed(2)}  高:¥${maxP.toFixed(2)}  低:¥${minP.toFixed(2)}`, padL, 13);

    // Crosshair
    if (this.crossX != null && this.crossY != null && this.crossX >= padL && this.crossX <= w - padR) {
      const idx = Math.max(0, Math.min(n - 1, Math.floor((this.crossX - padL) / step)));
      const b = this.bars[idx];
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(padL + idx * step + step * 0.5, padT);
      ctx.lineTo(padL + idx * step + step * 0.5, h - padB);
      ctx.moveTo(padL, this.crossY);
      ctx.lineTo(w - padR, this.crossY);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(7,18,14,0.92)';
      ctx.fillRect(padL + 2, h - 22, 310, 18);
      ctx.fillStyle = '#e8f5ef';
      ctx.font = '10px ui-monospace, monospace';
      ctx.fillText(`O:${b.open.toFixed(2)} H:${b.high.toFixed(2)} L:${b.low.toFixed(2)} C:${b.close.toFixed(2)} V:${Math.round(b.volume || 0)}`, padL + 8, h - 9);
    }
  }
}
