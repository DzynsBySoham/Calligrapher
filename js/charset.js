/* Calligrapher — character sets, glyph naming and font metrics */
(function (global) {
  'use strict';
  const NS = (global.Calligrapher = global.Calligrapher || {});

  const FONT_METRICS = {
    unitsPerEm: 1000,
    ascender: 800,
    descender: -200,
    capHeight: 700,
    xHeight: 500,
    defaultAdvance: 620,
    spaceAdvance: 320,
    sideBearing: 60
  };

  const PUNCTUATION = [
    '.', ',', ';', ':', '!', '?', "'", '"', '(', ')', '-', '–', '—', '_',
    '/', '\\', '@', '&', '#', '*', '+', '=', '<', '>', '%', '$', '€', '£',
    '[', ']', '{', '}', '~', '^', '|'
  ];

  const CATEGORIES = [
    { id: 'uppercase', name: 'Uppercase', short: 'A–Z', description: 'Capital letters', chars: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('') },
    { id: 'lowercase', name: 'Lowercase', short: 'a–z', description: 'Small letters', chars: 'abcdefghijklmnopqrstuvwxyz'.split('') },
    { id: 'numbers', name: 'Numbers', short: '0–9', description: 'Numerals', chars: '0123456789'.split('') },
    { id: 'punctuation', name: 'Punctuation & symbols', short: '.,!?&', description: 'Common marks', chars: PUNCTUATION }
  ];

  const ALL_CHARS = CATEGORIES.reduce((acc, c) => acc.concat(c.chars), []);
  const CHAR_CATEGORY = {};
  CATEGORIES.forEach((cat) => cat.chars.forEach((ch) => { CHAR_CATEGORY[ch] = cat.id; }));

  const GLYPH_NAMES = {
    ' ': 'space', '!': 'exclam', '"': 'quotedbl', '#': 'numbersign', '$': 'dollar',
    '%': 'percent', '&': 'ampersand', "'": 'quotesingle', '(': 'parenleft',
    ')': 'parenright', '*': 'asterisk', '+': 'plus', ',': 'comma', '-': 'hyphen',
    '–': 'endash', '—': 'emdash', '.': 'period', '/': 'slash', ':': 'colon',
    ';': 'semicolon', '<': 'less', '=': 'equal', '>': 'greater', '?': 'question',
    '@': 'at', '[': 'bracketleft', '\\': 'backslash', ']': 'bracketright',
    '^': 'asciicircum', '_': 'underscore', '{': 'braceleft', '|': 'bar',
    '}': 'braceright', '~': 'asciitilde', '€': 'Euro', '£': 'sterling'
  };

  function glyphNameFor(ch) {
    if (/[A-Za-z]$/.test(ch) && ch.length === 1) return ch;
    if (/[0-9]/.test(ch)) return ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'][+ch];
    return GLYPH_NAMES[ch] || ('uni' + ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0'));
  }

  function displayChar(ch) {
    if (ch === ' ') return 'Space';
    return ch;
  }

  function postScriptName(name) {
    const cleaned = String(name || 'Calligrapher').replace(/[^A-Za-z0-9]+/g, '');
    return (cleaned || 'Calligrapher').slice(0, 48) + '-Regular';
  }

  Object.assign(NS, {
    FONT_METRICS, CATEGORIES, ALL_CHARS, CHAR_CATEGORY,
    glyphNameFor, displayChar, postScriptName
  });
})(typeof window !== 'undefined' ? window : globalThis);

if (typeof module !== 'undefined' && module.exports) {
  module.exports = (typeof window !== 'undefined' ? window : globalThis).Calligrapher;
}