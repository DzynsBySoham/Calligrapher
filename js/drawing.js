/* Calligrapher — worksheet drawing pads.
   All strokes are captured in font units (1000 upem, y-up) so the original
   handwriting is preserved exactly, independent of screen size or DPI. */
(function (global) {
  'use strict';
  const NS = (global.Calligrapher = global.Calligrapher || {});
  const { FONT_METRICS, clamp } = NS;

  const LOGICAL = 1000;
  const TOP = FONT_METRICS.ascender;      // 800
  const BOTTOM = FONT_METRICS.descender;  // -200
  const HISTORY_LIMIT = 50;

  function pointSegmentDistance(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let t = len2 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
    t = clamp(t, 0, 1);
    const x = ax + t * dx, y = ay + t * dy;
    return Math.hypot(px - x, py - y);
  }

  class DrawingPad {
    constructor(canvas, options) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.glyph = options.glyph || null;
      this.char = options.char || '';
      this.referenceChar = options.referenceChar != null ? options.referenceChar : this.char;
      this.showReference = options.showReference !== false;
      this.showGuides = options.showGuides !== false;
      this.compact = !!options.compact;
      this.interactive = options.interactive !== false;
      this.onChange = options.onChange || function () {};
      this.onActivate = options.onActivate || function () {};
      this.onStrokeEnd = options.onStrokeEnd || function () {};
      this.tool = 'brush';
      this.brushSize = options.brushSize || 70;
      this.eraserSize = options.eraserSize || 110;
      this.undoStack = [];
      this.redoStack = [];
      this.currentStroke = null;
      this.erasing = false;
      this.erasedSomething = false;
      this.resetSnapshot = null;
      this.pointerId = null;
      this.hoverPoint = null;
      this.dirty = true;
      this.rafId = 0;
      this.destroyed = false;

      this._bind();
      this.resizeObserver = typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => this.resize())
        : null;
      if (this.resizeObserver) this.resizeObserver.observe(canvas);
      this.resize();
    }

    _bind() {
      const c = this.canvas;
      c.dataset.interactive = this.interactive ? 'true' : 'false';
      if (!this.interactive) {
        // Worksheet tiles are previews. Let the browser own touch scrolling;
        // drawing is enabled only on the dedicated focus surface.
        c.style.touchAction = 'auto';
        return;
      }
      c.style.touchAction = 'none';
      this._onDown = this._onPointerDown.bind(this);
      this._onMove = this._onPointerMove.bind(this);
      this._onUp = this._onPointerUp.bind(this);
      this._onLeave = this._onPointerLeave.bind(this);
      c.addEventListener('pointerdown', this._onDown);
      c.addEventListener('pointermove', this._onMove);
      c.addEventListener('pointerup', this._onUp);
      c.addEventListener('pointercancel', this._onUp);
      c.addEventListener('pointerleave', this._onLeave);
      c.addEventListener('contextmenu', (e) => e.preventDefault());
    }

    destroy() {
      this.destroyed = true;
      if (this.resizeObserver) this.resizeObserver.disconnect();
      if (this.rafId) cancelAnimationFrame(this.rafId);
      if (!this.interactive) return;
      const c = this.canvas;
      c.removeEventListener('pointerdown', this._onDown);
      c.removeEventListener('pointermove', this._onMove);
      c.removeEventListener('pointerup', this._onUp);
      c.removeEventListener('pointercancel', this._onUp);
      c.removeEventListener('pointerleave', this._onLeave);
    }

    setGlyph(glyph, char, options) {
      this.glyph = glyph;
      if (char != null) {
        this.char = char;
        this.referenceChar = char;
      }
      if (!options || options.resetHistory !== false) {
        this.undoStack = [];
        this.redoStack = [];
      }
      this.dirty = true;
      this.requestRender();
    }

    setTool(tool) {
      this.tool = tool;
      if (this.interactive) this.canvas.style.cursor = tool === 'eraser' ? 'none' : 'crosshair';
      this.dirty = true;
      this.requestRender();
    }

    setBrushSize(size) {
      this.brushSize = clamp(size, 8, 260);
      this.dirty = true;
      this.requestRender();
    }

    resize() {
      const rect = this.canvas.getBoundingClientRect();
      const dpr = Math.min(3, global.devicePixelRatio || 1);
      const w = Math.max(1, Math.round(rect.width * dpr));
      const h = Math.max(1, Math.round(rect.height * dpr));
      if (this.canvas.width !== w || this.canvas.height !== h) {
        this.canvas.width = w;
        this.canvas.height = h;
      }
      this.pixelSize = Math.min(w, h);
      this.pixelOffsetX = (w - this.pixelSize) / 2;
      this.pixelOffsetY = (h - this.pixelSize) / 2;
      this.dirty = true;
      this.requestRender();
    }

    toLogical(clientX, clientY) {
      const rect = this.canvas.getBoundingClientRect();
      // The em is square. Fit it inside the canvas and centre it, exactly as
      // render() does, so pointer input and visible ink share one transform.
      const side = Math.max(1, Math.min(rect.width, rect.height));
      const offsetX = (rect.width - side) / 2;
      const offsetY = (rect.height - side) / 2;
      const scale = side / LOGICAL;
      const x = (clientX - rect.left - offsetX) / scale;
      const y = TOP - (clientY - rect.top - offsetY) / scale;
      return [x, y];
    }

    _eventPoints(e) {
      const events = (e.getCoalescedEvents && e.pointerType !== 'mouse') ? e.getCoalescedEvents() : [e];
      const list = events && events.length ? events : [e];
      return list.map((ev) => {
        const p = this.toLogical(ev.clientX, ev.clientY);
        let pressure = 0.5;
        if (ev.pointerType === 'pen') pressure = ev.pressure > 0 ? ev.pressure : 0.5;
        else if (ev.pointerType === 'touch') pressure = (ev.pressure > 0 && ev.pressure < 1) ? ev.pressure : 0.5;
        return [p[0], p[1], pressure];
      });
    }

    _onPointerDown(e) {
      if (!this.interactive) return;
      if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
      if (this.pointerId !== null) return;
      e.preventDefault();
      this.onActivate(this);
      this.pointerId = e.pointerId;
      try { this.canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      const points = this._eventPoints(e);
      if (this.tool === 'eraser') {
        this.erasing = true;
        this.erasedSomething = false;
        this._pushHistory();
        this._eraseAt(points[points.length - 1]);
      } else {
        this._pushHistory();
        this.currentStroke = { points: [], size: this.brushSize, tool: 'brush' };
        for (const p of points) this._appendPoint(p);
      }
      this.dirty = true;
      this.requestRender();
    }

    _onPointerMove(e) {
      if (!this.interactive) return;
      const p = this.toLogical(e.clientX, e.clientY);
      this.hoverPoint = p;
      if (this.pointerId !== e.pointerId) {
        if (this.tool === 'eraser') { this.dirty = true; this.requestRender(); }
        return;
      }
      e.preventDefault();
      const points = this._eventPoints(e);
      if (this.erasing) {
        for (const ep of points) this._eraseAt(ep);
      } else if (this.currentStroke) {
        for (const ep of points) this._appendPoint(ep);
      }
      this.dirty = true;
      this.requestRender();
    }

    _onPointerUp(e) {
      if (!this.interactive) return;
      if (this.pointerId !== e.pointerId) return;
      try { this.canvas.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      this.pointerId = null;
      if (this.erasing) {
        this.erasing = false;
        if (this.erasedSomething) {
          this._changed(true);
          this.onStrokeEnd();
        } else {
          // Nothing was erased — drop the snapshot taken on pointer down.
          this.undoStack.pop();
        }
      } else if (this.currentStroke) {
        if (this.currentStroke.points.length) {
          if (!this.glyph.strokes) this.glyph.strokes = [];
          this.glyph.strokes.push(this.currentStroke);
          this._changed(true);
          this.onStrokeEnd();
        }
        this.currentStroke = null;
      }
      this.dirty = true;
      this.requestRender();
    }

    _onPointerLeave() {
      this.hoverPoint = null;
      if (this.tool === 'eraser') { this.dirty = true; this.requestRender(); }
    }

    _appendPoint(p) {
      const stroke = this.currentStroke;
      const pts = stroke.points;
      const last = pts[pts.length - 1];
      if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) >= 1.4) {
        pts.push(p);
      }
    }

    _eraseAt(p) {
      if (!this.glyph || !this.glyph.strokes || !this.glyph.strokes.length) return;
      const radius = this.eraserSize / 2;
      const keep = [];
      let removed = false;
      for (const stroke of this.glyph.strokes) {
        const pts = stroke.points || [];
        let hit = false;
        const half = (stroke.size || 60) / 2;
        if (pts.length === 1) {
          hit = Math.hypot(p[0] - pts[0][0], p[1] - pts[0][1]) <= radius + half;
        } else {
          for (let i = 0; i < pts.length - 1 && !hit; i++) {
            if (pointSegmentDistance(p[0], p[1], pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]) <= radius + half) hit = true;
          }
        }
        if (hit) removed = true;
        else keep.push(stroke);
      }
      if (removed) {
        this.glyph.strokes = keep;
        this.erasedSomething = true;
        this.dirty = true;
        this.requestRender();
      }
    }

    _pushHistory() {
      if (!this.glyph) return;
      this.undoStack.push(JSON.stringify(this.glyph.strokes || []));
      if (this.undoStack.length > HISTORY_LIMIT) this.undoStack.shift();
      this.redoStack = [];
    }

    _changed(committed) {
      this.dirty = true;
      this.onChange(this.glyph, { committed: !!committed });
    }

    canUndo() { return this.undoStack.length > 0; }
    canRedo() { return this.redoStack.length > 0; }

    undo() {
      if (!this.undoStack.length || !this.glyph) return;
      this.redoStack.push(JSON.stringify(this.glyph.strokes || []));
      this.glyph.strokes = JSON.parse(this.undoStack.pop());
      this._changed(true);
      this.requestRender();
    }

    redo() {
      if (!this.redoStack.length || !this.glyph) return;
      this.undoStack.push(JSON.stringify(this.glyph.strokes || []));
      this.glyph.strokes = JSON.parse(this.redoStack.pop());
      this._changed(true);
      this.requestRender();
    }

    clear() {
      if (!this.glyph || !(this.glyph.strokes || []).length) return;
      this._pushHistory();
      this.glyph.strokes = [];
      this._changed(true);
      this.requestRender();
    }

    captureResetPoint() {
      if (this.glyph) this.resetSnapshot = JSON.stringify(this.glyph.strokes || []);
    }

    reset() {
      if (!this.glyph || this.resetSnapshot == null) return;
      this._pushHistory();
      this.glyph.strokes = JSON.parse(this.resetSnapshot);
      this._changed(true);
      this.requestRender();
    }

    requestRender() {
      if (this.rafId || this.destroyed) return;
      this.rafId = requestAnimationFrame(() => {
        this.rafId = 0;
        if (this.dirty) this.render();
      });
    }

    render() {
      this.dirty = false;
      const ctx = this.ctx;
      const size = this.pixelSize || Math.min(this.canvas.width, this.canvas.height);
      const dprScale = size / LOGICAL;
      const offsetX = this.pixelOffsetX || 0;
      const offsetY = this.pixelOffsetY || 0;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      // Map font space (ascender 800 at top, descender -200 at bottom) into
      // the same centred square used by toLogical().
      ctx.setTransform(dprScale, 0, 0, -dprScale, offsetX, offsetY + dprScale * TOP);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (this.showGuides) this._drawGuides(ctx, dprScale);
      if (this.showReference && this.referenceChar && this.referenceChar !== ' ') {
        this._drawReference(ctx);
      }
      this._drawInk(ctx);

      if (this.tool === 'eraser' && this.hoverPoint && !this.compact) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(this.hoverPoint[0], this.hoverPoint[1], this.eraserSize / 2, 0, Math.PI * 2);
        ctx.lineWidth = 2 / dprScale;
        ctx.strokeStyle = 'rgba(23, 23, 22, 0.5)';
        ctx.setLineDash([8 / dprScale, 8 / dprScale]);
        ctx.stroke();
        ctx.restore();
      }
    }

    _drawGuides(ctx, dprScale) {
      const line = (y, color, dash) => {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(LOGICAL, y);
        ctx.lineWidth = (this.compact ? 1.4 : 1) / dprScale;
        ctx.strokeStyle = color;
        ctx.setLineDash(dash ? dash.map((d) => d / dprScale) : []);
        ctx.stroke();
      };
      line(FONT_METRICS.capHeight, 'rgba(23, 23, 22, 0.15)', [3, 9]);
      line(FONT_METRICS.xHeight, 'rgba(23, 23, 22, 0.11)', [2, 11]);
      line(0, 'rgba(23, 23, 22, 0.32)');
      line(FONT_METRICS.descender, 'rgba(23, 23, 22, 0.15)', [3, 9]);
      ctx.setLineDash([]);
      // Centre line and writing box.
      ctx.beginPath();
      ctx.moveTo(LOGICAL / 2, BOTTOM);
      ctx.lineTo(LOGICAL / 2, TOP);
      ctx.lineWidth = 1 / dprScale;
      ctx.strokeStyle = 'rgba(23, 23, 22, 0.07)';
      ctx.stroke();
      if (!this.compact) {
        ctx.strokeRect(0, BOTTOM, LOGICAL, LOGICAL);
      }
    }

    _drawReference(ctx) {
      ctx.save();
      ctx.translate(LOGICAL / 2, 0);
      ctx.scale(1, -1);
      ctx.fillStyle = this.compact ? 'rgba(23, 23, 22, 0.07)' : 'rgba(23, 23, 22, 0.065)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      const size = this.referenceChar.length > 1 ? 560 : 760;
      ctx.font = size + 'px "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif';
      ctx.fillText(this.referenceChar, 0, 0);
      ctx.restore();
    }

    _drawInk(ctx) {
      if (!this.glyph) return;
      const strokes = (this.glyph.strokes || []).slice();
      if (this.currentStroke) strokes.push(this.currentStroke);
      ctx.fillStyle = '#171716';
      ctx.strokeStyle = '#171716';
      for (const stroke of strokes) {
        const pts = stroke.points || [];
        if (!pts.length) continue;
        if (pts.length === 1) {
          const w = Math.max(2, stroke.size * NS.glyph.pressureWidth(pts[0][2])) / 2;
          ctx.beginPath();
          ctx.arc(pts[0][0], pts[0][1], w, 0, Math.PI * 2);
          ctx.fill();
          continue;
        }
        for (let i = 0; i < pts.length - 1; i++) {
          const a = pts[i], b = pts[i + 1];
          const wa = Math.max(2, stroke.size * NS.glyph.pressureWidth(a[2]));
          const wb = Math.max(2, stroke.size * NS.glyph.pressureWidth(b[2]));
          ctx.beginPath();
          ctx.moveTo(a[0], a[1]);
          ctx.lineTo(b[0], b[1]);
          ctx.lineWidth = (wa + wb) / 2;
          ctx.stroke();
        }
      }
      if (this.glyph.imported && this.glyph.imported.contours && this.glyph.imported.contours.length) {
        ctx.beginPath();
        NS.glyph.traceMultiPolygon(ctx, this.glyph.imported.contours);
        ctx.fill();
      }
    }
  }

  NS.DrawingPad = DrawingPad;
})(typeof window !== 'undefined' ? window : globalThis);

if (typeof module !== 'undefined' && module.exports) {
  module.exports = (typeof window !== 'undefined' ? window : globalThis).Calligrapher;
}