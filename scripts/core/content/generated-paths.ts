import { RENDERED_DIR, THUMBNAILS_DIR, NOTOPRESS_DIR } from '../../../src/lib/constants';

export function isGeneratedArtifactDirectory(name: string): boolean {
  return [RENDERED_DIR, THUMBNAILS_DIR, NOTOPRESS_DIR].includes(name);
}
