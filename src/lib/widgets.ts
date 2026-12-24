import { JSON_SCHEMA, load as loadYaml } from 'js-yaml';
import { z } from 'zod';
import { WIDGET_NAME_PATTERN, type CustomWidgetProp } from '../domain/widgets';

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

export type BuiltinWidgetName = keyof typeof WIDGET_SCHEMAS;
export type WidgetName = BuiltinWidgetName | (string & {});

export type CustomWidgetDefinition = {
  name: string;
  placeholder?: string;
  minHeightClass?: string;
  moduleUrl?: string;
  styleUrl?: string;
  templateHtml?: string;
  propsSchema?: Readonly<Record<string, CustomWidgetProp>>;
  strictProps?: boolean;
};

export type CustomWidgetRegistry = ReadonlyMap<string, CustomWidgetDefinition>;

export type ParsedWidgetBlock = {
  name: WidgetName;
  props: Record<string, unknown>;
  caption?: string;
  requiresRuntime: boolean;
  moduleUrl?: string;
  styleUrl?: string;
  templateHtml?: string;
  placeholder?: string;
  minHeightClass?: string;
};

export function isRegisteredWidgetName(name: string): name is BuiltinWidgetName {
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

function formatWidgetPlaceholderLabel(block: ParsedWidgetBlock): string {
  if (block.placeholder) return block.placeholder;
  if (block.name === 'tradingview') return 'Loading chart…';
  if (block.name === 'video-preview') return 'Loading video preview…';
  return 'Loading widget…';
}

function validateCustomWidgetProps({
  name,
  raw,
  definition,
}: {
  name: string;
  raw: Record<string, unknown>;
  definition: CustomWidgetDefinition;
}): Record<string, unknown> {
  const { caption, ...rest } = raw;
  if (caption !== undefined && (typeof caption !== 'string' || caption.trim().length === 0)) {
    throw new Error(`Invalid props for widget:${name}: caption: Expected non-empty string.`);
  }

  const schema = definition.propsSchema;
  if (!schema) return rest;

  const issues: string[] = [];
  for (const [key, spec] of Object.entries(schema)) {
    const value = rest[key];
    if (value === undefined) {
      if (spec.required) issues.push(`${key}: Required`);
      continue;
    }
    if (typeof value !== spec.type) {
      issues.push(`${key}: Expected ${spec.type}, received ${typeof value}`);
      continue;
    }
    if (spec.enum && !spec.enum.includes(value as string | number | boolean)) {
      issues.push(`${key}: Expected one of ${spec.enum.join(', ')}`);
    }
  }

  if (definition.strictProps) {
    for (const key of Object.keys(rest)) {
      if (!Object.prototype.hasOwnProperty.call(schema, key)) {
        issues.push(`${key}: Unrecognized prop`);
      }
    }
  }

  if (issues.length > 0) {
    throw new Error(`Invalid props for widget:${name}: ${issues.join('; ')}`);
  }

  return rest;
}

function renderCustomWidgetTemplate(templateHtml: string, props: Record<string, unknown>): string {
  return templateHtml.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (_match, rawKey: string) => {
    const value = props[rawKey];
    if (value === undefined || value === null) return '';
    return escapeHtml(String(value));
  });
}

export function parseWidgetBlock({
  name,
  body,
  customWidgets,
}: {
  name: string;
  body: string;
  customWidgets?: CustomWidgetRegistry;
}): ParsedWidgetBlock {
  const normalizedName = name.trim().toLowerCase();
  const isBuiltin = isRegisteredWidgetName(normalizedName);
  const customDef = !isBuiltin && WIDGET_NAME_PATTERN.test(normalizedName)
    ? customWidgets?.get(normalizedName)
    : undefined;

  if (!isBuiltin && !customDef) {
    const supported = [
      ...Object.keys(WIDGET_SCHEMAS),
      ...(customWidgets ? [...customWidgets.keys()].sort() : []),
    ];
    throw new Error(
      `Unknown widget "${name}". Supported widgets: ${supported.join(', ')}.`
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

  if (isBuiltin) {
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
      requiresRuntime: true,
      ...(caption ? { caption } : {}),
    };
  }

  const rawRecord = parsedRaw as Record<string, unknown>;
  const clientProps = validateCustomWidgetProps({
    name: normalizedName,
    raw: rawRecord,
    definition: customDef!,
  });
  const caption = typeof rawRecord.caption === 'string' && rawRecord.caption.trim()
    ? rawRecord.caption.trim()
    : undefined;

  return {
    name: normalizedName,
    props: clientProps,
    requiresRuntime: Boolean(customDef!.moduleUrl),
    ...(caption ? { caption } : {}),
    ...(customDef!.moduleUrl ? { moduleUrl: customDef!.moduleUrl } : {}),
    ...(customDef!.styleUrl ? { styleUrl: customDef!.styleUrl } : {}),
    ...(customDef!.templateHtml !== undefined ? { templateHtml: customDef!.templateHtml } : {}),
    ...(customDef!.placeholder ? { placeholder: customDef!.placeholder } : {}),
    ...(customDef!.minHeightClass ? { minHeightClass: customDef!.minHeightClass } : {}),
  };
}

export function renderWidgetPlaceholderHtml(block: ParsedWidgetBlock): string {
  const captionHtml = block.caption
    ? `\n  <figcaption class="mt-2 text-center text-sm opacity-70">${escapeHtml(block.caption)}</figcaption>`
    : '';

  // Static-only custom SSR widget (no client JS runtime needed)
  if (!block.requiresRuntime && block.templateHtml !== undefined) {
    const renderedTemplate = renderCustomWidgetTemplate(block.templateHtml, block.props);
    const styleLink = block.styleUrl
      ? `<link rel="stylesheet" href="${escapeHtml(block.styleUrl)}" />\n  `
      : '';
    return [
      `<figure class="np-widget np-widget-static not-prose my-8" data-widget-static="${escapeHtml(block.name)}">`,
      `  ${styleLink}${renderedTemplate}${captionHtml}`,
      '</figure>',
    ].join('\n');
  }

  const serializedProps = escapeHtml(JSON.stringify(block.props));
  const minHeightClass = block.minHeightClass
    || (block.name === 'tradingview' ? 'min-h-[360px]' : block.name === 'video-preview' ? 'aspect-video' : 'min-h-[120px]');
  const srcAttr = block.moduleUrl ? ` data-widget-src="${escapeHtml(block.moduleUrl)}"` : '';
  const cssAttr = block.styleUrl ? ` data-widget-css="${escapeHtml(block.styleUrl)}"` : '';
  const innerHtml = block.templateHtml !== undefined
    ? renderCustomWidgetTemplate(block.templateHtml, block.props)
    : escapeHtml(formatWidgetPlaceholderLabel(block));
  const rootClass = block.templateHtml !== undefined
    ? minHeightClass
    : `${minHeightClass} flex items-center justify-center text-sm opacity-70`;

  const styleLink = block.styleUrl && block.templateHtml !== undefined
    ? `<link rel="stylesheet" href="${escapeHtml(block.styleUrl)}" />\n  `
    : '';

  return [
    `<figure class="np-widget not-prose my-8 rounded-box border border-base-300 bg-base-200/40 p-4" data-widget="${escapeHtml(block.name)}"${srcAttr}${cssAttr} data-props="${serializedProps}">`,
    `  ${styleLink}<div data-widget-root class="${rootClass}">${innerHtml}</div>${captionHtml}`,
    '</figure>',
  ].join('\n');
}
