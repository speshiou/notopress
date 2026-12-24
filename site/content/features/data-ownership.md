---
title: "100% Data Ownership & Local-First Vaults"
description: "Keep your writing, images, and site configuration in plain Markdown and Git—edit in any tool and host on any S3-compatible storage with zero CMS lock-in."
date: "2026-12-24T09:30:00.000Z"
published: true
categories:
  - features
tags:
  - data-ownership
  - git
  - markdown
  - s3
---

Your writing should outlive every hosting vendor, JavaScript framework, editor trend, and CMS subscription. NotoPress treats a plain folder of Markdown files in Git as the permanent source of truth and turns deployment storage into a disposable, reproducible build cache.

![[ownership-principles]]

## Git Owns Source. Storage Owns Distribution.

NotoPress draws a hard boundary between **what you author** and **what visitors download**:

| Layer | Where It Lives | What Belongs Here |
| :--- | :--- | :--- |
| **Source of truth** | Local folder + Git | Plain Markdown articles, original high-resolution images, `_includes/`, `_hooks/`, `_widgets/`, `public/`, `notopress.site.json`, and `AGENTS.md`. |
| **Distribution artifacts** | Any S3-compatible storage (AWS S3, Cloudflare R2, MinIO, B2, etc.) | Compiled HTML (`_rendered/`), JSON manifests (`root.json`, `site.json`, `index.json`), hashed widget/hook bundles, and responsive `_thumbnails/`. |
| **Machine secrets** | Uncommitted `registry.json` / `.env` | S3-compatible access keys, local `vaultPath`, and optional WordPress application passwords. Never committed to Git. |

If you ever switch editors, move machines, or change cloud providers, you simply clone your Git repo, point `registry.json` at your new endpoint, and rebuild—every generated artifact is deterministic and reproducible from source.

## Portable Site Configuration (`notopress.site.json`)

Everything that defines how your site looks and routes travels inside your content repository in `notopress.site.json`:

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

- **No editor lock-in:** Use VS Code, Neovim, Cursor, iA Writer, Obsidian, or any script/agent—NotoPress never requires proprietary plugins or database files inside your vault.
- **Zero source mutations:** NotoPress never rewrites your Markdown links, never renames your folders to match public URLs, and never moves your original images during publishing.
- **Explicit source scaffolding:** `npm run sources:init -- --site <id> --dry-run` initializes Git and writes a universal `.gitignore` for generated build artifacts (`_rendered/`, `**/_thumbnails/`, `.notopress/`, credentials) without making surprise commits or pushing remotely.
- **No Markdown exposure at runtime:** The built-in reader serves only pre-rendered HTML and public assets—raw `.md` files, `_includes/`, `AGENTS.md`, and local sync state are never uploaded to distribution storage.

Continue exploring: [[features/markdown-and-routing|Markdown, Wikilinks & Routing]] · [[showcase/agentic-workflow|Agentic Workflow]] · [[guides/getting-started|Getting Started]].
