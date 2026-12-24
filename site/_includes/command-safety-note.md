---
title: "Command Safety Note"
---

# Command Safety Note

> **Transcluded from `_includes/command-safety-note.md`** — always run `--dry-run` first, review the composite publication plan and SHA-256 fingerprint, then re-run with the exact same arguments replacing `--dry-run` with `--expect <fingerprint>`. If any file, route, asset, or target state drifts before apply, NotoPress aborts before mutating remote storage or platform APIs.
