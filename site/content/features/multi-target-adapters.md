---
title: "Multi-Target Publishing & Platform Adapters"
description: "Publish the same canonical Markdown repository to any S3-backed native site, WordPress Gutenberg via REST API, or custom platform adapters—with isolated remote state."
date: "2026-12-24T09:30:00.000Z"
published: true
categories:
  - features
tags:
  - adapters
  - wordpress
  - gutenberg
  - publishing
---

NotoPress is architected around a clean `ContentPlatformAdapter` contract so you are never locked into a single hosting runtime or CMS. Your Markdown repository produces one **canonical content snapshot**, while each target owns its own rendering, remote discovery, mutations, and state.

```widget:feature-callout
eyebrow: "Architecture Boundary"
badge: "ContentPlatformAdapter"
title: "Core owns canonical truth; adapters own target quirks"
body: "URL rewrites, Hono JSX templates, and sitemaps belong to the optional native runtime. Gutenberg block serialization, REST API payloads, and remote post IDs stay strictly isolated inside scripts/adapters/wordpress/—and new targets plug in through the same contract."
```

## Native Distribution vs. WordPress Adapter

| Concern | Native Distribution Target | WordPress Adapter (`wordpress`) |
| :--- | :--- | :--- |
| **Build mode** | `native` (full HTML, indexes, sitemaps, manifests) | `content` (renders only selected posts + resolved assets) |
| **Rendering output** | Semantic HTML + DaisyUI / custom widgets | WordPress Gutenberg-compatible block HTML |
| **Asset upload scope** | Full native distribution to any S3-compatible storage | Uploads only assets referenced by selected posts (including Gutenberg block attributes) |
| **URL & slug ownership** | Honors `rewrites` and `redirects` | Owns WordPress slugs and remote post IDs independently |
| **Safety gate** | `--dry-run` → `--expect <fingerprint>` | `--dry-run` → `--expect <fingerprint>` (single composite plan) |

## Scoped Publishing & Safe Round-Trip Imports

Publishing to a configured WordPress target uses full vault slugs so every operation is explicit and auditable:

```bash
# 1. Preview exact post diffs, asset uploads, and composite fingerprint
npm run publish -- wordpress-main guides/first-guide --site example-blog --dry-run

# 2. Apply only if the reviewed fingerprint still matches
npm run publish -- wordpress-main guides/first-guide --site example-blog --expect <fingerprint>
```

### Round-Trip WordPress Import

Already have years of articles in WordPress? NotoPress can pull them into a local Git-backed Markdown vault safely:

- **Dry-run planning (`import --dry-run`):** Downloads and hashes images read-only to preview the exact Markdown and asset plan before writing any files.
- **Content-hash deduplication:** Compares remote WordPress images against existing originals across `content/` and `public/` so unchanged imports never create duplicate files.
- **No silent downgrades:** If only a low-resolution thumbnail remains or an original extension is ambiguous, the import stops instead of overwriting your vault with degraded media.
- **Preserves existing Gutenberg blocks:** Registered Gutenberg blocks round-trip cleanly alongside your Markdown prose.

Explore the layered boundaries behind `ContentPlatformAdapter` in [[showcase/architecture|System Architecture]], or test the fingerprint safety gate in [[showcase/agentic-workflow|Agentic Workflow]].
