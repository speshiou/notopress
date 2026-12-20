import { describe, expect, it } from 'vitest';
import { isGeneratedArtifactDirectory } from './generated-paths';

describe('generated output ownership', () => {
  it.each(['_rendered', '_thumbnails', '.notopress'])('recognizes generated directory %s', (value) => {
    expect(isGeneratedArtifactDirectory(value)).toBe(true);
  });
  it.each(['content', 'public', 'articles'])('preserves source directory %s', (value) => {
    expect(isGeneratedArtifactDirectory(value)).toBe(false);
  });
});
