import type { JSONContent } from '@tiptap/react';

export interface SplitResult {
  fittingDoc: JSONContent;
  overflowBlocks: JSONContent[];
  movedCursorToOverflow: boolean;
  /** Character offset inside overflowBlocks[0] when cursor moved to overflow */
  overflowInlineOffset: number;
  /** Block index inside overflowBlocks when cursor moved to overflow */
  overflowBlockIndex: number;
}

export interface SelectionLocation {
  blockIndex: number;
  inlineOffset: number;
}

/** Extract plain text from TipTap JSONContent for search & previews */
export function extractPlainText(node: JSONContent | undefined | null): string {
  if (!node) return '';
  if (typeof node.text === 'string') return node.text;
  if (!Array.isArray(node.content)) return '';
  return node.content
    .map((child) => extractPlainText(child))
    .join(node.type === 'doc' ? '\n' : '');
}

export function isDocEmpty(doc: JSONContent | undefined | null): boolean {
  return extractPlainText(doc).trim().length === 0;
}

/** Count total inline characters inside a TipTap JSON block */
export function getBlockTextLength(block: JSONContent): number {
  if (typeof block.text === 'string') return block.text.length;
  if (!Array.isArray(block.content)) return 0;
  let len = 0;
  for (const child of block.content) {
    if (child.type === 'hardBreak') {
      len += 1;
    } else {
      len += getBlockTextLength(child);
    }
  }
  return len;
}

/**
 * Split a textblock JSONContent at a character offset, preserving inline marks.
 */
export function splitTextBlockAtOffset(
  block: JSONContent,
  splitOffset: number
): { head: JSONContent; tail: JSONContent; trimmedLeadingChars: number } {
  const children = block.content ?? [];
  const headChildren: JSONContent[] = [];
  const tailChildren: JSONContent[] = [];

  let cursor = 0;
  for (const child of children) {
    if (child.type === 'text' && typeof child.text === 'string') {
      const len = child.text.length;
      const start = cursor;
      const end = cursor + len;
      cursor = end;

      if (end <= splitOffset) {
        headChildren.push(child);
      } else if (start >= splitOffset) {
        tailChildren.push(child);
      } else {
        const cut = splitOffset - start;
        const leftText = child.text.slice(0, cut);
        const rightText = child.text.slice(cut);
        if (leftText.length > 0) {
          headChildren.push({ ...child, text: leftText });
        }
        if (rightText.length > 0) {
          tailChildren.push({ ...child, text: rightText });
        }
      }
    } else {
      const childLen = child.type === 'hardBreak' ? 1 : getBlockTextLength(child);
      if (cursor + childLen <= splitOffset) {
        headChildren.push(child);
      } else {
        tailChildren.push(child);
      }
      cursor += childLen;
    }
  }

  // Trim trailing whitespace on head and leading whitespace on tail cleanly
  if (headChildren.length > 0) {
    const last = headChildren[headChildren.length - 1];
    if (last.type === 'text' && typeof last.text === 'string') {
      const trimmed = last.text.replace(/[ \t]+$/, '');
      if (trimmed.length === 0) {
        headChildren.pop();
      } else if (trimmed !== last.text) {
        headChildren[headChildren.length - 1] = { ...last, text: trimmed };
      }
    }
  }

  let trimmedLeadingChars = 0;
  while (tailChildren.length > 0) {
    const first = tailChildren[0];
    if (first.type === 'text' && typeof first.text === 'string') {
      const trimmed = first.text.replace(/^[ \t]+/, '');
      trimmedLeadingChars += first.text.length - trimmed.length;
      if (trimmed.length === 0) {
        tailChildren.shift();
        continue;
      }
      tailChildren[0] = { ...first, text: trimmed };
    }
    break;
  }

  const head: JSONContent = {
    type: block.type ?? 'paragraph',
    attrs: block.attrs,
    ...(headChildren.length > 0 ? { content: headChildren } : {}),
  };

  const tail: JSONContent = {
    type: block.type ?? 'paragraph',
    attrs: block.attrs,
    ...(tailChildren.length > 0 ? { content: tailChildren } : {}),
  };

  return { head, tail, trimmedLeadingChars };
}

/**
 * Snap a character index backward to a whitespace boundary when available,
 * so words are never split mid-word during pagination.
 */
export function snapToWordBoundary(text: string, maxChars: number): number {
  if (maxChars >= text.length) return text.length;
  if (maxChars <= 0) return 0;

  // If the character right at maxChars is whitespace, keep up to maxChars
  if (/\s/.test(text[maxChars])) {
    return maxChars;
  }

  for (let i = maxChars - 1; i > 0; i--) {
    if (/\s/.test(text[i])) {
      return i + 1;
    }
  }

  return 0;
}

/**
 * Prepend overflow blocks onto the next page's JSONContent, replacing a lonely
 * empty placeholder paragraph when the target page is blank.
 */
export function prependBlocksToDoc(
  targetDoc: JSONContent,
  incomingBlocks: JSONContent[]
): JSONContent {
  const existing = targetDoc.content ?? [];
  const targetIsBlank =
    existing.length === 0 ||
    (existing.length === 1 &&
      existing[0].type === 'paragraph' &&
      (!existing[0].content || existing[0].content.length === 0));

  if (targetIsBlank) {
    return {
      type: 'doc',
      content: incomingBlocks.length > 0 ? incomingBlocks : [{ type: 'paragraph' }],
    };
  }

  return {
    type: 'doc',
    content: [...incomingBlocks, ...existing],
  };
}

/**
 * Measure live ProseMirror DOM children against maxHeight and compute a deterministic
 * split without losing any text or corrupting paragraph structure.
 */
export function measureAndSplitOverflow(
  proseMirrorEl: HTMLElement,
  docJson: JSONContent,
  maxHeight: number,
  selection: SelectionLocation
): SplitResult | null {
  const blocks = docJson.content ?? [];
  if (blocks.length === 0) return null;

  // Quick check: does everything already fit? Account for any CSS transform scale on ancestor.
  const pmRect = proseMirrorEl.getBoundingClientRect();
  const scale = proseMirrorEl.offsetWidth > 0 ? pmRect.width / proseMirrorEl.offsetWidth : 1;
  let lastBottom = 0;
  const children = Array.from(proseMirrorEl.children) as HTMLElement[];
  for (const ch of children) {
    const b = (ch.getBoundingClientRect().bottom - pmRect.top) / scale;
    if (b > lastBottom) lastBottom = b;
  }

  if (lastBottom <= maxHeight + 1.5 && proseMirrorEl.scrollHeight <= maxHeight + 2) {
    return null;
  }

  // Find the first overflowing top-level block
  let overflowIdx = -1;
  for (let i = 0; i < Math.min(children.length, blocks.length); i++) {
    const chRect = children[i].getBoundingClientRect();
    const bottom = (chRect.bottom - pmRect.top) / scale;
    if (bottom > maxHeight + 1.5) {
      overflowIdx = i;
      break;
    }
  }

  if (overflowIdx === -1) return null;

  const targetEl = children[overflowIdx];
  const targetRect = targetEl.getBoundingClientRect();
  const targetTop = (targetRect.top - pmRect.top) / scale;
  const targetBlock = blocks[overflowIdx];

  // Case A: Block starts at or below the bottom boundary (e.g. Enter pressed at bottom)
  if (overflowIdx > 0 && targetTop >= maxHeight - 6) {
    const fittingBlocks = blocks.slice(0, overflowIdx);
    const overflowBlocks = blocks.slice(overflowIdx);
    const movedCursorToOverflow = selection.blockIndex >= overflowIdx;
    return {
      fittingDoc: { type: 'doc', content: fittingBlocks },
      overflowBlocks,
      movedCursorToOverflow,
      overflowBlockIndex: movedCursorToOverflow ? selection.blockIndex - overflowIdx : 0,
      overflowInlineOffset: movedCursorToOverflow ? selection.inlineOffset : 0,
    };
  }

  // Case B: Block starts inside page and wraps past maxHeight
  const blockText = extractPlainText(targetBlock);
  if (blockText.length === 0) {
    if (overflowIdx === 0) return null;
    const fittingBlocks = blocks.slice(0, overflowIdx);
    const overflowBlocks = blocks.slice(overflowIdx);
    const movedCursorToOverflow = selection.blockIndex >= overflowIdx;
    return {
      fittingDoc: { type: 'doc', content: fittingBlocks },
      overflowBlocks,
      movedCursorToOverflow,
      overflowBlockIndex: movedCursorToOverflow ? selection.blockIndex - overflowIdx : 0,
      overflowInlineOffset: 0,
    };
  }

  // Collect text nodes inside targetEl for Range measurement
  const textNodes: { node: Text; start: number; end: number }[] = [];
  const walker = document.createTreeWalker(targetEl, NodeFilter.SHOW_TEXT);
  let totalDomChars = 0;
  let currentNode = walker.nextNode();
  while (currentNode) {
    const t = currentNode as Text;
    const len = t.data.length;
    if (len > 0) {
      textNodes.push({ node: t, start: totalDomChars, end: totalDomChars + len });
      totalDomChars += len;
    }
    currentNode = walker.nextNode();
  }

  if (textNodes.length === 0) {
    if (overflowIdx === 0) return null;
    return {
      fittingDoc: { type: 'doc', content: blocks.slice(0, overflowIdx) },
      overflowBlocks: blocks.slice(overflowIdx),
      movedCursorToOverflow: selection.blockIndex >= overflowIdx,
      overflowBlockIndex: Math.max(0, selection.blockIndex - overflowIdx),
      overflowInlineOffset: selection.inlineOffset,
    };
  }

  const findDomPos = (charIndex: number): { node: Text; offset: number } => {
    const clamped = Math.max(0, Math.min(charIndex, totalDomChars));
    for (const entry of textNodes) {
      if (clamped <= entry.end) {
        return { node: entry.node, offset: clamped - entry.start };
      }
    }
    const last = textNodes[textNodes.length - 1];
    return { node: last.node, offset: last.node.data.length };
  };

  const fitsAtCharCount = (count: number): boolean => {
    if (count <= 0) return true;
    const range = document.createRange();
    const startPos = findDomPos(0);
    const endPos = findDomPos(count);
    range.setStart(startPos.node, startPos.offset);
    range.setEnd(endPos.node, endPos.offset);
    const rects = Array.from(range.getClientRects());
    if (rects.length === 0) {
      return (range.getBoundingClientRect().bottom - pmRect.top) / scale <= maxHeight + 1.5;
    }
    const maxRectBottom = Math.max(...rects.map((r) => r.bottom));
    return (maxRectBottom - pmRect.top) / scale <= maxHeight + 1.5;
  };

  // Binary search largest fitting character count
  let lo = 0;
  let hi = totalDomChars;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (fitsAtCharCount(mid)) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }

  let splitOffset = snapToWordBoundary(blockText, lo);

  // If not even the first word fits in block[overflowIdx] and we have prior blocks, move whole block
  if (splitOffset === 0 && overflowIdx > 0) {
    const movedCursorToOverflow = selection.blockIndex >= overflowIdx;
    return {
      fittingDoc: { type: 'doc', content: blocks.slice(0, overflowIdx) },
      overflowBlocks: blocks.slice(overflowIdx),
      movedCursorToOverflow,
      overflowBlockIndex: movedCursorToOverflow ? selection.blockIndex - overflowIdx : 0,
      overflowInlineOffset: movedCursorToOverflow ? selection.inlineOffset : 0,
    };
  }

  // Guard if a single giant unspaced token overflows page 0
  if (splitOffset <= 0) {
    splitOffset = Math.max(1, lo);
  }

  if (splitOffset >= blockText.length) {
    // Nothing inside this block overflows after trimming; check next block
    if (overflowIdx + 1 < blocks.length) {
      const movedCursorToOverflow = selection.blockIndex >= overflowIdx + 1;
      return {
        fittingDoc: { type: 'doc', content: blocks.slice(0, overflowIdx + 1) },
        overflowBlocks: blocks.slice(overflowIdx + 1),
        movedCursorToOverflow,
        overflowBlockIndex: movedCursorToOverflow ? selection.blockIndex - (overflowIdx + 1) : 0,
        overflowInlineOffset: movedCursorToOverflow ? selection.inlineOffset : 0,
      };
    }
    return null;
  }

  const { head, tail, trimmedLeadingChars } = splitTextBlockAtOffset(targetBlock, splitOffset);
  const fittingBlocks = [...blocks.slice(0, overflowIdx)];
  if (getBlockTextLength(head) > 0 || fittingBlocks.length === 0) {
    fittingBlocks.push(head);
  }

  const overflowBlocks = [tail, ...blocks.slice(overflowIdx + 1)];

  let movedCursorToOverflow = false;
  let overflowBlockIndex = 0;
  let overflowInlineOffset = 0;

  if (selection.blockIndex > overflowIdx) {
    movedCursorToOverflow = true;
    overflowBlockIndex = selection.blockIndex - overflowIdx;
    overflowInlineOffset = selection.inlineOffset;
  } else if (selection.blockIndex === overflowIdx && selection.inlineOffset >= splitOffset) {
    movedCursorToOverflow = true;
    overflowBlockIndex = 0;
    overflowInlineOffset = Math.max(
      0,
      selection.inlineOffset - splitOffset - trimmedLeadingChars
    );
  }

  return {
    fittingDoc: { type: 'doc', content: fittingBlocks },
    overflowBlocks,
    movedCursorToOverflow,
    overflowBlockIndex,
    overflowInlineOffset,
  };
}
