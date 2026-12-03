# Calligrapher design contract

This file records the visual decisions behind the interface so later changes extend the same product language instead of drifting back to a generic template.

## Idea

Calligrapher is a **blue-ink glyph workbench**. The page is composed like a place where letters are drawn, measured and tested—not like a SaaS landing page. Baselines, x-height guides, graph paper, stroke paths and specimen sheets provide the structure. The interactive stroke → outline → type demonstration is the main visual because it explains the product directly.

## Tokens

| Role | Value | Use |
| --- | --- | --- |
| Cobalt ink | `#1d46d8` | Navigation rail, primary action, guides, active tools, drawing geometry |
| Deep ink | `#1233a8` | Hover and structural borders |
| Ink wash | `#dbe3ff` | Selected and informational surfaces |
| Drafting paper | `#f2f4ef` | Application background |
| Sheet | `#fbfcf9` | Writing and specimen surfaces |
| Graphite | `#17211b` | Primary text |
| Graphite muted | `#5b655e` | Secondary text |
| Rule | `#c6cdc4` | Neutral separators |

Type roles are deliberately distinct:

- **Bricolage Grotesque Variable** — display, navigation and controls.
- **Lexend** — body copy and form content.
- **Caveat Sample** — handwriting demonstrations only, never interface chrome.

Corners are mostly square or 2–3px. Shadows are reserved for overlays and raised drawing surfaces. There are no decorative gradient fills, glass panels, floating ornaments, bokeh, glow effects or generic icon-card grids.

## Composition

- A persistent cobalt navigation rail anchors desktop with a custom calligraphic swash **C** monogram; compact mobile headers and the footer use the paired calligraphic **Calligrapher** wordmark.
- The home page moves from a direct statement to the working glyph bench and then to an editable type trial.
- Project cards are specimen drawers: a large handwritten initial, character coverage and file actions.
- Worksheet glyph tiles are non-drawable previews so page scrolling and incidental touch never leave stray marks; selecting a character opens its dedicated full focus frame for drawing.
- Workspaces use the actual tools and glyph grids as their visual content.
- Blue always means action, selection, construction geometry or ink. It is not a decorative wash.

## Motion

Motion explains construction: a stroke draws itself, a filled outline replaces it, and a glyph appears in the type tester. Dialogs, focus mode, loading sweeps and state changes use short opacity/position transitions. All nonessential motion stops under `prefers-reduced-motion`.

## Anti-slop review

The design research behind this direction identifies distributional convergence as the cause of “AI slop”: models repeat high-frequency patterns from training data. Common tells include indigo/purple gradients, Inter-only typography, centered heroes with three rounded cards, glassmorphism, soft shadows on every surface, and interchangeable spacing. The second wave includes cream-and-terracotta palettes, broadsheet hairline grids, monospaced labels, and decorative editorial numbering.

Calligrapher avoids both sets by making product-specific decisions and reusing them: a structural ink color, a distinct type trio, an asymmetric workbench composition, real product interaction, and construction-derived geometry. A change should be rejected if it could be swapped unchanged into an unrelated SaaS page.

Research consulted:

- [The Purple Gradient Problem: Why AI UI All Looks Alike](https://dev.to/james_anderson_h/the-purple-gradient-problem-why-ai-ui-all-looks-alike-and-how-to-fix-it-3j65) — distributional convergence and the value of explicit design systems.
- [How to avoid AI slop on a website built with AI](https://shipthemes.com/blog/avoid-ai-slop-on-ai-built-websites) — common patterns, second-wave editorial clichés, tokens and reusable component rules.
