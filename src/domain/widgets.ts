import { z } from 'zod';
import { isSafeAssetPath } from './asset-path';

export const WIDGET_NAME_PATTERN = /^[a-z0-9][a-z0-9-]*$/;

export const CustomWidgetPropSchema = z.object({
  type: z.enum(['string', 'number', 'boolean']),
  required: z.boolean().optional(),
  enum: z.array(z.union([z.string(), z.number(), z.boolean()])).min(1).optional(),
});

export const CustomWidgetManifestSchema = z.object({
  placeholder: z.string().trim().min(1).optional(),
  minHeightClass: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9_:/[\]\-\s]+$/, 'minHeightClass contains unsupported characters.')
    .optional(),
  script: z
    .string()
    .trim()
    .min(1)
    .refine(isSafeAssetPath, 'Widget script path must be a safe relative path.')
    .optional(),
  style: z
    .string()
    .trim()
    .min(1)
    .refine(isSafeAssetPath, 'Widget style path must be a safe relative path.')
    .optional(),
  template: z
    .string()
    .trim()
    .min(1)
    .refine(isSafeAssetPath, 'Widget template path must be a safe relative path.')
    .optional(),
  props: z.record(z.string().trim().min(1), CustomWidgetPropSchema).optional(),
  strictProps: z.boolean().optional(),
});

export const PublishedWidgetDescriptorSchema = z.object({
  name: z.string().regex(WIDGET_NAME_PATTERN),
  moduleUrl: z
    .string()
    .trim()
    .refine((value) => value.startsWith('/media/'), 'Published custom widget moduleUrl must be a same-origin /media/ path.')
    .optional(),
  styleUrl: z
    .string()
    .trim()
    .refine((value) => value.startsWith('/media/'), 'Published custom widget styleUrl must be a same-origin /media/ path.')
    .optional(),
});

export type CustomWidgetProp = z.infer<typeof CustomWidgetPropSchema>;
export type CustomWidgetManifest = z.infer<typeof CustomWidgetManifestSchema>;
export type PublishedWidgetDescriptor = z.infer<typeof PublishedWidgetDescriptorSchema>;
