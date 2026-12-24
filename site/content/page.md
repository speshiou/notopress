---
title: "Publish Your Markdown Vault to the Edge — Without Giving Up Ownership"
description: "NotoPress turns a local Obsidian or Markdown vault into a fast Cloudflare Workers publication with live themes, zero-redeploy custom widgets, declarative hooks, and fail-closed agentic publishing."
date: "2026-12-24T09:30:00.000Z"
published: true
categories:
  - overview
tags:
  - notopress
  - cloudflare-workers
  - obsidian
  - agentic-workflow
---

**This entire site is a live NotoPress vault.** Every page, route rewrite, interactive island, sidebar card, RSS feed, and sitemap you see on `notopress.com` is compiled directly from plain Markdown files in Git, synced to Cloudflare R2, and rendered at the edge by a single Hono JSX Worker.

```widget:feature-callout
eyebrow: "Live Dogfooding Proof"
badge: "Zero-JS SSR Widget"
title: "What you are reading right now is pure Markdown + vault-local extensions"
body: "This callout box is rendered at build time from _widgets/feature-callout/render.html with zero client JavaScript. Below it, interactive islands hydrate lazily via IntersectionObserver only when scrolled into view."
```

## Explore How NotoPress Works

Switch through the four layers that power this site—from raw Obsidian Markdown and portable vault configuration to custom widgets and the Cloudflare Worker edge runtime.

```widget:capability-tabs
defaultTab: "vault"
caption: "Every tab below shows real patterns active on notopress.com right now."
```

## Try Live Themes Instantly

NotoPress pairs Tailwind CSS v4 with **8 compiled DaisyUI v5 themes** plus per-vault `public/theme.css` overrides. Pick any theme below to restyle this live page without rebuilding or redeploying your Worker:

```widget:theme-studio
mode: "compact"
caption: "Interactive ESM island (_widgets/theme-studio) — automatically syncs with the header theme toggle."
```

## Built Around Four Core Guarantees

| Capability | What NotoPress Does | Deep Dive |
| :--- | :--- | :--- |
| **100% Data Ownership** | Git owns Markdown, originals, and `notopress.site.json`. R2 serves only compiled distribution artifacts. Zero CMS lock-in. | [[features/data-ownership\|Data Ownership]] |
| **Themes, Hooks & Widgets** | Customize styling with `theme.css`, inject into 8 layout slots via `_hooks/`, and drop SSR or ESM islands in `_widgets/` with zero Worker redeploys. | [[showcase/customization\|Customization]] |
| **Agentic Safety Workflow** | Auto-managed `AGENTS.md`, read-only `--dry-run` plans, and deterministic `--expect <fingerprint>` verification stop accidental drift. | [[showcase/agentic-workflow\|Agentic Workflow]] |
| **Edge Runtime & Adapters** | Cloudflare Workers + direct R2 binding + dynamic `/sitemap.xml` & `/feed.xml`, plus isolated `ContentPlatformAdapter` targets like WordPress. | [[features/edge-runtime\|Edge Runtime]] · [[features/multi-target-adapters\|Adapters]] |

## Built for Humans, Obsidian Vaults, and AI Agents

Most static site generators assume either a rigid developer template repo or a proprietary hosted CMS. NotoPress takes a third path:

- **Write naturally in Obsidian or any editor.** Use `[[wikilinks]]`, `![[transclusions]]` from private `_includes/` folders, GFM tables, and local images—NotoPress resolves routes, flattens folders via `rewrites`, and generates responsive thumbnails via `sharp` without ever modifying your source files. See the [[features/obsidian-markdown|Obsidian Markdown showcase]].
- **Extend the site inside the vault.** Want an interactive calculator, chart, pricing table, or analytics snippet? Drop a folder in `_widgets/` or a rule in `_hooks/` inside your content repository—your Worker picks it up automatically on the next `sync`. Read the [[guides/custom-widgets-and-hooks|Custom Widgets & Hooks guide]].
- **Let AI agents author and publish safely.** NotoPress keeps a managed instruction block in your vault's `AGENTS.md` and enforces a strict **Plan → Review → Apply** boundary using composite fingerprints. Try the interactive simulator on [[showcase/agentic-workflow|Agentic Workflow]].
- **Publish once, distribute everywhere.** Serve your native Cloudflare Workers site from R2, or publish the exact same canonical Markdown to WordPress via Gutenberg blocks—with round-trip `import` and content-hashed asset deduplication. Explore [[features/multi-target-adapters|Multi-Target Adapters]].

## Ownership First, Always

![[ownership-principles]]

## Start in Five Minutes

Ready to publish your own vault? Follow the [[guides/getting-started|Getting Started guide]], inspect the [[showcase/architecture|Architecture overview]], or browse the source code on [GitHub](https://github.com/speshiou/notopress).
