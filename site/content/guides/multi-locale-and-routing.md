---
title: "Multi-Locale Sites, Rewrites, Redirects & Link Rules"
description: "Scale a single Markdown repository across multiple languages, flatten folder hierarchies cleanly, preserve legacy URLs, and enforce outbound link policies."
date: "2026-12-24T09:30:00.000Z"
published: true
categories:
  - guides
tags:
  - locales
  - rewrites
  - redirects
  - seo
---

As a content repository grows, clean URL design and internationalization keep both your folder structure and search equity healthy. NotoPress handles all four declaratively inside `notopress.site.json`.

## Multi-Root Locales & Language Switching

Configure `locales` to serve multiple language trees from one vault—each with its own content directory, URL prefix, localized RSS feed (`/:locale/feed.xml`), and automatic `hreflang` `<link>` tags:

```json
{
  "locales": {
    "default": "en",
    "entries": {
      "en": { "path": "content", "urlPrefix": "" },
      "zh-Hant": { "path": "content-zh", "urlPrefix": "zh" }
    }
  }
}
```

Give translated sibling articles the same `translationKey` in frontmatter:

```yaml
---
title: "Getting Started"
date: "2026-12-24T09:30:00.000Z"
published: true
translationKey: "getting-started"
---
```

When two or more translations share a `translationKey`, NotoPress automatically renders the header language switcher and emits reciprocal `rel="alternate" hreflang="..."` tags in `<head>`.

## URL Rewrites

Keep your vault organized in folders without exposing internal taxonomy in public URLs:

```json
{
  "rewrites": [
    { "source": "showcase/:path*", "destination": "/:path*" },
    { "source": "guides/:edition/:path*", "destination": "/:path*" },
    { "source": "series-*/:path*", "destination": "/:path*" }
  ]
}
```

- Rewrites apply strictly to the native NotoPress site; platform adapters like WordPress receive the canonical source document and manage their own target slugs.
- All Markdown links and optional `[[wikilinks]]` automatically resolve to the rewritten destination URL.

## HTTP Redirects (`301` / `302`)

Preserve inbound links when migrating from another CMS or reorganizing sections:

```json
{
  "redirects": [
    { "source": "/docs", "destination": "/guides", "status": 301 },
    { "source": "/docs/:slug", "destination": "/guides/:slug", "status": 301 }
  ]
}
```

Redirects execute before content lookup, supporting named parameters like `:slug` and wildcard splats.

## Automatic Outbound Link Rules (`linkRules`)

Enforce consistent `rel` and `target` attributes across every Markdown link, raw HTML anchor, and transcluded snippet without cluttering your source prose:

```json
{
  "linkRules": [
    {
      "name": "Affiliate partners",
      "hostnames": ["partner.example.com"],
      "includeSubdomains": true,
      "target": "_blank",
      "rel": ["sponsored"]
    },
    {
      "name": "Campaign query links",
      "hostnames": ["store.example.com"],
      "query": { "ref": "notopress" },
      "rel": ["sponsored", "nofollow"]
    }
  ]
}
```

Any rule that sets `target: "_blank"` automatically includes `noopener`. Changing `linkRules` updates cached native HTML and invalidates WordPress rendering inputs on the next build.

Continue reading: [[features/markdown-and-routing|Markdown, Wikilinks & Routing]] · [[guides/getting-started|Getting Started]].
