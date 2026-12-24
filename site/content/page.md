---
title: "Publish Your Markdown Vault Anywhere — Without Giving Up Ownership"
description: "NotoPress turns any local Markdown folder into a customizable, fast-loading publication with live themes, zero-redeploy widgets, declarative hooks, pluggable targets, and agent-safe publishing."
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

**This entire site is a live NotoPress vault**—its source lives right inside [`site/`](https://github.com/speshiou/notopress/tree/main/site) in the NotoPress repository. Every page, route rewrite, interactive island, sidebar card, RSS feed, and sitemap on `notopress.com` is compiled directly from plain Markdown files in Git, synced to S3-compatible object storage, and served by the built-in Hono JSX runtime.

```widget:feature-callout
eyebrow: "Zero Lock-In Architecture"
badge: "Zero-JS SSR Widget"
title: "Any editor. Any S3-compatible storage. Pluggable publishing targets."
body: "Write in VS Code, Neovim, Obsidian, or plain text. Sync to AWS S3, Cloudflare R2, MinIO, or any S3-compatible bucket—or publish straight to WordPress. This callout itself is rendered at build time from _widgets/feature-callout/render.html with zero client JavaScript."
```

## Explore How NotoPress Works

Switch through the four decoupled layers that power this site—from plain Markdown and portable configuration to custom widgets and pluggable delivery.

```widget:capability-tabs
defaultTab: "vault"
caption: "Every tab below shows real patterns active on notopress.com right now."
```

## Try Live Themes Instantly

NotoPress pairs Tailwind CSS v4 with **8 compiled DaisyUI v5 themes** plus per-vault `public/theme.css` overrides. Pick any theme below to restyle this live page without touching or redeploying the site runtime:

```widget:theme-studio
mode: "compact"
caption: "Interactive ESM island (_widgets/theme-studio) — automatically syncs with the header theme toggle."
```

## Built Around Four Core Guarantees

| Capability | What NotoPress Does | Deep Dive |
| :--- | :--- | :--- |
| **100% Data Ownership** | Git owns Markdown, originals, and `notopress.site.json`. Any S3-compatible bucket serves compiled artifacts. Zero CMS or vendor lock-in. | [[features/data-ownership\|Data Ownership]] |
| **Themes, Hooks & Widgets** | Customize styling with `theme.css`, inject into 8 layout slots via `_hooks/`, and drop SSR or ESM islands in `_widgets/` with zero runtime redeploys. | [[showcase/customization\|Customization]] |
| **Agentic Safety Workflow** | Auto-managed `AGENTS.md`, read-only `--dry-run` plans, and deterministic `--expect <fingerprint>` verification stop accidental drift. | [[showcase/agentic-workflow\|Agentic Workflow]] |
| **Portable Runtime & Adapters** | Pre-rendered Hono JSX SSR runtime (with a ready-to-deploy edge setup) plus isolated `ContentPlatformAdapter` targets like WordPress. | [[features/edge-runtime\|SSR Runtime]] · [[features/multi-target-adapters\|Adapters]] |

## Built for Humans, Any Markdown Editor, and AI Agents

Most publishing tools trap you inside either a hosted CMS database or a rigid single-vendor stack. NotoPress keeps every layer cleanly replaceable:

- **Write in any editor you prefer.** Use standard Markdown, GFM tables, and local images in VS Code, Neovim, Cursor, iA Writer, or Obsidian—optional `[[wikilinks]]` and `![[transclusions]]` from private `_includes/` folders work out of the box too, without ever modifying your source files. See [[features/markdown-and-routing|Markdown, Wikilinks & Routing]].
- **Extend the site inside your content repo.** Want an interactive calculator, chart, pricing table, or analytics snippet? Drop a folder in `_widgets/` or a rule in `_hooks/` inside your vault—your runtime picks it up automatically on the next `sync`. Read the [[guides/custom-widgets-and-hooks|Custom Widgets & Hooks guide]].
- **Let AI agents author and publish safely.** NotoPress maintains a managed instruction block in your vault's `AGENTS.md` and enforces a strict **Plan → Review → Apply** boundary using composite fingerprints. Try the interactive simulator on [[showcase/agentic-workflow|Agentic Workflow]].
- **Own your hosting and distribution.** Sync compiled artifacts to any S3-compatible storage (AWS S3, Cloudflare R2, MinIO, Backblaze B2), serve them via the built-in Hono SSR runtime (for example, `notopress.com` deploys on Cloudflare Workers + R2), or publish the exact same canonical Markdown to WordPress via Gutenberg blocks. Explore [[features/multi-target-adapters|Multi-Target Adapters]].

## Ownership First, Always

![[ownership-principles]]

## Start in Five Minutes

Ready to publish your own folder of Markdown? Follow the [[guides/getting-started|Getting Started guide]], inspect the [[showcase/architecture|Architecture overview]], or browse this site's source vault in [`site/` on GitHub](https://github.com/speshiou/notopress/tree/main/site).
