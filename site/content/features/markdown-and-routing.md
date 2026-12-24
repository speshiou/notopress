---
title: "Markdown Authoring, Wikilinks & Clean Routing"
description: "Write standard Markdown in any editor—with optional Obsidian-compatible wikilinks, private transclusions, URL rewrites, HTTP redirects, and automatic rel/target link policies."
date: "2026-12-24T09:30:00.000Z"
published: true
categories:
  - features
tags:
  - markdown
  - wikilinks
  - routing
  - link-rules
---

NotoPress works with standard GitHub Flavored Markdown from **any editor**—and also supports optional Obsidian-compatible wikilink and transclusion syntax if you already keep notes that way. Organize folders however you think while publishing clean, durable URLs for readers and search engines.

## Standard Markdown + Optional Wikilinks

Standard Markdown links (`[label](./other-doc.md)`) and images work everywhere. If you also like shorthand note links, NotoPress resolves them automatically to the final rewritten public URL:

- Bare wikilink: `[[guides/getting-started]]` → [[guides/getting-started]]
- Custom display alias: `[[showcase/customization|Explore live theme & widget demos]]` → [[showcase/customization|Explore live theme & widget demos]]
- Escaped alias inside Markdown tables: `[[features/data-ownership\|Data Ownership]]`

| Authoring Syntax | Compiled Behavior | Live Example |
| :--- | :--- | :--- |
| `[[slug\|Label]]` | Resolves across rewrites to the final canonical URL | [[showcase/agentic-workflow\|Agentic Workflow]] |
| `![[shared-note]]` | Transcludes body from private `_includes/` without frontmatter or H1 | Embedded on [[features/data-ownership\|Data Ownership]] |
| `![Alt](photo.png)` or `![[photo.png\|Alt]]` | Runs through the same `sharp` responsive-image pipeline | Generates `srcset` without upscaling |
| `linkRules` match | Injects `rel` and `target` attributes at render time only | [GitHub](https://github.com/speshiou/notopress) opens in a new tab with `rel="external noopener"` |

## Private Transclusions (`_includes/`)

Need a reusable disclosure, product summary, or command checklist across ten articles? Put it in `_includes/` and embed it with `![[command-safety-note]]`:

![[command-safety-note]]

Because `_includes` is listed in `noteIncludePaths`, NotoPress inlines the note's body during rendering while keeping the snippet completely excluded from public routes, collection hubs, RSS feeds, and `/sitemap.xml`.

## Clean URL Rewrites & HTTP Redirects

### Rewrites (Invisible Folder Flattening)

Inside this very site, the customization, agentic workflow, and architecture pages live neatly inside `content/showcase/`. One rewrite rule in `notopress.site.json` flattens them to root-level URLs:

```json
{
  "rewrites": [
    { "source": "showcase/:path*", "destination": "/:path*" }
  ]
}
```

- `content/showcase/customization.md` → served at `/customization`
- `content/showcase/agentic-workflow.md` → served at `/agentic-workflow`
- `content/showcase/architecture.md` → served at `/architecture`

Rewrites also support named grouping segments (`guides/:edition/:path*` → `/:path*`) and sibling folder wildcards (`series-*/:path*` → `/:path*`).

### Redirects (`301` / `302`)

Legacy URLs stay alive with parameterized redirect rules. Try these live redirects active on `notopress.com`:

- `/docs` → `301` → [/guides](/guides)
- `/docs/getting-started` → `301` → [/guides/getting-started](/guides/getting-started)
- `/themes` → `301` → [/customization](/customization)

## Automatic Link Rules (`linkRules`)

Attach `sponsored`, `ugc`, `nofollow`, `noopener`, `noreferrer`, or `external` attributes—plus optional `target="_blank"`—by hostname, subdomain, or query parameter without polluting your source Markdown:

```json
{
  "linkRules": [
    {
      "name": "External GitHub links",
      "hostnames": ["github.com"],
      "target": "_blank",
      "rel": ["external"]
    }
  ]
}
```

Every configured `target: "_blank"` rule automatically adds `noopener` as well, and rules apply consistently across Markdown links, raw HTML anchors, transcluded notes, native HTML builds, and WordPress publications.

Next: learn how to configure locales and routing in [[guides/multi-locale-and-routing|Multi-Locale & Routing]].
