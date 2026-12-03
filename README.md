# Calligrapher

**Some things are worth keeping forever.**

Calligrapher turns handwriting — a child's first letters, a parent's recipe cards, a loved one's notes — into a real, installable TrueType font. Draw each character on a guided worksheet (or import a photo of a handwritten sheet), watch the letters become vector outlines, type with the result in a live specimen, and download a `.ttf` you can install in Word, Photoshop and other applications.

It is a completely static, client-side application. There is no backend, no account and no upload: drawings, projects and imported images stay in the browser's IndexedDB.

---

## Highlights

- **Worksheet collection** — uppercase, lowercase, numbers, punctuation and symbols, each with its own drawing surface and a faint reference letter.
- **Natural drawing** — Pointer Events for mouse, touch and Apple Pencil/stylus, pressure-sensitive nibs, adjustable brush thickness, a vector stroke eraser, undo/redo, clear, reset, per-character autosave and category progress.
- **Focus mode** — a large, comfortable writing surface with previous/next character navigation for iPad and touchscreen use.
- **Photo import** — upload JPG/PNG/WebP, draw or adjust a crop per character, tune threshold, scale, baseline and horizontal offset, preview the vector result, and save it. Optional auto-detection proposes bounding boxes, but every crop is reviewed manually.
- **Real vector outlines** — strokes are converted into closed polygons and cleaned with boolean union; imported images are thresholded, traced with marching squares, and simplified. No raster images are embedded in the font.
- **Real font generation** — [opentype.js](https://github.com/opentypejs/opentype.js) builds the `.ttf` with glyph names, Unicode mapping, advance widths, side bearings, baseline metrics, ascender/descender and family metadata. The generated binary is parsed back and validated before download is enabled.
- **Live preview** — the exact generated font is loaded through the FontFace API. Edit text, size, letter spacing, line height, alignment and light/dark background. A full specimen shows every character and highlights missing ones.
- **Export** — coverage report by category, clickable missing-character links back to the worksheet, metadata controls, character scale/baseline adjustment, a validated download button and project backups.
- **Project management** — multiple projects, rename, reopen, delete, automatic persistence, JSON backup export and backup import.
- **Interactive introduction** — a working stroke → outline → type demonstration explains the product on the home page, followed by an editable sample-hand type tester.

## Design direction

The interface is a **blue-ink glyph workbench**. Cobalt ink, drafting-paper neutrals, baselines, x-height guides and graph-paper geometry come from the act of constructing letters. Bricolage Grotesque drives display type and controls, Lexend handles reading text, and Caveat appears only as a sample hand. A persistent ink rail anchors the desktop layout; on small screens it becomes a compact top bar. The home page is built around the product itself: an interactive stroke-to-outline demonstration and a real type tester replace a conventional marketing hero and feature-card grid.

The visual decisions, token roles and anti-pattern review are recorded in [`DESIGN.md`](DESIGN.md).

Motion explains construction: the demonstration draws a stroke, resolves it into an outline and sets it as type. Interface transitions stay short and positional, with reduced-motion support. Boot, project-library, project-route, preview and export states retain shaped skeleton placeholders so the app communicates structure while local data or font generation is in progress. These placeholders are decorative to assistive technology; the underlying status is exposed through live regions and `aria-busy`.

## Technology

- Vanilla HTML, CSS and JavaScript (no framework, no build step, no server code).
- [opentype.js 1.3.4](https://github.com/opentypejs/opentype.js) (vendored in `vendor/`) for TrueType construction and validation.
- [polygon-clipping 0.15.7](https://github.com/mfogel/polygon-clipping) (vendored in `vendor/`) for robust boolean union of stroke outlines.
- [Bricolage Grotesque](https://fonts.google.com/specimen/Bricolage+Grotesque), [Lexend](https://fonts.google.com/specimen/Lexend) and [Caveat](https://fonts.google.com/specimen/Caveat), vendored as WOFF2 files in `fonts/`.

The libraries and fonts are vendored so the deployed site has no runtime CDN dependency. Font licenses are included beside the WOFF2 files.

## Running locally

Because the app uses IndexedDB and loads plain scripts, serve the folder with any static file server (opening `index.html` via `file://` is not recommended):

```bash
# any one of these
npx serve .
python3 -m http.server 8080
php -S localhost:8080
```

Then open the printed URL. There is nothing to install or compile.

## Deploying to Vercel

The repository is a static site. Import it into Vercel and use:

- **Framework preset:** Other
- **Build command:** *(leave empty)*
- **Output directory:** *(leave empty / repository root)*

`vercel.json` adds sensible security headers and long-lived caching for the vendored libraries. No environment variables are required.

## Using Calligrapher

1. **Create a project.** Give the font a name and, optionally, the writer's name and a note.
2. **Collect characters.** Draw directly in the worksheet boxes, or open **Focus mode** for a larger surface. Use **B** / **E** for brush/eraser, **[** / **]** for nib size, **Ctrl/⌘ Z** and **Ctrl/⌘ Shift Z** for undo/redo. Work saves automatically to IndexedDB.
3. **Import (optional).** Upload a worksheet photo, draw a crop around a character, pick the character it represents, adjust threshold/scale/baseline, inspect the vector preview and save. Repeat for each letter. Auto-detect can propose crops, but it is intentionally only a helper.
4. **Preview.** Type your own text and adjust size, tracking, line height, alignment and background. The specimen shows the full character set; grey cells are not drawn yet.
5. **Export.** Review the coverage report, fill any missing characters, then download the TTF. Install it and use it in your applications. Download a project backup to move the editable project to another browser or device.

## Project structure

```
index.html              Static app shell
css/styles.css          Design system and responsive layout
js/utils.js             Shared helpers, geometry, dialogs, downloads
js/charset.js           Character categories, glyph names, font metrics
js/store.js             IndexedDB persistence and project backups
js/glyph.js             Stroke → outline, raster tracing, vector cleanup
js/font.js              opentype.js font construction and validation
js/drawing.js           Pointer Events drawing pads, undo/redo, eraser
js/importer.js          Image upload, crop workspace, auto-detect, import UI
js/preview.js           FontFace live preview and type specimen
js/app.js               Router, views, project management, export
vendor/                 Vendored opentype.js and polygon-clipping
fonts/                  Vendored Bricolage Grotesque, Lexend and Caveat fonts
vercel.json             Static deployment configuration
```

## How font generation works

- The drawing surface is a 1000-unit em square (ascender 800, baseline 0, descender −200). Pointer coordinates are stored directly in font units, so the original handwriting is preserved independently of screen size or device pixel ratio.
- Each captured stroke is a centreline with per-point pressure. The engine builds tapered segments and round joins, unions them with polygon-clipping, simplifies the resulting rings and maps them into the font's coordinate system.
- Imported crops are thresholded to a binary bitmap, despeckled, traced with marching squares into closed contours, simplified and mapped through the user's scale/baseline settings. The vector preview is the same geometry that goes into the font.
- Glyph advance widths are derived from the actual ink bounds plus side bearings; a minimum width keeps narrow letters usable. Glyphs are named and Unicode-mapped, and the font's `name` table is populated from the project.
- Before download, the generated binary is parsed again with opentype.js and checked for glyphs and non-empty outlines.

## Limitations and honest notes

- **TTF, not OTF.** The engine writes TrueType outlines (`.ttf`), which is the most broadly compatible installable format. A CFF-flavoured `.otf` is not produced.
- **Spacing is intentionally simple.** Advance widths come from ink bounds plus even side bearings. There is no kerning editor or automatic optical spacing yet, though you can adjust tracking in the preview and export scale/baseline globally.
- **Auto-detection is a helper.** Handwriting and worksheet layouts vary enormously. Detected boxes are proposals; always inspect each crop and each imported outline.
- **Browser storage is local.** Clearing site data removes projects. Use **Backup** to keep a portable copy.
- Very large or low-contrast photos may need threshold adjustment. If a crop contains no detectable ink, the app says so rather than pretending success.

## Testing

The font pipeline can be exercised in Node (the modules attach to a shared namespace and also export CommonJS):

```bash
node - <<'EOF'
const NS = require('./js/utils.js');
require('./js/charset.js');
require('./js/glyph.js');
require('./js/font.js');
globalThis.opentype = require('./vendor/opentype.min.js');
globalThis.polygonClipping = require('./vendor/polygon-clipping.umd.min.js');
const glyph = { strokes: [{ points: [[150,80,.5],[480,690,.6],[760,90,.5]], size: 80 }], scale: 1, baseline: 0 };
const { buffer, report } = NS.fontEngine.generateBinary({ name: 'Test', settings: {} }, { A: glyph });
console.log(report.included, NS.fontEngine.validateBinary(buffer));
require('fs').writeFileSync('/tmp/test.ttf', Buffer.from(buffer));
EOF
```

## License

The application code is provided for use and adaptation. Vendored libraries retain their own licenses (opentype.js — MIT, polygon-clipping — MIT).