---
title: "Agentic Publishing Workflow: Safe for AI Agents & Humans"
description: "Auto-managed AGENTS.md guidance, read-only --dry-run plans, deterministic composite fingerprints, and fail-closed --expect guards."
date: "2026-12-24T09:30:00.000Z"
published: true
categories:
  - showcase
tags:
  - agentic-workflow
  - safety
  - cli
  - fingerprints
---

AI coding and writing agents are great at drafting articles, refactoring links, and managing technical documentation—until an unreviewed command silently overwrites production, deletes remote assets, or forgets an image dependency.

NotoPress is engineered from the ground up as a **safe execution harness for agentic publishing**.

## Interactive Plan → Review → Apply Simulator

Toggle vault changes below to see how NotoPress builds a deterministic composite plan during `--dry-run`, hashes every input into a single fingerprint, and blocks unreviewed drift if anything changes before `--expect <fingerprint>` runs:

```widget:plan-simulator
defaultScenario: "article-edit"
caption: "Interactive simulator (_widgets/plan-simulator) illustrating NotoPress's fail-closed fingerprint gate."
```

## Four Guardrails Built Into Every Command

### 1. Auto-Managed Vault `AGENTS.md`

Every time you run `sync`, `publish`, `deploy`, `import`, `publisher:init`, `sources:init`, or `configure`, NotoPress checks the marked workflow block inside your vault's `AGENTS.md` and refreshes it from a shared template—while preserving all custom editorial rules you wrote outside the managed block.

- Agents opening your vault immediately know how frontmatter timestamps, wikilinks in tables, `--dry-run`, and `--expect` work.
- `AGENTS.md` is tracked in source Git and **never uploaded to distribution storage**.
- Pending instruction updates are included in the publication fingerprint so agents never miss a workflow change.

### 2. One Shared Plan / Apply Boundary

Build stages, storage uploads, and platform adapters (like WordPress) all contribute typed operations to **one composite publication plan** before a single remote mutation starts:

```bash
# Step 1: Prepare full plan read-only (writes neither vault nor remote storage)
npm run sync -- my-site --dry-run

# Step 2: Review staged files, warnings, and fingerprint, then apply
npm run sync -- my-site --expect sha256:9f84c2...
```

![[command-safety-note]]

### 3. Fail-Closed Drift Detection

The composite fingerprint hashes:

- Canonical content snapshot (Markdown bodies, frontmatter, resolved routes, and transclusions)
- Compiled custom widgets, declarative hooks, and sanitized site manifests
- Frozen staged upload bytes and destination bucket/prefix
- Deletion policy (`--delete` vs additive upload) and target adapter plans
- Pending `AGENTS.md` instruction updates

If a file changes—or a remote target diverges—between `--dry-run` and live apply, the fingerprint mismatches and NotoPress **aborts before mutating anything**.

### 4. Bounded Uploads & Explicit Deletion Policies

- **Incremental `publish`** uses bounded `aws s3 cp --recursive` without whole-bucket listing, skipping files whose bytes match verified local upload records in `.notopress/uploads-*.json`.
- **No accidental remote deletes:** `publish` never deletes remote objects. Full reconciliation and `--delete` belong exclusively to explicit `sync`, and `--delete` is automatically blocked when an adapter shares the same storage prefix.
- **No blind retries:** Ambiguous remote writes are never retried automatically; every failure surfaces cleanly for human or agent inspection.

Explore how these guarantees are enforced in code in [[showcase/architecture|System Architecture]], or run your first `--dry-run` with [[guides/getting-started|Getting Started]].
