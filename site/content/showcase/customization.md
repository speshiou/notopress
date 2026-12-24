---
title: "Themes, Custom CSS, Declarative Hooks & Custom Widgets"
description: "Customize every layer of a NotoPress site directly from your vault—live DaisyUI v5 themes, custom CSS, 8 declarative hook slots, and zero-redeploy SSR/ESM widgets."
date: "2026-12-24T09:30:00.000Z"
published: true
categories:
  - showcase
tags:
  - themes
  - widgets
  - hooks
  - daisyui
---

You do not need to fork a React framework or redeploy your Cloudflare Worker just to redesign your typography, add a callout box, inject analytics, or ship an interactive island. Every layer of presentation and interactivity can live cleanly inside your vault.

## 1. Interactive Live Theme Studio

NotoPress compiles **8 DaisyUI v5 themes** (`nord`, `night`, `corporate`, `business`, `light`, `dark`, `lofi`, `dim`) alongside two built-in templates (`publication` and `minimal`). Test every theme live right now and copy the matching `notopress.site.json` config:

```widget:theme-studio
mode: "full"
caption: "Live theme switcher powered by _widgets/theme-studio — updates the document theme instantly and stays in sync with the header toggle."
```

### Per-Vault Custom CSS (`theme.customCssPath`)

Want brand typography, bespoke hero rules, or refined code-block spacing on top of a DaisyUI theme? Drop a stylesheet in `public/theme.css` and point `theme.customCssPath` to `"theme.css"`. NotoPress serves it at `/media/theme.css` right after the base stylesheet—this page's subtle editorial borders, monospace code framing, and custom widget tokens are styled that way.

## 2. Custom Widgets (`_widgets/<name>/`)

Create a folder inside `_widgets/` in your vault and immediately unlock fenced ```` ```widget:<name> ```` blocks in any Markdown file—**without redeploying the Cloudflare Worker**:

| File Inside `_widgets/<name>/` | Purpose | Required? |
| :--- | :--- | :--- |
| `render.html` | Static SSR HTML rendered at build time with HTML-escaped `{{prop}}` interpolation. | Optional (required if no `client.js`) |
| `client.js` | Framework-free ESM island exporting `mount({ root, props, colorMode })`, hydrated lazily via `IntersectionObserver`. | Optional (omit for zero-JS SSR widgets!) |
| `style.css` | Content-hashed stylesheet loaded automatically when the widget appears on a page. | Optional |
| `widget.json` | Typed prop validation (`type`, `required`, `enum`, `strictProps`), placeholder copy, and `minHeightClass` to prevent CLS. | Optional |

### Zero-JS Static SSR Widget Example

When a component needs structured layout and strict prop validation—but zero JavaScript—simply omit `client.js`. The block below is a live static custom widget (`_widgets/feature-callout`):

```widget:feature-callout
eyebrow: "Zero Client JavaScript"
badge: "SSR Only"
title: "Validated at build time, streamed as pure HTML"
body: "If an author or AI agent passes an invalid prop or omits a required field declared in widget.json, NotoPress catches the error during --dry-run before a single byte touches R2."
```

### Interactive Island Runtime Lifecycle

When `client.js` is present, NotoPress automatically:

1. Hashes `client.js` and `style.css` into `_rendered/widgets/` and serves them from `/media/_widgets/<name>.<hash>.js|css` with immutable 1-year cache headers.
2. Includes `/assets/widgets/runtime.js` **only on pages that actually use an interactive widget** (pure prose pages ship zero widget runtime JS).
3. Hydrates each island lazily with `IntersectionObserver` (`rootMargin: 200px`) and calls its optional `updateTheme(mode)` callback whenever the reader toggles light or dark mode.

## 3. Declarative Hooks (`_hooks/`)

Need to inject a favicon, analytics tag, announcement strip, or sidebar CTA without editing template TSX? Declare hook rules in `notopress.site.json` targeting any of **8 built-in slots**:

- `head` — metadata, favicons, verification tags, or third-party scripts
- `body-start` & `body-end` — top banners, modals, or deferred scripts
- `article-before`, `article-after`, & `article-sidebar` — author notes, disclaimers, newsletters, or CTAs
- `collection-top` — category introductions or filter notes
- `footer` — custom links or legal notices

Each hook supports `.html` (inlined directly) or `.js` (hashed into `_rendered/hooks/` and loaded as `<script type="module" defer>`), ordered via `order`, and filtered declaratively via `match` and `exclude` (`routeType`, `paths`, `tags`, `categories`, `locales`, `noindex`).

> **Live on this page:** Look at the right sidebar on desktop—the **Quick Links** card is injected via `_hooks/sidebar-quickstart.html` with `match: { routeType: ["article"] }` and `exclude: { paths: ["/"] }`. And every collection hub like [[features/data-ownership|Features]] (`/features`) renders `_hooks/collection-tip.html` in `collection-top`.

Ready to write your own? Follow the step-by-step [[guides/custom-widgets-and-hooks|Custom Widgets & Hooks Guide]].
