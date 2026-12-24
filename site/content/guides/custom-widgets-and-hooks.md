---
title: "Authoring Custom Widgets & Declarative Hooks"
description: "Build vault-local SSR callouts, lazy-hydrated ESM interactive islands, and slot-targeted hooks without modifying runtime code."
date: "2026-12-24T09:30:00.000Z"
published: true
categories:
  - guides
tags:
  - widgets
  - hooks
  - customization
  - islands
---

Everything interactive on `notopress.com`—the theme studio, capability tabs, plan simulator, and static callouts—lives inside the vault's `_widgets/` and `_hooks/` folders. Here is how to build your own.

## Building a Zero-JS Static Widget

Create `_widgets/callout/widget.json` to define strict prop validation:

```json
{
  "strictProps": true,
  "props": {
    "title": { "type": "string", "required": true },
    "body": { "type": "string", "required": true },
    "tone": { "type": "string", "enum": ["info", "accent", "neutral"] }
  }
}
```

Add `_widgets/callout/render.html` using HTML-escaped `{{prop}}` placeholders:

```html
<div class="callout callout-{{tone}}">
  <h3>{{title}}</h3>
  <p>{{body}}</p>
</div>
```

Then embed it anywhere in Markdown:

````markdown
```widget:callout
title: "Zero client JS"
body: "Rendered to clean HTML at build time with validated props."
tone: "accent"
```
````

## Building an Interactive ESM Island

Add a `client.js` module beside `render.html` (and optional `style.css`). Export a single `mount()` function—no bundler or framework required:

```js
export function mount({ root, props, colorMode }) {
  const status = root.querySelector('[data-status]');
  if (status) status.textContent = `Active mode: ${colorMode}`;

  return {
    updateTheme(nextMode) {
      if (status) status.textContent = `Active mode: ${nextMode}`;
    },
  };
}
```

### Best Practices for Vault Widgets

- **Render meaningful SSR markup in `render.html`:** Readers see structured content immediately with zero layout shift (CLS), even before `IntersectionObserver` hydrates `client.js`.
- **Declare `minHeightClass` in `widget.json`** when a widget mounts dynamically so the page never jumps during scroll.
- **Respect `colorMode` and DaisyUI CSS variables:** Use `var(--color-base-100)`, `var(--color-base-200)`, `var(--color-base-300)`, `var(--color-base-content)`, and `var(--color-primary)` so your widget adapts seamlessly across all 8 themes.
- **Build accessible controls:** Use native `<button>` elements, `:focus-visible` outlines, `aria-pressed` / `aria-selected`, and non-color state indicators.

## Adding Declarative Hooks (`_hooks/`)

Declare hooks in `notopress.site.json` to inject HTML or deferred ESM scripts into specific slots and routes:

```json
{
  "hooks": [
    {
      "id": "article-cta",
      "slot": "article-sidebar",
      "file": "_hooks/sidebar-cta.html",
      "match": { "routeType": ["article"] },
      "exclude": { "paths": ["/"], "tags": ["no-cta"] },
      "order": 20
    }
  ]
}
```

Available slots: `head`, `body-start`, `body-end`, `article-before`, `article-after`, `article-sidebar`, `collection-top`, and `footer`.

See live examples of both widgets and hooks on the [[showcase/customization|Customization Showcase]].
