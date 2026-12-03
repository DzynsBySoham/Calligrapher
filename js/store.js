/* Calligrapher — IndexedDB persistence for projects, glyphs and image assets.
   localStorage is used only for lightweight UI preferences. */
(function (global) {
  'use strict';
  const NS = (global.Calligrapher = global.Calligrapher || {});
  const { uid, blobToDataURL, dataURLToBlob } = NS;

  const DB_NAME = 'calligrapher';
  const DB_VERSION = 1;
  const PREF_KEY = 'calligrapher.prefs.v1';

  let dbPromise = null;

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (!global.indexedDB) {
        reject(new Error('This browser does not support IndexedDB. Your work cannot be saved.'));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('projects')) {
          const s = db.createObjectStore('projects', { keyPath: 'id' });
          s.createIndex('updatedAt', 'updatedAt');
        }
        if (!db.objectStoreNames.contains('glyphs')) {
          const s = db.createObjectStore('glyphs', { keyPath: ['projectId', 'char'] });
          s.createIndex('projectId', 'projectId');
        }
        if (!db.objectStoreNames.contains('assets')) {
          const s = db.createObjectStore('assets', { keyPath: 'id' });
          s.createIndex('projectId', 'projectId');
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => db.close();
        resolve(db);
      };
      req.onerror = () => reject(req.error || new Error('Could not open the local database.'));
      req.onblocked = () => reject(new Error('The local database is blocked by another tab.'));
    });
    return dbPromise;
  }

  function tx(storeNames, mode, fn) {
    return openDB().then((db) => new Promise((resolve, reject) => {
      const transaction = db.transaction(storeNames, mode);
      let result;
      let settled = false;
      Promise.resolve(fn(transaction, (v) => { result = v; })).then((v) => {
        if (v !== undefined) result = v;
      }).catch((err) => {
        if (!settled) { settled = true; reject(err); }
        try { transaction.abort(); } catch (e) { /* ignore */ }
      });
      transaction.oncomplete = () => { if (!settled) { settled = true; resolve(result); } };
      transaction.onerror = () => { if (!settled) { settled = true; reject(transaction.error || new Error('Storage error')); } };
      transaction.onabort = () => { if (!settled) { settled = true; reject(transaction.error || new Error('Storage transaction aborted')); } };
    }));
  }

  function reqToPromise(req) {
    return new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  function now() { return Date.now(); }

  function defaultProject(name, creator, description) {
    const t = now();
    return {
      id: uid('proj'),
      name: (name || 'Untitled font').trim() || 'Untitled font',
      creator: (creator || '').trim(),
      description: (description || '').trim(),
      createdAt: t,
      updatedAt: t,
      settings: {
        brushSize: 70,
        glyphScale: 1,
        baselineShift: 0,
        spaceAdvance: 320,
        sampleText: 'The quick brown fox jumps over the lazy dog.'
      }
    };
  }

  function createProject(data) {
    const project = defaultProject(data && data.name, data && data.creator, data && data.description);
    return tx(['projects'], 'readwrite', (t) => {
      t.objectStore('projects').put(project);
    }).then(() => project);
  }

  function getProject(id) {
    return tx(['projects'], 'readonly', (t) => reqToPromise(t.objectStore('projects').get(id)));
  }

  function listProjects() {
    return tx(['projects'], 'readonly', (t) => reqToPromise(t.objectStore('projects').getAll()))
      .then((list) => (list || []).sort((a, b) => b.updatedAt - a.updatedAt));
  }

  function updateProject(project) {
    project.updatedAt = now();
    return tx(['projects'], 'readwrite', (t) => {
      t.objectStore('projects').put(project);
    }).then(() => project);
  }

  function touchProject(id) {
    return getProject(id).then((p) => {
      if (!p) return null;
      p.updatedAt = now();
      return tx(['projects'], 'readwrite', (t) => { t.objectStore('projects').put(p); }).then(() => p);
    });
  }

  function deleteProject(id) {
    return tx(['projects', 'glyphs', 'assets'], 'readwrite', (t) => {
      t.objectStore('projects').delete(id);
      const gi = t.objectStore('glyphs').index('projectId');
      const ai = t.objectStore('assets').index('projectId');
      gi.openKeyCursor(IDBKeyRange.only(id)).onsuccess = (e) => {
        const cur = e.target.result;
        if (cur) { t.objectStore('glyphs').delete(cur.primaryKey); cur.continue(); }
      };
      ai.openKeyCursor(IDBKeyRange.only(id)).onsuccess = (e) => {
        const cur = e.target.result;
        if (cur) { t.objectStore('assets').delete(cur.primaryKey); cur.continue(); }
      };
    });
  }

  function emptyGlyph(projectId, char) {
    return {
      projectId, char,
      strokes: [],
      imported: null,
      scale: 1,
      baseline: 0,
      offsetX: 0,
      advance: null,
      updatedAt: now()
    };
  }

  function getGlyphs(projectId) {
    return tx(['glyphs'], 'readonly', (t) =>
      reqToPromise(t.objectStore('glyphs').index('projectId').getAll(IDBKeyRange.only(projectId))))
      .then((rows) => {
        const map = {};
        (rows || []).forEach((g) => { map[g.char] = g; });
        return map;
      });
  }

  function getGlyph(projectId, char) {
    return tx(['glyphs'], 'readonly', (t) =>
      reqToPromise(t.objectStore('glyphs').get([projectId, char]))).then((g) => g || null);
  }

  function putGlyph(glyph) {
    glyph.updatedAt = now();
    return tx(['glyphs'], 'readwrite', (t) => { t.objectStore('glyphs').put(glyph); })
      .then(() => touchProject(glyph.projectId))
      .then(() => glyph);
  }

  function deleteGlyph(projectId, char) {
    return tx(['glyphs'], 'readwrite', (t) => {
      t.objectStore('glyphs').delete([projectId, char]);
    }).then(() => touchProject(projectId));
  }

  function putAsset(asset) {
    if (!asset.id) asset.id = uid('asset');
    asset.createdAt = asset.createdAt || now();
    return tx(['assets'], 'readwrite', (t) => { t.objectStore('assets').put(asset); }).then(() => asset);
  }

  function getAsset(id) {
    return tx(['assets'], 'readonly', (t) => reqToPromise(t.objectStore('assets').get(id)));
  }

  function getAssets(projectId) {
    return tx(['assets'], 'readonly', (t) =>
      reqToPromise(t.objectStore('assets').index('projectId').getAll(IDBKeyRange.only(projectId))))
      .then((rows) => (rows || []).sort((a, b) => a.createdAt - b.createdAt));
  }

  function deleteAsset(id) {
    return tx(['assets'], 'readwrite', (t) => { t.objectStore('assets').delete(id); });
  }

  /* ---------- backups ---------- */

  async function exportProject(projectId) {
    const project = await getProject(projectId);
    if (!project) throw new Error('Project not found.');
    const glyphs = await getGlyphs(projectId);
    const assets = await getAssets(projectId);
    const assetPayload = [];
    for (const a of assets) {
      assetPayload.push({
        id: a.id, name: a.name, type: a.type, width: a.width, height: a.height,
        createdAt: a.createdAt, dataURL: await blobToDataURL(a.blob)
      });
    }
    return {
      format: 'calligrapher-project',
      version: 1,
      exportedAt: now(),
      project,
      glyphs: Object.values(glyphs),
      assets: assetPayload
    };
  }

  async function importProject(data) {
    if (!data || data.format !== 'calligrapher-project' || !data.project) {
      throw new Error('This file is not a valid Calligrapher project backup.');
    }
    const oldProject = data.project;
    const newProject = defaultProject(oldProject.name, oldProject.creator, oldProject.description);
    newProject.settings = Object.assign(newProject.settings, oldProject.settings || {});
    newProject.name = (oldProject.name || 'Imported font') + ' (imported)';
    await tx(['projects'], 'readwrite', (t) => { t.objectStore('projects').put(newProject); });

    const idMap = {};
    for (const a of data.assets || []) {
      const newId = uid('asset');
      idMap[a.id] = newId;
      await putAsset({
        id: newId, projectId: newProject.id, name: a.name || 'worksheet',
        type: a.type || 'image/png', width: a.width || 0, height: a.height || 0,
        createdAt: a.createdAt || now(), blob: dataURLToBlob(a.dataURL)
      });
    }
    for (const g of data.glyphs || []) {
      const copy = Object.assign({}, g, { projectId: newProject.id, updatedAt: now() });
      if (copy.imported && copy.imported.source && idMap[copy.imported.source.assetId]) {
        copy.imported = JSON.parse(JSON.stringify(copy.imported));
        copy.imported.source.assetId = idMap[copy.imported.source.assetId];
      }
      await tx(['glyphs'], 'readwrite', (t) => { t.objectStore('glyphs').put(copy); });
    }
    return newProject;
  }

  /* ---------- preferences (localStorage only) ---------- */

  function getPrefs() {
    try { return JSON.parse(localStorage.getItem(PREF_KEY) || '{}'); } catch (e) { return {}; }
  }
  function setPref(key, value) {
    try {
      const p = getPrefs();
      p[key] = value;
      localStorage.setItem(PREF_KEY, JSON.stringify(p));
    } catch (e) { /* storage may be unavailable */ }
  }

  function storageEstimate() {
    if (navigator.storage && navigator.storage.estimate) {
      return navigator.storage.estimate().then((e) => ({ usage: e.usage || 0, quota: e.quota || 0 }));
    }
    return Promise.resolve(null);
  }

  Object.assign(NS, {
    store: {
      openDB, createProject, getProject, listProjects, updateProject, touchProject,
      deleteProject, emptyGlyph, getGlyphs, getGlyph, putGlyph, deleteGlyph,
      putAsset, getAsset, getAssets, deleteAsset,
      exportProject, importProject, getPrefs, setPref, storageEstimate
    }
  });
})(typeof window !== 'undefined' ? window : globalThis);

if (typeof module !== 'undefined' && module.exports) {
  module.exports = (typeof window !== 'undefined' ? window : globalThis).Calligrapher;
}