---
title: "Getting Started: Publish Your First Vault in 5 Minutes"
description: "Install NotoPress, connect any local Markdown folder, preview a dry-run sync to S3-compatible storage, and serve your site."
date: "2026-12-24T09:30:00.000Z"
published: true
categories:
  - guides
tags:
  - quickstart
  - setup
  - s3
  - markdown
---

This guide takes you from a fresh checkout to a live publication powered by your own Git-tracked folder of Markdown files.

## Prerequisites

- **Node.js** (v20+)
- **AWS CLI** (used to sync compiled artifacts to any S3-compatible storage: AWS S3, Cloudflare R2, MinIO, Backblaze B2, etc.)
- **Git** for source version control of your vault
- **Any Markdown editor** (VS Code, Neovim, Cursor, iA Writer, Obsidian, or plain text)
- *(Optional)* **Cloudflare account + Wrangler** if you want to deploy the built-in edge SSR reference runtime directly, or a **WordPress site** if publishing through the WordPress adapter

## 1. Clone and Install NotoPress

```bash
git clone https://github.com/speshiou/notopress.git
cd notopress
npm install
cp registry.json.example registry.json
```

> **Tip:** The complete source vault for `notopress.com` is included right inside [`site/`](https://github.com/speshiou/notopress/tree/main/site) if you want a working reference to inspect or fork.

## 2. Create a Minimal Vault

Point `vaultPath` at any local folder:

```text
my-vault/
├── notopress.site.json
├── content/
│   ├── page.md
│   └── guides/
│       └── first-post.md
├── _includes/
│   └── disclaimer.md
└── public/
    └── theme.css
```

Add portable site configuration in `my-vault/notopress.site.json`:

```json
{
  "domain": "example.com",
  "template": "publication",
  "theme": {
    "light": "nord",
    "dark": "night",
    "customCssPath": "theme.css"
  },
  "brand": {
    "name": "My Publication",
    "tagline": "Notes and engineering deep dives"
  },
  "nav": [
    { "label": "Guides", "href": "/guides" }
  ],
  "noteIncludePaths": ["_includes"]
}
```

## 3. Register Storage & Targets Locally (`registry.json`)

Keep local paths and credentials inside the uncommitted `registry.json` in your NotoPress checkout (point `endpoint` at any S3-compatible service—AWS S3, Cloudflare R2, MinIO, Backblaze B2, etc.):

```json
{
  "endpoint": "https://storage.example.com",
  "accessKeyId": "<s3-access-key-id>",
  "secretAccessKey": "<s3-secret-access-key>",
  "sites": [
    {
      "siteId": "my-site",
      "domain": "example.com",
      "vaultPath": "/path/to/my-vault",
      "bucketName": "my-content-bucket"
    }
  ]
}
```

Initialize source Git tracking and a universal `.gitignore` for your vault safely:

```bash
npm run sources:init -- --site my-site --dry-run
npm run sources:init -- --site my-site --expect <fingerprint>
```

## 4. Preview, Sync, and Serve

Always start with a read-only `--dry-run`:

```bash
npm run sync -- my-site --dry-run
```

Inspect the staged files, generated routes, and composite fingerprint, then apply:

```bash
npm run sync -- my-site --expect <reviewed-fingerprint>
```

Preview locally, deploy the built-in Cloudflare Workers reference runtime, or publish to a configured adapter like WordPress:

```bash
# Local preview with the built-in Hono SSR runtime
npm run configure -- my-site
npm run dev

# Optional: deploy the built-in Cloudflare Workers runtime
npm run deploy -- my-site

# Optional: publish to a configured platform adapter (e.g., WordPress)
npm run publish -- wordpress-main guides/first-post --site my-site --dry-run
```

![[command-safety-note]]

Next steps: add bespoke interactive components in [[guides/custom-widgets-and-hooks|Custom Widgets & Hooks]] or configure URL rewrites and locales in [[guides/multi-locale-and-routing|Multi-Locale & Routing]].
