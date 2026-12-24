import { describe, expect, it } from 'vitest';
import { collectNoteReferencesForLocalMarkdown } from './note-includes';

describe('collectNoteReferencesForLocalMarkdown', () => {
  it('preserves loaded content when an embedded note references itself in inline code or links', async () => {
    const privateNoteReferences = [
      {
        fullSlug: 'shared-note',
        title: 'Shared Note',
        linkable: false,
        filePath: '/vault/_includes/shared-note.md',
      },
    ];

    const references = await collectNoteReferencesForLocalMarkdown({
      publicNoteReferences: [],
      privateNoteReferences,
      markdown: 'Intro\n\n![[shared-note]]',
      readPublicNote: async () => '',
      readPrivateNote: async () =>
        [
          '---',
          'title: "Shared Note"',
          '---',
          '',
          '# Shared Note',
          '',
          'Embedded everywhere via `![[shared-note]]`.',
        ].join('\n'),
    });

    expect(references).toEqual([
      expect.objectContaining({
        fullSlug: 'shared-note',
        content: 'Embedded everywhere via `![[shared-note]]`.',
      }),
    ]);
  });

  it('preserves loaded content when a later embedded note links to or re-embeds an earlier note', async () => {
    const publicNoteReferences = [
      { fullSlug: 'note-a', title: 'Note A' },
      { fullSlug: 'note-b', title: 'Note B' },
    ];
    const sources: Record<string, string> = {
      'note-a': '# Note A\n\nBody of A.',
      'note-b': '# Note B\n\nSee [[note-a]] and ![[note-a]].',
    };

    const references = await collectNoteReferencesForLocalMarkdown({
      publicNoteReferences,
      markdown: '![[note-a]]\n\n![[note-b]]',
      readPublicNote: async ({ fullSlug }) => sources[fullSlug] ?? '',
    });

    const noteA = references.find((ref) => ref.fullSlug === 'note-a');
    const noteB = references.find((ref) => ref.fullSlug === 'note-b');
    expect(noteA?.content).toBe('Body of A.');
    expect(noteB?.content).toBe('See [[note-a]] and ![[note-a]].');
  });

  it('preserves loaded content when an embedded note contains a live self-embed cycle', async () => {
    const privateNoteReferences = [
      {
        fullSlug: 'cyclic-note',
        title: 'Cyclic Note',
        linkable: false,
        filePath: '/vault/_includes/cyclic-note.md',
      },
    ];

    const references = await collectNoteReferencesForLocalMarkdown({
      publicNoteReferences: [],
      privateNoteReferences,
      markdown: '![[cyclic-note]]',
      readPublicNote: async () => '',
      readPrivateNote: async () => '# Cyclic Note\n\nLoop: ![[cyclic-note]]',
    });

    expect(references).toEqual([
      expect.objectContaining({
        fullSlug: 'cyclic-note',
        content: 'Loop: ![[cyclic-note]]',
      }),
    ]);
  });
});
