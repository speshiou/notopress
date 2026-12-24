import { z } from 'zod';
import { SourceAssetFolderSchema } from './asset-path';
import { SiteHookRuleSchema } from './hooks';
import { RewriteRulesSchema } from './rewrites';
import { LinkRulesSchema } from './link-rules';
import { SiteLocalesSchema } from './locales';
import { SiteRedirectRulesSchema } from './redirects';
import { SiteCloudflareConfigSchema, SitePresentationSchema } from './site-config';

export const ThumbnailSizesSchema = z.array(z.number().int().positive()).min(1).optional();

export const WordPressCredentialsSchema = z.object({
  username: z.string(),
  applicationPassword: z.string(),
  endpoint: z.string().url().optional(),
  assetFolder: SourceAssetFolderSchema.optional(),
  localeField: z
    .string()
    .trim()
    .regex(/^[a-zA-Z_][a-zA-Z0-9_-]*$/, 'WordPress localeField must be a valid REST field identifier.')
    .optional(),
});

export const PlatformDefinitionSchema = z.object({
  id: z.string().min(1),
  type: z.string().min(1),
  config: z.record(z.string(), z.unknown()),
});

export const SiteSchema = z.object({
  ...SitePresentationSchema.shape,
  siteId: z.string(),
  vaultPath: z.string(),
  noteIncludePaths: z.array(z.string()).optional(),
  bucketName: z.string().optional(),
  cloudflare: SiteCloudflareConfigSchema.optional(),
  endpoint: z.string().url().optional(),
  thumbnailSizes: ThumbnailSizesSchema,
  wordpress: WordPressCredentialsSchema.optional(),
  publishers: z.array(PlatformDefinitionSchema).optional(),
  imageHost: z.string().url().optional(),
  rewrites: RewriteRulesSchema.optional(),
  redirects: SiteRedirectRulesSchema.optional(),
  linkRules: LinkRulesSchema.optional(),
  locales: SiteLocalesSchema.optional(),
  hooks: z.array(SiteHookRuleSchema).optional(),
}).superRefine((site, ctx) => {
  if (!site.locales || !site.noteIncludePaths?.length) {
    return;
  }
  const normalizedIncludes = site.noteIncludePaths
    .map((includePath) => includePath.replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+$/, ''))
    .filter(Boolean);
  for (const [code, entry] of Object.entries(site.locales.entries)) {
    for (const includePath of normalizedIncludes) {
      if (entry.path === includePath || entry.path.startsWith(`${includePath}/`) || includePath.startsWith(`${entry.path}/`)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['locales', 'entries', code, 'path'],
          message: `Locale "${code}" path "${entry.path}" cannot overlap with noteIncludePaths "${includePath}".`,
        });
      }
    }
  }
});

export const RegistrySchema = z.object({
  endpoint: z.string().url().optional(),
  accessKeyId: z.string().optional(),
  secretAccessKey: z.string().optional(),
  thumbnailSizes: ThumbnailSizesSchema,
  imageHost: z.string().url().optional(),
  sites: z.array(SiteSchema),
});

export type Site = z.infer<typeof SiteSchema>;
export type Registry = z.infer<typeof RegistrySchema>;
export type PlatformDefinition = z.infer<typeof PlatformDefinitionSchema>;
