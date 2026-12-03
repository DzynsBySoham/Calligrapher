/* Calligrapher — application controller, router and views */
(function (global) {
  'use strict';
  const NS = (global.Calligrapher = global.Calligrapher || {});
  const {
    store, CATEGORIES, ALL_CHARS, CHAR_CATEGORY, FONT_METRICS,
    fontEngine, uid, escapeHtml, formatDate, debounce, downloadBlob,
    showToast, confirmDialog, promptDialog
  } = NS;

  const appEl = document.getElementById('app');
  const prefs = store.getPrefs();

  const state = {
    project: null,
    glyphs: {},
    pads: new Map(),
    activePad: null,
    activeChar: null,
    category: prefs.category || 'lowercase',
    tool: 'brush',
    brushSize: prefs.brushSize || 70,
    pendingSaves: new Map(),
    saveTimer: null,
    dirty: false,
    importWorkspace: null,
    previewWorkspace: null,
    focus: null,
    exportState: null,
    exportFace: null,
    routeToken: 0
  };

  /* ---------------- icons ---------------- */
  const ICONS = {
    nib: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2.5 5 12l7 9.5L19 12l-7-9.5Z"/><path d="M12 2.5V12m0 0-3.2 2.4M12 12l3.2 2.4"/></svg>',
    arrow: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>',
    prev: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5m6-6-6 6 6 6"/></svg>',
    undo: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 7 4 12l5 5"/><path d="M4 12h10a6 6 0 0 1 0 12h-3"/></svg>',
    redo: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 7 5 5-5 5"/><path d="M20 12H10a6 6 0 0 0 0 12h3"/></svg>',
    expand: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3H3v5m13-5h5v5M8 21H3v-5m13 5h5v-5"/></svg>',
    download: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 20h16"/></svg>',
    check: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4 12 5 5L20 6"/></svg>'
  };

  function projectSkeletonCards(count) {
    const card = '<article class="project-card skeleton-project-card" aria-hidden="true">' +
      '<div class="skeleton-card">' +
        '<span class="skeleton skeleton-line short"></span>' +
        '<span class="skeleton skeleton-line title"></span>' +
        '<span class="skeleton skeleton-line"></span>' +
        '<span class="skeleton skeleton-line medium"></span>' +
        '<span class="skeleton skeleton-line" style="height:4px;margin-top:1.2rem"></span>' +
        '<span class="skeleton skeleton-line short" style="margin-top:1rem;margin-bottom:0"></span>' +
      '</div>' +
    '</article>';
    return Array.from({ length: count }, () => card).join('');
  }

  function projectRouteSkeleton(tab) {
    const sidebar = '<aside class="category-panel" aria-hidden="true">' +
      '<span class="skeleton skeleton-line short"></span>' +
      Array.from({ length: 5 }, () => '<span class="skeleton skeleton-line" style="height:38px;margin-bottom:.5rem"></span>').join('') +
    '</aside>';
    const blocks = (count, height) => Array.from({ length: count }, () => '<div class="skeleton skeleton-block" style="height:' + height + 'px"></div>').join('');
    let body;
    if (tab === 'worksheet') {
      body = '<div class="worksheet-layout">' + sidebar +
          '<section class="worksheet-main">' +
            '<div class="skeleton" style="height:54px;margin-bottom:1.5rem;border-radius:0"></div>' +
            '<div class="worksheet-skeleton-grid">' + Array.from({ length: 8 }, () => '<span class="skeleton"></span>').join('') + '</div>' +
          '</section>' +
        '</div>';
    } else if (tab === 'import') {
      body = '<div class="workspace-intro"><span class="skeleton skeleton-line short"></span><span class="skeleton skeleton-line heading"></span><span class="skeleton skeleton-line medium"></span></div>' +
        '<div class="import-layout"><div class="import-main">' + blocks(2, 300) + '</div><div class="import-sidebar">' + blocks(2, 180) + '</div></div>';
    } else if (tab === 'preview') {
      body = '<div class="workspace-intro"><span class="skeleton skeleton-line short"></span><span class="skeleton skeleton-line heading"></span><span class="skeleton skeleton-line medium"></span></div>' +
        '<div class="preview-layout"><div class="skeleton skeleton-block" style="height:190px"></div><div class="skeleton skeleton-block" style="height:330px"></div><div class="skeleton skeleton-block" style="height:260px"></div></div>';
    } else {
      body = '<div class="workspace-intro"><span class="skeleton skeleton-line short"></span><span class="skeleton skeleton-line heading"></span><span class="skeleton skeleton-line medium"></span></div>' +
        '<div class="export-layout"><div class="export-main">' + blocks(2, 240) + '</div><div class="export-sidebar">' + blocks(2, 200) + '</div></div>';
    }
    return header() +
      '<div class="project-bar" aria-hidden="true">' +
        '<div class="project-bar-inner">' +
          '<span class="skeleton" style="width:70px;height:14px"></span>' +
          '<div class="project-title"><span class="skeleton skeleton-line" style="width:190px;height:18px;margin:0"></span></div>' +
          '<span class="skeleton" style="width:110px;height:30px;border-radius:0"></span>' +
        '</div>' +
        '<div class="project-tabs">' + Array.from({ length: 4 }, () => '<span class="skeleton" style="width:78px;height:16px;margin:0 1rem .8rem 0"></span>').join('') + '</div>' +
      '</div>' +
      '<main class="workspace" aria-busy="true">' + body + '<p class="sr-only" role="status">Loading project…</p></main>';
  }

  const LOGO_C_PATH = 'M6.9 27.5L7.0 26.1L7.3 24.2L7.9 22.4L8.6 21.0L9.7 19.2L10.7 17.8L13.3 15.3L16.7 13.1L20.7 11.2L25.4 9.8L30.8 8.7L35.9 8.1L39.2 8.0L43.6 8.0L48.0 8.3L52.3 8.9L57.6 9.9L61.8 11.0L65.3 12.2L69.3 10.8L73.4 9.7L80.8 8.5L84.6 8.5L86.5 8.8L88.7 9.3L90.6 10.0L92.5 11.0L93.6 11.7L94.3 12.4L94.8 13.3L95.1 14.5L95.1 15.9L94.8 17.2L94.2 18.3L93.0 19.7L91.5 21.0L89.5 22.3L87.2 23.5L84.0 24.9L85.9 27.2L87.6 29.6L87.7 30.3L87.5 30.5L87.3 30.7L87.0 30.8L86.7 30.7L86.5 30.5L84.7 28.1L82.4 25.6L74.5 28.2L63.8 31.0L55.2 32.9L44.2 34.7L41.2 38.2L38.3 42.1L35.5 46.3L33.5 49.8L30.7 55.0L28.8 59.2L27.3 63.1L26.3 66.8L25.9 70.1L26.0 74.0L26.6 77.5L27.6 80.4L29.2 83.0L31.0 84.9L33.3 86.5L36.5 88.0L40.0 89.1L44.0 89.8L47.8 89.9L51.7 89.5L54.9 88.7L58.0 87.6L60.9 86.2L63.6 84.5L66.2 82.5L68.6 80.3L70.8 77.9L72.7 75.3L74.0 73.0L75.3 70.0L76.6 66.4L77.6 62.4L78.5 58.1L79.0 53.6L79.2 50.4L79.0 47.3L78.7 45.1L78.2 43.1L77.7 41.5L76.9 40.3L75.2 38.4L73.6 37.0L72.0 36.0L70.1 35.3L67.9 34.9L65.8 34.9L63.2 35.3L60.4 36.0L58.3 36.8L56.2 37.8L54.4 38.9L52.7 40.2L50.8 42.0L48.9 44.4L47.4 47.0L46.4 49.8L45.7 52.8L45.4 55.8L45.5 58.9L46.1 61.8L46.9 63.9L48.0 65.8L49.4 67.1L50.9 67.8L52.2 68.0L53.7 67.7L53.6 67.6L53.2 66.9L52.9 66.2L52.9 65.4L52.9 64.6L53.2 63.9L53.6 63.2L54.2 62.6L54.9 62.2L55.6 61.9L56.4 61.9L57.2 61.9L57.9 62.2L58.6 62.6L59.2 63.2L59.6 63.9L59.9 64.6L59.9 65.4L59.9 66.2L59.6 66.9L59.2 67.6L58.6 68.2L57.9 68.6L57.2 68.9L57.0 68.9L55.2 69.8L54.2 70.1L52.9 70.3L51.5 70.2L50.2 69.9L48.7 69.2L47.6 68.4L46.4 67.1L45.4 65.5L44.7 64.0L44.0 62.0L43.6 60.1L43.4 58.0L43.4 55.8L43.5 53.6L43.9 51.4L44.4 49.3L45.2 47.2L46.1 45.2L47.2 43.3L48.9 41.0L50.8 39.0L53.1 37.1L55.6 35.5L58.5 34.1L61.2 33.2L64.2 32.6L67.4 32.2L70.1 32.1L72.7 32.3L74.8 32.8L76.8 33.7L78.7 34.9L80.0 36.2L81.7 38.4L82.8 40.4L84.1 44.4L84.8 48.1L85.0 51.9L84.7 55.8L83.8 59.9L82.3 63.9L80.4 67.9L77.5 73.4L75.1 77.0L72.0 80.8L69.5 83.3L66.2 85.8L63.3 87.7L59.5 89.5L55.6 90.9L51.4 91.8L46.6 92.3L42.0 92.4L38.2 92.0L34.8 91.2L33.1 90.6L31.1 89.6L27.7 87.5L25.1 85.3L22.9 82.6L21.7 80.6L20.6 78.5L19.9 76.2L19.4 73.9L19.2 71.5L19.2 69.1L19.5 66.7L20.1 63.6L21.0 60.5L22.2 57.2L25.2 50.5L29.5 42.7L31.9 39.0L34.2 35.7L28.3 36.0L22.2 35.9L17.8 35.4L14.1 34.6L11.1 33.4L9.1 32.2L8.0 31.0L7.7 30.5L7.5 30.1L7.3 29.6L7.1 29.1L7.0 28.6L6.9 28.0ZM9.1 27.5L9.2 28.5L9.6 29.4L10.9 30.8L13.0 32.0L16.0 33.0L19.7 33.7L24.2 34.0L29.3 34.0L35.7 33.7L38.2 30.7L40.9 27.7L43.8 25.0L46.8 22.5L49.9 20.1L53.2 18.0L56.5 16.1L60.8 14.0L56.9 13.1L52.8 12.3L48.7 11.8L44.5 11.6L40.3 11.6L36.1 11.9L32.4 12.5L28.1 13.4L24.2 14.4L20.3 15.9L16.9 17.5L14.1 19.2L12.0 21.0L10.4 23.1L9.4 25.2L9.1 27.1ZM46.2 32.5L54.8 31.1L64.5 28.9L73.9 26.4L80.8 24.1L78.6 22.3L75.4 20.1L72.9 18.7L69.5 17.1L63.6 19.7L60.5 21.3L57.5 23.2L54.6 25.1L51.9 27.3L49.2 29.6L46.7 32.0ZM72.9 15.9L75.8 17.7L78.2 19.5L80.5 21.4L82.6 23.4L87.0 21.5L90.3 19.4L91.3 18.6L92.2 17.4L92.6 16.6L92.8 15.7L92.6 14.5L91.7 13.6L90.6 13.1L89.2 13.0L86.8 13.2L78.2 14.6L74.6 15.3L73.8 15.6L72.9 15.8Z';
  const LOGO_WORD_PATH = 'M27.6 0.3L27.6 0.3Q25.3 0.3 23.6-1Q21.8-2.3 21.8-6.3L21.8-6.3Q21.8-8 22.1-9.5Q22.3-11 22.7-12.7L22.7-12.7Q21.8-11.2 20.2-9Q18.6-6.8 16.7-4.7Q14.7-2.6 12.7-1.2Q10.6 0.2 8.8 0.2L8.8 0.2Q6.2 0.2 4.6-2.1Q3-4.5 3-8.3L3-8.3Q3-12.4 4.9-17.1Q6.8-21.8 10.1-26.1Q13.4-30.4 17.7-33.1Q22-35.8 26.7-35.8L26.7-35.8Q29-35.8 31.1-35.1Q33.2-34.3 34.8-32.6L34.8-32.6Q35.5-31.9 35.5-31L35.5-31Q35.5-30.4 35-30Q34.5-29.6 33.7-29.8L33.7-29.8Q32.6-33.3 29-33.3L29-33.3Q27.3-33.3 25.1-32.2L25.1-32.2Q22.4-30.8 19.4-27.8Q16.3-24.7 13.7-20.9Q11-17 9.3-13.1Q7.6-9.2 7.6-6L7.6-6Q7.6-2.7 10.1-2.7L10.1-2.7Q12.3-2.7 14.7-4.8Q17-6.9 19.2-10.1Q21.3-13.2 23.1-16.3Q24.9-19.4 25.9-21.3L25.9-21.3Q27.4-24 28.7-25.8Q30-27.6 32.4-27.6L32.4-27.6Q33.5-27.6 34.6-27.3Q35.7-27 36.9-27.2L36.9-27.2Q33.9-24.2 31.7-20.1Q29.4-16 28.2-12.1Q27-8.1 27-5.4L27-5.4Q27-2.4 29-2.4L29-2.4Q30.6-2.4 32.5-4.2Q34.3-6 36.1-8.8Q37.8-11.5 39.3-14.4Q40.8-17.2 41.7-19.3L41.7-19.3Q42.2-19.3 42.6-19.2Q42.9-19.1 42.9-18.4L42.9-18.4Q42.8-18 42.6-17.6Q42.3-17.1 41.8-16L41.8-16Q41-14.4 39.6-11.7Q38.2-9 36.3-6.3Q34.4-3.5 32.2-1.6Q30 0.3 27.6 0.3ZM46.4 0.3L46.4 0.3Q42.7 0.3 41.0-2.0Q39.2-4.2 39.2-7.3L39.2-7.3Q39.2-10.5 40.1-13.9Q41.0-17.3 41.7-19.6L41.7-19.6Q43.3-25.2 45.8-31.6Q48.2-37.9 51.2-44.1Q54.1-50.2 57.0-55.1L57.0-55.1Q59.3-59 62.0-61.0Q64.6-62.9 66.6-62.9L66.6-62.9Q68.2-62.9 69.2-61.8Q70.1-60.6 70.1-58.3L70.1-58.3Q70.1-56.7 69.6-54.5Q69-52.3 67.7-49.5L67.7-49.5Q64.2-41.7 59.4-33.9Q54.5-26.1 47.1-19.3L47.1-19.3Q45.9-16.5 45.1-13.3Q44.3-10.1 44.3-8.1L44.3-8.1Q44.3-1.9 48.5-1.9L48.5-1.9Q51.7-1.9 55.6-6.6Q59.5-11.2 63.0-19.3L63.0-19.3Q63.4-19.3 63.8-19.2Q64.2-19 64.2-18.4L64.2-18.4Q63.1-15.7 61.5-12.5Q59.8-9.2 57.7-6.3Q55.5-3.4 52.7-1.6Q49.9 0.3 46.4 0.3ZM47.9-22.5L47.9-22.5Q51.5-26.2 54.9-31.1Q58.3-35.9 61.3-41.2Q64.2-46.4 66.2-51.1L66.2-51.1Q66.9-52.6 67.4-54.4Q67.8-56.2 67.8-57.4L67.8-57.4Q67.8-58.8 67.1-58.8L67.1-58.8Q66.7-58.8 65.9-58.1Q65.1-57.3 63.8-55.5L63.8-55.5Q61.9-53 59.7-48.7Q57.4-44.4 55.1-39.5Q52.8-34.6 50.9-30.1Q49.0-25.5 47.9-22.5ZM67.7 0.3L67.7 0.3Q64.0 0.3 62.3-2.0Q60.5-4.2 60.5-7.3L60.5-7.3Q60.5-10.5 61.4-13.9Q62.3-17.3 63.0-19.6L63.0-19.6Q64.6-25.2 67.1-31.6Q69.5-37.9 72.5-44.1Q75.4-50.2 78.3-55.1L78.3-55.1Q80.6-59 83.3-61.0Q85.9-62.9 87.9-62.9L87.9-62.9Q89.5-62.9 90.5-61.8Q91.4-60.6 91.4-58.3L91.4-58.3Q91.4-56.7 90.9-54.5Q90.3-52.3 89.0-49.5L89.0-49.5Q85.5-41.7 80.7-33.9Q75.8-26.1 68.4-19.3L68.4-19.3Q67.2-16.5 66.4-13.3Q65.6-10.1 65.6-8.1L65.6-8.1Q65.6-1.9 69.8-1.9L69.8-1.9Q73.0-1.9 76.9-6.6Q80.8-11.2 84.3-19.3L84.3-19.3Q84.7-19.3 85.1-19.2Q85.5-19 85.5-18.4L85.5-18.4Q84.4-15.7 82.8-12.5Q81.1-9.2 79.0-6.3Q76.8-3.4 74.0-1.6Q71.2 0.3 67.7 0.3ZM69.2-22.5L69.2-22.5Q72.8-26.2 76.2-31.1Q79.6-35.9 82.6-41.2Q85.5-46.4 87.5-51.1L87.5-51.1Q88.2-52.6 88.7-54.4Q89.1-56.2 89.1-57.4L89.1-57.4Q89.1-58.8 88.4-58.8L88.4-58.8Q88.0-58.8 87.2-58.1Q86.4-57.3 85.1-55.5L85.1-55.5Q83.2-53 81.0-48.7Q78.7-44.4 76.4-39.5Q74.1-34.6 72.2-30.1Q70.3-25.5 69.2-22.5ZM87.1 0L87.1 0Q83.4 0 81.9-2.1Q80.4-4.3 80.4-7.1L80.4-7.1Q80.4-8.6 80.8-10.2Q81.1-11.7 81.6-13L81.6-13L88.3-30.1Q88.6-30.9 88.6-31.5L88.6-31.5Q88.6-32.5 88.1-33.3Q87.6-34 87.4-34.3L87.4-34.3L92.9-34.5Q94.4-34.6 95.1-34.1Q95.7-33.7 95.7-33.1L95.7-33.1Q95.7-32.5 95-30.9L95-30.9Q94-28.5 92.3-24.9Q90.6-21.3 89.0-17.5Q87.3-13.7 86.2-10.4Q85-7.1 85-5.3L85-5.3Q85-4 85.7-3.1Q86.3-2.2 87.9-2.2L87.9-2.2Q90-2.2 92.1-3.9Q94.1-5.5 95.9-8.1Q97.7-10.7 99.3-13.7Q100.8-16.7 101.9-19.3L101.9-19.3Q103.1-19.3 103.1-18.4L103.1-18.4Q102.1-15.9 100.5-12.7Q98.9-9.5 96.9-6.7Q94.8-3.8 92.4-1.9Q89.9 0 87.1 0ZM96-40.7L96-40.7Q94.7-40.7 93.8-41.7Q92.8-42.7 92.8-44.1L92.8-44.1Q92.8-45.8 94.2-47.2Q95.6-48.5 97.3-48.5L97.3-48.5Q98.7-48.5 99.7-47.6Q100.7-46.7 100.7-45.3L100.7-45.3Q100.7-43.5 99.3-42.1Q97.9-40.7 96-40.7ZM95 31.9L95 31.9Q85.5 31.9 85.5 24.1L85.5 24.1Q85.5 20.4 88.1 17.5Q90.7 14.6 94.3 12.5L94.3 12.5Q99.3 9.5 104.1 7.7Q108.9 5.9 113.3 4.5Q117.7 3.2 121.5 1.6L121.5 1.6Q122.4-1 123-4.2Q123.6-7.3 123.9-10.3L123.9-10.3Q124.2-13.3 124.2-15.5L124.2-15.5Q124.2-17.8 123.9-18.5L123.9-18.5Q122.8-16.4 121.0-13.3Q119.1-10.2 116.7-7.2Q114.2-4.1 111.5-2.1Q108.8-0.1 106-0.1L106-0.1Q105-0.1 104.1-0.4L104.1-0.4Q101.3-1.6 100.0-3.8Q98.8-6 98.8-8.8L98.8-8.8Q98.8-13.3 101.4-18.5Q104-23.7 107.6-28L107.6-28Q110.5-31.5 114.4-33.6Q118.3-35.7 122.3-35.7L122.3-35.7Q126.9-35.7 130.9-32.6L130.9-32.6Q132.4-31.4 132.4-30L132.4-30Q132.4-28.5 131.2-28.5L131.2-28.5Q130.2-28.5 129.8-29.8L129.8-29.8Q128.4-33.5 125.3-33.5L125.3-33.5Q122.8-33.5 119.6-31.4Q116.4-29.2 113.6-26L113.6-26Q111.2-23.3 109.0-19.8Q106.7-16.3 105.3-12.9Q103.8-9.5 103.8-7L103.8-7Q103.8-5.3 104.6-4.1Q105.4-2.9 107.1-2.9L107.1-2.9Q109.4-2.9 112.0-5.1Q114.5-7.3 116.8-10.5Q119.2-13.7 121.0-17Q122.7-20.3 123.4-22.5L123.4-22.5Q124.1-24.8 125.3-25.4Q126.5-25.9 127.7-25.9Q128.9-25.9 129.7-26.5L129.7-26.5Q130.1-24.3 130.3-22.1Q130.4-19.8 130.4-17.5L130.4-17.5Q130.4-12.9 129.8-9.1Q129.3-5.3 128-1L128-1Q131.6-3.2 134.3-6.6Q136.9-9.9 138.7-13.4Q140.4-16.8 141.5-19.3L141.5-19.3Q142.7-19.3 142.7-18.4L142.7-18.4Q141.4-15.7 139.4-11.8Q137.5-7.9 134.6-4.3Q131.6-0.6 127.2 1.4L127.2 1.4Q125.5 6.2 122.3 11.5Q119.2 16.8 114.9 21.5Q110.6 26.1 105.5 29Q100.4 31.9 95 31.9ZM92.6 29.9L92.6 29.9Q94.8 29.9 97.3 29.0Q99.7 28 101.9 26.7Q104.1 25.4 105.3 24.5L105.3 24.5Q107.6 22.7 110 20Q112.4 17.3 114.2 14.8L114.2 14.8Q115.9 12.4 117.7 9.8Q119.5 7.1 120.6 4.5L120.6 4.5L116.5 5.8Q113.2 6.8 109.3 8.3Q105.3 9.7 101.4 11.5Q97.5 13.3 94.3 15.4L94.3 15.4Q91.5 17.3 89.7 20.4Q87.8 23.5 87.8 25.8L87.8 25.8Q87.8 27.5 89.0 28.7Q90.1 29.9 92.6 29.9ZM141.6-19.6L141.6-19.6Q142.4-21.3 143.7-25.1Q145-28.8 146.4-33.4Q147.8-38 148.5-42.1L148.5-42.1Q148.8-43.7 149.6-44.5Q150.4-45.2 151.3-45.2L151.3-45.2Q152.6-45.2 153.7-44.0Q154.8-42.7 154.8-40.4L154.8-40.4Q154.8-37.6 153.2-35.6Q151.5-33.6 149.1-31.8L149.1-31.8Q150.1-31.7 151.2-31.7Q152.3-31.6 153.6-31.6L153.6-31.6Q158.3-31.6 162.9-32.2L162.9-32.2Q163.1-31.6 163.1-31.3L163.1-31.3Q163.1-30 162.3-28Q161.6-26 160.8-24.4L160.8-24.4Q160.4-23.5 159.2-21.2Q158-18.8 156.6-15.9Q155.2-12.9 154.3-10.1Q153.3-7.2 153.3-5.2L153.3-5.2Q153.3-2.6 155.3-2.6L155.3-2.6Q157.2-2.6 160.6-7.1Q164-11.5 167.4-19.3L167.4-19.3Q168.6-19.3 168.6-18.4L168.6-18.4Q167.5-15.7 165.8-12.5Q164.2-9.3 162.2-6.5Q160.2-3.6 157.9-1.8Q155.6 0.1 153.1 0.1L153.1 0.1Q151.2 0.1 149.3-1.5Q147.4-3 147.4-6.5L147.4-6.5Q147.4-9.6 148.6-12.6Q149.8-15.5 151.3-18.1Q152.8-20.7 154-22.7Q155.2-24.7 155.2-25.9L155.2-25.9Q155.2-27.7 152.9-28.5Q150.7-29.3 147.1-29.4L147.1-29.4Q145.3-24.8 144.4-22.6Q143.5-20.4 142.7-18.4L142.7-18.4Q141.1-18.4 141.6-19.6ZM189.1 0.3L189.1 0.3Q186.8 0.3 185.1-1Q183.3-2.3 183.3-6.3L183.3-6.3Q183.3-8 183.6-9.5Q183.8-11 184.2-12.7L184.2-12.7Q183.3-11.2 181.7-9Q180.1-6.8 178.2-4.7Q176.2-2.6 174.2-1.2Q172.1 0.2 170.3 0.2L170.3 0.2Q167.7 0.2 166.1-2.1Q164.5-4.5 164.5-8.3L164.5-8.3Q164.5-12.4 166.4-17.1Q168.3-21.8 171.6-26.1Q174.9-30.4 179.2-33.1Q183.5-35.8 188.2-35.8L188.2-35.8Q190.5-35.8 192.6-35.1Q194.7-34.3 196.3-32.6L196.3-32.6Q197-31.9 197-31L197-31Q197-30.4 196.5-30Q196-29.6 195.2-29.8L195.2-29.8Q194.1-33.3 190.5-33.3L190.5-33.3Q188.8-33.3 186.6-32.2L186.6-32.2Q183.9-30.8 180.8-27.8Q177.8-24.7 175.2-20.9Q172.5-17 170.8-13.1Q169.1-9.2 169.1-6L169.1-6Q169.1-2.7 171.6-2.7L171.6-2.7Q173.8-2.7 176.2-4.8Q178.5-6.9 180.7-10.1Q182.8-13.2 184.6-16.3Q186.4-19.4 187.4-21.3L187.4-21.3Q188.9-24 190.2-25.8Q191.5-27.6 193.9-27.6L193.9-27.6Q195-27.6 196.1-27.3Q197.2-27 198.4-27.2L198.4-27.2Q195.4-24.2 193.2-20.1Q190.9-16 189.7-12.1Q188.5-8.1 188.5-5.4L188.5-5.4Q188.5-2.4 190.5-2.4L190.5-2.4Q192.1-2.4 193.9-4.2Q195.8-6 197.6-8.8Q199.3-11.5 200.8-14.4Q202.3-17.2 203.2-19.3L203.2-19.3Q203.7-19.3 204.1-19.2Q204.4-19.1 204.4-18.4L204.4-18.4Q204.3-18 204.1-17.6Q203.8-17.1 203.3-16L203.3-16Q202.5-14.4 201.1-11.7Q199.7-9 197.8-6.3Q195.9-3.5 193.7-1.6Q191.5 0.3 189.1 0.3ZM187.5 27.3L187.5 27.3Q186.3 27.3 185.1 27.0Q183.8 26.6 182.5 26.8L182.5 26.8Q183.1 26.2 184.8 23.4Q186.5 20.5 188.8 16.3Q191.1 12 193.6 7.1Q196 2.1 198.3-2.8Q200.6-7.6 202.3-11.8Q203.9-15.9 204.4-18.4L204.4-18.4Q203.9-18.4 203.5-18.6Q203.1-18.8 203.2-19.3L203.2-19.3Q203.2-19.3 203.8-21.1Q204.4-22.9 205-25.5Q205.6-28 205.6-30.1L205.6-30.1Q205.6-31.5 205.3-32.5Q205-33.5 204.2-33.6L204.2-33.6L209.2-34.4Q209.8-34.5 210.3-34.6Q210.8-34.6 211.2-34.6L211.2-34.6Q212.1-34.6 212.5-34.0Q212.8-33.3 212.8-31.3L212.8-31.3Q212.8-28.8 212.0-25.0Q211.1-21.1 210-18.2L210-18.2Q211.1-20 212.9-22.8Q214.6-25.6 216.9-28.5Q219.2-31.4 221.7-33.4Q224.2-35.3 226.6-35.3L226.6-35.3Q227.1-35.3 227.9-35.1L227.9-35.1Q230.7-34.4 231.9-32.4Q233-30.3 233-27.5L233-27.5Q233-24.5 231.9-20.9Q230.7-17.3 228.8-13.9Q226.9-10.4 224.6-7.6L224.6-7.6Q221.8-4.1 217.9-2Q214 0.1 209.9 0.1L209.9 0.1Q206.2 0.1 203-1.8L203-1.8L193.5 22.1Q192.1 25.1 190.8 26.2Q189.5 27.3 187.5 27.3ZM206.7-2L206.7-2Q209.5-2 213-4.6Q216.5-7.2 219.8-11.3Q223-15.3 225.2-19.4L225.2-19.4Q226.7-22.2 227.4-24.6Q228.1-26.9 228.1-28.6L228.1-28.6Q228.1-32.5 225.3-32.5L225.3-32.5Q224-32.5 222.0-31.1Q219.9-29.7 217.2-26L217.2-26Q214.3-22 210.9-16.0Q207.4-9.9 203.8-3.2L203.8-3.2Q205-2 206.7-2ZM227.1 0.8L227.1 0.8Q231.3-7.8 235.8-17.3Q240.4-26.7 245.2-36.3Q250-45.9 254.7-54.6L254.7-54.6Q256.4-57.6 257.9-59.3Q259.3-61 261.7-61L261.7-61Q262.6-61 263.8-60.7Q265-60.4 266.1-60.6L266.1-60.6Q264.8-59.2 262.6-55.7Q260.3-52.2 257.6-47.3Q254.8-42.4 251.8-36.8Q248.7-31.1 245.8-25.4Q242.8-19.6 240.3-14.6L240.3-14.6Q242.3-17.2 244.4-19.5Q246.5-21.8 248.5-23.5L248.5-23.5Q250.7-25.5 254.1-27.7Q257.4-29.9 260.8-31.5Q264.1-33.1 266.1-33.1L266.1-33.1Q266.8-33.1 267.1-33L267.1-33Q267.1-33 266-31Q264.9-29 263.3-25.9Q261.6-22.8 259.9-19.2Q258.1-15.6 256.8-12.4Q255.5-9.1 255.1-7L255.1-7Q254.8-5.4 254.8-4.3L254.8-4.3Q254.8-2.7 255.4-2.1Q256-1.6 256.7-1.6L256.7-1.6Q258.4-1.6 260.4-3.4Q262.3-5.1 264.2-7.8Q266.1-10.5 267.8-13.6Q269.4-16.6 270.4-19.3L270.4-19.3Q271.6-19.3 271.6-18.4L271.6-18.4Q270.5-15.7 268.9-12.5Q267.2-9.2 265.1-6.3Q263-3.4 260.5-1.5Q258 0.4 255.2 0.4L255.2 0.4Q253.2 0.4 251.1-1Q249-2.4 249-6.1L249-6.1Q249-7.2 249.2-8.5Q249.4-9.7 249.9-11.3L249.9-11.3Q250.5-13.3 251.9-15.8Q253.3-18.2 255.5-21.9L255.5-21.9Q256.5-23.6 256.5-24.6L256.5-24.6Q256.5-25.8 255.3-25.8L255.3-25.8Q254.3-25.8 252.6-24.8Q250.9-23.8 248.3-21.3L248.3-21.3Q245.8-18.9 242.1-14.3Q238.4-9.7 234.2-1.4L234.2-1.4Q233.5-0.1 232.7-0.1Q231.8 0 230.4 0.1L230.4 0.1Q229.5 0.2 228.6 0.3Q227.7 0.3 227.1 0.8ZM277.6 0.4L277.6 0.4Q273.9 0.4 270.9-2Q268-4.4 268-9.3L268-9.3Q268-13.4 269.9-18Q271.7-22.6 274.8-26.7Q277.8-30.7 281.6-33.3Q285.3-35.8 289.1-35.8L289.1-35.8Q291-35.8 292.8-34.7Q294.6-33.6 294.6-30.9L294.6-30.9Q294.6-28.4 292.7-25.4Q290.8-22.4 287.3-19.8L287.3-19.8Q285.8-18.7 283.5-17.7Q281.2-16.7 278.9-16.1Q276.6-15.4 275.1-15.4L275.1-15.4Q274.6-14.2 274.1-12.2Q273.7-10.2 273.7-8.1L273.7-8.1Q273.7-5.6 274.7-3.6Q275.7-1.6 278.4-1.6L278.4-1.6Q281.7-1.6 284.6-3.5Q287.4-5.4 289.6-8.3Q291.9-11.2 293.5-14.2Q295.1-17.2 296-19.3L296-19.3Q297.2-19.3 297.2-18.4L297.2-18.4Q295.9-15.6 294.3-12.3Q292.6-9 290.4-6.2Q288.1-3.3 284.9-1.5Q281.8 0.4 277.6 0.4ZM275.8-17.2L275.8-17.2Q277.2-17.2 280.5-18.3Q283.8-19.3 286.5-21.6L286.5-21.6Q289.1-23.9 290.5-26.7Q291.9-29.4 291.9-31.3L291.9-31.3Q291.9-33.5 290.3-33.5L290.3-33.5Q289.1-33.5 287-31.9Q284.9-30.3 281.8-26.5L281.8-26.5Q279.9-24.1 278.2-21.3Q276.5-18.5 275.8-17.2ZM296.1-19.6L296.1-19.6Q296.9-21.3 298.2-25.1Q299.5-28.8 300.9-33.4Q302.3-38 303-42.1L303-42.1Q303.3-43.7 304.1-44.5Q304.9-45.2 305.8-45.2L305.8-45.2Q307.1-45.2 308.2-44.0Q309.3-42.7 309.3-40.4L309.3-40.4Q309.3-37.6 307.7-35.6Q306-33.6 303.6-31.8L303.6-31.8Q304.6-31.7 305.7-31.7Q306.8-31.6 308.1-31.6L308.1-31.6Q312.8-31.6 317.4-32.2L317.4-32.2Q317.6-31.6 317.6-31.3L317.6-31.3Q317.6-30 316.9-28Q316.1-26 315.3-24.4L315.3-24.4Q314.9-23.5 313.7-21.2Q312.5-18.8 311.1-15.9Q309.7-12.9 308.8-10.1Q307.8-7.2 307.8-5.2L307.8-5.2Q307.8-2.6 309.8-2.6L309.8-2.6Q311.7-2.6 315.1-7.1Q318.5-11.5 321.9-19.3L321.9-19.3Q323.1-19.3 323.1-18.4L323.1-18.4Q322-15.7 320.4-12.5Q318.7-9.3 316.7-6.5Q314.7-3.6 312.4-1.8Q310.1 0.1 307.6 0.1L307.6 0.1Q305.7 0.1 303.8-1.5Q301.9-3 301.9-6.5L301.9-6.5Q301.9-9.6 303.1-12.6Q304.3-15.5 305.8-18.1Q307.3-20.7 308.5-22.7Q309.7-24.7 309.7-25.9L309.7-25.9Q309.7-27.7 307.5-28.5Q305.2-29.3 301.6-29.4L301.6-29.4Q299.8-24.8 298.9-22.6Q298-20.4 297.2-18.4L297.2-18.4Q295.6-18.4 296.1-19.6Z';

  function brandMark() {
    return '<svg class="brand-mark" viewBox="4 4 95 92" fill="currentColor" aria-hidden="true"><path d="' + LOGO_C_PATH + '"/></svg>' +
      '<svg class="brand-word" viewBox="3 -88 424 126" fill="currentColor" aria-hidden="true">' +
        '<g transform="translate(0,-87) scale(1.06)"><path d="' + LOGO_C_PATH + '"/></g>' +
        '<g transform="translate(96,0)"><path d="' + LOGO_WORD_PATH + '"/></g>' +
      '</svg>';
  }

  function header() {
    const hash = (global.location && global.location.hash) || '#/';
    const libraryActive = hash.indexOf('#/projects') === 0 || hash.indexOf('#/p/') === 0;
    const newActive = hash.indexOf('#/new') === 0;
    return '<header class="site-header">' +
      '<a class="brand" href="#/" aria-label="Calligrapher home">' + brandMark() + '</a>' +
      '<nav class="site-nav" aria-label="Main navigation">' +
        '<a class="rail-link' + (libraryActive ? ' active' : '') + '" href="#/projects"' + (libraryActive ? ' aria-current="page"' : '') + '>' +
          '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5v14Z"/><path d="M4 19.5A1.5 1.5 0 0 0 5.5 21H20v-4"/></svg>' +
          '<span>Library</span>' +
        '</a>' +
        '<a class="rail-link rail-new' + (newActive ? ' active' : '') + '" href="#/new"' + (newActive ? ' aria-current="page"' : '') + '>' +
          '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>' +
          '<span>New</span>' +
        '</a>' +
      '</nav>' +
      '<span class="rail-status">On-device</span>' +
    '</header>';
  }

  function footer() {
    return '<footer class="site-footer">' +
      '<div class="footer-inner">' +
        '<a class="brand small" href="#/" tabindex="-1">' + brandMark() + '</a>' +
        '<p>A personal type foundry for the handwriting you want to keep.</p>' +
        '<p class="footer-meta">Local by default · No account · No uploads</p>' +
      '</div>' +
    '</footer>';
  }

  function projectShell(project, activeTab, content) {
    const tabs = [
      ['worksheet', 'Worksheet'], ['import', 'Import'], ['preview', 'Preview'], ['export', 'Export']
    ];
    return header() +
      '<div class="project-bar">' +
        '<div class="project-bar-inner">' +
          '<a class="back-link" href="#/projects" aria-label="Back to projects">' + ICONS.prev + ' <span>Projects</span></a>' +
          '<div class="project-title">' +
            '<h1 id="project-name">' + escapeHtml(project.name) + '</h1>' +
            (project.creator ? '<p>by ' + escapeHtml(project.creator) + '</p>' : '<p>Personal typeface</p>') +
          '</div>' +
          '<div class="project-actions">' +
            '<span class="save-state" id="save-state" role="status">' + ICONS.check + ' Saved</span>' +
            '<button class="btn btn-ghost btn-sm" id="rename-project">Rename</button>' +
          '</div>' +
        '</div>' +
        '<nav class="project-tabs" aria-label="Project sections">' +
          tabs.map(([id, label]) => '<a class="project-tab ' + (id === activeTab ? 'active' : '') + '" href="#/p/' + project.id + '/' + id + '">' + label + '</a>').join('') +
        '</nav>' +
      '</div>' +
      content;
  }

  function bindProjectRename(project) {
    const btn = document.getElementById('rename-project');
    if (!btn) return;
    btn.addEventListener('click', async () => {
      const name = await promptDialog({ title: 'Rename project', label: 'Font name', value: project.name, okLabel: 'Rename' });
      if (!name || name === project.name) return;
      project.name = name;
      await store.updateProject(project);
      const h = document.getElementById('project-name');
      if (h) h.textContent = name;
      showToast('Project renamed.', 'success');
    });
  }

  /* ---------------- landing ---------------- */

  function renderHome() {
    const lastId = store.getPrefs().lastProjectId;
    appEl.innerHTML = header() +
      '<main class="home-main">' +
        '<section class="hero">' +
          '<div class="hero-heading">' +
            '<p class="kicker">A font from your own hand</p>' +
            '<h1>Keep the hand<br>in the words.</h1>' +
          '</div>' +
          '<div class="hero-aside">' +
            '<p class="hero-lede">Draw the alphabet once. Use it anywhere. Calligrapher turns real handwriting into a working TrueType font, without sending a single stroke away.</p>' +
            '<div class="hero-actions">' +
              '<a class="btn btn-primary btn-lg" href="#/new">Draw your alphabet ' + ICONS.arrow + '</a>' +
              '<a class="btn btn-secondary btn-lg" href="#/projects">Open your library</a>' +
            '</div>' +
            (lastId ? '<p class="hero-continue"><a href="#/p/' + lastId + '/worksheet" id="continue-last">Continue your latest typeface ' + ICONS.arrow + '</a></p>' : '') +
            '<p class="hero-note">Mouse, touch and stylus supported</p>' +
          '</div>' +
        '</section>' +
        '<section class="glyph-lab" aria-label="Interactive letterform demonstration">' +
          '<div class="lab-toolbar" role="group" aria-label="Letterform state">' +
            '<button class="lab-tool active" data-demo-mode="stroke">Stroke</button>' +
            '<button class="lab-tool" data-demo-mode="outline">Outline</button>' +
            '<button class="lab-tool" data-demo-mode="type">Type</button>' +
            '<button class="lab-replay" id="demo-replay">Replay</button>' +
          '</div>' +
          '<div class="glyph-stage" id="glyph-stage" data-mode="stroke">' +
            '<span class="stage-label stage-label-top">x-height</span>' +
            '<span class="stage-label stage-label-bottom">baseline</span>' +
            '<svg viewBox="0 0 500 500" role="img" aria-label="A handwritten letter A shown as a stroke, a vector outline, or a font glyph">' +
              '<g class="glyph-guides" aria-hidden="true">' +
                '<line x1="52" y1="104" x2="448" y2="104"/>' +
                '<line x1="52" y1="246" x2="448" y2="246"/>' +
                '<line class="baseline" x1="52" y1="388" x2="448" y2="388"/>' +
                '<line x1="52" y1="440" x2="448" y2="440"/>' +
              '</g>' +
              '<path class="demo-layer demo-stroke" pathLength="1" d="M105 380 L245 95 L390 380 M165 270 H330"/>' +
              '<path class="demo-layer demo-outline" fill-rule="evenodd" d="M245 70 L420 400 H338 L296 300 H194 L152 400 H64 Z M215 250 H275 L245 170 Z"/>' +
              '<text class="demo-layer demo-type" x="250" y="378" text-anchor="middle">A</text>' +
            '</svg>' +
          '</div>' +
          '<aside class="lab-notes">' +
            '<p class="lab-note-title">One letter.<br>Three states.</p>' +
            '<p>Draw a stroke, inspect the outline, then type with the result. The same geometry follows every step.</p>' +
            '<a class="lab-link" href="#/new">Make your own letter ' + ICONS.arrow + '</a>' +
          '</aside>' +
        '</section>' +
        '<section class="type-trial" aria-labelledby="type-trial-title">' +
          '<div class="type-trial-copy">' +
            '<p class="kicker">Try the sample hand</p>' +
            '<h2 id="type-trial-title">Type a little.</h2>' +
            '<label class="sr-only" for="demo-type-input">Text for the sample handwriting preview</label>' +
            '<input id="demo-type-input" type="text" value="Your handwriting, your voice." maxlength="80" autocomplete="off">' +
          '</div>' +
          '<output class="sample-output" id="demo-type-output" for="demo-type-input">Your handwriting, your voice.</output>' +
        '</section>' +
      '</main>' + footer();
    bindHomeDemo();
  }

  function bindHomeDemo() {
    const stage = document.getElementById('glyph-stage');
    if (!stage) return;
    const buttons = Array.from(document.querySelectorAll('[data-demo-mode]'));
    const replay = () => {
      stage.classList.remove('is-drawing');
      void stage.offsetWidth;
      stage.classList.add('is-drawing');
    };
    const setMode = (mode) => {
      stage.dataset.mode = mode;
      buttons.forEach((btn) => {
        const active = btn.dataset.demoMode === mode;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      if (mode === 'stroke') replay();
    };
    buttons.forEach((btn) => {
      btn.setAttribute('aria-pressed', btn.classList.contains('active') ? 'true' : 'false');
      btn.addEventListener('click', () => setMode(btn.dataset.demoMode));
    });
    const replayBtn = document.getElementById('demo-replay');
    if (replayBtn) replayBtn.addEventListener('click', () => { setMode('stroke'); replay(); });
    const input = document.getElementById('demo-type-input');
    const output = document.getElementById('demo-type-output');
    if (input && output) input.addEventListener('input', () => { output.textContent = input.value || 'Write something here.'; });
    replay();
  }

  /* ---------------- projects ---------------- */

  async function renderProjects() {
    appEl.innerHTML = header() +
      '<main class="page projects-page">' +
        '<div class="page-heading"><div><p class="eyebrow">Library / Local projects</p><h1>Your typefaces</h1></div>' +
          '<div class="heading-actions">' +
            '<button class="btn btn-ghost" id="import-backup">Import backup</button>' +
            '<input type="file" id="backup-file" accept="application/json,.json" hidden>' +
            '<a class="btn btn-primary" href="#/new">New font</a>' +
          '</div>' +
        '</div>' +
        '<div class="project-grid" id="project-grid" aria-busy="true">' + projectSkeletonCards(6) + '</div>' +
      '</main>' + footer();

    const fileInput = document.getElementById('backup-file');
    document.getElementById('import-backup').addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', async () => {
      const file = fileInput.files && fileInput.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        const data = JSON.parse(text);
        const project = await store.importProject(data);
        showToast('Backup imported as "' + project.name + '".', 'success');
        renderProjects();
      } catch (err) {
        showToast(err.message || 'Could not import this backup.', 'error');
      }
      fileInput.value = '';
    });

    let projects = [];
    try {
      projects = await store.listProjects();
    } catch (err) {
      const errorGrid = document.getElementById('project-grid');
      if (errorGrid) {
        errorGrid.removeAttribute('aria-busy');
        errorGrid.innerHTML = '<div class="empty-state"><h2>Could not open local storage</h2><p>' + escapeHtml(err.message) + '</p></div>';
      }
      return;
    }
    const grid = document.getElementById('project-grid');
    if (!grid) return;
    grid.removeAttribute('aria-busy');
    if (!projects.length) {
      grid.innerHTML =
        '<div class="empty-state">' +
          '<div class="empty-mark" aria-hidden="true">Aa</div>' +
          '<h2>Your library is empty.</h2>' +
          '<p>Create a typeface and start collecting letters. Your work is saved automatically in this browser.</p>' +
          '<a class="btn btn-primary" href="#/new">Start a typeface</a>' +
        '</div>';
      return;
    }
    const glyphMaps = await Promise.all(projects.map((p) => store.getGlyphs(p.id)));
    grid.innerHTML = projects.map((p, i) => {
      const glyphs = glyphMaps[i];
      const done = ALL_CHARS.filter((c) => fontEngine.glyphHasInk(glyphs[c])).length;
      const pct = Math.round((done / ALL_CHARS.length) * 100);
      return '<article class="project-card" data-id="' + p.id + '">' +
        '<a class="project-card-main" href="#/p/' + p.id + '/worksheet">' +
          '<span class="project-glyph" aria-hidden="true">' + escapeHtml((p.name || 'A').trim().charAt(0).toUpperCase() || 'A') + '</span>' +
          '<div class="project-heading">' +
            '<p class="eyebrow">' + (p.creator ? 'For ' + escapeHtml(p.creator) : 'Personal typeface') + '</p>' +
            '<h2>' + escapeHtml(p.name) + '</h2>' +
            '<p class="project-description">' + escapeHtml(p.description || 'A personal handwriting collection.') + '</p>' +
          '</div>' +
          '<div class="project-stats">' +
            '<span class="project-glyph-count">' + done + ' / ' + ALL_CHARS.length + ' characters</span>' +
            '<div class="progress-line"><span style="width:' + pct + '%"></span></div>' +
            '<p class="project-meta">Edited ' + escapeHtml(formatDate(p.updatedAt)) + '</p>' +
          '</div>' +
        '</a>' +
        '<div class="project-card-actions">' +
          '<a class="btn btn-ghost btn-sm" href="#/p/' + p.id + '/worksheet">Open</a>' +
          '<button class="btn btn-ghost btn-sm" data-rename="' + p.id + '">Rename</button>' +
          '<button class="btn btn-ghost btn-sm" data-backup="' + p.id + '">Backup</button>' +
          '<button class="btn btn-ghost btn-sm danger-text" data-delete="' + p.id + '">Delete</button>' +
        '</div>' +
      '</article>';
    }).join('');

    grid.querySelectorAll('[data-rename]').forEach((btn) => btn.addEventListener('click', async () => {
      const p = projects.find((x) => x.id === btn.dataset.rename);
      const name = await promptDialog({ title: 'Rename project', label: 'Font name', value: p.name, okLabel: 'Rename' });
      if (!name || name === p.name) return;
      p.name = name;
      await store.updateProject(p);
      renderProjects();
    }));
    grid.querySelectorAll('[data-backup]').forEach((btn) => btn.addEventListener('click', () => backupProject(btn.dataset.backup)));
    grid.querySelectorAll('[data-delete]').forEach((btn) => btn.addEventListener('click', async () => {
      const p = projects.find((x) => x.id === btn.dataset.delete);
      const ok = await confirmDialog({
        title: 'Delete "' + p.name + '"?',
        message: 'This permanently removes the project, its drawings and imported images from this browser. Download a backup first if you want to keep it.',
        okLabel: 'Delete project', danger: true
      });
      if (!ok) return;
      await store.deleteProject(p.id);
      showToast('Project deleted.', 'info');
      renderProjects();
    }));
  }

  async function backupProject(id) {
    try {
      const data = await store.exportProject(id);
      const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
      downloadBlob(blob, fontEngine.safeFileName(data.project.name) + '.calligrapher.json');
      showToast('Backup downloaded.', 'success');
    } catch (err) {
      showToast(err.message || 'Could not create the backup.', 'error');
    }
  }

  /* ---------------- new project ---------------- */

  function renderNewProject() {
    appEl.innerHTML = header() +
      '<main class="page narrow-page">' +
        '<div class="new-layout">' +
          '<div class="page-heading"><p class="eyebrow">New typeface</p><h1>Start with a name.</h1>' +
            '<p class="lede">Name the typeface and, if you like, the person behind the handwriting. Everything else can change later.</p></div>' +
          '<form class="panel form-panel" id="new-project-form">' +
            '<label class="field"><span>Font name <em>required</em></span>' +
              '<input type="text" name="name" required maxlength="60" placeholder="Maya’s Handwriting" autocomplete="off"></label>' +
            '<label class="field"><span>Creator or child’s name <em>optional</em></span>' +
              '<input type="text" name="creator" maxlength="60" placeholder="Maya" autocomplete="off"></label>' +
            '<label class="field"><span>Project description <em>optional</em></span>' +
              '<textarea name="description" rows="3" maxlength="240" placeholder="A short note about this collection."></textarea></label>' +
            '<div class="form-actions">' +
              '<a class="btn btn-ghost" href="#/projects">Cancel</a>' +
              '<button class="btn btn-primary btn-lg" type="submit">Create & start drawing ' + ICONS.arrow + '</button>' +
            '</div>' +
          '</form>' +
        '</div>' +
      '</main>' + footer();

    const form = document.getElementById('new-project-form');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      const submit = form.querySelector('[type=submit]');
      const submitLabel = submit.innerHTML;
      submit.disabled = true;
      submit.innerHTML = '<span class="spinner small"></span> Creating…';
      try {
        const project = await store.createProject({
          name: fd.get('name'), creator: fd.get('creator'), description: fd.get('description')
        });
        store.setPref('lastProjectId', project.id);
        navigate('#/p/' + project.id + '/worksheet');
      } catch (err) {
        showToast(err.message || 'Could not create the project.', 'error');
        submit.disabled = false;
        submit.innerHTML = submitLabel;
      }
    });
  }

  /* ---------------- worksheet ---------------- */

  function tileMarkup(char) {
    const glyph = state.glyphs[char];
    const complete = fontEngine.glyphHasInk(glyph);
    const label = char === ' ' ? 'space' : char;
    return '<button type="button" class="glyph-tile ' + (complete ? 'complete' : '') + '" data-char="' + escapeHtml(char) + '" aria-label="Open ' + escapeHtml(label) + ' in the drawing frame">' +
      '<span class="tile-canvas-wrap">' +
        '<canvas role="img" aria-label="Preview of ' + escapeHtml(label) + '"></canvas>' +
        '<span class="tile-expand" aria-hidden="true">' + ICONS.expand + '</span>' +
      '</span>' +
      '<span class="tile-meta"><span class="tile-char">' + escapeHtml(char) + '</span>' +
        '<span class="tile-state">' + (complete ? 'Drawn' : 'Empty') + '</span></span>' +
    '</button>';
  }

  function categoryProgress(catId) {
    const cat = CATEGORIES.find((c) => c.id === catId);
    const done = cat.chars.filter((c) => fontEngine.glyphHasInk(state.glyphs[c])).length;
    return { done, total: cat.chars.length };
  }

  function renderWorksheet(project) {
    const cat = CATEGORIES.find((c) => c.id === state.category) || CATEGORIES[0];
    state.category = cat.id;
    const { done, total } = categoryProgress(cat.id);
    const overallDone = ALL_CHARS.filter((c) => fontEngine.glyphHasInk(state.glyphs[c])).length;
    const content =
      '<main class="workspace">' +
        '<div class="worksheet-layout">' +
          '<aside class="category-panel">' +
            '<p class="eyebrow">Collection</p>' +
            '<div class="category-list">' +
              CATEGORIES.map((c) => {
                const p = categoryProgress(c.id);
                return '<button class="category-item ' + (c.id === cat.id ? 'active' : '') + '" data-category="' + c.id + '">' +
                  '<span class="category-name">' + escapeHtml(c.name) + '<small>' + escapeHtml(c.short) + '</small></span>' +
                  '<span class="category-count" data-category-count="' + c.id + '">' + p.done + '/' + p.total + '</span>' +
                  '<span class="progress-line"><span data-category-progress="' + c.id + '" style="width:' + Math.round(p.done / p.total * 100) + '%"></span></span>' +
                '</button>';
              }).join('') +
            '</div>' +
            '<div class="overall-progress">' +
              '<p><strong data-overall-count>' + overallDone + '</strong> of ' + ALL_CHARS.length + ' characters</p>' +
              '<span class="progress-line"><span data-overall-progress style="width:' + Math.round(overallDone / ALL_CHARS.length * 100) + '%"></span></span>' +
            '</div>' +
            '<p class="panel-tip">Choose a character to open its full drawing frame. Worksheet previews never capture a stroke or interrupt scrolling.</p>' +
          '</aside>' +
          '<section class="worksheet-main">' +
            '<div class="toolbar" role="toolbar" aria-label="Drawing setup">' +
              '<div class="segmented tool-switch">' +
                '<button class="seg-btn ' + (state.tool === 'brush' ? 'active' : '') + '" data-tool="brush" title="Brush (B)">Brush</button>' +
                '<button class="seg-btn ' + (state.tool === 'eraser' ? 'active' : '') + '" data-tool="eraser" title="Eraser (E)">Eraser</button>' +
              '</div>' +
              '<label class="brush-control"><span>Nib</span>' +
                '<input type="range" id="brush-size" min="20" max="180" value="' + state.brushSize + '" aria-label="Brush thickness">' +
                '<span class="brush-dot" id="brush-dot"></span>' +
              '</label>' +
              '<span class="toolbar-spacer"></span>' +
              '<span class="toolbar-note">Drawing opens in focus mode</span>' +
              '<button class="btn btn-soft btn-sm" id="focus-btn">' + ICONS.expand + ' Open <span id="focus-char-label">' + escapeHtml((state.activeChar || cat.chars[0]) === ' ' ? 'Space' : (state.activeChar || cat.chars[0])) + '</span></button>' +
            '</div>' +
            '<div class="worksheet-heading">' +
              '<div><p class="eyebrow">' + escapeHtml(cat.description) + '</p><h2 id="category-title">' + escapeHtml(cat.name) + '</h2></div>' +
              '<p class="worksheet-count" id="category-progress">' + done + '/' + total + ' completed</p>' +
            '</div>' +
            '<div class="glyph-grid" id="glyph-grid">' + cat.chars.map(tileMarkup).join('') + '</div>' +
            '<p class="worksheet-hint">Select any letter, number, or symbol to draw in its full frame. Scrolling across the worksheet will not add marks. Work saves automatically.</p>' +
          '</section>' +
        '</div>' +
      '</main>';
    appEl.innerHTML = projectShell(project, 'worksheet', content);
    bindProjectRename(project);
    bindWorksheet(cat);
    mountPads(cat);
    updateBrushDot();
    updateToolbarState();
  }

  function bindWorksheet(cat) {
    document.querySelectorAll('[data-category]').forEach((btn) => btn.addEventListener('click', () => {
      state.category = btn.dataset.category;
      store.setPref('category', state.category);
      renderWorksheet(state.project);
    }));
    document.querySelectorAll('[data-tool]').forEach((btn) => btn.addEventListener('click', () => setTool(btn.dataset.tool)));
    const brush = document.getElementById('brush-size');
    brush.addEventListener('input', () => {
      state.brushSize = +brush.value;
      store.setPref('brushSize', state.brushSize);
      state.pads.forEach((p) => p.setBrushSize(state.brushSize));
      updateBrushDot();
    });
    document.getElementById('focus-btn').addEventListener('click', () => {
      const char = state.activeChar || cat.chars[0];
      openFocus(char);
    });
    document.querySelectorAll('.glyph-tile[data-char]').forEach((tile) => {
      let startX = 0;
      let startY = 0;
      let startScrollX = 0;
      let startScrollY = 0;
      let activePointerId = null;
      let dragged = false;
      tile.addEventListener('pointerdown', (e) => {
        activePointerId = e.pointerId;
        startX = e.clientX;
        startY = e.clientY;
        startScrollX = global.scrollX || 0;
        startScrollY = global.scrollY || 0;
        dragged = false;
      });
      tile.addEventListener('pointermove', (e) => {
        if (e.pointerId !== activePointerId) return;
        if (Math.hypot(e.clientX - startX, e.clientY - startY) > 8) dragged = true;
      });
      tile.addEventListener('pointercancel', (e) => {
        if (e.pointerId === activePointerId) activePointerId = null;
        dragged = true;
      });
      tile.addEventListener('click', (e) => {
        // A scroll or drag across a preview must not open the drawing frame,
        // while keyboard activation (detail === 0) remains unrestricted.
        const wasDragged = dragged;
        const scrolled = activePointerId !== null &&
          Math.hypot((global.scrollX || 0) - startScrollX, (global.scrollY || 0) - startScrollY) > 4;
        dragged = false;
        activePointerId = null;
        if (e.detail !== 0 && (wasDragged || scrolled)) return;
        const char = tile.dataset.char;
        setActiveChar(char);
        openFocus(char);
      });
    });
  }

  function mountPads(cat) {
    state.pads.forEach((p) => p.destroy());
    state.pads.clear();
    state.activePad = null;
    cat.chars.forEach((char) => {
      const tile = document.querySelector('.glyph-tile[data-char="' + cssEscape(char) + '"]');
      if (!tile) return;
      const canvas = tile.querySelector('canvas');
      if (!state.glyphs[char]) state.glyphs[char] = store.emptyGlyph(state.project.id, char);
      const glyph = state.glyphs[char];
      const pad = new NS.DrawingPad(canvas, {
        glyph, char, compact: true, brushSize: state.brushSize, interactive: false
      });
      pad.setTool(state.tool);
      pad.captureResetPoint();
      state.pads.set(char, pad);
    });
    const initial = (state.activeChar && cat.chars.includes(state.activeChar)) ? state.activeChar : cat.chars[0];
    setActiveChar(initial, state.pads.get(initial));
  }

  function cssEscape(s) {
    return String(s).replace(/(["'\\])/g, '\\$1');
  }

  function setActiveChar(char) {
    state.activeChar = char;
    state.activePad = null;
    document.querySelectorAll('.glyph-tile').forEach((t) => t.classList.toggle('active', t.dataset.char === char));
    const focusLabel = document.getElementById('focus-char-label');
    if (focusLabel) focusLabel.textContent = char === ' ' ? 'Space' : char;
    updateToolbarState();
  }

  function setTool(tool) {
    state.tool = tool;
    state.pads.forEach((p) => p.setTool(tool));
    if (state.focus && state.focus.pad) state.focus.pad.setTool(tool);
    document.querySelectorAll('[data-tool]').forEach((b) => b.classList.toggle('active', b.dataset.tool === tool));
    updateToolbarState();
  }

  function updateBrushDot() {
    const dot = document.getElementById('brush-dot');
    if (!dot) return;
    const px = Math.max(3, Math.min(26, state.brushSize / 7));
    dot.style.width = px + 'px';
    dot.style.height = px + 'px';
  }

  function updateToolbarState() {
    const pad = state.activePad;
    const undo = document.getElementById('undo-btn');
    const redo = document.getElementById('redo-btn');
    if (undo) undo.disabled = !pad || !pad.canUndo();
    if (redo) redo.disabled = !pad || !pad.canRedo();
  }

  function doUndo() {
    const pad = (state.focus && state.focus.pad) || state.activePad;
    if (pad) {
      pad.undo();
      updateToolbarState();
      if (state.focus && state.focus.updateState) state.focus.updateState();
    }
  }
  function doRedo() {
    const pad = (state.focus && state.focus.pad) || state.activePad;
    if (pad) {
      pad.redo();
      updateToolbarState();
      if (state.focus && state.focus.updateState) state.focus.updateState();
    }
  }

  function onGlyphChanged(char, glyph) {
    state.glyphs[char] = glyph;
    state.dirty = true;
    state.pendingSaves.set(char, glyph);
    setSaveStatus('Saving…', 'saving');
    if (state.saveTimer) clearTimeout(state.saveTimer);
    state.saveTimer = setTimeout(flushSaves, 450);
    document.querySelectorAll('.glyph-tile').forEach((tile) => {
      if (tile.dataset.char !== char) return;
      const has = fontEngine.glyphHasInk(glyph);
      tile.classList.toggle('complete', has);
      const st = tile.querySelector('.tile-state');
      if (st) st.textContent = has ? 'Drawn' : 'Empty';
    });
    state.pads.forEach((p) => {
      if (p.char === char) { p.dirty = true; p.requestRender(); }
    });
    updateProgressUI();
    updateToolbarState();
  }

  async function flushSaves() {
    if (state.saveTimer) { clearTimeout(state.saveTimer); state.saveTimer = null; }
    if (!state.pendingSaves.size) { state.dirty = false; return; }
    const batch = Array.from(state.pendingSaves.values());
    state.pendingSaves.clear();
    try {
      for (const glyph of batch) await store.putGlyph(glyph);
      if (state.project) await store.touchProject(state.project.id);
      state.dirty = false;
      setSaveStatus('Saved', 'saved');
    } catch (err) {
      state.dirty = true;
      setSaveStatus('Save failed', 'error');
      showToast('Could not save your latest strokes: ' + err.message, 'error');
    }
  }

  function setSaveStatus(text, mode) {
    const el = document.getElementById('save-state');
    if (!el) return;
    el.className = 'save-state ' + (mode || '');
    el.innerHTML = (mode === 'saving' ? '<span class="spinner small"></span> ' : mode === 'error' ? '' : ICONS.check + ' ') + escapeHtml(text);
  }

  function updateProgressUI() {
    CATEGORIES.forEach((c) => {
      const { done, total } = categoryProgress(c.id);
      const count = document.querySelector('[data-category-count="' + c.id + '"]');
      const bar = document.querySelector('[data-category-progress="' + c.id + '"]');
      if (count) count.textContent = done + '/' + total;
      if (bar) bar.style.width = Math.round(done / total * 100) + '%';
      if (c.id === state.category) {
        const label = document.getElementById('category-progress');
        if (label) label.textContent = done + '/' + total + ' completed';
      }
    });
    const overallDone = ALL_CHARS.filter((c) => fontEngine.glyphHasInk(state.glyphs[c])).length;
    const oc = document.querySelector('[data-overall-count]');
    const ob = document.querySelector('[data-overall-progress]');
    if (oc) oc.textContent = overallDone;
    if (ob) ob.style.width = Math.round(overallDone / ALL_CHARS.length * 100) + '%';
  }

  /* ---------------- focus mode ---------------- */

  function openFocus(char) {
    if (state.focus) return;
    const cat = CATEGORIES.find((c) => c.id === CHAR_CATEGORY[char]) || CATEGORIES[0];
    const glyph = state.glyphs[char] || (state.glyphs[char] = store.emptyGlyph(state.project.id, char));
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay focus-overlay';
    overlay.innerHTML =
      '<div class="focus-modal" role="dialog" aria-modal="true" aria-label="Focus drawing mode">' +
        '<div class="focus-header">' +
          '<div><p class="eyebrow">Focus mode</p><h2><span id="focus-char">' + escapeHtml(char === ' ' ? 'Space' : char) + '</span> <small id="focus-char-name">' + escapeHtml(cat.name) + '</small></h2></div>' +
          '<button class="btn btn-ghost btn-sm" id="focus-close">Done</button>' +
        '</div>' +
        '<div class="focus-body">' +
          '<button class="btn btn-ghost focus-nav" id="focus-prev" aria-label="Previous character">' + ICONS.prev + '</button>' +
          '<div class="focus-canvas-wrap"><canvas id="focus-canvas" aria-label="Large drawing area"></canvas></div>' +
          '<button class="btn btn-ghost focus-nav" id="focus-next" aria-label="Next character">' + ICONS.arrow + '</button>' +
        '</div>' +
        '<div class="focus-toolbar">' +
          '<div class="focus-tool-group">' +
            '<div class="segmented">' +
              '<button class="seg-btn ' + (state.tool === 'brush' ? 'active' : '') + '" data-focus-tool="brush">Brush</button>' +
              '<button class="seg-btn ' + (state.tool === 'eraser' ? 'active' : '') + '" data-focus-tool="eraser">Eraser</button>' +
            '</div>' +
            '<label class="brush-control"><span>Nib</span><input type="range" id="focus-brush" min="20" max="180" value="' + state.brushSize + '"></label>' +
          '</div>' +
          '<div class="focus-action-group">' +
            '<button class="icon-btn" id="focus-undo" aria-label="Undo">' + ICONS.undo + '</button>' +
            '<button class="icon-btn" id="focus-redo" aria-label="Redo">' + ICONS.redo + '</button>' +
            '<button class="btn btn-ghost btn-sm" id="focus-clear">Clear</button>' +
            '<button class="btn btn-ghost btn-sm" id="focus-reset">Reset</button>' +
          '</div>' +
        '</div>' +
        '<p class="focus-hint">Use your finger, stylus or mouse. Press Esc to finish.</p>' +
      '</div>';
    document.getElementById('modal-root').appendChild(overlay);
    requestAnimationFrame(() => overlay.classList.add('visible'));

    const canvas = overlay.querySelector('#focus-canvas');
    let pad;
    const updateFocusState = () => {
      const p = state.focus && state.focus.pad;
      if (!p) return;
      overlay.querySelector('#focus-undo').disabled = !p.canUndo();
      overlay.querySelector('#focus-redo').disabled = !p.canRedo();
    };
    pad = new NS.DrawingPad(canvas, {
      glyph, char, compact: false, brushSize: state.brushSize,
      onChange: () => {
        const activeChar = state.focus ? state.focus.char : char;
        const activeGlyph = state.focus ? state.focus.pad.glyph : glyph;
        onGlyphChanged(activeChar, activeGlyph);
      },
      onActivate: () => {},
      onStrokeEnd: () => updateFocusState()
    });
    pad.setTool(state.tool);
    pad.captureResetPoint();
    state.focus = { overlay, pad, char, cat, updateState: updateFocusState };

    const close = () => {
      if (!state.focus) return;
      const activeChar = state.focus.char;
      const activeGlyph = state.focus.pad.glyph;
      flushSaves();
      pad.destroy();
      overlay.classList.remove('visible');
      setTimeout(() => overlay.remove(), 220);
      state.focus = null;
      document.removeEventListener('keydown', onKey, true);
      const tilePad = state.pads.get(activeChar);
      if (tilePad) { tilePad.glyph = activeGlyph; tilePad.dirty = true; tilePad.requestRender(); }
      updateProgressUI();
      updateToolbarState();
    };
    const goTo = (delta) => {
      const chars = state.focus.cat.chars;
      const idx = chars.indexOf(state.focus.char);
      const next = chars[(idx + delta + chars.length) % chars.length];
      const nextGlyph = state.glyphs[next] || (state.glyphs[next] = store.emptyGlyph(state.project.id, next));
      state.focus.char = next;
      state.focus.pad.setGlyph(nextGlyph, next);
      state.focus.pad.captureResetPoint();
      overlay.querySelector('#focus-char').textContent = next === ' ' ? 'Space' : next;
      setActiveChar(next);
      updateFocusState();
    };
    overlay.querySelector('#focus-close').addEventListener('click', close);
    overlay.querySelector('#focus-prev').addEventListener('click', () => goTo(-1));
    overlay.querySelector('#focus-next').addEventListener('click', () => goTo(1));
    overlay.querySelector('#focus-brush').addEventListener('input', (e) => {
      state.brushSize = +e.target.value;
      store.setPref('brushSize', state.brushSize);
      pad.setBrushSize(state.brushSize);
      state.pads.forEach((p) => p.setBrushSize(state.brushSize));
      const main = document.getElementById('brush-size');
      if (main) main.value = state.brushSize;
      updateBrushDot();
    });
    overlay.querySelectorAll('[data-focus-tool]').forEach((btn) => btn.addEventListener('click', () => {
      setTool(btn.dataset.focusTool);
      overlay.querySelectorAll('[data-focus-tool]').forEach((b) => b.classList.toggle('active', b === btn));
    }));
    overlay.querySelector('#focus-undo').addEventListener('click', () => { pad.undo(); updateFocusState(); });
    overlay.querySelector('#focus-redo').addEventListener('click', () => { pad.redo(); updateFocusState(); });
    overlay.querySelector('#focus-clear').addEventListener('click', () => { pad.clear(); updateFocusState(); });
    overlay.querySelector('#focus-reset').addEventListener('click', () => { pad.reset(); updateFocusState(); });
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); close(); }
      if (e.key === 'ArrowLeft' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); goTo(-1); }
      if (e.key === 'ArrowRight' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); goTo(1); }
    };
    document.addEventListener('keydown', onKey, true);
    updateFocusState();
  }

  /* ---------------- import ---------------- */

  function renderImport(project) {
    appEl.innerHTML = projectShell(project, 'import',
      '<main class="workspace import-workspace"><div class="workspace-intro"><p class="eyebrow">Photo import</p><h2>Bring a handwritten worksheet</h2><p>Upload a photo or scan, crop each character, and inspect the vector result before saving it to your font.</p></div><div id="import-root"></div></main>');
    bindProjectRename(project);
    state.importWorkspace = new NS.ImportWorkspace(document.getElementById('import-root'), {
      project,
      glyphs: state.glyphs,
      onGlyphSaved: (glyph) => {
        state.glyphs[glyph.char] = glyph;
        state.dirty = false;
        setSaveStatus('Saved', 'saved');
        updateProgressUI();
      },
      onGlyphDeleted: (glyph) => {
        state.glyphs[glyph.char] = glyph;
        updateProgressUI();
      }
    });
  }

  /* ---------------- preview ---------------- */

  function renderPreview(project) {
    appEl.innerHTML = projectShell(project, 'preview',
      '<main class="workspace preview-workspace"><div class="workspace-intro"><p class="eyebrow">Type specimen</p><h2>See the handwriting in use</h2><p>Type anything and adjust the typography. The preview rebuilds itself whenever you change a character.</p></div><div id="preview-root"></div></main>');
    bindProjectRename(project);
    state.previewWorkspace = new NS.PreviewWorkspace(document.getElementById('preview-root'), {
      project, glyphs: state.glyphs
    });
  }

  /* ---------------- export ---------------- */

  function renderExport(project) {
    const exportState = state.exportState = {
      family: project.name,
      glyphScale: (project.settings && project.settings.glyphScale) || 1,
      baselineShift: (project.settings && project.settings.baselineShift) || 0,
      fontSize: 62,
      text: (project.settings && project.settings.sampleText) || 'A note from the heart.',
      buffer: null,
      report: null
    };
    const content =
      '<main class="workspace export-workspace">' +
        '<div class="workspace-intro"><p class="eyebrow">Finished typeface</p><h2>Export your font</h2><p>Download a genuine TrueType font and install it in your favourite apps.</p></div>' +
        '<div class="export-layout">' +
          '<div class="export-main">' +
            '<section class="panel export-preview-panel">' +
              '<div class="export-preview-toolbar">' +
                '<label class="field grow"><span>Preview text</span><input type="text" id="export-text" value="' + escapeHtml(exportState.text) + '"></label>' +
                '<label class="field size-field"><span>Size</span><input type="range" id="export-size" min="24" max="120" value="62"></label>' +
              '</div>' +
              '<div class="preview-frame export-preview-frame">' +
                '<textarea class="export-preview-surface" id="export-preview-surface" rows="4" spellcheck="false" aria-label="Export preview text">' + escapeHtml(exportState.text) + '</textarea>' +
                '<div class="preview-skeleton" id="export-preview-skeleton" aria-hidden="true">' +
                  '<span class="skeleton skeleton-line"></span><span class="skeleton skeleton-line"></span><span class="skeleton skeleton-line"></span>' +
                '</div>' +
              '</div>' +
              '<p class="hint" id="export-preview-note">Building preview…</p>' +
            '</section>' +
            '<section class="panel coverage-panel">' +
              '<div class="coverage-header"><div><p class="eyebrow">Coverage</p><h3>Character report</h3></div>' +
                '<p class="coverage-summary" id="coverage-summary">Checking…</p></div>' +
              '<div id="coverage-body"><div class="coverage-skeleton" aria-hidden="true">' +
                Array.from({ length: 4 }, () => '<div class="coverage-skeleton-row"><span class="skeleton skeleton-line medium"></span><span class="skeleton skeleton-line short"></span></div>').join('') +
              '</div></div>' +
            '</section>' +
          '</div>' +
          '<aside class="export-sidebar">' +
            '<section class="panel export-settings">' +
              '<h3>Font details</h3>' +
              '<label class="field"><span>Family name</span><input type="text" id="export-family" maxlength="60" value="' + escapeHtml(exportState.family) + '"></label>' +
              '<label class="field"><span>Creator</span><input type="text" id="export-creator" maxlength="60" value="' + escapeHtml(project.creator || '') + '"></label>' +
              '<label class="field"><span>Description</span><textarea id="export-description" rows="3" maxlength="240">' + escapeHtml(project.description || '') + '</textarea></label>' +
              '<label class="field"><span>Character scale <output id="export-scale-out">' + Math.round(exportState.glyphScale * 100) + '%</output></span>' +
                '<input type="range" id="export-scale" min="0.7" max="1.3" step="0.01" value="' + exportState.glyphScale + '"></label>' +
              '<label class="field"><span>Baseline shift <output id="export-baseline-out">' + exportState.baselineShift + '</output></span>' +
                '<input type="range" id="export-baseline" min="-120" max="120" step="5" value="' + exportState.baselineShift + '"></label>' +
              '<p class="hint">Metrics: 1000 units per em · ascender 800 · descender −200.</p>' +
            '</section>' +
            '<section class="panel export-download">' +
              '<div class="validation" id="export-validation"><span class="spinner small"></span> Building and validating font…</div>' +
              '<button class="btn btn-primary btn-lg btn-block" id="download-ttf" disabled>' + ICONS.download + ' Download TTF</button>' +
              '<button class="btn btn-ghost btn-block" id="export-backup">Download project backup</button>' +
              '<p class="hint">TrueType (.ttf) installs on macOS, Windows and Linux and works in Word, Photoshop and design tools. A CFF/.otf variant is not generated by this engine.</p>' +
            '</section>' +
          '</aside>' +
        '</div>' +
      '</main>';
    appEl.innerHTML = projectShell(project, 'export', content);
    bindProjectRename(project);
    bindExport(project);
    regenerateExport();
  }

  function bindExport(project) {
    const st = state.exportState;
    const surface = document.getElementById('export-preview-surface');
    document.getElementById('export-text').addEventListener('input', (e) => {
      st.text = e.target.value;
      surface.value = e.target.value;
      project.settings.sampleText = e.target.value;
      store.updateProject(project);
    });
    surface.addEventListener('input', () => {
      st.text = surface.value;
      document.getElementById('export-text').value = st.text;
    });
    document.getElementById('export-size').addEventListener('input', (e) => {
      st.fontSize = +e.target.value;
      surface.style.fontSize = st.fontSize + 'px';
    });
    surface.style.fontSize = st.fontSize + 'px';
    document.getElementById('export-family').addEventListener('input', debounce((e) => {
      st.family = e.target.value.trim() || project.name;
      regenerateExport();
    }, 400));
    document.getElementById('export-creator').addEventListener('input', debounce((e) => {
      project.creator = e.target.value.trim();
      store.updateProject(project);
      regenerateExport();
    }, 400));
    document.getElementById('export-description').addEventListener('input', debounce((e) => {
      project.description = e.target.value.trim();
      store.updateProject(project);
      regenerateExport();
    }, 500));
    document.getElementById('export-scale').addEventListener('input', (e) => {
      st.glyphScale = +e.target.value;
      document.getElementById('export-scale-out').textContent = Math.round(st.glyphScale * 100) + '%';
      project.settings.glyphScale = st.glyphScale;
      store.updateProject(project);
      regenerateExportDebounced();
    });
    document.getElementById('export-baseline').addEventListener('input', (e) => {
      st.baselineShift = +e.target.value;
      document.getElementById('export-baseline-out').textContent = st.baselineShift;
      project.settings.baselineShift = st.baselineShift;
      store.updateProject(project);
      regenerateExportDebounced();
    });
    document.getElementById('download-ttf').addEventListener('click', () => {
      if (!st.buffer) return;
      const blob = new Blob([st.buffer], { type: 'font/ttf' });
      downloadBlob(blob, fontEngine.safeFileName(st.family) + '.ttf');
      showToast('Your font has downloaded. Install it and start typing.', 'success');
    });
    document.getElementById('export-backup').addEventListener('click', () => backupProject(project.id));
  }

  const regenerateExportDebounced = debounce(() => regenerateExport(), 350);

  async function regenerateExport() {
    const st = state.exportState;
    if (!st || !document.getElementById('export-validation')) return;
    const validationEl = document.getElementById('export-validation');
    const downloadBtn = document.getElementById('download-ttf');
    const previewSkeleton = document.getElementById('export-preview-skeleton');
    if (previewSkeleton) previewSkeleton.hidden = false;
    renderCoverageSkeleton();
    validationEl.className = 'validation';
    validationEl.innerHTML = '<span class="spinner small"></span> Building and validating font…';
    downloadBtn.disabled = true;
    try {
      const projectCopy = Object.assign({}, state.project, {
        name: st.family,
        settings: Object.assign({}, state.project.settings, { glyphScale: st.glyphScale, baselineShift: st.baselineShift })
      });
      const { buffer, report } = fontEngine.generateBinary(projectCopy, state.glyphs);
      const validation = fontEngine.validateBinary(buffer);
      st.buffer = buffer;
      st.report = report;
      const sizeKB = (buffer.byteLength / 1024).toFixed(1);
      validationEl.className = 'validation valid';
      validationEl.innerHTML = ICONS.check + ' <span><strong>Valid TrueType font</strong><br>' +
        validation.numGlyphs + ' glyphs · ' + sizeKB + ' KB · ' + validation.unitsPerEm + ' units per em</span>';
      downloadBtn.disabled = false;
      renderCoverage(report);
      await updateExportPreviewFont(buffer);
      if (previewSkeleton) previewSkeleton.hidden = true;
    } catch (err) {
      st.buffer = null;
      validationEl.className = 'validation invalid';
      validationEl.textContent = err.message || 'The font could not be generated yet.';
      downloadBtn.disabled = true;
      renderCoverage(null);
      if (previewSkeleton) previewSkeleton.hidden = true;
      const note = document.getElementById('export-preview-note');
      if (note) note.textContent = 'Add characters in the worksheet to see a preview.';
    }
  }

  function renderCoverageSkeleton() {
    const body = document.getElementById('coverage-body');
    const summary = document.getElementById('coverage-summary');
    if (summary) summary.textContent = 'Building character report…';
    if (!body) return;
    body.innerHTML = '<div class="coverage-skeleton" aria-hidden="true">' +
      Array.from({ length: 4 }, () => '<div class="coverage-skeleton-row"><span class="skeleton skeleton-line medium"></span><span class="skeleton skeleton-line short"></span></div>').join('') +
    '</div>';
  }

  function renderCoverage(report) {
    const body = document.getElementById('coverage-body');
    const summary = document.getElementById('coverage-summary');
    if (!body || !summary) return;
    let included = 0, total = ALL_CHARS.length, byCategory;
    if (report && report.byCategory) {
      byCategory = report.byCategory;
      included = report.included.length;
    } else {
      byCategory = CATEGORIES.map((cat) => ({
        id: cat.id, name: cat.name, total: cat.chars.length,
        completed: cat.chars.filter((c) => fontEngine.glyphHasInk(state.glyphs[c])).length,
        missing: cat.chars.filter((c) => !fontEngine.glyphHasInk(state.glyphs[c]))
      }));
      included = byCategory.reduce((a, c) => a + c.completed, 0);
    }
    summary.textContent = included + ' of ' + total + ' characters ready';
    body.innerHTML = byCategory.map((cat) =>
      '<div class="coverage-row">' +
        '<div class="coverage-row-head"><span>' + escapeHtml(cat.name) + '</span><span>' + cat.completed + '/' + cat.total + '</span></div>' +
        '<span class="progress-line"><span style="width:' + Math.round(cat.completed / cat.total * 100) + '%"></span></span>' +
        (cat.missing.length
          ? '<div class="missing-list"><span>Missing:</span>' + cat.missing.map((ch) =>
              '<button class="missing-chip" data-missing-char="' + escapeHtml(ch) + '" title="Draw ' + escapeHtml(ch) + '">' + escapeHtml(ch) + '</button>').join('') + '</div>'
          : '<p class="coverage-complete">' + ICONS.check + ' Complete</p>') +
      '</div>').join('');
    body.querySelectorAll('[data-missing-char]').forEach((btn) => btn.addEventListener('click', () => {
      const ch = btn.dataset.missingChar;
      state.category = CHAR_CATEGORY[ch] || 'uppercase';
      state.activeChar = ch;
      store.setPref('category', state.category);
      navigate('#/p/' + state.project.id + '/worksheet');
    }));
  }

  async function updateExportPreviewFont(buffer) {
    const st = state.exportState;
    if (!st) return;
    const family = 'CalligrapherExport_' + String(state.project.id).replace(/[^A-Za-z0-9]/g, '');
    try {
      if (typeof FontFace === 'undefined') throw new Error('Font preview is not supported in this browser.');
      const face = new FontFace(family, buffer);
      await face.load();
      if (state.exportFace) { try { document.fonts.delete(state.exportFace); } catch (e) { /* ignore */ } }
      state.exportFace = face;
      document.fonts.add(face);
      const surface = document.getElementById('export-preview-surface');
      const note = document.getElementById('export-preview-note');
      if (surface) surface.style.fontFamily = '"' + family + '", "Lexend", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      if (note) note.textContent = 'This preview uses the exact font file you will download.';
    } catch (err) {
      const note = document.getElementById('export-preview-note');
      if (note) note.textContent = 'Preview unavailable: ' + err.message;
    }
  }

  /* ---------------- routing ---------------- */

  function navigate(hash) {
    if (location.hash === hash) route();
    else location.hash = hash;
  }

  function cleanupView() {
    state.pads.forEach((p) => p.destroy());
    state.pads.clear();
    state.activePad = null;
    if (state.importWorkspace) { state.importWorkspace.destroy(); state.importWorkspace = null; }
    if (state.previewWorkspace) { state.previewWorkspace.destroy(); state.previewWorkspace = null; }
    if (state.focus) {
      try { state.focus.pad.destroy(); } catch (e) { /* ignore */ }
      if (state.focus.overlay) state.focus.overlay.remove();
      state.focus = null;
    }
    if (state.exportFace) {
      try { document.fonts.delete(state.exportFace); } catch (e) { /* ignore */ }
      state.exportFace = null;
    }
    state.exportState = null;
    flushSaves();
  }

  async function route() {
    const token = ++state.routeToken;
    cleanupView();
    const hash = location.hash || '#/';
    const projectMatch = hash.match(/^#\/p\/([^/]+)(?:\/(worksheet|import|preview|export))?/);
    global.scrollTo(0, 0);
    if (hash === '#/' || hash === '#') { renderHome(); return; }
    if (hash === '#/projects') { await renderProjects(); return; }
    if (hash === '#/new') { renderNewProject(); return; }
    if (projectMatch) {
      const id = decodeURIComponent(projectMatch[1]);
      const tab = projectMatch[2] || 'worksheet';
      appEl.innerHTML = projectRouteSkeleton(tab);
      let project;
      try {
        project = await store.getProject(id);
      } catch (err) {
        showToast(err.message, 'error');
        navigate('#/projects');
        return;
      }
      if (token !== state.routeToken) return;
      if (!project) {
        showToast('That project could not be found.', 'error');
        navigate('#/projects');
        return;
      }
      state.project = project;
      state.glyphs = await store.getGlyphs(id);
      if (token !== state.routeToken) return;
      store.setPref('lastProjectId', id);
      if (tab === 'worksheet') renderWorksheet(project);
      else if (tab === 'import') renderImport(project);
      else if (tab === 'preview') renderPreview(project);
      else if (tab === 'export') renderExport(project);
      return;
    }
    renderHome();
  }

  /* ---------------- global events ---------------- */

  document.addEventListener('keydown', (e) => {
    const tag = (e.target && e.target.tagName) || '';
    const typing = tag === 'INPUT' || tag === 'TEXTAREA' || (e.target && e.target.isContentEditable);
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key.toLowerCase() === 'z' && !typing) {
      e.preventDefault();
      if (e.shiftKey) doRedo(); else doUndo();
      return;
    }
    if (mod && e.key.toLowerCase() === 'y' && !typing) { e.preventDefault(); doRedo(); return; }
    if (typing) return;
    if (e.key.toLowerCase() === 'b') {
      setTool('brush');
      if (state.focus) {
        state.focus.overlay.querySelectorAll('[data-focus-tool]').forEach((b) => b.classList.toggle('active', b.dataset.focusTool === 'brush'));
      }
    }
    if (e.key.toLowerCase() === 'e') {
      setTool('eraser');
      if (state.focus) {
        state.focus.overlay.querySelectorAll('[data-focus-tool]').forEach((b) => b.classList.toggle('active', b.dataset.focusTool === 'eraser'));
      }
    }
    if (e.key === '[' || e.key === ']') {
      const delta = e.key === '[' ? -8 : 8;
      state.brushSize = Math.max(20, Math.min(180, state.brushSize + delta));
      const slider = document.getElementById('brush-size');
      if (slider) slider.value = state.brushSize;
      const focusSlider = document.getElementById('focus-brush');
      if (focusSlider) focusSlider.value = state.brushSize;
      state.pads.forEach((p) => p.setBrushSize(state.brushSize));
      if (state.focus && state.focus.pad) state.focus.pad.setBrushSize(state.brushSize);
      store.setPref('brushSize', state.brushSize);
      updateBrushDot();
    }
  });

  global.addEventListener('beforeunload', (e) => {
    if (state.dirty || state.pendingSaves.size) {
      e.preventDefault();
      e.returnValue = '';
      return '';
    }
    return undefined;
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushSaves();
  });
  global.addEventListener('pagehide', () => { flushSaves(); });
  global.addEventListener('unhandledrejection', (e) => {
    if (e && e.reason) {
      console.error(e.reason);
      showToast(e.reason.message || 'Something went wrong.', 'error');
    }
  });
  global.addEventListener('hashchange', route);

  route();
  if (appEl) appEl.setAttribute('data-booted', 'true');
})(typeof window !== 'undefined' ? window : globalThis);

if (typeof module !== 'undefined' && module.exports) {
  module.exports = (typeof window !== 'undefined' ? window : globalThis).Calligrapher;
}