import { z } from 'zod';
import { isSafeAssetPath } from './asset-path';

export const HookSlotNameSchema = z.enum([
  'head',
  'body-start',
  'body-end',
  'article-before',
  'article-after',
  'article-sidebar',
  'collection-top',
  'footer',
]);

export const HookRouteTypeSchema = z.enum(['article', 'collection', 'not-found']);

export const HookConditionSchema = z.object({
  routeType: z.array(HookRouteTypeSchema).min(1).optional(),
  paths: z
    .array(
      z
        .string()
        .trim()
        .min(1)
        .refine((value) => value.startsWith('/'), 'Hook path patterns must start with "/".')
    )
    .min(1)
    .optional(),
  tags: z.array(z.string().trim().min(1)).min(1).optional(),
  categories: z.array(z.string().trim().min(1)).min(1).optional(),
  locales: z.array(z.string().trim().min(1)).min(1).optional(),
  noindex: z.boolean().optional(),
});

export const SiteHookRuleSchema = z
  .object({
    id: z.string().trim().min(1).optional(),
    slot: HookSlotNameSchema,
    file: z
      .string()
      .trim()
      .min(1)
      .refine(isSafeAssetPath, 'Hook file must be a safe relative vault path without ".." or hidden segments.')
      .optional(),
    html: z.string().min(1).optional(),
    match: HookConditionSchema.optional(),
    exclude: HookConditionSchema.optional(),
    order: z.number().int().optional(),
    enabled: z.boolean().optional(),
  })
  .superRefine((rule, ctx) => {
    const hasFile = Boolean(rule.file);
    const hasHtml = Boolean(rule.html);
    if (hasFile === hasHtml) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: hasFile ? ['html'] : ['file'],
        message: 'Each hook rule must specify exactly one of "file" or "html".',
      });
    }
  });

export const CompiledSiteHookSchema = z.object({
  id: z.string().trim().min(1).optional(),
  slot: HookSlotNameSchema,
  html: z.string(),
  match: HookConditionSchema.optional(),
  exclude: HookConditionSchema.optional(),
  order: z.number().int().default(0),
});

export type HookSlotName = z.infer<typeof HookSlotNameSchema>;
export type HookRouteType = z.infer<typeof HookRouteTypeSchema>;
export type HookCondition = z.infer<typeof HookConditionSchema>;
export type SiteHookRule = z.infer<typeof SiteHookRuleSchema>;
export type CompiledSiteHook = z.infer<typeof CompiledSiteHookSchema>;
