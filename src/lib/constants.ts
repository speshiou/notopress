/**
 * Application-wide constants for Notopress.
 */

/**
 * The reserved slug for directory indexes and the site home page.
 */
export const INDEX_SLUG = 'page';

/**
 * The filename for the generated post index of a vault.
 */
export const INDEX_JSON = 'index.json';

/**
 * The filename for the master index of a vault.
 */
export const ROOT_JSON = 'root.json';

/**
 * The filename for the portable, Git-tracked per-vault site configuration.
 */
export const SITE_CONFIG_FILENAME = 'notopress.site.json';

/**
 * The filename for the compiled runtime site manifest uploaded to distribution storage.
 */
export const SITE_MANIFEST_JSON = 'site.json';

/**
 * The default filename for the registry configuration.
 */
export const DEFAULT_REGISTRY_FILENAME = 'registry.json';

/**
 * Vault directory for HTML/JS hook snippets referenced by `hooks` in `notopress.site.json`.
 */
export const HOOKS_DIR = '_hooks';

/**
 * Vault directory for custom `widget:<name>` block definitions.
 */
export const WIDGETS_DIR = '_widgets';

/**
 * Generated responsive image thumbnail directory.
 */
export const THUMBNAILS_DIR = '_thumbnails';

/**
 * Generated rendered HTML artifact directory.
 */
export const RENDERED_DIR = '_rendered';

/**
 * Subdirectory inside `_rendered/` for compiled custom widget bundles.
 */
export const RENDERED_WIDGETS_SUBDIR = 'widgets';

/**
 * Subdirectory inside `_rendered/` for compiled external JS hook scripts.
 */
export const RENDERED_HOOKS_SUBDIR = 'hooks';

/** Local caches, publication staging, and reserved remote control objects. */
export const NOTOPRESS_DIR = '.notopress';

/**
 * Default responsive image widths, in pixels.
 */
export const DEFAULT_THUMBNAIL_SIZES = [320, 640, 960, 1280] as const;
