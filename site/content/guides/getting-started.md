---
title: "Getting Started: Publish Your First Vault in 5 Minutes"
description: "Install NotoPress, connect a local Markdown vault, preview a dry-run sync, and deploy to Cloudflare Workers and R2."
date: "2026-12-24T09:30:00.000Z"
published: true
categories:
  - guides
tags:
  - quickstart
  - setup
  - cloudflare
  - r2
---

This guide takes you from a fresh checkout to a live Cloudflare Workers site powered by your local Markdown vault.

## Prerequisites

- **Node.js** (v20+)
- **AWS CLI** (used for Cloudflare R2 / S3-compatible transfers)
- **Cloudflare account** with an R2 bucket (and Wrangler authenticated via `npx wrangler login`)
- **Git** for source version control of your vault

## 1. Clone and Install NotoPress

```bash
git clone https://github.com/speshiou/notopress.git
cd notopress
npm install
cp registry.json.example registry.json
```

## 2. Create a Minimal Vault

Point `vaultPath` at any local folder (or existing Obsidian vault):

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

## 3. Register Credentials Locally (`registry.json`)

Keep local paths and storage credentials inside the uncommitted `registry.json` in your NotoPress checkout:

```json
{
  "endpoint": "https://<account-id>.r2.cloudflarestorage.com",
  "accessKeyId": "<r2-access-key-id>",
  "secretAccessKey": "<r2-secret-access-key>",
  "sites": [
    {
      "siteId": "my-site",
      "domain": "example.com",
      "vaultPath": "/path/to/my-vault",
      "bucketName": "my-r2-bucket",
      "cloudflare": {
        "workerName": "notopress-my-site",
        "customDomains": ["example.com", "www.example.com"]
      }
    }
  ]
}
```

Initialize source Git tracking and ignore rules for your vault safely:

```bash
npm run sources:init -- --site my-site --dry-run
npm run sources:init -- --site my-site --expect <fingerprint>
```

## 4. Preview, Sync, and Deploy

Always start with a read-only `--dry-run`:

```bash
npm run sync -- my-site --dry-run
```

Inspect the staged files, generated routes, and composite fingerprint, then apply:

```bash
npm run sync -- my-site --expect <reviewed-fingerprint>
```

Preview locally with Wrangler, or deploy straight to Cloudflare Workers:

```bash
# Local preview
npm run configure -- my-site
npm run dev

# Build client assets and deploy Worker
npm run deploy -- my-site
```

![[command-safety-note]]

Next steps: add bespoke interactive components in [[guides/custom-widgets-and-hooks|Custom Widgets & Hooks]] or configure URL rewrites and locales in [[guides/multi-locale-and-routing|Multi-Locale & Routing]].
