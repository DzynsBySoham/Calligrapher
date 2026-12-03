/* Calligrapher — live typography preview and specimen */
(function (global) {
  'use strict';
  const NS = (global.Calligrapher = global.Calligrapher || {});
  const { CATEGORIES, fontEngine, debounce, escapeHtml, showToast } = NS;

  const SAMPLES = [
    'The quick brown fox jumps over the lazy dog.',
    'Pack my box with five dozen liquor jugs.',
    'How vexingly quick daft zebras jump!',
    'Almost before we knew it, we had left the ground.',
    'ABCDEFGHIJKLMNOPQRSTUVWXYZ 0123456789'
  ];

  class PreviewWorkspace {
    constructor(container, options) {
      this.container = container;
      this.project = options.project;
      this.glyphs = options.glyphs;
      this.fontFamily = 'CalligrapherPreview_' + String(this.project.id).replace(/[^A-Za-z0-9]/g, '');
      this.fontFace = null;
      this.generation = 0;
      this.state = {
        text: (this.project.settings && this.project.settings.sampleText) || SAMPLES[0],
        fontSize: 64,
        letterSpacing: 0,
        lineHeight: 1.35,
        align: 'left',
        dark: false
      };
      this.refreshDebounced = debounce(() => this.refresh(), 450);
      this.render();
      this.refresh();
    }

    render() {
      this.container.innerHTML =
        '<div class="preview-layout">' +
          '<section class="panel preview-controls">' +
            '<div class="preview-control-row">' +
              '<label class="field grow"><span>Your text</span>' +
                '<textarea id="preview-text" rows="3" spellcheck="false">' + escapeHtml(this.state.text) + '</textarea></label>' +
            '</div>' +
            '<div class="preview-control-grid">' +
              '<label class="field"><span>Size <output id="preview-size-out">64</output>px</span>' +
                '<input type="range" id="preview-size" min="18" max="160" value="64"></label>' +
              '<label class="field"><span>Letter spacing <output id="preview-tracking-out">0</output></span>' +
                '<input type="range" id="preview-tracking" min="-10" max="40" value="0"></label>' +
              '<label class="field"><span>Line height <output id="preview-leading-out">1.35</output></span>' +
                '<input type="range" id="preview-leading" min="0.9" max="2.4" step="0.05" value="1.35"></label>' +
              '<div class="field"><span>Alignment</span>' +
                '<div class="segmented" id="preview-align">' +
                  '<button class="seg-btn active" data-align="left">Left</button>' +
                  '<button class="seg-btn" data-align="center">Centre</button>' +
                  '<button class="seg-btn" data-align="right">Right</button>' +
                '</div></div>' +
              '<div class="field"><span>Background</span>' +
                '<div class="segmented" id="preview-theme">' +
                  '<button class="seg-btn active" data-theme="light">Light</button>' +
                  '<button class="seg-btn" data-theme="dark">Dark</button>' +
                '</div></div>' +
            '</div>' +
            '<div class="sample-list" id="preview-samples">' +
              SAMPLES.map((s, i) => '<button class="chip" data-sample="' + i + '">' + escapeHtml(s.length > 44 ? s.slice(0, 44) + '…' : s) + '</button>').join('') +
            '</div>' +
          '</section>' +
          '<section class="preview-stage panel" id="preview-stage">' +
            '<div class="preview-status" id="preview-status"><span class="spinner"></span> Building your typeface…</div>' +
            '<div class="preview-frame">' +
              '<textarea id="preview-surface" class="preview-surface" rows="5" spellcheck="false" aria-label="Live font preview"></textarea>' +
              '<div class="preview-skeleton" id="preview-skeleton" aria-hidden="true">' +
                '<span class="skeleton skeleton-line"></span><span class="skeleton skeleton-line"></span><span class="skeleton skeleton-line"></span>' +
              '</div>' +
            '</div>' +
          '</section>' +
          '<section class="panel specimen">' +
            '<div class="specimen-header">' +
              '<div><p class="eyebrow">Type specimen</p><h2>' + escapeHtml(this.project.name) + '</h2></div>' +
              '<p class="hint" id="specimen-coverage"></p>' +
            '</div>' +
            '<div class="specimen-body">' + this._specimenMarkup() + '</div>' +
          '</section>' +
        '</div>';

      this.surface = this.container.querySelector('#preview-surface');
      this.surface.value = this.state.text;
      this.statusEl = this.container.querySelector('#preview-status');
      this.skeletonEl = this.container.querySelector('#preview-skeleton');
      this.specimenEl = this.container.querySelector('.specimen-body');

      this.surface.addEventListener('input', () => {
        this.state.text = this.surface.value;
        this.textInput.value = this.surface.value;
      });
      this.textInput = this.container.querySelector('#preview-text');
      this.textInput.addEventListener('input', () => {
        this.state.text = this.textInput.value;
        this.surface.value = this.state.text;
      });
      this.container.querySelector('#preview-size').addEventListener('input', (e) => {
        this.state.fontSize = +e.target.value;
        this.container.querySelector('#preview-size-out').textContent = e.target.value;
        this.applyTypography();
      });
      this.container.querySelector('#preview-tracking').addEventListener('input', (e) => {
        this.state.letterSpacing = +e.target.value;
        this.container.querySelector('#preview-tracking-out').textContent = e.target.value;
        this.applyTypography();
      });
      this.container.querySelector('#preview-leading').addEventListener('input', (e) => {
        this.state.lineHeight = +e.target.value;
        this.container.querySelector('#preview-leading-out').textContent = (+e.target.value).toFixed(2);
        this.applyTypography();
      });
      this.container.querySelector('#preview-align').addEventListener('click', (e) => {
        const btn = e.target.closest('[data-align]');
        if (!btn) return;
        this.state.align = btn.dataset.align;
        this.container.querySelectorAll('#preview-align .seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
        this.applyTypography();
      });
      this.container.querySelector('#preview-theme').addEventListener('click', (e) => {
        const btn = e.target.closest('[data-theme]');
        if (!btn) return;
        this.state.dark = btn.dataset.theme === 'dark';
        this.container.querySelectorAll('#preview-theme .seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
        this.applyTypography();
      });
      this.container.querySelector('#preview-samples').addEventListener('click', (e) => {
        const btn = e.target.closest('[data-sample]');
        if (!btn) return;
        const text = SAMPLES[+btn.dataset.sample];
        this.state.text = text;
        this.textInput.value = text;
        this.surface.value = text;
      });
      this.applyTypography();
    }

    _specimenMarkup() {
      return CATEGORIES.map((cat) =>
        '<div class="specimen-group">' +
          '<h3>' + escapeHtml(cat.name) + '</h3>' +
          '<div class="specimen-grid">' +
            cat.chars.map((ch) => {
              const has = fontEngine.glyphHasInk(this.glyphs[ch]);
              return '<div class="specimen-cell ' + (has ? '' : 'missing') + '" data-char="' + escapeHtml(ch) + '" title="' + (has ? escapeHtml(ch) : 'Not drawn yet') + '">' +
                '<span class="specimen-glyph" data-glyph="' + escapeHtml(ch) + '">' + escapeHtml(ch) + '</span>' +
                '<span class="specimen-label">' + escapeHtml(ch === ' ' ? 'space' : ch) + '</span>' +
              '</div>';
            }).join('') +
          '</div>' +
        '</div>').join('');
    }

    applyTypography() {
      if (!this.surface) return;
      this.surface.style.fontSize = this.state.fontSize + 'px';
      this.surface.style.letterSpacing = this.state.letterSpacing + 'px';
      this.surface.style.lineHeight = this.state.lineHeight;
      this.surface.style.textAlign = this.state.align;
      this.surface.classList.toggle('dark', this.state.dark);
      this.surface.style.fontFamily = '"' + this.fontFamily + '", "Lexend", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    }

    async refresh() {
      const gen = ++this.generation;
      if (this.statusEl) {
        this.statusEl.hidden = false;
        this.statusEl.innerHTML = '<span class="spinner"></span> Building your typeface…';
      }
      if (this.skeletonEl) this.skeletonEl.hidden = false;
      try {
        const { buffer, report } = fontEngine.generateBinary(this.project, this.glyphs);
        const validation = fontEngine.validateBinary(buffer);
        if (gen !== this.generation) return;
        if (typeof FontFace === 'undefined') throw new Error('This browser cannot preview fonts directly.');
        const face = new FontFace(this.fontFamily, buffer);
        await face.load();
        if (gen !== this.generation) return;
        if (this.fontFace) {
          try { document.fonts.delete(this.fontFace); } catch (e) { /* ignore */ }
        }
        this.fontFace = face;
        document.fonts.add(face);
        this.applyTypography();
        if (this.statusEl) this.statusEl.hidden = true;
        if (this.skeletonEl) this.skeletonEl.hidden = true;
        const coverage = this.container.querySelector('#specimen-coverage');
        if (coverage) coverage.textContent = report.included.length + ' of ' + (report.included.length + report.missing.length) + ' characters drawn · ' + validation.numGlyphs + ' glyphs in file';
        // Re-render specimen so newly drawn characters use the font.
        if (this.specimenEl) {
          this.specimenEl.innerHTML = this._specimenMarkup();
          this.specimenEl.querySelectorAll('.specimen-glyph').forEach((el) => {
            el.style.fontFamily = '"' + this.fontFamily + '", "Lexend", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
          });
        }
      } catch (err) {
        if (gen !== this.generation) return;
        if (this.skeletonEl) this.skeletonEl.hidden = true;
        if (this.statusEl) {
          this.statusEl.hidden = false;
          this.statusEl.textContent = err.message || 'Could not build the preview.';
        }
      }
    }

    destroy() {
      if (this.refreshDebounced) this.refreshDebounced.cancel();
      if (this.fontFace) {
        try { document.fonts.delete(this.fontFace); } catch (e) { /* ignore */ }
        this.fontFace = null;
      }
    }
  }

  NS.PreviewWorkspace = PreviewWorkspace;
})(typeof window !== 'undefined' ? window : globalThis);

if (typeof module !== 'undefined' && module.exports) {
  module.exports = (typeof window !== 'undefined' ? window : globalThis).Calligrapher;
}