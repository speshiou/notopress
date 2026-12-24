---
title: "NotoPress — Own Your Markdown. Publish Like a Product."
description: "Local-first Markdown publishing with full data ownership—any editor, any S3-compatible storage, live themes, zero-redeploy widgets, automatic WebP thumbnails, and agent-safe deploys."
date: "2026-12-24T09:30:00.000Z"
published: true
categories:
  - overview
tags:
  - notopress
  - markdown
  - data-ownership
  - agentic-workflow
---

## Built for Complete Flexibility — Not One Rigid Template

Most static-site and docs tools box every page into one fixed look or lock your content inside a hosted CMS. NotoPress separates **source ownership** from **presentation**, so the exact same runtime serves this product landing page, structured documentation hubs, and external platform adapters.

```widget:bento-showcase
eyebrow: "Core Capabilities"
```

## Restyle This Live Site in One Click

Switch across **8 compiled DaisyUI v5 themes** layered with vault-local `public/theme.css`. Watch the hero, bento cards, and surfaces transform immediately—no runtime rebuild or redeploy required.

```widget:theme-studio
mode: "full"
caption: "Interactive ESM island (_widgets/theme-studio) — automatically syncs with the header theme toggle."
```

## Responsive Thumbnails and Brand Media

Drop a single high-resolution PNG, JPEG, or WebP into your vault and embed it with plain Markdown. NotoPress's built-in **Sharp** pipeline automatically compiles multi-width WebP thumbnails (`320w`, `640w`, `960w`, `1280w`), injects responsive `srcset` attributes, and serves them with immutable cache headers while your original stays untouched in Git.

![NotoPress brand emblem and local-first publishing pipeline](notopress-brand-showcase.png)
*Live pipeline proof: authored once as `site/content/notopress-brand-showcase.png` (1600×900) and compiled automatically into 4 responsive WebP thumbnails (`320w`, `640w`, `960w`, `1280w`). Inspect this image in DevTools to see the generated `srcset`.*

```widget:feature-callout
eyebrow: "What Sharp Just Compiled for the Image Above"
badge: "Zero-JS SSR Widget"
title: "One original in Git → 4 responsive WebP variants with 1-year immutable caching."
body: "Your source PNG never leaves Git or gets modified in place. At build time, NotoPress generates _thumbnails/notopress-brand-showcase-{320,640,960,1280}.webp, rewrites the rendered HTML to use srcset, and uploads only the compiled WebP distribution artifacts to your S3-compatible bucket."
```

## Inspect the Four Decoupled Layers

Every layer—content, portable config, custom widgets, and delivery—lives cleanly apart so you can customize or swap any piece without touching the rest.

```widget:capability-tabs
defaultTab: "vault"
caption: "Every snippet below reflects real patterns running on notopress.com right now."
```

## Reusable Markdown Partials (`_includes/`)

Need shared disclaimers, ownership principles, or CLI checklists across multiple pages? Keep them in private `noteIncludePaths` folders (like `_includes/`) and embed them anywhere with `![[note-name]]`. Below is a live transclusion from `_includes/ownership-principles.md`—shared verbatim with [[features/data-ownership|Data Ownership]] without creating a public route:

![[ownership-principles]]
