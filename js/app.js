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

  function brandMark() {
    return '<span class="brand-mark" aria-hidden="true">C</span><span class="brand-word">Calligrapher</span>';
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
          '<a class="back-link" href="#/projects" aria-label="Back to projects">← <span>Projects</span></a>' +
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
            (lastId ? '<p class="hero-continue"><a href="#/p/' + lastId + '/worksheet" id="continue-last">Continue your latest typeface →</a></p>' : '') +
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
    return '<div class="glyph-tile ' + (complete ? 'complete' : '') + '" data-char="' + escapeHtml(char) + '">' +
      '<div class="tile-canvas-wrap">' +
        '<canvas role="img" aria-label="Drawing area for ' + escapeHtml(char === ' ' ? 'space' : char) + '"></canvas>' +
        '<button class="tile-expand" data-expand="' + escapeHtml(char) + '" title="Focus mode" aria-label="Open ' + escapeHtml(char) + ' in focus mode">' + ICONS.expand + '</button>' +
      '</div>' +
      '<div class="tile-meta"><span class="tile-char">' + escapeHtml(char) + '</span>' +
        '<span class="tile-state">' + (complete ? 'Drawn' : 'Empty') + '</span></div>' +
    '</div>';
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
            '<p class="panel-tip">Write naturally inside any box. The faint letter is only a guide — your own shapes are the point.</p>' +
          '</aside>' +
          '<section class="worksheet-main">' +
            '<div class="toolbar" role="toolbar" aria-label="Drawing tools">' +
              '<div class="segmented tool-switch">' +
                '<button class="seg-btn ' + (state.tool === 'brush' ? 'active' : '') + '" data-tool="brush" title="Brush (B)">Brush</button>' +
                '<button class="seg-btn ' + (state.tool === 'eraser' ? 'active' : '') + '" data-tool="eraser" title="Eraser (E)">Eraser</button>' +
              '</div>' +
              '<label class="brush-control"><span>Nib</span>' +
                '<input type="range" id="brush-size" min="20" max="180" value="' + state.brushSize + '" aria-label="Brush thickness">' +
                '<span class="brush-dot" id="brush-dot"></span>' +
              '</label>' +
              '<span class="toolbar-divider"></span>' +
              '<button class="icon-btn" id="undo-btn" title="Undo (Ctrl/⌘ Z)" aria-label="Undo">' + ICONS.undo + '</button>' +
              '<button class="icon-btn" id="redo-btn" title="Redo (Ctrl/⌘ Shift Z)" aria-label="Redo">' + ICONS.redo + '</button>' +
              '<button class="btn btn-ghost btn-sm" id="clear-btn">Clear</button>' +
              '<button class="btn btn-ghost btn-sm" id="reset-btn" title="Restore this character to how it was when you opened it">Reset</button>' +
              '<span class="toolbar-spacer"></span>' +
              '<button class="btn btn-soft btn-sm" id="focus-btn">' + ICONS.expand + ' Focus mode</button>' +
            '</div>' +
            '<div class="worksheet-heading">' +
              '<div><p class="eyebrow">' + escapeHtml(cat.description) + '</p><h2 id="category-title">' + escapeHtml(cat.name) + '</h2></div>' +
              '<p class="worksheet-count" id="category-progress">' + done + '/' + total + ' completed</p>' +
            '</div>' +
            '<div class="glyph-grid" id="glyph-grid">' + cat.chars.map(tileMarkup).join('') + '</div>' +
            '<p class="worksheet-hint">Draw directly in a box, or open focus mode for a larger writing surface. Work saves automatically.</p>' +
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
    document.getElementById('undo-btn').addEventListener('click', () => doUndo());
    document.getElementById('redo-btn').addEventListener('click', () => doRedo());
    document.getElementById('clear-btn').addEventListener('click', () => {
      if (state.activePad) { state.activePad.clear(); updateToolbarState(); }
    });
    document.getElementById('reset-btn').addEventListener('click', () => {
      if (state.activePad) { state.activePad.reset(); updateToolbarState(); }
    });
    document.getElementById('focus-btn').addEventListener('click', () => {
      const char = state.activeChar || cat.chars[0];
      openFocus(char);
    });
    document.querySelectorAll('[data-expand]').forEach((btn) => btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openFocus(btn.dataset.expand);
    }));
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
      let pad;
      pad = new NS.DrawingPad(canvas, {
        glyph, char, compact: true, brushSize: state.brushSize,
        onActivate: () => { setActiveChar(char, pad); },
        onChange: () => { onGlyphChanged(char, glyph); },
        onStrokeEnd: () => updateToolbarState()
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

  function setActiveChar(char, pad) {
    state.activeChar = char;
    if (pad) state.activePad = pad;
    document.querySelectorAll('.glyph-tile').forEach((t) => t.classList.toggle('active', t.dataset.char === char));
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
    if (pad) { pad.undo(); updateToolbarState(); }
  }
  function doRedo() {
    const pad = (state.focus && state.focus.pad) || state.activePad;
    if (pad) { pad.redo(); updateToolbarState(); }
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
          '<div><p class="eyebrow">Focus mode</p><h2><span id="focus-char">' + escapeHtml(char) + '</span> <small id="focus-char-name">' + escapeHtml(cat.name) + '</small></h2></div>' +
          '<button class="btn btn-ghost btn-sm" id="focus-close">Done</button>' +
        '</div>' +
        '<div class="focus-body">' +
          '<button class="btn btn-ghost focus-nav" id="focus-prev" aria-label="Previous character">←</button>' +
          '<div class="focus-canvas-wrap"><canvas id="focus-canvas" aria-label="Large drawing area"></canvas></div>' +
          '<button class="btn btn-ghost focus-nav" id="focus-next" aria-label="Next character">→</button>' +
        '</div>' +
        '<div class="focus-toolbar">' +
          '<div class="segmented">' +
            '<button class="seg-btn ' + (state.tool === 'brush' ? 'active' : '') + '" data-focus-tool="brush">Brush</button>' +
            '<button class="seg-btn ' + (state.tool === 'eraser' ? 'active' : '') + '" data-focus-tool="eraser">Eraser</button>' +
          '</div>' +
          '<label class="brush-control"><span>Nib</span><input type="range" id="focus-brush" min="20" max="180" value="' + state.brushSize + '"></label>' +
          '<button class="icon-btn" id="focus-undo" aria-label="Undo">' + ICONS.undo + '</button>' +
          '<button class="icon-btn" id="focus-redo" aria-label="Redo">' + ICONS.redo + '</button>' +
          '<button class="btn btn-ghost btn-sm" id="focus-clear">Clear</button>' +
          '<button class="btn btn-ghost btn-sm" id="focus-reset">Reset</button>' +
        '</div>' +
        '<p class="focus-hint">Use your finger, stylus or mouse. Press Esc to finish.</p>' +
      '</div>';
    document.getElementById('modal-root').appendChild(overlay);
    requestAnimationFrame(() => overlay.classList.add('visible'));

    const canvas = overlay.querySelector('#focus-canvas');
    let pad;
    pad = new NS.DrawingPad(canvas, {
      glyph, char, compact: false, brushSize: state.brushSize,
      onChange: () => onGlyphChanged(char, glyph),
      onActivate: () => {},
      onStrokeEnd: () => updateFocusState()
    });
    pad.setTool(state.tool);
    pad.captureResetPoint();
    state.focus = { overlay, pad, char, cat };

    const close = () => {
      if (!state.focus) return;
      flushSaves();
      pad.destroy();
      overlay.classList.remove('visible');
      setTimeout(() => overlay.remove(), 220);
      state.focus = null;
      document.removeEventListener('keydown', onKey, true);
      const tilePad = state.pads.get(char);
      if (tilePad) { tilePad.glyph = glyph; tilePad.dirty = true; tilePad.requestRender(); }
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
      overlay.querySelector('#focus-char').textContent = next;
      setActiveChar(next, state.pads.get(next));
      updateFocusState();
    };
    const updateFocusState = () => {
      const p = state.focus && state.focus.pad;
      if (!p) return;
      overlay.querySelector('#focus-undo').disabled = !p.canUndo();
      overlay.querySelector('#focus-redo').disabled = !p.canRedo();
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
    if (typing || state.focus) return;
    if (e.key.toLowerCase() === 'b') setTool('brush');
    if (e.key.toLowerCase() === 'e') setTool('eraser');
    if (e.key === '[' || e.key === ']') {
      const delta = e.key === '[' ? -8 : 8;
      state.brushSize = Math.max(20, Math.min(180, state.brushSize + delta));
      const slider = document.getElementById('brush-size');
      if (slider) slider.value = state.brushSize;
      state.pads.forEach((p) => p.setBrushSize(state.brushSize));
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