import { describe, expect, it } from 'vitest';
import {
  extractPlainText,
  getBlockTextLength,
  isDocEmpty,
  prependBlocksToDoc,
  snapToWordBoundary,
  splitTextBlockAtOffset,
} from '../pagination';

describe('pagination utilities', () => {
  it('extracts plain text across paragraphs and detects empty docs', () => {
    const emptyDoc = { type: 'doc', content: [{ type: 'paragraph' }] };
    expect(isDocEmpty(emptyDoc)).toBe(true);
    expect(extractPlainText(emptyDoc)).toBe('');

    const filledDoc = {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'First entry' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'Second paragraph' }] },
      ],
    };
    expect(isDocEmpty(filledDoc)).toBe(false);
    expect(extractPlainText(filledDoc)).toBe('First entry\nSecond paragraph');
  });

  it('snaps split offsets cleanly to word boundaries without splitting words', () => {
    const line = 'The fountain pen glides smoothly across parchment';
    expect(snapToWordBoundary(line, 20)).toBe(17); // after "The fountain pen "
    expect(snapToWordBoundary(line, line.length)).toBe(line.length);
    expect(snapToWordBoundary('supercalifragilistic', 8)).toBe(0);
  });

  it('splits a paragraph with inline marks without losing characters', () => {
    const block = {
      type: 'paragraph',
      content: [
        { type: 'text', text: 'Hello ' },
        { type: 'text', text: 'bold world', marks: [{ type: 'bold' }] },
        { type: 'text', text: ' today' },
      ],
    };
    const total = getBlockTextLength(block);
    expect(total).toBe(22);

    const { head, tail } = splitTextBlockAtOffset(block, 11); // "Hello bold " | "world today"
    expect(extractPlainText(head)).toBe('Hello bold');
    expect(extractPlainText(tail)).toBe('world today');
    expect(tail.content?.[0].marks).toEqual([{ type: 'bold' }]);
  });

  it('prepends overflow blocks cleanly onto blank or populated pages', () => {
    const blankTarget = { type: 'doc', content: [{ type: 'paragraph' }] };
    const incoming = [
      { type: 'paragraph', content: [{ type: 'text', text: 'Overflow line' }] },
    ];

    const onBlank = prependBlocksToDoc(blankTarget, incoming);
    expect(onBlank.content).toHaveLength(1);
    expect(extractPlainText(onBlank)).toBe('Overflow line');

    const populatedTarget = {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Existing next page' }] }],
    };
    const onPopulated = prependBlocksToDoc(populatedTarget, incoming);
    expect(onPopulated.content).toHaveLength(2);
    expect(extractPlainText(onPopulated)).toBe('Overflow line\nExisting next page');
  });
});
