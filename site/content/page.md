---
title: "NotoPress — Own Your Markdown. Publish Without Lock-In."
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

## Responsive WebP Thumbnails

Drop one high-resolution JPEG, PNG, or WebP into your vault and reference it in plain Markdown. NotoPress's built-in **Sharp** pipeline automatically compiles four responsive WebP variants (`320w`, `640w`, `960w`, `1280w`), injects `srcset` attributes, and serves each variant with 1-year immutable caching while your original stays untouched in Git.

```widget:thumbnail-strip
defaultView: "frame"
caption: "Four separate Sharp-compiled WebP assets generated from site/content/editorial-specimen.jpg — toggle 1:1 Detail Crop to inspect pixel sharpness side by side."
```

## Everything You Need, Nothing Locked In

Most static-site and documentation tools trap you inside one layout or a hosted CMS database. NotoPress separates **source ownership** from **presentation**, so the same stock runtime renders this editorial landing page, structured documentation hubs, and external publishing adapters.

```widget:bento-showcase
eyebrow: "Core Capabilities"
```

## Restyle Live Across Eight Themes

Switch across **8 compiled DaisyUI v5 themes** layered with vault-local `public/theme.css`. The default archival paper (`lofi`) and obsidian ink (`business`) themes are tuned purely from CSS inside `site/public/theme.css`—click any theme below to see the entire site restyle instantly with zero rebuild.

```widget:theme-studio
mode: "full"
caption: "Interactive ESM island (_widgets/theme-studio) — synced automatically with the header toggle."
```

## Four Cleanly Decoupled Layers

Content, portable site config, custom widgets, and delivery stay isolated so you can customize or swap any layer without touching the rest.

```widget:capability-tabs
defaultTab: "vault"
caption: "Every snippet below mirrors the live configuration running on notopress.com."
```

## Reusable Markdown Partials

Keep shared principles, disclaimers, or checklists inside private `noteIncludePaths` folders (like `_includes/`) and transclude them anywhere with `![[note-name]]`. Below is a live transclusion from `_includes/ownership-principles.md`, shared verbatim with [[features/data-ownership|Data Ownership]] without exposing a public route:

![[ownership-principles]]
