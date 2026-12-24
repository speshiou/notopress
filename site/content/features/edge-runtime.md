---
title: "Fast SSR Runtime & Dynamic SEO"
description: "Pre-rendered HTML and assets decoupled from request-time serving—shipping with a lean Hono JSX SSR reference runtime, dynamic sitemap/RSS, and responsive sharp images."
date: "2026-12-24T09:30:00.000Z"
published: true
categories:
  - features
tags:
  - ssr
  - hono
  - seo
  - performance
---

NotoPress separates **build-time compilation** from **request-time delivery**. All Markdown parsing, link resolution, widget validation, and image resizing happen locally during `sync` or `publish`. The compiled output is plain HTML, JSON manifests, and static media synced to any S3-compatible bucket—decoupled from any single hosting vendor.

To get you live fast, NotoPress ships with a lightweight **Hono JSX SSR reference runtime** (for example, `notopress.com` itself runs on Cloudflare Workers + R2, while the underlying storage contract works with any S3-compatible bucket and the adapter layer supports completely separate hosts like WordPress).

## How the Built-In SSR Runtime Works

1. **Zero runtime Markdown parsing:** The runtime never bundles a Markdown parser or reads raw `.md` files. Pages stream from pre-rendered HTML (`_rendered/...`) with cache headers.
2. **Direct object-storage reads:** Compiled HTML, media, custom `theme.css`, and hashed widget bundles stream directly from your configured bucket with `ETag` and `304 Not Modified` support.
3. **Immutable hashed client assets:** Responsive `_thumbnails/`, compiled `_widgets/*.js|css`, and `_hooks/*.js` are served with `Cache-Control: public, max-age=31536000, immutable`.
4. **Canonical host normalization:** When `SITE_ORIGIN` is configured on an apex domain (such as `https://notopress.com`), requests to `www.notopress.com` automatically receive a `301` redirect to the canonical origin.

## Built-In Technical SEO & Syndication

Every site using the built-in runtime automatically serves live, standards-compliant endpoints:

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
