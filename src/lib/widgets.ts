import { JSON_SCHEMA, load as loadYaml } from 'js-yaml';
import { z } from 'zod';

export const TradingViewWidgetPropsSchema = z.object({
  symbol: z.string().trim().min(1),
  range: z.enum(['1D', '5D', '1M', '3M', '6M', 'YTD', '12M', '60M', 'ALL']).optional(),
  interval: z.string().trim().min(1).optional(),
  height: z.number().int().min(200).max(900).optional(),
  caption: z.string().trim().min(1).optional(),
  hideTopToolbar: z.boolean().optional(),
  allowSymbolChange: z.boolean().optional(),
}).strict();

export const VideoPreviewWidgetPropsSchema = z.object({
  url: z
    .string()
    .trim()
    .url()
    .refine((value) => /^https?:\/\//i.test(value), 'Video URL must use http:// or https://.'),
  title: z.string().trim().min(1).optional(),
  poster: z.string().trim().min(1).optional(),
  caption: z.string().trim().min(1).optional(),
  aspectRatio: z.enum(['16/9', '4/3', '1/1', '9/16']).optional(),
}).strict();

export const WIDGET_SCHEMAS = {
  tradingview: TradingViewWidgetPropsSchema,
  'video-preview': VideoPreviewWidgetPropsSchema,
} as const;

export type WidgetName = keyof typeof WIDGET_SCHEMAS;

export type ParsedWidgetBlock = {
  name: WidgetName;
  props: Record<string, unknown>;
  caption?: string;
};

export function isRegisteredWidgetName(name: string): name is WidgetName {
  return Object.prototype.hasOwnProperty.call(WIDGET_SCHEMAS, name);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatWidgetPlaceholderLabel(name: WidgetName): string {
  if (name === 'tradingview') return 'Loading chart…';
  if (name === 'video-preview') return 'Loading video preview…';
  return 'Loading widget…';
}

export function parseWidgetBlock({
  name,
  body,
}: {
  name: string;
  body: string;
}): ParsedWidgetBlock {
  const normalizedName = name.trim().toLowerCase();
  if (!isRegisteredWidgetName(normalizedName)) {
    throw new Error(
      `Unknown widget "${name}". Supported widgets: ${Object.keys(WIDGET_SCHEMAS).join(', ')}.`
    );
  }

  let parsedRaw: unknown;
  try {
    parsedRaw = body.trim()
      ? loadYaml(body, { schema: JSON_SCHEMA })
      : {};
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Invalid YAML/JSON in widget:${normalizedName} block: ${message}`, { cause: error });
  }

  if (parsedRaw === null || typeof parsedRaw !== 'object' || Array.isArray(parsedRaw)) {
    throw new Error(`widget:${normalizedName} body must be a YAML/JSON object.`);
  }

  const schema = WIDGET_SCHEMAS[normalizedName];
  const result = schema.safeParse(parsedRaw);
  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `${issue.path.join('.') || 'root'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid props for widget:${normalizedName}: ${issues}`);
  }

  const { caption, ...clientProps } = result.data;
  return {
    name: normalizedName,
    props: clientProps,
    ...(caption ? { caption } : {}),
  };
}

export function renderWidgetPlaceholderHtml(block: ParsedWidgetBlock): string {
  const serializedProps = escapeHtml(JSON.stringify(block.props));
  const minHeightClass = block.name === 'tradingview' ? 'min-h-[360px]' : 'aspect-video';
  const captionHtml = block.caption
    ? `\n  <figcaption class="mt-2 text-center text-sm opacity-70">${escapeHtml(block.caption)}</figcaption>`
    : '';
  return [
    `<figure class="np-widget not-prose my-8 rounded-box border border-base-300 bg-base-200/40 p-4" data-widget="${block.name}" data-props="${serializedProps}">`,
    `  <div data-widget-root class="${minHeightClass} flex items-center justify-center text-sm opacity-70">${formatWidgetPlaceholderLabel(block.name)}</div>${captionHtml}`,
    '</figure>',
  ].join('\n');
}
