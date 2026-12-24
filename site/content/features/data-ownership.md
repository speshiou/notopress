---
title: "100% Data Ownership & Local-First Vaults"
description: "Keep your writing, images, and site configuration in plain Markdown and Git—never trapped inside a hosted CMS database."
date: "2026-12-24T09:30:00.000Z"
published: true
categories:
  - features
tags:
  - data-ownership
  - git
  - obsidian
  - r2
---

Your writing should outlive every hosting vendor, JavaScript framework, and CMS subscription. NotoPress treats your local Markdown vault as the permanent source of truth and turns deployment storage into a disposable, reproducible build cache.

![[ownership-principles]]

## Git Owns Source. Storage Owns Distribution.

NotoPress draws a hard boundary between **what you author** and **what visitors download**:

| Layer | Where It Lives | What Belongs Here |
| :--- | :--- | :--- |
| **Source of truth** | Local vault + Git | Markdown articles, original high-resolution images, `_includes/`, `_hooks/`, `_widgets/`, `public/`, `notopress.site.json`, and `AGENTS.md`. |
| **Distribution artifacts** | Cloudflare R2 / S3 storage | Compiled HTML (`_rendered/`), JSON manifests (`root.json`, `site.json`, `index.json`), hashed widget/hook bundles, and responsive `_thumbnails/`. |
| **Machine secrets** | Uncommitted `registry.json` / `.env` | S3/R2 access keys, local `vaultPath`, and optional WordPress application passwords. Never committed to Git. |

If you ever move machines, you simply clone your Git repo, restore your uncommitted `registry.json`, and rebuild—every generated artifact is deterministic and reproducible from source.

## Portable Vault Configuration (`notopress.site.json`)

Everything that defines how your site looks and routes travels inside the vault repository in `notopress.site.json`:

```json
{
  "domain": "notopress.com",
  "template": "publication",
  "theme": {
    "light": "nord",
    "dark": "night",
    "customCssPath": "theme.css"
  },
  "noteIncludePaths": ["_includes"],
  "rewrites": [
    { "source": "showcase/:path*", "destination": "/:path*" }
  ],
  "redirects": [
    { "source": "/docs/:slug", "destination": "/guides/:slug", "status": 301 }
  ]
}
```

Because presentation, routing, hooks, locales, and `linkRules` live alongside your prose in Git, `registry.json` stays tiny and environment-specific.

## Non-Destructive by Design

- **Zero source mutations:** NotoPress never rewrites your Markdown links, never renames your folders to match public URLs, and never moves your original images during publishing.
- **Explicit source scaffolding:** `npm run sources:init -- --site <id> --dry-run` initializes Git and writes safe `.gitignore` rules for generated build artifacts (`_rendered/`, `**/_thumbnails/`, `.notopress/`, credentials) without making surprise commits or pushing remotely.
- **No Markdown exposure at runtime:** The Cloudflare Worker serves only pre-rendered HTML and public assets—raw `.md` files, `_includes/`, `AGENTS.md`, and local sync state are never uploaded to R2.

Continue exploring: [[features/obsidian-markdown|Obsidian Markdown & Routing]] · [[showcase/agentic-workflow|Agentic Workflow]] · [[guides/getting-started|Getting Started]].
