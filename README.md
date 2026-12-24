# NotoPress

NotoPress turns a local Markdown vault into a content-driven Cloudflare Workers site powered by Hono JSX SSR, Tailwind CSS v4, DaisyUI v5, and framework-free widget islands. Markdown remains the source of truth. Git keeps source articles and original assets. NotoPress builds a distribution of HTML, metadata and visitor-facing assets, uploads it to R2/S3-compatible storage, and can publish the same canonical content through optional adapters such as WordPress.

> [!CAUTION]
> NotoPress is under active development. Command and configuration compatibility may change before a stable release.

## How it works

```text
Git sources → local Markdown vault
    ↓
canonical content snapshot
    ↓
default native build or adapter-owned rendering
    ↓
reviewable composite publication plan
    ├── distribution files → AWS CLI → S3-compatible storage
    └── publisher payloads → configured target APIs

Native default: HTML, indexes and assets → Cloudflare Worker (Hono JSX SSR + direct R2 binding + dynamic sitemap/RSS)
WordPress override: post HTML → WordPress API; required assets → storage
```

The native site and platform adapters share content discovery and publication planning, but they do not share target behavior. URL rewrites belong to the NotoPress site. A WordPress adapter renders Gutenberg-compatible HTML, chooses WordPress slugs, and owns its remote state independently.

## Getting started

You need Node.js, AWS CLI, and a Cloudflare R2 (or S3-compatible) bucket. Git is needed for source version control, and Wrangler is included for local preview and Cloudflare Workers deployment.

```bash
npm install
cp registry.json.example registry.json
```

Edit `registry.json`, then point `vaultPath` at a local vault (or try the complete official reference vault included in [`site/`](site/), which powers [notopress.com](https://notopress.com)):

```json
{
  "endpoint": "https://storage.example.com",
  "accessKeyId": "access-key",
  "secretAccessKey": "secret-key",
  "sites": [
    {
      "siteId": "example-blog",
      "domain": "example.com",
      "vaultPath": "/absolute/path/to/vault",
      "bucketName": "content-bucket"
    }
  ]
}
```

After reviewing and applying an initial full distribution sync (see [Sync and deployment](#sync-and-deployment)), configure the local Next.js runtime for that site and start development:

```bash
npm run configure -- example-blog
npm run dev
```

## Vault model

A minimal vault looks like this:

```text
vault/
├── content/
│   ├── page.md
│   ├── about.md
│   └── guides/
│       ├── page.md
│       └── first-guide.md
├── public/
│   └── assets/
│       └── logo.svg
└── _includes/
    └── shared-note.md
```

`content/page.md` is the home page. A nested `page.md` represents its directory, while other Markdown files use their file path as the default route. Directories without a `page.md` become collection pages. Files under `public/` are copied as public assets. Paths listed in `noteIncludePaths` contain private, embed-only Markdown snippets.

Article metadata uses YAML frontmatter:

```markdown
---
title: "First guide"
date: "2026-01-15T08:30:00.000Z"
published: true
categories:
  - guides
tags:
  - publishing
---

# First guide

Article body.
```

Set `published: false` to exclude a document from public indices and publishing.

### Links, embeds, and images

NotoPress understands standard Markdown plus Obsidian-style note references:

```markdown
[[first-guide]]
[[guides/first-guide|Read the guide]]
![[shared-note]]
![[attachments/product.png|Product image]]
```

Public note links follow the final NotoPress route. Transclusions insert the referenced body without its frontmatter or first heading. Local images use the same responsive-image pipeline whether they are written as wikilinks or normal Markdown images.

### Rewrites

Rewrites let the vault stay organized without exposing those folders in the public URL:

```json
{
  "rewrites": [
    { "source": "guides/:path*", "destination": "/:path*" }
  ]
}
```

With this rule, `content/guides/first-guide.md` is served at `/first-guide`. Rewrites apply only to the native NotoPress site. Platform adapters receive the canonical source document and choose their own target slug behavior.

A named segment can also hide a grouping folder: `guides/:edition/:path*` to
`/:path*` serves `content/guides/edition-a/first-guide.md` at `/first-guide` with
one rule for every edition. WordPress imports resolve existing source files
through their forward rewrite, so omitted grouping segments do not require
guessing a folder or creating another root article. Ambiguous targets stop the
import; use the full vault slug to select the intended article.

For sibling folders, a segment wildcard works too: `series-*/:path*` to
`/:path*` flattens both `content/series-edition-a/` and
`content/series-edition-b/` with one rule. The wildcard stays within one folder
segment; it does not match unrelated folder prefixes.

### Link rules

Add `linkRules` to a site's registry settings to attach `rel` values to matching
links during rendering, for both native HTML and WordPress publication:

```json
{
  "linkRules": [
    {
      "name": "Affiliate links",
      "hostnames": ["affiliate.example.com", "shop.example.com"],
      "includeSubdomains": true,
      "target": "_blank",
      "rel": ["sponsored"]
    },
    {
      "hostnames": ["store.example.com"],
      "query": { "ref": "my-code" },
      "rel": ["sponsored", "nofollow"]
    }
  ]
}
```

A rule matches any listed hostname and all specified query parameters. Hostnames
are case-insensitive DNS names, without a scheme, port, path, or wildcard.
Subdomains match only when `includeSubdomains` is `true` (the default is `false`).
Query keys and decoded values match exactly and are case-sensitive; if a key
repeats, any of its values can satisfy that condition. Only absolute HTTP(S) and
protocol-relative links are considered. Relative links and fragment links are
left unchanged.

`name` is an optional label. Supported `rel` values are `sponsored`, `ugc`,
`nofollow`, `noopener`, `noreferrer`, and `external`. All matching rules contribute
their values, merged with existing `rel` tokens and deduplicated. Markdown links,
raw HTML anchors, and links in transcluded notes use the same rules. URLs and
source Markdown remain unchanged.

`target` is optional and accepts `_blank` (new tab/window) or `_self` (current
tab). A configured target replaces an existing anchor target; otherwise the
existing target is preserved. When several matching rules specify targets, the
last specified target wins. A final configured `_blank` target also adds
`noopener` automatically. A rule can specify `rel`, `target`, or both.

Rule changes update native cached HTML on the next build and invalidate the
WordPress rendering-input cache. Removing rules removes their generated values
on the next render; attributes explicitly written in source HTML remain.
Configuration changes reach deployed pages only after sync or publication.
Preview WordPress changes with `--dry-run` before applying the reviewed plan.

## Sync and deployment

Always preview a meaningful change first:

```bash
npm run sync -- example-blog --dry-run
```

Run the live sync after reviewing the generated files, warnings, storage operations, and publication fingerprint:

```bash
npm run sync -- example-blog --expect <reviewed-fingerprint>
```

`sync` uploads native NotoPress files only, including for sites with WordPress configured. It does not create or update WordPress posts. For a WordPress site-wide push, use `publish <publisher> --site <site-id>` without slugs, first with `--dry-run` and then with the reviewed `--expect` fingerprint.

Git owns source Markdown, original assets, non-secret configuration and project
lockfiles. Keep credential-bearing registry and environment files outside Git.
R2 serves
rendered HTML, JSON indexes, sitemaps, thumbnails and visitor-facing attachments;
source Markdown, vault agent instructions and local state are not distributed.
The reader requires rendered HTML and never falls back to Markdown.

`publish <publisher> [slug...]` uses the selected adapter's build and distribution
policy. WordPress renders the selected posts as HTML for its REST API and uploads
only their required assets, including references in Gutenberg block attributes.
It does not build or upload native HTML, indexes, sitemaps or a native registry.
Omit slugs for site-wide publication. Unchanged WordPress posts retain their
cached asset dependencies, so assets can still be uploaded without changing posts.
Older cache entries render once to populate those dependencies.

An adapter without overrides uses the native default: build and upload the
complete native output set. Shared indexes and sitemaps stay consistent with the
HTML they advertise. Adapter post selection can still be narrower than the native
distribution. Both publication policies use AWS CLI `s3 cp --recursive` without
whole-bucket listing. Publication skips files whose bytes match successful uploads
recorded locally in `.notopress/uploads-*.json`, scoped to endpoint, bucket and site.
Changed bytes upload even when the referencing post is unchanged. Records are
saved only after successful transfers; dry runs never update them. A missing or
corrupt record safely uploads the required files once. Full `sync` always compares
with storage and refreshes the local record after success; remove the local upload
record to re-upload required adapter assets if remote files were removed outside
NotoPress.

`sync` (and `deploy`) reconciles the full native distribution using AWS CLI
`s3 sync`. This is an explicit native-site operation, not a WordPress asset sync
or a source backup. WordPress-only sites do not need it for publication. To serve
both targets, publish through WordPress and separately review a native sync.
Only native sync accepts `--delete`; it is blocked when a configured adapter owns
a separate asset distribution in the same site prefix, because native comparison
cannot safely delete adapter-only assets. Adapter asset cleanup is not implemented.
Publishing never deletes remote objects; existing remote source files remain
until an explicitly reviewed cleanup. Source backup belongs to Git or another
source copy.

Initialize source version control explicitly:

```bash
npm run sources:init -- --site example-blog --dry-run
npm run sources:init -- --site example-blog --expect <reviewed-fingerprint>
```

Source setup preserves existing ignore rules and excludes `_rendered/`,
`**/_thumbnails/`, generated indexes and sitemaps, `.notopress/`, adapter state,
registry credentials and environment files (except `.env.example`). It does not
scan source content for embedded secrets. It makes no commits, adds no upstream and does not
untrack files already in Git. Review `git status`, commit your sources, and connect
an upstream when wanted. Use Git LFS if original binary history becomes large.

To sync content, build client assets, and deploy the Cloudflare Worker in one workflow:

```bash
npm run deploy -- example-blog
```

Use `--registry <path>` to select another registry. The `REGISTRY_PATH` environment variable provides the same override.

### Publication performance

Publication commands emit `[TIMING]` lines for content scanning, thumbnail checks,
asset and include scanning, snapshot construction, rendering, sitemap generation,
publisher preparation, and native storage. Stage durations include nested work;
do not add `build.indices` or `build.total` to their child durations. A failed
stage reports its elapsed time with `failed`, rather than a successful benchmark.
Timing records contain only fixed stage names, elapsed seconds, and outcomes.

`storage.inventory` measures source verification and hashing of selected distribution assets. `storage.snapshot`
measures temporary snapshot preparation; `storage.compare`
measures AWS CLI preview, `storage.recheck` measures the pre-apply preview, and
`storage.sync` measures live application. Targeting one adapter article
still scans source metadata for cross-post links. WordPress prepares thumbnails
only for images resolved from selected posts and their embedded notes, including
recorded image aliases. Image preparation is shared across posts within a run
and included in `publisher.prepare`. WordPress renders selected API payloads
and skips native rendering and sitemap generation.
Native-default publication builds the complete native site.

### AWS CLI storage sync and migration

Install AWS CLI on each machine, clone or copy the sources, restore registry and
environment configuration, and set the local `vaultPath`. Rebuild generated
outputs locally; they do not need to travel in Git. There is no manual storage
baseline initialization. Optionally copy `.notopress/uploads-*.json` to retain
successful upload records; without them, required files upload once. Copy
`.notopress-sync.json` separately to retain adapter caches and WordPress import
image mappings. Legacy image references can depend on these
endpoint-scoped mappings to locate originals that an earlier import relocated.

Preparation freezes selected distribution bytes in a temporary directory. Dry
runs write neither source/generated files nor remote storage. The composite
fingerprint covers the canonical content snapshot, target-specific plans, selected
upload bytes, destination, deletion policy, pending instruction updates and normalized
AWS CLI preview. Native distribution also includes its sanitized registry. Source inputs
and staged bytes are verified and the CLI preview is repeated before applying.
Incremental previews describe explicit overwrites, not verified remote equality.

Full sync uses AWS CLI's [standard size/mtime comparison](https://docs.aws.amazon.com/cli/latest/reference/s3/sync.html).
Restoring files on another machine may cause additional uploads. Review a fresh
dry run after migration; this does not verify remote content hashes.

Successful full distribution syncs record their time in `.notopress/full-sync.json`
after both transfers and registry upload succeed. Native-default publishing suggests a reviewed
full sync when that record is unknown or seven days old. WordPress asset publication
does not consult this native advisory history. Incremental publishing,
dry runs and failures do not refresh it. Copy `.notopress` separately to preserve
this local advisory history; R2 and Git do not contain it. Reminders never trigger
a sync or bypass fingerprint checks.

AWS CLI application is not an atomic transaction with its preview: avoid
concurrent writers to the same storage prefix. Transfers use a single attempt;
inspect failures before retrying a publication. NotoPress uses the classic S3
transfer client, as recommended by [Cloudflare's AWS CLI guide](https://developers.cloudflare.com/r2/examples/aws/aws-cli/).

The opt-in live test requires a newly created empty bucket named
`notopress-cli-integration-<uuid>`. Set `NOTOPRESS_AWS_CLI_INTEGRATION=1` and
`NOTOPRESS_AWS_CLI_TEST_BUCKET` to its name, then run the adjacent
`scripts/infrastructure/native/aws-cli.integration.test.ts` with Vitest.
It uses synthetic files, rejects configured or nonempty buckets, and removes
test objects afterward. Delete the empty bucket through its creator's dashboard.

## Platform adapters

Publication targets are named in the site configuration. WordPress is currently the built-in platform adapter:

```json
{
  "publishers": [
    {
      "id": "wordpress-main",
      "type": "wordpress",
      "config": {
        "endpoint": "https://wordpress.example.com/wp-json",
        "username": "editor",
        "applicationPassword": "application-password",
        "assetFolder": "assets"
      }
    }
  ]
}
```

The deprecated top-level `wordpress` configuration remains readable as publisher ID `wordpress`, but new configurations should use `publishers`.

The publication target and source documents are command operands. Use full vault slugs, even when a NotoPress rewrite changes the public URL:

```bash
npm run publish -- \
  wordpress-main \
  guides/first-guide \
  --site example-blog \
  --dry-run
```

The dry-run prints one composite fingerprint for the native build, storage operations, and all selected platform plans. Pass that fingerprint to the corresponding live run:

```bash
npm run publish -- \
  wordpress-main \
  guides/first-guide \
  --site example-blog \
  --expect <reviewed-fingerprint>
```

If content, rendered output, routes, assets, deletion policy, remote target identity, or publication intent changes, the fingerprint changes and the live run stops before remote mutation. Adapter planning may perform narrowly targeted remote reads. A requested site-wide push requires a site-wide dry run. Avoid unbounded WordPress planning merely for verification. Target slugs select adapter posts and their declared assets. WordPress HTML goes through its API; native site metadata is not uploaded by that adapter.

Adapters may also provide import and state-initialization capabilities:

```bash
npm run import -- \
  wordpress-main \
  first-guide \
  --site example-blog

npm run publisher:init -- \
  wordpress-main \
  --site example-blog
```

`publisher:init` trusts the adapter's current locally rendered payloads as the remote baseline. It does not publish or verify remote content. Use it deliberately when adopting a publisher or resetting state, then explicitly publish any known remote differences.

WordPress imports keep existing local image paths intact. New image downloads go to
`content/assets/` by default; set the publisher's `config.assetFolder` to another
relative folder under `content/` (for example, `media/images`) to match your vault's
attachment convention. The legacy `wordpress.assetFolder` field works too. This
setting does not change Obsidian settings or move existing files.

Imports record endpoint-scoped image mappings and content hashes in the
`wordpressAssets` section of `.notopress-sync.json`. Exact NotoPress-hosted originals
are reused in place. New WordPress-hosted images are compared by content against
source images throughout `content/` and `public/`, including existing attachment
folders. Generated files are excluded. Repeated unchanged imports create no new
asset files; WordPress-hosted sources are fetched again to detect changes at the
same URL. Changed remote images get a new file, preserving the old image for other
articles. Conflicting local edits stop the import.

Missing originals are fetched from recorded URLs, NotoPress's hosted source paths,
or WordPress media metadata (including unscaled originals). If only a thumbnail
remains, or the original extension is ambiguous, the import stops instead of
silently saving a lower resolution replacement. Keep the remote originals available
if you intend to restore deleted local files.

`import --dry-run` prepares the same asset and Markdown plan as a live import,
including read-only image downloads and hashing, but writes no files. Live imports
hold a vault lock, validate local content before applying, install new assets without
overwriting existing files, and stage Markdown and sync state. A sync-state commit
failure rolls back the article. A failed import can leave successfully installed,
unreferenced new assets; retrying reuses them. After a process crash, inspect the
vault before removing a stale `.notopress-wordpress-import.lock` file. Imports do
not mutate WordPress posts or media. Existing asset consolidation is a separate
migration and is not performed automatically.

## Vault configuration, hooks, redirects, and custom widgets

Portable site settings can live in `notopress.site.json` at the root of the vault (committed in Git) so `registry.json` holds only local paths and credentials. Values in `notopress.site.json` override matching presentation, routing, locale, and rule fields from `registry.json`:

```json
{
  "domain": "example.com",
  "template": "publication",
  "brand": { "name": "Example Publication" },
  "redirects": [
    { "source": "/legacy/:slug", "destination": "/guides/:slug", "status": 301 }
  ],
  "hooks": [
    {
      "id": "ga4",
      "slot": "head",
      "file": "_hooks/ga4.html",
      "exclude": { "routeType": ["not-found"] },
      "order": 10
    },
    {
      "id": "adsense",
      "slot": "head",
      "file": "_hooks/adsense.html",
      "match": { "routeType": ["article"] },
      "exclude": { "noindex": true, "tags": ["no-ads"] },
      "order": 20
    }
  ]
}
```

- **Declarative hooks (`_hooks/`):** Supported slots are `head`, `body-start`, `body-end`, `article-before`, `article-after`, `article-sidebar`, `collection-top`, and `footer`. Rules accept `file` (`.html` injected inline, or `.js` hashed to `_rendered/hooks/` and loaded as `<script type="module" defer>`) or inline `html`, plus `match` / `exclude` filters (`routeType`, `paths`, `tags`, `categories`, `locales`, `noindex`) and `order`.
- **Custom widgets (`_widgets/<name>/`):** Drop a folder under `_widgets/` with `render.html` (static SSR with HTML-escaped `{{prop}}` interpolation, zero client JS), `client.js` (ESM exporting `mount({ root, props, colorMode })`), optional `style.css`, and optional `widget.json` prop schema to unlock ` ```widget:<name> ` blocks in Markdown without redeploying the Worker.
- **Sitemap & `lastmod`:** `/sitemap.xml` includes published pages and non-empty collection hubs with `ETag` / `Last-Modified` (`304` support). `updatedAt` resolves from frontmatter `updated`/`lastmod` → Git commit timestamp (for files modified after initial import) → frontmatter `date` → filesystem `mtime`.

## Generated artifacts

NotoPress writes cache and index artifacts into the vault, including `root.json`, `site.json`, directory-level `index.json` files, `_rendered/`, `_thumbnails/`, and sitemap files. Do not edit them manually. They are regenerated from Markdown, configuration, and source assets.

On `publish`, `sync`, `deploy`, `import`, `publisher:init` and `sources:init`,
NotoPress refreshes its marked block in the vault's `AGENTS.md` from the
[shared template](scripts/core/content/vault-instructions.md). `configure` also
refreshes it when the vault exists locally. Instructions outside the managed
block stay unchanged; help and version commands never access a vault. Updates
are written only when needed and print a notice to read the updated guidance.
Dry runs preview the new block without writing. Publication and source-setup
fingerprints cover pending instruction updates, including the template and
current file hashes. If those inputs change before applying, review a fresh plan. These instructions belong in source Git
and are never uploaded to distribution storage.

When image dimensions are known, generated responsive variants preserve aspect ratio and do not upscale beyond the source. The renderer uses the widths that were actually generated rather than assuming every configured size exists.

## Architecture

The publishing code is organized by responsibility:

```text
scripts/
├── core/            content, state, plans, and adapter contracts
├── adapters/        isolated platform implementations
├── application/     build and command use cases
├── infrastructure/  storage, configuration, processes, and deployment
└── cli/             typed command parsing and dispatch
```

Storage uploads use AWS CLI: bounded `s3 cp --recursive` during publication and
`s3 sync` for full reconciliation. The Cloudflare Worker uses a direct R2 binding
to read rendered HTML, JSON and assets; it does not parse source Markdown. There
is no remote upload manifest. Local successful-upload hashes avoid repeated transfers.

Core code cannot import adapters, application orchestration, infrastructure, or CLI modules. The application layer discovers integrations through the adapter catalog and depends on the generic `ContentPlatformAdapter` contract. Architecture tests enforce these boundaries.

`ContentPlatformAdapter` has an optional `buildMode` override. The default is
`native`; WordPress selects `content`, reusing canonical discovery and requesting
core image preparation for its resolved dependencies while owning API rendering.
A content-only adapter must return its distribution asset paths, prepared generated
artifacts, and any additional source artifacts used during rendering.
Storage freezes and hashes those files using the shared infrastructure. Gutenberg
parsing stays inside the WordPress adapter; core has no component-specific rules.

A platform adapter prepares a read-only typed plan and returns an apply operation. NotoPress prepares every selected plan, builds the composite fingerprint, validates any reviewed fingerprint, and only then starts native storage or platform mutations. Adapter-owned state, rendering, remote lookups, imports, and platform payloads stay inside the adapter package.

## Configuration and credentials

Site settings override registry-level storage, image-host, and thumbnail defaults. See [`registry.json.example`](registry.json.example) for the complete shape.

Credentials can live in the uncommitted `registry.json` or environment variables:

```text
S3_ENDPOINT
S3_ACCESS_KEY_ID
S3_SECRET_ACCESS_KEY
REGISTRY_PATH
```

`npm run configure` writes the selected runtime values to `.env.local`. Never commit real storage or publisher credentials.

## Development

```bash
npm test -- --run
npm run type-check -- --incremental false
npm run lint
npm run build
```

Tests live beside their modules. `scripts/architecture.test.ts` protects the dependency boundaries, while adapter tests cover platform-specific rendering, planning, state, and import behavior.

## License

MIT. See [`LICENSE.md`](LICENSE.md).
