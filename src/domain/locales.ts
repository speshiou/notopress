import { z } from 'zod';

const LOCALE_CODE_PATTERN = /^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/;
const LOCALE_URL_PREFIX_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,14}[a-z0-9])?$/;
const RESERVED_URL_PREFIXES = new Set([
  'api',
  'assets',
  'media',
  'wp-admin',
  'wp-json',
  'wp-content',
  'wp-includes',
  'wp-login',
  'apps',
  'category',
  'tag',
  'author',
  'feed',
  'page',
  'my-account',
  'public',
]);

function normalizePath(value: string): string {
  return value.replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+$/, '');
}

function isSafeLocalePath(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed.startsWith('/') || trimmed.endsWith('/') || trimmed.includes('\\') || trimmed.includes('\0')) {
    return false;
  }
  const segments = trimmed.split('/');
  return segments.every((segment) => segment.length > 0 && segment !== '.' && segment !== '..' && !segment.startsWith('.') && !segment.startsWith('_'));
}

function pathsOverlap(left: string, right: string): boolean {
  return left === right || left.startsWith(`${right}/`) || right.startsWith(`${left}/`);
}

export const LocaleCodeSchema = z
  .string()
  .trim()
  .regex(LOCALE_CODE_PATTERN, 'Locale code must be a valid BCP-47 tag (for example "en" or "zh-Hant").');

export const LocaleUrlPrefixSchema = z
  .string()
  .trim()
  .refine(
    (value) => value === '' || (LOCALE_URL_PREFIX_PATTERN.test(value) && !RESERVED_URL_PREFIXES.has(value)),
    'Locale urlPrefix must be empty (for the default locale) or a non-reserved lowercase URL segment.'
  );

export const LocaleEntrySchema = z.object({
  path: z
    .string()
    .trim()
    .refine(isSafeLocalePath, 'Locale path must be a safe relative vault path without leading/trailing slashes or hidden segments.'),
  urlPrefix: LocaleUrlPrefixSchema.optional(),
});

export const SiteLocalesSchema = z
  .object({
    default: LocaleCodeSchema,
    entries: z.record(LocaleCodeSchema, LocaleEntrySchema),
  })
  .superRefine((value, ctx) => {
    const defaultEntry = value.entries[value.default];
    if (!defaultEntry) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['default'],
        message: `Default locale "${value.default}" must exist in locales.entries.`,
      });
      return;
    }

    if (defaultEntry.path !== 'content') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['entries', value.default, 'path'],
        message: 'Default locale must use path "content".',
      });
    }

    if ((defaultEntry.urlPrefix ?? '') !== '') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['entries', value.default, 'urlPrefix'],
        message: 'Default locale must use an empty urlPrefix.',
      });
    }

    const seenPaths: { code: string; path: string }[] = [];
    const seenPrefixes = new Map<string, string>();
    const seenCodes = new Map<string, string>();

    for (const [code, entry] of Object.entries(value.entries)) {
      const normalizedCode = code.toLowerCase();
      const existingCode = seenCodes.get(normalizedCode);
      if (existingCode) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['entries', code],
          message: `Duplicate locale code "${code}" conflicts with "${existingCode}".`,
        });
      }
      seenCodes.set(normalizedCode, code);

      const isDefault = code === value.default;
      const entryPath = normalizePath(entry.path);
      if (!isDefault) {
        if (
          entryPath === 'content'
          || entryPath.startsWith('content/')
          || entryPath === 'public'
          || entryPath.startsWith('public/')
        ) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['entries', code, 'path'],
            message: `Non-default locale "${code}" path must stay outside "content/" and "public/".`,
          });
        }

        const effectivePrefix = (entry.urlPrefix ?? code.toLowerCase()).trim();
        if (!effectivePrefix || !LOCALE_URL_PREFIX_PATTERN.test(effectivePrefix) || RESERVED_URL_PREFIXES.has(effectivePrefix)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['entries', code, 'urlPrefix'],
            message: `Non-default locale "${code}" requires a valid non-reserved lowercase urlPrefix.`,
          });
        } else {
          const existingPrefixOwner = seenPrefixes.get(effectivePrefix);
          if (existingPrefixOwner) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ['entries', code, 'urlPrefix'],
              message: `Duplicate locale urlPrefix "${effectivePrefix}" conflicts with "${existingPrefixOwner}".`,
            });
          }
          seenPrefixes.set(effectivePrefix, code);
        }
      }

      for (const prior of seenPaths) {
        if (pathsOverlap(entryPath, prior.path)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['entries', code, 'path'],
            message: `Locale "${code}" path "${entryPath}" overlaps with "${prior.code}" path "${prior.path}".`,
          });
        }
      }
      seenPaths.push({ code, path: entryPath });
    }
  });

export const ContentLocaleMetadataSchema = z.object({
  lang: LocaleCodeSchema.optional(),
  translationKey: z.string().trim().min(1).max(191).optional(),
});

export type LocaleEntry = z.infer<typeof LocaleEntrySchema>;
export type SiteLocales = z.infer<typeof SiteLocalesSchema>;
export type ContentLocaleMetadata = z.infer<typeof ContentLocaleMetadataSchema>;
