---
title: "Architecture: Clean, Decoupled Layers from Markdown to Delivery"
description: "How NotoPress enforces strict dependency boundaries across domain schemas, build core, S3-compatible storage, platform adapters, and the built-in SSR runtime."
date: "2026-12-24T09:30:00.000Z"
published: true
categories:
  - showcase
tags:
  - architecture
  - typescript
  - zod
  - adapters
---

NotoPress keeps authoring, build orchestration, object storage, platform integrations, and web serving decoupled through strict TypeScript layers verified by automated architecture tests.

## End-to-End Pipeline

```text
Local Git Vault (Plain Markdown, original images, notopress.site.json, _widgets/, _hooks/, _includes/)
    │
    ▼
Canonical Content Snapshot (scripts/core/content/)
    ├── Resolve Markdown links, optional wikilinks, transclusions, rewrites, locales, and linkRules
    ├── Validate custom widgets & compile declarative hooks
    ├── Generate aspect-preserving responsive thumbnails (sharp)
    └── Build deterministic composite publication plan + SHA-256 fingerprint
    │
    ├──► Native Distribution (AWS CLI → any S3-compatible bucket: AWS S3, R2, MinIO, B2...)
    │        └── Built-in Hono JSX SSR Reference Runtime (e.g., Cloudflare Workers)
    │              ├── /... (cached SSR pages + Tailwind CSS v4 + DaisyUI v5)
    │              ├── /media/... (images, custom theme.css, immutable widgets & hooks)
    │              ├── /sitemap.xml (Git-backed lastmod + ETag/304)
    │              └── /feed.xml & /:locale/feed.xml (dynamic RSS)
    │
    └──► Platform Adapters (ContentPlatformAdapter)
             └── WordPress Adapter (scripts/adapters/wordpress/)
                   ├── Gutenberg-compatible HTML via REST API
                   └── Scoped asset uploads & content-hashed round-trip import
```

## Strict Dependency Boundaries

Automated tests (`scripts/architecture.test.ts`) enforce one-way dependency flow across the codebase so vendor or platform details never leak into core logic:

| Layer | Directory | Allowed Dependencies | Responsibility |
| :--- | :--- | :--- | :--- |
| **Domain** | `src/domain/` | None (pure Zod schemas & types) | Registry, site config, hooks, widgets, locales, rewrites, redirects, link rules. |
| **Shared Library** | `src/lib/` | `src/domain/` only | Markdown rendering, wikilinks, responsive image URLs, storage abstraction, vault reader. |
| **Reference Runtime & UI** | `src/worker/`, `src/templates/`, `src/widgets/` | `src/domain/`, `src/lib/` | Hono JSX SSR templates, SEO/feeds, lazy widget island runtime. |
| **Build Core** | `scripts/core/` | `src/domain/`, `src/lib/` | Canonical snapshots, plan composition, fingerprinting, adapter contract. |
| **Adapters** | `scripts/adapters/` | `scripts/core/`, `src/domain/`, `src/lib/` | Isolated target implementations (e.g., WordPress REST API & Gutenberg). |
| **Application & CLI** | `scripts/application/`, `scripts/cli/` | Core + adapter catalog + infra | Use-case orchestration (`sync`, `publish`, `deploy`, `import`, `sources:init`). |

## Key Engineering Principles

- **Zero `any`, Zod at every boundary:** Untrusted JSON, YAML frontmatter, widget props, `notopress.site.json`, and remote API responses are validated with Zod schemas rather than unchecked type assertions.
- **Freezing staged bytes before apply:** Before any live storage transfer, NotoPress freezes the exact distribution bytes into a temporary snapshot, hashes them, and verifies the AWS CLI preview against the reviewed fingerprint.
- **Observable stage timing:** Every publication emits structured `[TIMING]` lines covering scanning, thumbnail checks, snapshot construction, rendering, sitemap generation, storage comparison, and sync duration.

Dive into specific subsystems: [[features/edge-runtime|SSR Runtime]] · [[features/multi-target-adapters|Platform Adapters]] · [[showcase/agentic-workflow|Agentic Workflow]].
