/* Calligrapher — shared utilities (no dependencies) */
(function (global) {
  'use strict';

  const NS = (global.Calligrapher = global.Calligrapher || {});

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const lerp = (a, b, t) => a + (b - a) * t;

  function uid(prefix) {
    const rand = (global.crypto && crypto.randomUUID)
      ? crypto.randomUUID()
      : 'xxxxxxxxxxxx4xxxyxxxxxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
          const r = (Math.random() * 16) | 0;
          const v = c === 'x' ? r : (r & 0x3) | 0x8;
          return v.toString(16);
        });
    return (prefix ? prefix + '_' : '') + rand;
  }

  function debounce(fn, wait) {
    let t = null;
    let pendingArgs = null;
    function debounced(...args) {
      pendingArgs = args;
      if (t) clearTimeout(t);
      t = setTimeout(() => {
        t = null;
        const a = pendingArgs;
        pendingArgs = null;
        fn.apply(null, a);
      }, wait);
    }
    debounced.flush = function () {
      if (t) {
        clearTimeout(t);
        t = null;
        const a = pendingArgs;
        pendingArgs = null;
        fn.apply(null, a);
      }
    };
    debounced.cancel = function () { if (t) clearTimeout(t); t = null; pendingArgs = null; };
    return debounced;
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str).replace(/[&<>"']/g, (c) => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));
  }

  function formatDate(ts) {
    try {
      const d = new Date(ts);
      const now = new Date();
      const sameDay = d.toDateString() === now.toDateString();
      const opts = sameDay
        ? { hour: 'numeric', minute: '2-digit' }
        : { month: 'short', day: 'numeric', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' };
      return (sameDay ? 'Today, ' : '') + d.toLocaleString(undefined, opts);
    } catch (e) {
      return '';
    }
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      a.remove();
      URL.revokeObjectURL(url);
    }, 1500);
  }

  function blobToDataURL(blob) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = () => reject(r.error || new Error('Could not read file'));
      r.readAsDataURL(blob);
    });
  }

  function dataURLToBlob(dataURL) {
    const parts = dataURL.split(',');
    const mime = (parts[0].match(/:(.*?);/) || [, 'application/octet-stream'])[1];
    const bin = atob(parts[1]);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: mime });
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('The image could not be loaded.'));
      img.src = src;
    });
  }

  function fileToImage(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Unsupported or damaged image file.')); };
      img.src = url;
    });
  }

  /* ---------- geometry ---------- */

  function dist(a, b) {
    const dx = a[0] - b[0];
    const dy = a[1] - b[1];
    return Math.hypot(dx, dy);
  }

  function polygonArea(ring) {
    let a = 0;
    for (let i = 0, n = ring.length; i < n; i++) {
      const p = ring[i];
      const q = ring[(i + 1) % n];
      a += p[0] * q[1] - q[0] * p[1];
    }
    return a / 2;
  }

  function pointInPolygon(point, ring) {
    const x = point[0], y = point[1];
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i][0], yi = ring[i][1];
      const xj = ring[j][0], yj = ring[j][1];
      const intersect = (yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / ((yj - yi) || 1e-12) + xi;
      if (intersect) inside = !inside;
    }
    return inside;
  }

  // Douglas–Peucker simplification for arrays of [x, y] points.
  function simplifyDP(points, tolerance) {
    const n = points.length;
    if (n < 3) return points.slice();
    const tol = tolerance == null ? 1 : tolerance;
    const keep = new Uint8Array(n);
    keep[0] = 1;
    keep[n - 1] = 1;
    const stack = [[0, n - 1]];
    while (stack.length) {
      const [first, last] = stack.pop();
      let maxD = 0;
      let idx = -1;
      const a = points[first];
      const b = points[last];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len2 = dx * dx + dy * dy;
      for (let i = first + 1; i < last; i++) {
        const p = points[i];
        let d;
        if (len2 === 0) {
          d = Math.hypot(p[0] - a[0], p[1] - a[1]);
        } else {
          let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2;
          t = clamp(t, 0, 1);
          const px = a[0] + t * dx;
          const py = a[1] + t * dy;
          d = Math.hypot(p[0] - px, p[1] - py);
        }
        if (d > maxD) { maxD = d; idx = i; }
      }
      if (maxD > tol && idx > 0) {
        keep[idx] = 1;
        stack.push([first, idx], [idx, last]);
      }
    }
    const out = [];
    for (let i = 0; i < n; i++) if (keep[i]) out.push(points[i]);
    return out;
  }

  function centroid(ring) {
    let x = 0, y = 0;
    for (const p of ring) { x += p[0]; y += p[1]; }
    return [x / ring.length, y / ring.length];
  }

  function showToast(message, kind) {
    const region = document.getElementById('toast-region');
    if (!region) return;
    const el = document.createElement('div');
    el.className = 'toast ' + (kind || 'info');
    el.setAttribute('role', 'status');
    el.textContent = message;
    region.appendChild(el);
    requestAnimationFrame(() => el.classList.add('visible'));
    setTimeout(() => {
      el.classList.remove('visible');
      setTimeout(() => el.remove(), 350);
    }, kind === 'error' ? 6000 : 3400);
  }

  function confirmDialog(opts) {
    return new Promise((resolve) => {
      const root = document.getElementById('modal-root');
      const overlay = document.createElement('div');
      overlay.className = 'modal-overlay';
      overlay.innerHTML =
        '<div class="modal confirm-modal" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title">' +
          '<h2 id="confirm-title">' + escapeHtml(opts.title || 'Are you sure?') + '</h2>' +
          '<p>' + escapeHtml(opts.message || '') + '</p>' +
          '<div class="modal-actions">' +
            '<button class="btn btn-ghost" data-action="cancel">' + escapeHtml(opts.cancelLabel || 'Cancel') + '</button>' +
            '<button class="btn ' + (opts.danger ? 'btn-danger' : 'btn-primary') + '" data-action="ok">' + escapeHtml(opts.okLabel || 'Confirm') + '</button>' +
          '</div>' +
        '</div>';
      root.appendChild(overlay);
      requestAnimationFrame(() => overlay.classList.add('visible'));
      const done = (value) => {
        overlay.classList.remove('visible');
        setTimeout(() => overlay.remove(), 220);
        document.removeEventListener('keydown', onKey);
        resolve(value);
      };
      const onKey = (e) => {
        if (e.key === 'Escape') done(false);
        if (e.key === 'Enter') done(true);
      };
      document.addEventListener('keydown', onKey);
      overlay.addEventListener('click', (e) => {
        const action = e.target.closest('[data-action]');
        if (action) done(action.dataset.action === 'ok');
        else if (e.target === overlay && !opts.persistent) done(false);
      });
      const okBtn = overlay.querySelector('[data-action="ok"]');
      if (okBtn) okBtn.focus();
    });
  }

  function promptDialog(opts) {
    return new Promise((resolve) => {
      const root = document.getElementById('modal-root');
      const overlay = document.createElement('div');
      overlay.className = 'modal-overlay';
      overlay.innerHTML =
        '<div class="modal" role="dialog" aria-modal="true" aria-labelledby="prompt-title">' +
          '<h2 id="prompt-title">' + escapeHtml(opts.title || 'Edit') + '</h2>' +
          (opts.message ? '<p>' + escapeHtml(opts.message) + '</p>' : '') +
          '<label class="field"><span>' + escapeHtml(opts.label || 'Name') + '</span>' +
            '<input type="text" id="prompt-input" value="' + escapeHtml(opts.value || '') + '" maxlength="' + (opts.maxLength || 80) + '"></label>' +
          '<div class="modal-actions">' +
            '<button class="btn btn-ghost" data-action="cancel">Cancel</button>' +
            '<button class="btn btn-primary" data-action="ok">' + escapeHtml(opts.okLabel || 'Save') + '</button>' +
          '</div>' +
        '</div>';
      root.appendChild(overlay);
      const input = overlay.querySelector('#prompt-input');
      requestAnimationFrame(() => { overlay.classList.add('visible'); input.focus(); input.select(); });
      const done = (value) => {
        overlay.classList.remove('visible');
        setTimeout(() => overlay.remove(), 220);
        document.removeEventListener('keydown', onKey);
        resolve(value);
      };
      const submit = () => {
        const v = input.value.trim();
        if (opts.required !== false && !v) { input.focus(); return; }
        done(v);
      };
      const onKey = (e) => {
        if (e.key === 'Escape') done(null);
        if (e.key === 'Enter') submit();
      };
      document.addEventListener('keydown', onKey);
      overlay.addEventListener('click', (e) => {
        const action = e.target.closest('[data-action]');
        if (action) { if (action.dataset.action === 'ok') submit(); else done(null); }
        else if (e.target === overlay) done(null);
      });
    });
  }

  Object.assign(NS, {
    clamp, lerp, uid, debounce, escapeHtml, formatDate, downloadBlob,
    blobToDataURL, dataURLToBlob, loadImage, fileToImage,
    dist, polygonArea, pointInPolygon, simplifyDP, centroid,
    showToast, confirmDialog, promptDialog
  });
})(typeof window !== 'undefined' ? window : globalThis);

if (typeof module !== 'undefined' && module.exports) {
  module.exports = (typeof window !== 'undefined' ? window : globalThis).Calligrapher;
}