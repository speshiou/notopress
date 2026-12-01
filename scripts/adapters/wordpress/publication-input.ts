import { preprocessWikilinks } from '../../../src/lib/markdown';
import type { ContentTaxonomies } from '../../../src/domain/content-metadata';
import type { LinkRule } from '../../../src/domain/link-rules';
import {
  isExternalOrInlineAsset,
  resolveMarkdownImagePaths,
  safelyDecodeUriComponent,
  type ResolveImageAlias,
} from '../../../src/lib/local-images';
import type { NoteReference } from '../../../src/lib/note-links';
import { computeContentHash } from '../../core/state/sync-state';
import type { WordPressLocalePayload, WordPressPublishContentType } from './publish-payload';

const WORDPRESS_RENDERER_REVISION = 3;

export function collectLocalImageInputs({
  markdown,
  assetFiles,
  responsiveImageWidths,
  sourceDirectory,
  sourceRoot = 'content',
  preferredLocale,
  resolveImageAlias,
  noteReferences = [],
}: {
  markdown: string;
  noteReferences?: readonly NoteReference[];
  assetFiles: readonly string[];
  responsiveImageWidths?: Readonly<Record<string, readonly number[]>>;
  sourceDirectory?: string;
  sourceRoot?: string;
  preferredLocale?: string;
  resolveImageAlias?: ResolveImageAlias;
}) {
  const resolvedMarkdown = resolveMarkdownImagePaths({
    markdown: preprocessWikilinks(markdown, assetFiles, noteReferences, preferredLocale),
    availableFiles: assetFiles,
    sourceDirectory,
    sourceRoot,
    resolveImageAlias,
  });
  const inputs: { path: string; widths: readonly number[] | null }[] = [];
  const imagePattern = /!\[[^\]]*\]\((<[^>]+>|[^)\s]+)(?:\s+[^)]*)?\)/g;
  let match: RegExpExecArray | null;

  while ((match = imagePattern.exec(resolvedMarkdown)) !== null) {
    const rawPath = match[1].startsWith('<') ? match[1].slice(1, -1) : match[1];
    if (isExternalOrInlineAsset({ src: rawPath })) continue;
    const imagePath = safelyDecodeUriComponent({ value: rawPath.replace(/^\//, '') });
    inputs.push({
      path: imagePath,
      widths: responsiveImageWidths?.[imagePath] || null,
    });
  }

  return inputs.sort((left, right) => left.path.localeCompare(right.path));
}

export function computeWordPressPublicationInputHash({
  linkRules,
  sourceHash,
  markdown,
  title,
  wordpressSlug,
  contentType,
  taxonomies,
  localePayload,
  noteReferences,
  siteId,
  imageHost,
  thumbnailSizes,
  assetFiles,
  responsiveImageWidths,
  sourceDirectory,
  sourceRoot = 'content',
  preferredLocale,
  resolveImageAlias,
}: {
  sourceHash: string;
  linkRules?: readonly LinkRule[];
  markdown: string;
  title: string;
  wordpressSlug: string;
  contentType: WordPressPublishContentType;
  taxonomies: ContentTaxonomies;
  localePayload?: WordPressLocalePayload;
  noteReferences: readonly NoteReference[];
  siteId: string;
  imageHost: string;
  thumbnailSizes: readonly number[];
  assetFiles: readonly string[];
  responsiveImageWidths?: Readonly<Record<string, readonly number[]>>;
  sourceDirectory?: string;
  sourceRoot?: string;
  preferredLocale?: string;
  resolveImageAlias?: ResolveImageAlias;
}): string {
  const embeddedMarkdown = noteReferences
    .map((reference) => reference.content || '')
    .filter(Boolean)
    .join('\n');

  return computeContentHash(JSON.stringify({
    rendererRevision: WORDPRESS_RENDERER_REVISION,
    sourceHash,
    title,
    wordpressSlug,
    contentType,
    taxonomies,
    ...(localePayload ? { localePayload } : {}),
    references: noteReferences.map((reference) => ({
      fullSlug: reference.fullSlug,
      title: reference.title,
      href: reference.href,
      content: reference.content || null,
    })),
    rendering: {
      ...(linkRules?.length ? { linkRules: linkRules.map(({ hostnames, includeSubdomains, query, rel, target }) => ({ hostnames, includeSubdomains, query, rel, target })) } : {}),
      siteId,
      imageHost,
      thumbnailSizes,
      sourceDirectory: sourceDirectory || '',
      ...(sourceRoot !== 'content' ? { sourceRoot } : {}),
      images: collectLocalImageInputs({
        markdown: `${markdown}\n${embeddedMarkdown}`,
        noteReferences,
        assetFiles,
        responsiveImageWidths,
        sourceDirectory,
        sourceRoot,
        preferredLocale,
        resolveImageAlias,
      }),
    },
  }));
}
