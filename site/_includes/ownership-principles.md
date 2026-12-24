---
title: "Data Ownership Principles"
---

# Data Ownership Principles

> **Transcluded from `_includes/ownership-principles.md`** — this block lives in a private include folder, never gets its own public URL, and stays in sync everywhere it is embedded via `![[ownership-principles]]`.

1. **Plain Markdown in Git is the only source of truth.** Articles, original images, and portable site configuration (`notopress.site.json`) live in your local repository—edit them with any text editor, IDE, note app, or AI agent, never locked inside a hosted CMS database.
2. **Non-destructive builds.** Publishing never rewrites your source files, never moves your attachments, and never strips `[[wikilinks]]` or `![[transclusions]]`.
3. **Clean separation of source and distribution.** Git owns source files and history; any S3-compatible object storage serves compiled HTML, responsive thumbnails, and runtime manifests; credentials stay strictly outside Git.
