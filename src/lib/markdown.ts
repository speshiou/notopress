import { remark } from "remark";
import html from "remark-html";
import gfm from "remark-gfm";
import type { Plugin } from "unified";
import type { LinkRule } from '../domain/link-rules';
import { applyLinkRules } from './link-rules';
import { getAssetUrl, getResponsiveImageAttributes, normalizeThumbnailSizes, type AssetUrlConfig } from "./responsive-images";
import { isExternalOrInlineAsset, resolveMarkdownImagePaths, type ResolveImageAlias } from "./local-images";
import { createNoteReferenceResolver, parseWikilinkContent, type NoteReference } from "./note-links";
import { parseWidgetBlock, renderWidgetPlaceholderHtml, type CustomWidgetRegistry } from "./widgets";
import type { PageHeading } from "./vault";

export type MarkdownNode = {
  type: "root" | "paragraph" | "image" | "image-figure" | "element" | "text" | "html" | "code" | "heading" | (string & {});
  url?: string;
  alt?: string;
  title?: string;
  value?: string;
  lang?: string | null;
  meta?: string | null;
  depth?: number;
  tagName?: string;
  properties?: Record<string, string | number | boolean>;
  data?: {
    hName?: string;
    hProperties?: Record<string, string | number | boolean>;
    hChildren?: MarkdownNode[];
  };
  children?: MarkdownNode[];
};

export type MarkdownRendererDeps = {
  getResponsiveImageAttributes: ({
    src,
    thumbnailSizes,
    assetUrlConfig,
  }: {
    src: string;
    thumbnailSizes: readonly number[];
    assetUrlConfig?: AssetUrlConfig;
  }) => { src: string; srcSet: string; sizes: string } | null;
  getOriginalImageSrc: ({ src, assetUrlConfig }: { src: string; assetUrlConfig?: AssetUrlConfig }) => string;
  processMarkdown: ({ markdown, plugin }: { markdown: string; plugin: Plugin<[], MarkdownNode> }) => Promise<string>;
};

export type FigureProperties = { class?: string; style?: string };

export type RenderedMarkdownDocument = {
  html: string;
  widgets: string[];
  headings: PageHeading[];
};

const CODE_SPAN_OR_FENCE_PATTERN = /(^|\n)([ \t]*)(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:\n[ \t]*\3[ \t]*(?=\n|$)|$)|`[^`\n]+`/g;

function transformOutsideCode(markdown: string, transform: (segment: string) => string): string {
  const placeholders: string[] = [];
  const masked = markdown.replace(CODE_SPAN_OR_FENCE_PATTERN, (match) => {
    const token = `\uE000NOTOPRESS_CODE_${placeholders.length}\uE001`;
    placeholders.push(match);
    return token;
  });
  const transformed = transform(masked);
  return transformed.replace(/\uE000NOTOPRESS_CODE_(\d+)\uE001/g, (_match, index) => placeholders[Number(index)] ?? '');
}

export function ensureImageBlockSeparation(markdown: string): string {
  return transformOutsideCode(markdown, (segment) =>
    segment.replace(/(?:^|\n)([ \t]*!\[[^\]]*\]\([^)]+\)[ \t]*)(?=\n|$)/g, '\n\n$1\n\n')
  );
}

function escapeHtmlAttribute(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function serializeFigureProperties(properties: FigureProperties): string {
  const attributes = Object.entries(properties)
    .filter((entry): entry is [keyof FigureProperties, string] => typeof entry[1] === "string" && entry[1].length > 0)
    .map(([key, value]) => `${key}="${escapeHtmlAttribute(value)}"`);

  return attributes.length > 0 ? ` ${attributes.join(" ")}` : "";
}

export function wrapTablesInFigures(
  htmlContent: string,
  getFigureProperties?: () => FigureProperties,
): string {
  const wrappedTables = htmlContent.replace(/<table(?:\s[^>]*)?>[\s\S]*?<\/table>/g, (tableHtml, offset, fullHtml) => {
    const precedingHtml = fullHtml.slice(0, offset);
    const lastFigureOpenIndex = precedingHtml.search(/<figure\b[^>]*>\s*$/i);
    const lastFigureCloseIndex = precedingHtml.lastIndexOf("</figure>");
    if (lastFigureOpenIndex > lastFigureCloseIndex) {
      return tableHtml;
    }

    const properties = getFigureProperties ? getFigureProperties() : {};
    const attributes = serializeFigureProperties(properties);
    return `<figure${attributes}>\n${tableHtml}\n</figure>`;
  });

  return wrappedTables.replace(
    /(<figure(?:\s[^>]*)?>\s*<table(?:\s[^>]*)?>[\s\S]*?<\/table>\s*)<\/figure>\s*<p><em>((?:(?!<\/?em\b|<\/?p\b|<table\b|<\/?figure\b)[\s\S])*?)<\/em><\/p>/g,
    (_match: string, figureWithTable: string, captionHtml: string) => {
      return `${figureWithTable}<figcaption>${captionHtml}</figcaption>\n</figure>`;
    }
  );
}

function extractNodePlainText(node: MarkdownNode): string {
  if (typeof node.value === 'string' && (node.type === 'text' || node.type === 'inlineCode')) {
    return node.value;
  }
  if (Array.isArray(node.children)) {
    return node.children.map(extractNodePlainText).join('');
  }
  return '';
}

function slugifyHeading(text: string): string {
  const normalized = text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return normalized || 'section';
}

function applyWidgetBlocks({
  tree,
  collectedWidgets,
  customWidgets,
}: {
  tree: MarkdownNode;
  collectedWidgets: Set<string>;
  customWidgets?: CustomWidgetRegistry;
}) {
  function visit(node: MarkdownNode) {
    if (!node.children) return;
    for (let index = 0; index < node.children.length; index += 1) {
      const child = node.children[index];
      if (child.type === 'code' && typeof child.lang === 'string' && child.lang.toLowerCase().startsWith('widget:')) {
        const widgetName = child.lang.slice('widget:'.length);
        const parsed = parseWidgetBlock({ name: widgetName, body: child.value ?? '', customWidgets });
        if (parsed.requiresRuntime) {
          collectedWidgets.add(parsed.name);
        }
        node.children[index] = {
          type: 'html',
          value: renderWidgetPlaceholderHtml(parsed),
        };
        continue;
      }
      visit(child);
    }
  }
  visit(tree);
}

function applyHeadingIds({
  tree,
  collectedHeadings,
}: {
  tree: MarkdownNode;
  collectedHeadings: PageHeading[];
}) {
  const seenCounts = new Map<string, number>();

  function visit(node: MarkdownNode) {
    if (node.type === 'heading' && typeof node.depth === 'number' && node.depth >= 2 && node.depth <= 3) {
      const text = extractNodePlainText(node).trim();
      if (text) {
        const baseId = slugifyHeading(text);
        const count = seenCounts.get(baseId) ?? 0;
        seenCounts.set(baseId, count + 1);
        const id = count === 0 ? baseId : `${baseId}-${count + 1}`;
        node.data = {
          ...node.data,
          hProperties: {
            ...node.data?.hProperties,
            id,
          },
        };
        collectedHeadings.push({ depth: node.depth, text, id });
      }
    }
    if (node.children) {
      for (const child of node.children) {
        visit(child);
      }
    }
  }

  visit(tree);
}

export type RenderMarkdownOptions = {
  markdown: string;
  linkRules?: readonly LinkRule[];
  thumbnailSizes: readonly number[];
  assetFiles?: readonly string[];
  sourceDirectory?: string;
  sourceRoot?: string;
  preferredLocale?: string;
  resolveImageAlias?: ResolveImageAlias;
  publicFiles?: readonly string[];
  responsiveImageWidths?: Readonly<Record<string, readonly number[]>>;
  getFigureProperties?: (largestWidth: number) => FigureProperties;
  getTableFigureProperties?: () => FigureProperties;
  noteReferences?: readonly NoteReference[];
  assetUrlConfig?: AssetUrlConfig;
  enableWidgets?: boolean;
  enableHeadings?: boolean;
  customWidgets?: CustomWidgetRegistry;
};

export function createMarkdownRenderer(deps: MarkdownRendererDeps) {
  function applyResponsiveImages({
    tree,
    thumbnailSizes,
    responsiveImageWidths,
    getFigureProperties,
    assetUrlConfig,
  }: {
    tree: MarkdownNode;
    thumbnailSizes: readonly number[];
    responsiveImageWidths?: Readonly<Record<string, readonly number[]>>;
    getFigureProperties?: (largestWidth: number) => FigureProperties;
    assetUrlConfig?: AssetUrlConfig;
  }) {
    function getImageThumbnailSizes(src: string): readonly number[] {
      const cleanSrc = src.replace(/^\//, '');
      return responsiveImageWidths?.[cleanSrc] || thumbnailSizes;
    }

    function visit(node: MarkdownNode) {
      if (node.children) {
        for (let i = 0; i < node.children.length; i++) {
          const child = node.children[i];
          const nonWhitespaceChildren = child.children?.filter(
            c => !(c.type === "text" && c.value?.trim() === "")
          ) || [];

          if (child.type === "paragraph" && nonWhitespaceChildren.length === 1 && nonWhitespaceChildren[0].type === "image") {
            const imgNode = nonWhitespaceChildren[0];
            const imgUrl = imgNode.url || "";
            const imageThumbnailSizes = getImageThumbnailSizes(imgUrl);
            const normalizedImageSizes = normalizeThumbnailSizes(imageThumbnailSizes);
            const largestWidth = normalizedImageSizes[normalizedImageSizes.length - 1] || 768;
            const figureProps = getFigureProperties
              ? getFigureProperties(largestWidth)
              : { class: "image-figure" };
            const attributes = deps.getResponsiveImageAttributes({
              src: imgUrl,
              thumbnailSizes: imageThumbnailSizes,
              assetUrlConfig,
            });
            const srcVal = attributes
              ? attributes.src
              : deps.getOriginalImageSrc({ src: imgUrl, assetUrlConfig });
            const altText = imgNode.alt || '';

            const imgProperties: Record<string, string> = {
              src: srcVal,
              style: "max-width: 100%;",
              alt: altText,
            };
            if (attributes) {
              imgProperties.srcset = attributes.srcSet;
              imgProperties.sizes = `(max-width: ${largestWidth}px) 100vw, ${largestWidth}px`;
            }
            imgProperties.loading = "lazy";
            imgProperties.decoding = "async";

            const hChildren: MarkdownNode[] = [
              {
                type: "element",
                tagName: "img",
                properties: imgProperties,
                children: [],
              }
            ];

            let hasCustomCaption = false;
            let customCaptionNode: MarkdownNode | null = null;
            if (i + 1 < node.children.length) {
              const nextSibling = node.children[i + 1];
              const siblingChildren = nextSibling.children || [];
              if (nextSibling.type === "paragraph" && siblingChildren.length === 1 && siblingChildren[0].type === "emphasis") {
                hasCustomCaption = true;
                customCaptionNode = siblingChildren[0];
              }
            }

            if (hasCustomCaption && customCaptionNode) {
              function mapMdastToHast(n: MarkdownNode): MarkdownNode {
                if (n.type === 'text') {
                  return { type: 'text', value: n.value };
                }
                if (n.type === 'link') {
                  return {
                    type: 'element',
                    tagName: 'a',
                    properties: { href: n.url || "" },
                    children: (n.children || []).map(mapMdastToHast),
                  };
                }
                if (n.type === 'strong') {
                  return {
                    type: 'element',
                    tagName: 'strong',
                    children: (n.children || []).map(mapMdastToHast),
                  };
                }
                if (n.type === 'emphasis') {
                  return {
                    type: 'element',
                    tagName: 'em',
                    children: (n.children || []).map(mapMdastToHast),
                  };
                }
                return {
                  type: 'element',
                  tagName: 'span',
                  children: (n.children || []).map(mapMdastToHast),
                };
              }

              hChildren.push({
                type: "element",
                tagName: "figcaption",
                properties: {},
                children: (customCaptionNode.children || []).map(mapMdastToHast),
              });

              // Remove the consumed caption sibling
              node.children.splice(i + 1, 1);
            } else if (altText) {
              hChildren.push({
                type: "element",
                tagName: "figcaption",
                properties: {},
                children: [
                  {
                    type: "text",
                    value: altText,
                  }
                ],
              });
            }

            child.type = "image-figure";
            child.data = {
              ...child.data,
              hName: "figure",
              hProperties: {
                ...figureProps,
              },
              hChildren,
            };
            delete child.children;
          } else {
            visit(child);
          }
        }
      }

      if (node.type === "image" && node.url) {
        const attributes = deps.getResponsiveImageAttributes({
          src: node.url,
          thumbnailSizes: getImageThumbnailSizes(node.url),
          assetUrlConfig,
        });
        const originalSrc = deps.getOriginalImageSrc({ src: node.url, assetUrlConfig });
        if (attributes || originalSrc !== node.url) {
          node.data = {
            ...node.data,
            hProperties: {
              ...node.data?.hProperties,
              src: attributes?.src || originalSrc,
              ...(attributes ? { srcset: attributes.srcSet, sizes: attributes.sizes } : {}),
              style: "max-width: 100%;",
              loading: "lazy",
              decoding: "async",
            },
          };
        }
      }
    }

    visit(tree);
  }

  function responsiveImagePlugin({
    thumbnailSizes,
    responsiveImageWidths,
    getFigureProperties,
    assetUrlConfig,
    enableWidgets = false,
    enableHeadings = false,
    collectedWidgets,
    collectedHeadings,
    customWidgets,
  }: {
    thumbnailSizes: readonly number[];
    responsiveImageWidths?: Readonly<Record<string, readonly number[]>>;
    getFigureProperties?: (largestWidth: number) => FigureProperties;
    assetUrlConfig?: AssetUrlConfig;
    enableWidgets?: boolean;
    enableHeadings?: boolean;
    collectedWidgets?: Set<string>;
    collectedHeadings?: PageHeading[];
    customWidgets?: CustomWidgetRegistry;
  }): Plugin<[], MarkdownNode> {
    return function transformResponsiveImages() {
      return function transformer(tree: MarkdownNode) {
        if (enableWidgets && collectedWidgets) {
          applyWidgetBlocks({ tree, collectedWidgets, customWidgets });
        }
        if (enableHeadings && collectedHeadings) {
          applyHeadingIds({ tree, collectedHeadings });
        }
        applyResponsiveImages({
          tree,
          thumbnailSizes,
          responsiveImageWidths,
          getFigureProperties,
          assetUrlConfig,
        });
      };
    };
  }

  async function renderMarkdownDocument(options: RenderMarkdownOptions): Promise<RenderedMarkdownDocument> {
    const {
      markdown,
      thumbnailSizes,
      assetFiles,
      sourceDirectory,
      sourceRoot,
      preferredLocale,
      resolveImageAlias,
      publicFiles,
      responsiveImageWidths,
      getFigureProperties,
      getTableFigureProperties,
      noteReferences,
      assetUrlConfig,
      linkRules,
      enableWidgets = true,
      enableHeadings = true,
      customWidgets,
    } = options;
    const collectedWidgets = new Set<string>();
    const collectedHeadings: PageHeading[] = [];
    const availableFiles = assetFiles || publicFiles;
    let preprocessed = preprocessWikilinks(markdown, availableFiles || [], noteReferences, preferredLocale);
    preprocessed = availableFiles
      ? transformOutsideCode(preprocessed, (segment) =>
          resolveMarkdownImagePaths({ markdown: segment, availableFiles, sourceDirectory, sourceRoot, resolveImageAlias })
        )
      : preprocessed;
    preprocessed = ensureImageBlockSeparation(preprocessed);
    const htmlContent = await deps.processMarkdown({
      markdown: preprocessed,
      plugin: responsiveImagePlugin({
        thumbnailSizes,
        responsiveImageWidths,
        getFigureProperties,
        assetUrlConfig,
        enableWidgets,
        enableHeadings,
        collectedWidgets,
        collectedHeadings,
        customWidgets,
      }),
    });
    return {
      html: applyLinkRules({ html: wrapTablesInFigures(htmlContent, getTableFigureProperties), linkRules }),
      widgets: [...collectedWidgets].sort(),
      headings: collectedHeadings,
    };
  }

  return {
    applyResponsiveImages,
    responsiveImagePlugin,
    renderMarkdownDocument,
    renderMarkdownContent(options: RenderMarkdownOptions): Promise<string> {
      return renderMarkdownDocument({
        ...options,
        enableWidgets: options.enableWidgets ?? false,
        enableHeadings: options.enableHeadings ?? false,
      }).then((result) => result.html);
    },
  };
}

export function preprocessWikilinks(
  markdown: string,
  availableFiles: readonly string[],
  noteReferences: readonly NoteReference[] = [],
  preferredLocale?: string
): string {
  let preprocessed = markdown;
  for (let pass = 0; pass < 10; pass += 1) {
    const next = preprocessWikilinksOnce(preprocessed, availableFiles, noteReferences, preferredLocale);
    if (next === preprocessed) {
      return next;
    }
    preprocessed = next;
  }
  return preprocessed;
}

function preprocessWikilinksOnce(
  markdown: string,
  availableFiles: readonly string[],
  noteReferences: readonly NoteReference[],
  preferredLocale?: string
): string {
  return transformOutsideCode(markdown, (segment) => {
    const noteResolver = createNoteReferenceResolver({ notes: noteReferences, preferredLocale });
    const embedRegex = /!\[\[([^\]]+)\]\]/g;
    const linkRegex = /(^|[^!])\[\[([^\]]+)\]\]/g;

    const withEmbeds = segment.replace(embedRegex, (match, content) => {
      const { target } = parseWikilinkContent({ content });
      const normalizedFilename = target.toLowerCase();
      const resolvedPath = availableFiles.find((file) => {
        const normalizedFile = file.toLowerCase();
        const base = file.split('/').pop()?.toLowerCase();
        return normalizedFile === normalizedFilename || normalizedFile.endsWith(`/${normalizedFilename}`) || base === normalizedFilename;
      });

      if (resolvedPath) {
        const alt = getImageAltFromWikilinkContent({ content });
        return `![${alt}](</${resolvedPath}>)`;
      }

      const noteReference = noteResolver.resolve({ target });
      if (noteReference?.content) {
        return `\n\n${noteReference.content.trim()}\n\n`;
      }

      return match;
    });

    return withEmbeds.replace(linkRegex, (match, prefix, content) => {
      const { target, label } = parseWikilinkContent({ content });
      const noteReference = noteResolver.resolve({ target });
      if (!noteReference || noteReference.linkable === false) {
        return match;
      }

      return `${prefix}[${label || noteReference.title}](${noteReference.href})`;
    });
  });
}

function getImageAltFromWikilinkContent({ content }: { content: string }): string {
  const parts = content.split("|").slice(1);
  let alt = "";
  for (const part of parts) {
    const trimmed = part.trim();
    if (!/^\d+$/.test(trimmed)) {
      alt = trimmed;
    }
  }
  return alt;
}

const defaultMarkdownRenderer = createMarkdownRenderer({
  getResponsiveImageAttributes,
  getOriginalImageSrc: ({ src, assetUrlConfig }) => {
    if (isExternalOrInlineAsset({ src }) || !assetUrlConfig) {
      return encodeURI(src);
    }
    return encodeURI(getAssetUrl({
      filePath: src,
      imageHost: assetUrlConfig.imageHost,
      siteId: assetUrlConfig.siteId,
      s3SubDir: assetUrlConfig.s3SubDir,
      mode: assetUrlConfig.mode,
    }));
  },
  processMarkdown: async ({ markdown, plugin }) => {
    const processedContent = await remark().use(gfm).use(plugin).use(html, { sanitize: false }).process(markdown);
    return processedContent.toString();
  },
});

export const responsiveImagePlugin = defaultMarkdownRenderer.responsiveImagePlugin;
export const applyResponsiveImages = defaultMarkdownRenderer.applyResponsiveImages;
export const renderMarkdownDocument = defaultMarkdownRenderer.renderMarkdownDocument;
export const renderMarkdownContent = defaultMarkdownRenderer.renderMarkdownContent;
