/* Calligrapher — font construction and validation with opentype.js */
(function (global) {
  'use strict';
  const NS = (global.Calligrapher = global.Calligrapher || {});
  const { FONT_METRICS, ALL_CHARS, CATEGORIES, glyphNameFor, postScriptName } = NS;
  const glyphEngine = NS.glyph;

  function glyphHasInk(glyph) {
    if (!glyph) return false;
    if (glyph.strokes && glyph.strokes.some((s) => s.points && s.points.length)) return true;
    if (glyph.imported && glyph.imported.contours && glyph.imported.contours.length) return true;
    return false;
  }

  function createGlyph(char, glyph, options) {
    const opentype = global.opentype;
    if (char === ' ') {
      return new opentype.Glyph({
        name: 'space', unicode: 32,
        advanceWidth: options.spaceAdvance || FONT_METRICS.spaceAdvance,
        path: new opentype.Path()
      });
    }
    const geometry = glyphEngine.glyphGeometry(glyph, options);
    const path = geometry.hasInk ? glyphEngine.multiPolygonToPath(geometry.multipolygon) : new opentype.Path();
    return new opentype.Glyph({
      name: glyphNameFor(char),
      unicode: char.codePointAt(0),
      advanceWidth: geometry.advanceWidth,
      path
    });
  }

  function buildFont(project, glyphs, options) {
    const opentype = global.opentype;
    if (!opentype) throw new Error('opentype.js is not available. Check your connection and reload.');
    const opts = Object.assign({
      glyphScale: (project.settings && project.settings.glyphScale) || 1,
      baselineShift: (project.settings && project.settings.baselineShift) || 0,
      spaceAdvance: (project.settings && project.settings.spaceAdvance) || FONT_METRICS.spaceAdvance
    }, options || {});

    const family = (project.name || 'My Handwriting').trim() || 'My Handwriting';
    const notdef = new opentype.Glyph({
      name: '.notdef', unicode: 0, advanceWidth: 600, path: glyphEngine.notdefPath()
    });
    const fontGlyphs = [notdef];
    const included = [];
    fontGlyphs.push(createGlyph(' ', null, opts));
    for (const char of ALL_CHARS) {
      if (glyphHasInk(glyphs[char])) {
        fontGlyphs.push(createGlyph(char, glyphs[char], opts));
        included.push(char);
      }
    }
    if (!included.length) {
      throw new Error('No characters have been drawn yet. Add at least one character before exporting.');
    }

    const description = project.description ||
      'A personal handwriting typeface preserved with Calligrapher.';
    const font = new opentype.Font({
      familyName: family,
      styleName: 'Regular',
      fullName: family + ' Regular',
      postScriptName: postScriptName(family),
      unitsPerEm: FONT_METRICS.unitsPerEm,
      ascender: FONT_METRICS.ascender,
      descender: FONT_METRICS.descender,
      version: 'Version 1.0',
      designer: project.creator || 'Calligrapher',
      manufacturer: project.creator || 'Calligrapher',
      description: description,
      license: 'Personal handwriting font created with Calligrapher.',
      copyright: 'Created with Calligrapher. Preserve and share with care.',
      trademark: ' ',
      glyphs: fontGlyphs
    });

    const missing = ALL_CHARS.filter((c) => !glyphHasInk(glyphs[c]));
    const byCategory = CATEGORIES.map((cat) => ({
      id: cat.id,
      name: cat.name,
      total: cat.chars.length,
      completed: cat.chars.filter((c) => glyphHasInk(glyphs[c])).length,
      missing: cat.chars.filter((c) => !glyphHasInk(glyphs[c]))
    }));

    return {
      font,
      report: {
        family,
        included,
        missing,
        byCategory,
        glyphCount: fontGlyphs.length
      }
    };
  }

  function generateBinary(project, glyphs, options) {
    const result = buildFont(project, glyphs, options);
    const buffer = result.font.toArrayBuffer();
    return { buffer, report: result.report, font: result.font };
  }

  function validateBinary(buffer) {
    const opentype = global.opentype;
    const parsed = opentype.parse(buffer);
    const numGlyphs = (parsed.glyphs && parsed.glyphs.length) ||
      (parsed.tables && parsed.tables.maxp && parsed.tables.maxp.numGlyphs) || 0;
    if (!numGlyphs || numGlyphs < 2) throw new Error('The generated font contains no usable glyphs.');
    let nonEmpty = 0;
    for (let i = 0; i < numGlyphs; i++) {
      const g = parsed.glyphs.get(i);
      if (g && g.path && g.path.commands && g.path.commands.length) nonEmpty++;
    }
    if (nonEmpty < 2) throw new Error('The generated glyph outlines are empty.');
    return {
      numGlyphs,
      nonEmpty,
      unitsPerEm: parsed.unitsPerEm,
      ascender: parsed.ascender,
      descender: parsed.descender,
      familyName: parsed.names && parsed.names.fontFamily && (parsed.names.fontFamily.en || '')
    };
  }

  function safeFileName(name) {
    return String(name || 'handwriting-font').trim().replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'handwriting-font';
  }

  Object.assign(NS, {
    fontEngine: { glyphHasInk, buildFont, generateBinary, validateBinary, safeFileName }
  });
})(typeof window !== 'undefined' ? window : globalThis);

if (typeof module !== 'undefined' && module.exports) {
  module.exports = (typeof window !== 'undefined' ? window : globalThis).Calligrapher;
}