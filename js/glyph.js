/* Calligrapher — glyph processing.
   Turns captured vector strokes and imported raster crops into clean,
   closed vector outlines suitable for a TrueType font. Nothing raster is
   ever embedded in the exported font. */
(function (global) {
  'use strict';
  const NS = (global.Calligrapher = global.Calligrapher || {});
  const { FONT_METRICS, simplifyDP, polygonArea, pointInPolygon, clamp } = NS;

  const CIRCLE_CACHE = new Map();

  function circleRing(cx, cy, r, segments) {
    const seg = segments || Math.max(12, Math.min(28, Math.round(r / 3)));
    const key = Math.round(r * 10) / 10 + ':' + seg;
    let base = CIRCLE_CACHE.get(key);
    if (!base) {
      base = [];
      for (let i = 0; i < seg; i++) {
        const a = (i / seg) * Math.PI * 2;
        base.push([Math.cos(a), Math.sin(a)]);
      }
      CIRCLE_CACHE.set(key, base);
    }
    return base.map((p) => [cx + p[0] * r, cy + p[1] * r]);
  }

  function pressureWidth(pressure) {
    const p = pressure == null ? 0.5 : clamp(pressure, 0, 1);
    return 0.45 + 1.1 * p;
  }

  function pointWidth(stroke, point) {
    return Math.max(2, stroke.size * pressureWidth(point[2]));
  }

  /* Build simple convex polygons whose union is the ink of one stroke. */
  function strokeToPolygons(stroke) {
    const raw = (stroke.points || []).map((p) => [p[0], p[1]]);
    if (!raw.length) return [];
    const pts = simplifyDP(raw, 2.2);
    const widths = pts.map((p, i) => {
      // Recover the width of the simplified point from the nearest raw point.
      let best = 0, bestD = Infinity;
      for (let j = 0; j < stroke.points.length; j++) {
        const sp = stroke.points[j];
        const d = (sp[0] - p[0]) * (sp[0] - p[0]) + (sp[1] - p[1]) * (sp[1] - p[1]);
        if (d < bestD) { bestD = d; best = j; }
      }
      return pointWidth(stroke, stroke.points[best]);
    });

    const polys = [];
    if (pts.length === 1) {
      polys.push(circleRing(pts[0][0], pts[0][1], widths[0] / 2));
      return polys;
    }
    for (let i = 0; i < pts.length; i++) {
      const r = widths[i] / 2;
      polys.push(circleRing(pts[i][0], pts[i][1], r));
      if (i === pts.length - 1) break;
      const a = pts[i], b = pts[i + 1];
      const ra = widths[i] / 2, rb = widths[i + 1] / 2;
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const len = Math.hypot(dx, dy) || 1e-6;
      const nx = -dy / len, ny = dx / len;
      // Tapered quad joining the two discs. Its winding is normalised later.
      polys.push([
        [a[0] + nx * ra, a[1] + ny * ra],
        [b[0] + nx * rb, b[1] + ny * rb],
        [b[0] - nx * rb, b[1] - ny * rb],
        [a[0] - nx * ra, a[1] - ny * ra]
      ]);
    }
    return polys;
  }

  function unionGeometries(geoms) {
    const pc = global.polygonClipping || global.polygonClip ||
      (typeof polygonClipping !== 'undefined' ? polygonClipping : null);
    if (!pc) throw new Error('The polygon clipping library failed to load.');
    if (!geoms.length) return [];
    // Flatten every input MultiPolygon into one list of polygons.
    const polygons = [];
    for (const mp of geoms) for (const poly of mp) polygons.push(poly);
    if (polygons.length <= 1) return polygons;
    try {
      // Each entry of `current` is a single-polygon MultiPolygon. Union in
      // batches to stay well within argument limits and reduce complexity.
      let current = polygons.map((poly) => [poly]);
      while (current.length > 1) {
        const next = [];
        for (let i = 0; i < current.length; i += 100) {
          const batch = current.slice(i, i + 100);
          const out = pc.union.apply(null, batch);
          for (const poly of out) next.push([poly]);
        }
        if (next.length === current.length) {
          // No further reduction possible; union everything at once.
          return pc.union.apply(null, current);
        }
        current = next;
      }
      return current[0];
    } catch (err) {
      // If boolean union fails, fall back to the raw outlines. They still
      // render correctly in most rasterizers because windings agree.
      return polygons;
    }
  }

  function normaliseRing(ring) {
    if (ring.length < 3) return null;
    const simplified = simplifyDP(ring, 1.1);
    if (simplified.length < 3) return null;
    const area = polygonArea(simplified);
    if (Math.abs(area) < 4) return null;
    return simplified;
  }

  /* Return { multipolygon, advanceWidth, bounds, hasInk } in font units. */
  function glyphGeometry(glyph, options) {
    const opts = options || {};
    const globalScale = opts.glyphScale || 1;
    const scale = (glyph.scale || 1) * globalScale;
    const baseline = (glyph.baseline || 0) + (opts.baselineShift || 0);
    const geoms = [];

    (glyph.strokes || []).forEach((stroke) => {
      if (!stroke || !stroke.points || !stroke.points.length) return;
      const polys = strokeToPolygons(stroke);
      // Each primitive ring is its own polygon (outer ring, no holes).
      if (polys.length) geoms.push(polys.map((ring) => [ring]));
    });
    if (glyph.imported && glyph.imported.contours && glyph.imported.contours.length) {
      geoms.push(glyph.imported.contours);
    }
    if (!geoms.length) {
      return { multipolygon: [], advanceWidth: opts.spaceAdvance || FONT_METRICS.spaceAdvance, bounds: null, hasInk: false };
    }

    let mp = unionGeometries(geoms);

    // Transform, simplify and normalise winding: outer rings clockwise,
    // holes counter-clockwise (TrueType convention for y-up coordinates).
    const transformed = [];
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const poly of mp) {
      const outPoly = [];
      for (let ri = 0; ri < poly.length; ri++) {
        let ring = poly[ri].map((p) => [p[0] * scale, p[1] * scale + baseline]);
        ring = normaliseRing(ring);
        if (!ring) continue;
        const area = polygonArea(ring);
        const wantOuter = ri === 0;
        const isCCW = area > 0;
        if (wantOuter ? isCCW : !isCCW) ring = ring.slice().reverse();
        for (const p of ring) {
          if (p[0] < minX) minX = p[0];
          if (p[0] > maxX) maxX = p[0];
          if (p[1] < minY) minY = p[1];
          if (p[1] > maxY) maxY = p[1];
        }
        outPoly.push(ring);
      }
      if (outPoly.length) transformed.push(outPoly);
    }

    if (!transformed.length) {
      return { multipolygon: [], advanceWidth: opts.spaceAdvance || FONT_METRICS.spaceAdvance, bounds: null, hasInk: false };
    }

    const sideBearing = FONT_METRICS.sideBearing;
    const offsetX = clamp(glyph.offsetX || 0, -200, 400);
    const width = maxX - minX;
    let advance = glyph.advance || Math.round(width + sideBearing * 2 + offsetX);
    advance = clamp(Math.round(advance), 240, 1400);
    const shiftX = sideBearing - minX + offsetX;
    const shifted = transformed.map((poly) => poly.map((ring) => ring.map((p) => [p[0] + shiftX, p[1]])));

    return {
      multipolygon: shifted,
      advanceWidth: advance,
      bounds: { minX: minX + shiftX, minY, maxX: maxX + shiftX, maxY },
      hasInk: true
    };
  }

  function traceMultiPolygon(ctx, mp) {
    for (const poly of mp) {
      for (const ring of poly) {
        if (ring.length < 3) continue;
        ctx.moveTo(ring[0][0], ring[0][1]);
        for (let i = 1; i < ring.length; i++) ctx.lineTo(ring[i][0], ring[i][1]);
        ctx.closePath();
      }
    }
  }

  function multiPolygonToPath(mp) {
    const opentype = global.opentype;
    if (!opentype) throw new Error('opentype.js failed to load.');
    const path = new opentype.Path();
    for (const poly of mp) {
      for (let ri = 0; ri < poly.length; ri++) {
        const ring = poly[ri];
        if (ring.length < 3) continue;
        path.moveTo(Math.round(ring[0][0]), Math.round(ring[0][1]));
        for (let i = 1; i < ring.length; i++) {
          path.lineTo(Math.round(ring[i][0]), Math.round(ring[i][1]));
        }
        path.close();
      }
    }
    return path;
  }

  /* ---------------- raster import: thresholding ---------------- */

  function thresholdImage(imageData, threshold, invert) {
    const { width, height, data } = imageData;
    const bin = new Uint8Array(width * height);
    for (let i = 0, p = 0; i < data.length; i += 4, p++) {
      const alpha = data[i + 3] / 255;
      // Composite transparent pixels over white.
      const gray = (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) * alpha + 255 * (1 - alpha);
      let ink = gray < threshold;
      if (invert) ink = !ink;
      bin[p] = ink ? 1 : 0;
    }
    return { data: bin, width, height };
  }

  function removeSpecks(binary, minSize) {
    const { data, width, height } = binary;
    const seen = new Uint8Array(width * height);
    const stack = [];
    const min = Math.max(2, minSize || 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const start = y * width + x;
        if (!data[start] || seen[start]) continue;
        let count = 0;
        const pixels = [];
        stack.length = 0;
        stack.push(start);
        seen[start] = 1;
        while (stack.length) {
          const idx = stack.pop();
          pixels.push(idx);
          count++;
          const px = idx % width;
          const py = (idx / width) | 0;
          const neighbours = [];
          if (px > 0) neighbours.push(idx - 1);
          if (px < width - 1) neighbours.push(idx + 1);
          if (py > 0) neighbours.push(idx - width);
          if (py < height - 1) neighbours.push(idx + width);
          for (const n of neighbours) {
            if (data[n] && !seen[n]) { seen[n] = 1; stack.push(n); }
          }
        }
        if (count < min) {
          for (const idx of pixels) data[idx] = 0;
        }
      }
    }
    return binary;
  }

  /* Marching squares. Returns closed loops in pixel coordinates. */
  function marchingSquares(binary) {
    const { data, width, height } = binary;
    const W = width + 2, H = height + 2;
    const g = new Uint8Array(W * H);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        g[(y + 1) * W + (x + 1)] = data[y * width + x] ? 1 : 0;
      }
    }
    const segments = [];
    const add = (a, b) => segments.push([a, b]);
    for (let y = 0; y < H - 1; y++) {
      for (let x = 0; x < W - 1; x++) {
        const tl = g[y * W + x];
        const tr = g[y * W + x + 1];
        const br = g[(y + 1) * W + x + 1];
        const bl = g[(y + 1) * W + x];
        const idx = (tl ? 8 : 0) | (tr ? 4 : 0) | (br ? 2 : 0) | (bl ? 1 : 0);
        if (idx === 0 || idx === 15) continue;
        const T = [2 * x + 1, 2 * y];
        const R = [2 * x + 2, 2 * y + 1];
        const B = [2 * x + 1, 2 * y + 2];
        const L = [2 * x, 2 * y + 1];
        switch (idx) {
          case 1: add(L, B); break;
          case 2: add(B, R); break;
          case 3: add(L, R); break;
          case 4: add(T, R); break;
          case 5: add(T, R); add(L, B); break;
          case 6: add(T, B); break;
          case 7: add(T, L); break;
          case 8: add(T, L); break;
          case 9: add(T, B); break;
          case 10: add(T, L); add(B, R); break;
          case 11: add(T, R); break;
          case 12: add(L, R); break;
          case 13: add(R, B); break;
          case 14: add(B, L); break;
          default: break;
        }
      }
    }

    const key = (p) => p[0] + ',' + p[1];
    const adjacency = new Map();
    segments.forEach((s, i) => {
      for (const p of s) {
        const k = key(p);
        if (!adjacency.has(k)) adjacency.set(k, []);
        adjacency.get(k).push(i);
      }
    });
    const used = new Uint8Array(segments.length);
    const loops = [];
    for (let i = 0; i < segments.length; i++) {
      if (used[i]) continue;
      used[i] = 1;
      const startKey = key(segments[i][0]);
      let currentKey = key(segments[i][1]);
      const loop = [segments[i][0], segments[i][1]];
      let guard = 0;
      while (currentKey !== startKey && guard++ < 100000) {
        const candidates = adjacency.get(currentKey) || [];
        let next = -1;
        for (const ci of candidates) if (!used[ci]) { next = ci; break; }
        if (next === -1) break;
        used[next] = 1;
        const s = segments[next];
        const a = key(s[0]) === currentKey ? s[1] : s[0];
        loop.push(a);
        currentKey = key(a);
      }
      if (loop.length >= 4 && currentKey === startKey) {
        const ring = loop.map((p) => [p[0] / 2 - 1, p[1] / 2 - 1]);
        // Remove duplicate closing point and consecutive duplicates.
        const clean = [ring[0]];
        for (let k = 1; k < ring.length; k++) {
          const prev = clean[clean.length - 1];
          if (Math.abs(ring[k][0] - prev[0]) > 1e-9 || Math.abs(ring[k][1] - prev[1]) > 1e-9) clean.push(ring[k]);
        }
        if (clean.length >= 3 && Math.abs(polygonArea(clean)) > 0.2) loops.push(clean);
      }
    }
    return loops;
  }

  function loopsToMultiPolygon(loops) {
    const infos = loops.map((loop) => ({ loop, depth: 0, parent: -1 }));
    for (let i = 0; i < infos.length; i++) {
      const testPoint = infos[i].loop[0];
      for (let j = 0; j < infos.length; j++) {
        if (i === j) continue;
        if (pointInPolygon(testPoint, infos[j].loop)) infos[i].depth++;
      }
    }
    for (let i = 0; i < infos.length; i++) {
      if (infos[i].depth % 2 === 1) {
        const parentDepth = infos[i].depth - 1;
        for (let j = 0; j < infos.length; j++) {
          if (infos[j].depth === parentDepth && pointInPolygon(infos[i].loop[0], infos[j].loop)) {
            infos[i].parent = j;
            break;
          }
        }
      }
    }
    const polys = [];
    const indexMap = new Map();
    infos.forEach((info, i) => {
      if (info.depth % 2 === 0) {
        indexMap.set(i, polys.length);
        polys.push([info.loop]);
      }
    });
    infos.forEach((info) => {
      if (info.depth % 2 === 1 && info.parent !== -1 && indexMap.has(info.parent)) {
        polys[indexMap.get(info.parent)].push(info.loop);
      }
    });
    return polys;
  }

  // One step of Chaikin corner cutting on a closed ring. Used to soften the
  // staircase produced by pixel tracing without changing the character.
  function smoothClosedRing(ring) {
    const pts = ring.slice();
    if (pts.length > 1) {
      const a = pts[0], b = pts[pts.length - 1];
      if (Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9) pts.pop();
    }
    const n = pts.length;
    if (n < 4) return ring;
    const out = [];
    for (let i = 0; i < n; i++) {
      const p = pts[i], q = pts[(i + 1) % n];
      out.push([p[0] * 0.75 + q[0] * 0.25, p[1] * 0.75 + q[1] * 0.25]);
      out.push([p[0] * 0.25 + q[0] * 0.75, p[1] * 0.25 + q[1] * 0.75]);
    }
    return out;
  }

  /* Convert a source image crop into font-space vector contours. */
  function vectorizeCrop(image, crop, options) {
    const opts = options || {};
    const threshold = opts.threshold == null ? 160 : opts.threshold;
    const maxDim = 1000;
    const cropMax = Math.max(crop.w, crop.h);
    // Trace small crops at a higher resolution so pixel stair-steps become
    // sub-pixel details; downscale only very large crops for performance.
    let processScale = 1;
    if (cropMax > maxDim) processScale = maxDim / cropMax;
    else if (cropMax < 700) processScale = Math.min(6, 700 / Math.max(1, cropMax));
    const w = Math.max(2, Math.round(crop.w * processScale));
    const h = Math.max(2, Math.round(crop.h * processScale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(image, crop.x, crop.y, crop.w, crop.h, 0, 0, w, h);
    const imageData = ctx.getImageData(0, 0, w, h);
    const binary = thresholdImage(imageData, threshold, !!opts.invert);
    const minSpeck = Math.max(2, Math.round((w * h) * (opts.speckRatio == null ? 0.0004 : opts.speckRatio)));
    removeSpecks(binary, minSpeck);
    const loops = marchingSquares(binary);
    const mp = loopsToMultiPolygon(loops);
    const fontUnitsPerPixel = (opts.fontUnitsPerPixel || 4) / processScale;
    const baseline = opts.baseline || 0;
    const offsetX = opts.offsetX || 0;
    const mapped = mp.map((poly) => poly.map((ring) => {
      const out = [];
      const simplified = smoothClosedRing(simplifyDP(ring, 0.3));
      for (const p of simplified) {
        out.push([
          (p[0] - w / 2) * fontUnitsPerPixel + 500 + offsetX,
          (h - p[1]) * fontUnitsPerPixel + baseline
        ]);
      }
      return out;
    }));
    return mapped.filter((poly) => poly.some((r) => r.length >= 3));
  }

  function blankGlyphPath() {
    const opentype = global.opentype;
    const path = new opentype.Path();
    return path;
  }

  function notdefPath() {
    const opentype = global.opentype;
    const path = new opentype.Path();
    const x0 = 120, x1 = 480, y0 = 0, y1 = 700, t = 34;
    // Outer box clockwise, inner counter-clockwise.
    path.moveTo(x0, y0); path.lineTo(x0, y1); path.lineTo(x1, y1); path.lineTo(x1, y0); path.close();
    path.moveTo(x0 + t, y0 + t); path.lineTo(x1 - t, y0 + t); path.lineTo(x1 - t, y1 - t); path.lineTo(x0 + t, y1 - t); path.close();
    return path;
  }

  Object.assign(NS, {
    glyph: {
      pressureWidth, strokeToPolygons, glyphGeometry, multiPolygonToPath,
      traceMultiPolygon, thresholdImage, removeSpecks, marchingSquares,
      loopsToMultiPolygon, vectorizeCrop, blankGlyphPath, notdefPath
    }
  });
})(typeof window !== 'undefined' ? window : globalThis);

if (typeof module !== 'undefined' && module.exports) {
  module.exports = (typeof window !== 'undefined' ? window : globalThis).Calligrapher;
}