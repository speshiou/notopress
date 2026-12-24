---
title: "Edge-Native Cloudflare Workers Runtime"
description: "Hono JSX SSR, direct R2 bucket bindings, Tailwind CSS v4 + DaisyUI v5, dynamic SEO feeds, and responsive sharp image variants."
date: "2026-12-24T09:30:00.000Z"
published: true
categories:
  - features
tags:
  - cloudflare-workers
  - hono
  - seo
  - performance
---

NotoPress separates **build-time compilation** from **edge-time delivery**. All Markdown parsing, wikilink resolution, widget validation, and image resizing happen locally during `sync` or `publish`. At request time, a lean Cloudflare Worker reads pre-rendered HTML and JSON directly from R2 over an internal binding and streams SSR HTML via Hono JSX.

## What Runs at the Edge

1. **Zero runtime Markdown parsing:** The Worker never ships a Markdown parser or touches raw `.md` files. Pages load directly from R2 (`_rendered/...`) with edge cache headers.
2. **Direct R2 binding (`VAULT_BUCKET`):** No extra public-bucket hop or third-party CDN middleman—compiled HTML, media, custom CSS, and hashed widget scripts stream straight from R2 with `ETag` and `304 Not Modified` support.
3. **Immutable hashed client assets:** Responsive `_thumbnails/`, compiled `_widgets/*.js|css`, and `_hooks/*.js` are served with `Cache-Control: public, max-age=31536000, immutable`.
4. **Canonical host normalization:** When `SITE_ORIGIN` is configured on an apex domain (such as `https://notopress.com`), requests to `www.notopress.com` automatically receive a `301` redirect to the canonical origin.

## Built-In Technical SEO & Syndication

Every NotoPress site automatically serves live, standards-compliant endpoints directly from the Worker:

| Endpoint | Live on This Site | What It Provides |
| :--- | :--- | :--- |
| **`/sitemap.xml`** | [/sitemap.xml](/sitemap.xml) | Published pages and non-empty collection hubs with `ETag`, `Last-Modified`, `304` support, and Git-backed `lastmod` resolution. |
| **`/feed.xml`** | [/feed.xml](/feed.xml) | Valid RSS 2.0 feed (plus `/:locale/feed.xml` for multi-locale sites). |
| **`/robots.txt`** | [/robots.txt](/robots.txt) | Automatic sitemap advertisement pointing to your canonical origin. |
| **`/api/health`** | [/api/health](/api/health) | Lightweight JSON readiness probe returning active status and site root. |

### Smart `lastmod` Resolution

Instead of stamping every file with the current build timestamp, NotoPress determines each page's `updatedAt` in strict priority order:

1. Explicit frontmatter `updated` or `lastmod`
2. Git commit timestamp (for files edited after initial import)
3. Frontmatter `date`
4. Filesystem `mtime`

## Structured Data & Responsive Images

- **Rich `<head>` metadata:** Automatic canonical URLs, `hreflang` alternates for multi-locale pages, OpenGraph & Twitter cards, and serialized Schema.org JSON-LD (`BlogPosting` / `CollectionPage` / `WebSite`).
- **Aspect-preserving responsive images:** Powered by `sharp`, NotoPress generates configured width variants (e.g. `320`, `640`, `960`, `1280`) without ever upscaling past the source image's natural width, and emits clean `srcset` / `sizes` attributes using only the widths that actually exist.

See also: [[showcase/architecture|System Architecture]] · [[showcase/customization|Themes, Hooks & Custom Widgets]].
