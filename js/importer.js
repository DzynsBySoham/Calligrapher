/* Calligrapher — worksheet image import.
   Manual crop selection is always available; automatic detection only
   proposes boxes. Imported glyphs are vectorised in the browser. */
(function (global) {
  'use strict';
  const NS = (global.Calligrapher = global.Calligrapher || {});
  const { ALL_CHARS, CATEGORIES, store, uid, clamp, debounce, escapeHtml, showToast, confirmDialog } = NS;

  class ImportWorkspace {
    constructor(container, options) {
      this.container = container;
      this.project = options.project;
      this.glyphs = options.glyphs;
      this.onGlyphSaved = options.onGlyphSaved || function () {};
      this.onGlyphDeleted = options.onGlyphDeleted || function () {};
      this.assets = [];
      this.asset = null;
      this.image = null;
      this.objectUrl = null;
      this.viewScale = 1;
      this.mode = 'select';
      this.crop = null;
      this.proposals = [];
      this.selectedChar = this._nextEmptyChar();
      this.threshold = 165;
      this.invert = false;
      this.fontUnitsPerPixel = 4;
      this.baseline = 0;
      this.offsetX = 0;
      this.lastScale = null;
      this.drag = null;
      this.destroyed = false;
      this._previewDebounced = debounce(() => this.updatePreview(), 260);
      this.init();
    }

    async init() {
      this.render();
      this.assets = await store.getAssets(this.project.id);
      if (this.assets.length) await this.selectAsset(this.assets[0].id);
      this.renderAssetList();
      this.bindStatic();
    }

    _nextEmptyChar() {
      for (const ch of ALL_CHARS) {
        const g = this.glyphs[ch];
        if (!g || (!(g.strokes && g.strokes.length) && !(g.imported && g.imported.contours && g.imported.contours.length))) return ch;
      }
      return 'A';
    }

    _hasInk(g) {
      return !!(g && ((g.strokes && g.strokes.length) || (g.imported && g.imported.contours && g.imported.contours.length)));
    }

    render() {
      this.container.innerHTML =
        '<div class="import-layout">' +
          '<div class="import-main">' +
            '<div class="import-dropzone panel" id="import-dropzone">' +
              '<input type="file" id="import-file" accept="image/png,image/jpeg,image/webp,image/gif,image/bmp,image/*" hidden>' +
              '<div class="dropzone-inner">' +
                '<p class="eyebrow">Import a worksheet</p>' +
                '<h2>Upload a photo or scan</h2>' +
                '<p>JPG, PNG, WebP and other common image formats. Good, even lighting gives the cleanest outlines.</p>' +
                '<button class="btn btn-primary" id="import-choose">Choose image</button>' +
              '</div>' +
            '</div>' +
            '<div class="import-stage panel" id="import-stage" hidden>' +
              '<div class="import-stage-toolbar">' +
                '<div class="segmented">' +
                  '<button class="seg-btn active" data-mode="select" title="Move and resize the crop">Adjust crop</button>' +
                  '<button class="seg-btn" data-mode="crop" title="Drag on the image to draw a crop">Draw crop</button>' +
                '</div>' +
                '<button class="btn btn-ghost btn-sm" id="import-autodetect">Auto-detect characters</button>' +
              '</div>' +
              '<div class="import-canvas-wrap" id="import-canvas-wrap">' +
                '<canvas id="import-canvas" aria-label="Uploaded worksheet with crop selection"></canvas>' +
              '</div>' +
              '<p class="hint">Auto-detection is only a starting point. Check every crop and character before saving.</p>' +
            '</div>' +
            '<div class="asset-strip" id="asset-strip"></div>' +
          '</div>' +
          '<aside class="import-sidebar">' +
            '<section class="panel import-controls">' +
              '<h3>Character</h3>' +
              '<label class="field"><span>Assign crop to</span>' +
                '<select id="import-char">' + this._charOptions() + '</select>' +
              '</label>' +
              '<div class="crop-readout" id="crop-readout">No crop selected yet.</div>' +
              '<div class="control-grid">' +
                '<label class="field"><span>Threshold <output id="threshold-out">165</output></span>' +
                  '<input type="range" id="import-threshold" min="40" max="245" value="165"></label>' +
                '<label class="field check"><input type="checkbox" id="import-invert"> <span>Invert (light ink on dark paper)</span></label>' +
                '<label class="field"><span>Scale <output id="scale-out">4.0</output> units/px</span>' +
                  '<input type="range" id="import-scale" min="1" max="20" step="0.1" value="4"></label>' +
                '<label class="field"><span>Baseline <output id="baseline-out">0</output></span>' +
                  '<input type="range" id="import-baseline" min="-400" max="400" step="5" value="0"></label>' +
                '<label class="field"><span>Horizontal offset <output id="offset-out">0</output></span>' +
                  '<input type="range" id="import-offset" min="-400" max="400" step="5" value="0"></label>' +
              '</div>' +
              '<div class="import-preview-wrap">' +
                '<canvas id="import-preview" width="240" height="240" aria-label="Vector preview of the imported character"></canvas>' +
                '<p class="hint">Baseline and x-height guides help you align each character.</p>' +
              '</div>' +
              '<button class="btn btn-primary btn-block" id="import-save">Save character</button>' +
            '</section>' +
            '<section class="panel">' +
              '<h3>Imported characters</h3>' +
              '<div id="import-proposals"></div>' +
              '<div class="imported-list" id="imported-list"></div>' +
            '</section>' +
          '</aside>' +
        '</div>';

      this.dropzone = this.container.querySelector('#import-dropzone');
      this.stage = this.container.querySelector('#import-stage');
      this.canvas = this.container.querySelector('#import-canvas');
      this.ctx = this.canvas.getContext('2d');
      this.previewCanvas = this.container.querySelector('#import-preview');
      this.previewCtx = this.previewCanvas.getContext('2d');
      this.charSelect = this.container.querySelector('#import-char');
      this.charSelect.value = this.selectedChar;
      this.cropReadout = this.container.querySelector('#crop-readout');
      this.importedList = this.container.querySelector('#imported-list');
      this.proposalsEl = this.container.querySelector('#import-proposals');
      this.bindStatic();
      this.renderImportedList();
      this.renderAssetList();
    }

    _charOptions() {
      return CATEGORIES.map((cat) =>
        '<optgroup label="' + escapeHtml(cat.name) + '">' +
        cat.chars.map((ch) => '<option value="' + escapeHtml(ch) + '">' + escapeHtml(ch === ' ' ? 'Space' : ch) + '</option>').join('') +
        '</optgroup>').join('');
    }

    bindStatic() {
      if (this._bound) return;
      this._bound = true;
      const fileInput = this.container.querySelector('#import-file');
      const choose = this.container.querySelector('#import-choose');
      choose.addEventListener('click', () => fileInput.click());
      fileInput.addEventListener('change', () => {
        if (fileInput.files && fileInput.files[0]) this.handleFile(fileInput.files[0]);
        fileInput.value = '';
      });
      const dz = this.dropzone;
      ['dragenter', 'dragover'].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add('dragover'); }));
      ['dragleave', 'drop'].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.remove('dragover'); }));
      dz.addEventListener('drop', (e) => {
        const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (file) this.handleFile(file);
      });

      this.container.querySelectorAll('.seg-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.mode = btn.dataset.mode;
          this.container.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
          this.canvas.style.cursor = this.mode === 'crop' ? 'crosshair' : 'default';
        });
      });
      this.container.querySelector('#import-autodetect').addEventListener('click', () => this.autoDetect());
      this.charSelect.addEventListener('change', () => { this.selectedChar = this.charSelect.value; this.drawStage(); });
      const threshold = this.container.querySelector('#import-threshold');
      threshold.addEventListener('input', () => {
        this.threshold = +threshold.value;
        this.container.querySelector('#threshold-out').textContent = threshold.value;
        this._previewDebounced();
      });
      this.container.querySelector('#import-invert').addEventListener('change', (e) => {
        this.invert = e.target.checked;
        this._previewDebounced();
      });
      const scale = this.container.querySelector('#import-scale');
      scale.addEventListener('input', () => {
        this.fontUnitsPerPixel = +scale.value;
        this.container.querySelector('#scale-out').textContent = (+scale.value).toFixed(1);
        this._previewDebounced();
      });
      const baseline = this.container.querySelector('#import-baseline');
      baseline.addEventListener('input', () => {
        this.baseline = +baseline.value;
        this.container.querySelector('#baseline-out').textContent = baseline.value;
        this._previewDebounced();
      });
      const offset = this.container.querySelector('#import-offset');
      offset.addEventListener('input', () => {
        this.offsetX = +offset.value;
        this.container.querySelector('#offset-out').textContent = offset.value;
        this._previewDebounced();
      });
      this.container.querySelector('#import-save').addEventListener('click', () => this.saveGlyph());

      this.canvas.addEventListener('pointerdown', (e) => this._onDown(e));
      this.canvas.addEventListener('pointermove', (e) => this._onMove(e));
      this.canvas.addEventListener('pointerup', (e) => this._onUp(e));
      this.canvas.addEventListener('pointercancel', (e) => this._onUp(e));
      this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
      this._resizeHandler = debounce(() => this.drawStage(), 120);
      global.addEventListener('resize', this._resizeHandler);
    }

    async handleFile(file) {
      if (file.type && !file.type.startsWith('image/')) {
        showToast('Please choose an image file (JPG, PNG, WebP…).', 'error');
        return;
      }
      try {
        const img = await NS.fileToImage(file);
        const asset = {
          id: uid('asset'), projectId: this.project.id, name: file.name || 'worksheet',
          type: file.type, blob: file, width: img.naturalWidth, height: img.naturalHeight,
          createdAt: Date.now()
        };
        await store.putAsset(asset);
        this.assets.push(asset);
        await this.selectAsset(asset.id);
        this.renderAssetList();
        showToast('Worksheet image added.', 'success');
      } catch (err) {
        showToast(err.message || 'Could not import this image.', 'error');
      }
    }

    async selectAsset(id) {
      const asset = this.assets.find((a) => a.id === id) || await store.getAsset(id);
      if (!asset) return;
      if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
      this.asset = asset;
      this.objectUrl = URL.createObjectURL(asset.blob);
      this.image = await NS.loadImage(this.objectUrl);
      this.crop = null;
      this.proposals = [];
      this.dropzone.hidden = true;
      this.stage.hidden = false;
      this.renderAssetList();
      this.drawStage();
      this.updatePreview();
    }

    renderAssetList() {
      const strip = this.container.querySelector('#asset-strip');
      if (!strip) return;
      if (!this.assets.length) { strip.innerHTML = ''; return; }
      strip.innerHTML = '<button class="asset-thumb asset-add" id="asset-add">+ Add worksheet</button>' +
        this.assets.map((a) =>
          '<div class="asset-thumb ' + (this.asset && this.asset.id === a.id ? 'active' : '') + '" data-asset="' + a.id + '">' +
            '<span class="asset-name">' + escapeHtml(a.name || 'worksheet') + '</span>' +
            '<button class="icon-btn" data-delete-asset="' + a.id + '" aria-label="Delete image">×</button>' +
          '</div>').join('');
      const addBtn = strip.querySelector('#asset-add');
      if (addBtn) addBtn.addEventListener('click', () => {
        const input = this.container.querySelector('#import-file');
        if (input) input.click();
      });
      strip.querySelectorAll('[data-asset]').forEach((el) => {
        el.addEventListener('click', (e) => {
          if (e.target.closest('[data-delete-asset]')) return;
          this.selectAsset(el.dataset.asset);
        });
      });
      strip.querySelectorAll('[data-delete-asset]').forEach((btn) => {
        btn.addEventListener('click', async (e) => {
          e.stopPropagation();
          const id = btn.dataset.deleteAsset;
          const ok = await confirmDialog({
            title: 'Remove this worksheet image?',
            message: 'Characters already saved from it stay in your font. The source image will be removed.',
            okLabel: 'Remove image', danger: true
          });
          if (!ok) return;
          await store.deleteAsset(id);
          this.assets = this.assets.filter((a) => a.id !== id);
          if (this.asset && this.asset.id === id) {
            this.asset = null; this.image = null;
            if (this.assets.length) await this.selectAsset(this.assets[0].id);
            else { this.stage.hidden = true; this.dropzone.hidden = false; }
          }
          this.renderAssetList();
        });
      });
    }

    _metrics() {
      const wrap = this.container.querySelector('#import-canvas-wrap');
      const maxW = Math.max(280, wrap.clientWidth - 2);
      const maxH = Math.max(300, Math.min(620, global.innerHeight * 0.62));
      const scale = Math.min(maxW / this.image.naturalWidth, maxH / this.image.naturalHeight, 1);
      return { scale, w: this.image.naturalWidth * scale, h: this.image.naturalHeight * scale };
    }

    drawStage() {
      if (!this.image || !this.canvas) return;
      const { scale, w, h } = this._metrics();
      this.viewScale = scale;
      const dpr = Math.min(2, global.devicePixelRatio || 1);
      this.canvas.style.width = w + 'px';
      this.canvas.style.height = h + 'px';
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
      const ctx = this.ctx;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(this.image, 0, 0, w, h);
      // Existing imported crops for this image.
      for (const ch of ALL_CHARS) {
        const g = this.glyphs[ch];
        if (g && g.imported && g.imported.source && g.imported.source.assetId === this.asset.id) {
          const c = g.imported.source.crop;
          this._drawRect(ctx, c, scale, 'rgba(106, 129, 88, 0.9)', ch, false);
        }
      }
      this.proposals.forEach((p, i) => this._drawRect(ctx, p, scale, 'rgba(160, 110, 55, 0.85)', String(i + 1), true));
      if (this.crop) this._drawRect(ctx, this.crop, scale, 'rgba(43, 39, 33, 0.95)', this.selectedChar, false, true);
    }

    _drawRect(ctx, c, scale, color, label, dashed, handles) {
      const x = c.x * scale, y = c.y * scale, w = c.w * scale, h = c.h * scale;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.setLineDash(dashed ? [5, 4] : []);
      ctx.strokeRect(x, y, w, h);
      ctx.setLineDash([]);
      if (label) {
        ctx.font = '600 12px system-ui, sans-serif';
        const tw = ctx.measureText(label).width + 10;
        ctx.fillStyle = color;
        ctx.fillRect(x, Math.max(0, y - 19), tw, 18);
        ctx.fillStyle = '#fff';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, x + 5, Math.max(9, y - 10));
      }
      if (handles) {
        const hs = 5;
        ctx.fillStyle = '#fff';
        ctx.strokeStyle = color;
        for (const [hx, hy] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]]) {
          ctx.fillRect(hx - hs, hy - hs, hs * 2, hs * 2);
          ctx.strokeRect(hx - hs, hy - hs, hs * 2, hs * 2);
        }
      }
      ctx.restore();
    }

    _toImage(e) {
      const rect = this.canvas.getBoundingClientRect();
      return {
        x: (e.clientX - rect.left) / this.viewScale,
        y: (e.clientY - rect.top) / this.viewScale
      };
    }

    _hitHandle(p) {
      if (!this.crop) return null;
      const c = this.crop, s = this.viewScale;
      const handles = { nw: [c.x, c.y], ne: [c.x + c.w, c.y], sw: [c.x, c.y + c.h], se: [c.x + c.w, c.y + c.h] };
      for (const [name, [hx, hy]] of Object.entries(handles)) {
        if (Math.hypot(p.x - hx, p.y - hy) <= 12 / s) return name;
      }
      if (p.x >= c.x && p.x <= c.x + c.w && p.y >= c.y && p.y <= c.y + c.h) return 'move';
      return null;
    }

    _onDown(e) {
      if (!this.image) return;
      e.preventDefault();
      this.canvas.setPointerCapture(e.pointerId);
      const p = this._toImage(e);
      if (this.mode === 'crop') {
        this.drag = { type: 'new', start: p };
        this.crop = { x: p.x, y: p.y, w: 1, h: 1 };
      } else {
        const hit = this._hitHandle(p);
        if (hit) {
          this.drag = { type: hit, start: p, original: { ...this.crop } };
        } else if (this.crop) {
          this.crop = null;
          this.drag = null;
        }
      }
      this.drawStage();
    }

    _onMove(e) {
      if (!this.drag || !this.image) return;
      e.preventDefault();
      const p = this._toImage(e);
      const dx = p.x - this.drag.start.x, dy = p.y - this.drag.start.y;
      const W = this.image.naturalWidth, H = this.image.naturalHeight;
      if (this.drag.type === 'new') {
        const x0 = clamp(Math.min(this.drag.start.x, p.x), 0, W);
        const y0 = clamp(Math.min(this.drag.start.y, p.y), 0, H);
        const x1 = clamp(Math.max(this.drag.start.x, p.x), 0, W);
        const y1 = clamp(Math.max(this.drag.start.y, p.y), 0, H);
        this.crop = { x: Math.round(x0), y: Math.round(y0), w: Math.round(x1 - x0), h: Math.round(y1 - y0) };
      } else if (this.drag.type === 'move') {
        const o = this.drag.original;
        this.crop = {
          x: Math.round(clamp(o.x + dx, 0, W - o.w)),
          y: Math.round(clamp(o.y + dy, 0, H - o.h)),
          w: o.w, h: o.h
        };
      } else {
        const o = this.drag.original;
        let x0 = o.x, y0 = o.y, x1 = o.x + o.w, y1 = o.y + o.h;
        if (this.drag.type.includes('w')) x0 = clamp(o.x + dx, 0, x1 - 8);
        if (this.drag.type.includes('e')) x1 = clamp(o.x + o.w + dx, x0 + 8, W);
        if (this.drag.type.includes('n')) y0 = clamp(o.y + dy, 0, y1 - 8);
        if (this.drag.type.includes('s')) y1 = clamp(o.y + o.h + dy, y0 + 8, H);
        this.crop = { x: Math.round(x0), y: Math.round(y0), w: Math.round(x1 - x0), h: Math.round(y1 - y0) };
      }
      this._updateCropReadout();
      this.drawStage();
      this._previewDebounced();
    }

    _onUp(e) {
      if (!this.drag) return;
      this.drag = null;
      if (this.crop && (this.crop.w < 4 || this.crop.h < 4)) this.crop = null;
      this._updateCropReadout();
      this.drawStage();
      this._previewDebounced();
    }

    _updateCropReadout() {
      if (!this.crop) { this.cropReadout.textContent = 'No crop selected yet.'; return; }
      const c = this.crop;
      this.cropReadout.textContent = 'Crop: x ' + c.x + ', y ' + c.y + ', ' + c.w + ' × ' + c.h + ' px';
      if (!this.lastScale) {
        const suggested = clamp(1000 / Math.max(1, c.h), 1, 20);
        this.fontUnitsPerPixel = suggested;
        const scaleInput = this.container.querySelector('#import-scale');
        scaleInput.value = suggested;
        this.container.querySelector('#scale-out').textContent = suggested.toFixed(1);
      }
    }

    updatePreview() {
      const ctx = this.previewCtx;
      const size = this.previewCanvas.width;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, size, size);
      const scale = size / 1000;
      ctx.setTransform(scale, 0, 0, -scale, 0, scale * 800);
      // guides
      ctx.lineWidth = 2 / scale;
      const line = (y, color) => {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(1000, y); ctx.strokeStyle = color; ctx.stroke();
      };
      line(700, 'rgba(120,100,70,.16)');
      line(500, 'rgba(120,100,70,.13)');
      line(0, 'rgba(120,100,70,.4)');
      line(-200, 'rgba(120,100,70,.16)');
      if (!this.crop || !this.image) return;
      try {
        const contours = NS.glyph.vectorizeCrop(this.image, this.crop, {
          threshold: this.threshold, invert: this.invert,
          fontUnitsPerPixel: this.fontUnitsPerPixel,
          baseline: this.baseline, offsetX: this.offsetX
        });
        ctx.beginPath();
        NS.glyph.traceMultiPolygon(ctx, contours);
        ctx.fillStyle = '#2b2721';
        ctx.fill();
      } catch (err) {
        /* preview is best-effort */
      }
    }

    async saveGlyph() {
      if (!this.crop || !this.image) {
        showToast('Draw a crop around a handwritten character first.', 'error');
        return;
      }
      const btn = this.container.querySelector('#import-save');
      btn.disabled = true;
      btn.textContent = 'Processing…';
      try {
        const contours = NS.glyph.vectorizeCrop(this.image, this.crop, {
          threshold: this.threshold, invert: this.invert,
          fontUnitsPerPixel: this.fontUnitsPerPixel,
          baseline: this.baseline, offsetX: this.offsetX
        });
        if (!contours.length) throw new Error('No ink was detected in this crop. Adjust the threshold or crop.');
        const char = this.selectedChar;
        const glyph = this.glyphs[char] || store.emptyGlyph(this.project.id, char);
        glyph.imported = {
          contours,
          source: {
            assetId: this.asset.id,
            crop: { ...this.crop },
            threshold: this.threshold,
            invert: this.invert,
            fontUnitsPerPixel: this.fontUnitsPerPixel,
            baseline: this.baseline,
            offsetX: this.offsetX
          }
        };
        glyph.updatedAt = Date.now();
        await store.putGlyph(glyph);
        this.glyphs[char] = glyph;
        this.lastScale = this.fontUnitsPerPixel;
        this.onGlyphSaved(glyph);
        this.renderImportedList();
        this.drawStage();
        showToast('Saved "' + char + '" to your font.', 'success');
        // Advance to the next empty character for a fast worksheet workflow.
        const next = this._nextEmptyChar();
        this.selectedChar = next;
        this.charSelect.value = next;
      } catch (err) {
        showToast(err.message || 'Could not vectorise this character.', 'error');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Save character';
      }
    }

    renderImportedList() {
      const list = this.importedList;
      const imported = ALL_CHARS.filter((ch) => this.glyphs[ch] && this.glyphs[ch].imported);
      if (!imported.length) {
        list.innerHTML = '<p class="hint">No imported characters yet. Saved characters appear here.</p>';
        return;
      }
      list.innerHTML = imported.map((ch) =>
        '<div class="imported-row">' +
          '<span class="imported-char">' + escapeHtml(ch) + '</span>' +
          '<span class="imported-meta">' + (this.glyphs[ch].imported.source ? 'from worksheet' : 'vector') + '</span>' +
          '<button class="btn btn-ghost btn-xs" data-edit-char="' + escapeHtml(ch) + '">Edit</button>' +
          '<button class="btn btn-ghost btn-xs" data-delete-char="' + escapeHtml(ch) + '">Remove</button>' +
        '</div>').join('');
      list.querySelectorAll('[data-edit-char]').forEach((btn) => {
        btn.addEventListener('click', () => this.editImported(btn.dataset.editChar));
      });
      list.querySelectorAll('[data-delete-char]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const ch = btn.dataset.deleteChar;
          const g = this.glyphs[ch];
          if (!g) return;
          g.imported = null;
          await store.putGlyph(g);
          this.onGlyphDeleted(g);
          this.renderImportedList();
          this.drawStage();
          this.updatePreview();
          showToast('Removed imported "' + ch + '".', 'info');
        });
      });
    }

    async editImported(char) {
      const g = this.glyphs[char];
      if (!g || !g.imported) return;
      const src = g.imported.source;
      this.selectedChar = char;
      this.charSelect.value = char;
      if (src) {
        if (!this.asset || this.asset.id !== src.assetId) {
          const asset = this.assets.find((a) => a.id === src.assetId);
          if (asset) await this.selectAsset(asset.id);
        }
        this.crop = { ...src.crop };
        this.threshold = src.threshold;
        this.invert = !!src.invert;
        this.fontUnitsPerPixel = src.fontUnitsPerPixel;
        this.baseline = src.baseline;
        this.offsetX = g.offsetX != null ? g.offsetX : (src.offsetX || 0);
        this.container.querySelector('#import-threshold').value = this.threshold;
        this.container.querySelector('#threshold-out').textContent = this.threshold;
        this.container.querySelector('#import-invert').checked = this.invert;
        this.container.querySelector('#import-scale').value = this.fontUnitsPerPixel;
        this.container.querySelector('#scale-out').textContent = this.fontUnitsPerPixel.toFixed(1);
        this.container.querySelector('#import-baseline').value = this.baseline;
        this.container.querySelector('#baseline-out').textContent = this.baseline;
        this.container.querySelector('#import-offset').value = this.offsetX;
        this.container.querySelector('#offset-out').textContent = this.offsetX;
        this._updateCropReadout();
        this.lastScale = this.fontUnitsPerPixel;
        this.drawStage();
        this.updatePreview();
      }
    }

    /* Optional convenience only — always review the proposed boxes. */
    async autoDetect() {
      if (!this.image) return;
      const btn = this.container.querySelector('#import-autodetect');
      btn.disabled = true;
      btn.textContent = 'Detecting…';
      try {
        await new Promise((r) => setTimeout(r, 30));
        const maxDim = 900;
        const scale = Math.min(1, maxDim / Math.max(this.image.naturalWidth, this.image.naturalHeight));
        const w = Math.max(2, Math.round(this.image.naturalWidth * scale));
        const h = Math.max(2, Math.round(this.image.naturalHeight * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
        ctx.drawImage(this.image, 0, 0, w, h);
        const binary = NS.glyph.thresholdImage(ctx.getImageData(0, 0, w, h), this.threshold, this.invert);
        NS.glyph.removeSpecks(binary, Math.max(3, Math.round(w * h * 0.0002)));
        const { data } = binary;
        const seen = new Uint8Array(w * h);
        const boxes = [];
        const stack = [];
        const minArea = Math.max(8, Math.round(w * h * 0.00015));
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const start = y * w + x;
            if (!data[start] || seen[start]) continue;
            let minX = x, maxX = x, minY = y, maxY = y, count = 0;
            stack.length = 0; stack.push(start); seen[start] = 1;
            while (stack.length) {
              const idx = stack.pop(); count++;
              const px = idx % w, py = (idx / w) | 0;
              if (px < minX) minX = px; if (px > maxX) maxX = px;
              if (py < minY) minY = py; if (py > maxY) maxY = py;
              if (px > 0 && data[idx - 1] && !seen[idx - 1]) { seen[idx - 1] = 1; stack.push(idx - 1); }
              if (px < w - 1 && data[idx + 1] && !seen[idx + 1]) { seen[idx + 1] = 1; stack.push(idx + 1); }
              if (py > 0 && data[idx - w] && !seen[idx - w]) { seen[idx - w] = 1; stack.push(idx - w); }
              if (py < h - 1 && data[idx + w] && !seen[idx + w]) { seen[idx + w] = 1; stack.push(idx + w); }
            }
            const bw = maxX - minX + 1, bh = maxY - minY + 1;
            if (count >= minArea && bw > 3 && bh > 3 && bw < w * 0.8 && bh < h * 0.8) {
              boxes.push({
                x: Math.round(minX / scale), y: Math.round(minY / scale),
                w: Math.round(bw / scale), h: Math.round(bh / scale)
              });
            }
          }
        }
        boxes.sort((a, b) => (a.y - b.y) || (a.x - b.x));
        this.proposals = boxes.slice(0, 200);
        this.renderProposals();
        this.drawStage();
        showToast(this.proposals.length ? 'Found ' + this.proposals.length + ' possible characters. Review each one.' : 'No clear characters found. Try a different threshold or draw crops manually.', this.proposals.length ? 'info' : 'error');
      } catch (err) {
        showToast('Auto-detection failed: ' + err.message, 'error');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Auto-detect characters';
      }
    }

    renderProposals() {
      if (!this.proposals.length) { this.proposalsEl.innerHTML = ''; return; }
      this.proposalsEl.innerHTML = '<p class="hint">' + this.proposals.length + ' suggestions. Choose one to load its crop.</p>' +
        '<div class="proposal-grid">' + this.proposals.map((p, i) =>
          '<button class="proposal-btn" data-proposal="' + i + '">' + (i + 1) + '</button>').join('') + '</div>';
      this.proposalsEl.querySelectorAll('[data-proposal]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const p = this.proposals[+btn.dataset.proposal];
          if (!p) return;
          this.crop = { ...p };
          this._updateCropReadout();
          this.drawStage();
          this.updatePreview();
        });
      });
    }

    destroy() {
      this.destroyed = true;
      if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
      if (this._resizeHandler) global.removeEventListener('resize', this._resizeHandler);
      if (this._previewDebounced) this._previewDebounced.cancel();
    }
  }

  NS.ImportWorkspace = ImportWorkspace;
})(typeof window !== 'undefined' ? window : globalThis);

if (typeof module !== 'undefined' && module.exports) {
  module.exports = (typeof window !== 'undefined' ? window : globalThis).Calligrapher;
}