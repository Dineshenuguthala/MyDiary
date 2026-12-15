import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { EditorContent, useEditor, type JSONContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import { FountainInkExtension } from '../editor/fountainInkPlugin';
import { BOOK_METRICS, INK_PALETTE } from '../lib/ink';
import {
  measureAndSplitOverflow,
  type SelectionLocation,
  type SplitResult,
} from '../lib/pagination';
import { transliterateTenglishWord } from '../lib/tenglishToTelugu';
import type { InkColor, ScriptMode } from '../types/diary';

export interface PageEditorHandle {
  focusAt: (blockIndex: number, inlineOffset: number) => void;
  focusEnd: () => void;
  setDictationInterim: (text: string) => void;
  appendDictatedText: (text: string) => void;
  syncExternalContent: (content: JSONContent) => void;
  checkOverflowNow: () => void;
}

interface PageEditorProps {
  pageNumber: number;
  content: JSONContent;
  inkColor: InkColor;
  scriptMode: ScriptMode;
  isEditable: boolean;
  isActivePage: boolean;
  placeholder?: string;
  onChangeContent: (pageNumber: number, content: JSONContent) => void;
  onOverflow: (pageNumber: number, split: SplitResult) => void;
  onFocusPage: (pageNumber: number) => void;
  onCursorMove: (info: {
    pageNumber: number;
    clientX: number;
    clientY: number;
    active: boolean;
    typed: boolean;
  }) => void;
  onBackspaceAtStart: (pageNumber: number) => void;
}

/** Map ProseMirror absolute `from` position to (blockIndex, inlineOffset) */
function getSelectionLocation(doc: any, from: number): SelectionLocation {
  let blockIndex = 0;
  let inlineOffset = 0;
  let running = 0;

  for (let i = 0; i < doc.childCount; i++) {
    const child = doc.child(i);
    const start = running;
    const end = running + child.nodeSize;
    if (from >= start && from <= end) {
      blockIndex = i;
      inlineOffset = Math.max(0, from - start - 1);
      break;
    }
    running = end;
  }

  return { blockIndex, inlineOffset };
}

/** Convert (blockIndex, inlineOffset) back to a valid ProseMirror `pos` */
function resolveBlockPosition(doc: any, blockIndex: number, inlineOffset: number): number {
  const safeIdx = Math.max(0, Math.min(blockIndex, doc.childCount - 1));
  let pos = 0;
  for (let i = 0; i < safeIdx; i++) {
    pos += doc.child(i).nodeSize;
  }
  const targetChild = doc.child(safeIdx);
  const maxInner = Math.max(0, targetChild.content.size);
  const inner = Math.max(0, Math.min(inlineOffset, maxInner));
  return Math.min(doc.content.size, pos + 1 + inner);
}

export const PageEditor = forwardRef<PageEditorHandle, PageEditorProps>(
  function PageEditor(
    {
      pageNumber,
      content,
      inkColor,
      scriptMode,
      isEditable,
      isActivePage,
      placeholder,
      onChangeContent,
      onOverflow,
      onFocusPage,
      onCursorMove,
      onBackspaceAtStart,
    },
    ref
  ) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const isApplyingSplitRef = useRef(false);
    const dictationRangeRef = useRef<{ from: number; to: number } | null>(null);
    const lastContentJsonRef = useRef<string>(JSON.stringify(content));
    const lastTypedAtRef = useRef(0);
    const scriptModeRef = useRef<ScriptMode>(scriptMode);
    const [teluguHint, setTeluguHint] = useState<{
      latin: string;
      telugu: string;
      top: number;
      left: number;
    } | null>(null);

    useEffect(() => {
      scriptModeRef.current = scriptMode;
    }, [scriptMode]);

    const reportCursor = useCallback(
      (editorInstance: any, typed: boolean) => {
        if (!editorInstance || editorInstance.isDestroyed || !editorInstance.isFocused) return;
        try {
          const { from } = editorInstance.state.selection;
          const coords = editorInstance.view.coordsAtPos(from);
          onCursorMove({
            pageNumber,
            clientX: coords.left,
            clientY: coords.bottom,
            active: true,
            typed,
          });
        } catch {
          // Ignore transient pos resolution errors during DOM updates
        }
      },
      [onCursorMove, pageNumber]
    );

    const runOverflowCheck = useCallback(
      (editorInstance: any) => {
        if (!editorInstance || editorInstance.isDestroyed || isApplyingSplitRef.current) return;
        const pmEl = editorInstance.view.dom as HTMLElement;
        const docJson = editorInstance.getJSON();
        const selectionLoc = getSelectionLocation(
          editorInstance.state.doc,
          editorInstance.state.selection.from
        );

        const split = measureAndSplitOverflow(
          pmEl,
          docJson,
          BOOK_METRICS.writingHeight,
          selectionLoc
        );

        if (split) {
          isApplyingSplitRef.current = true;
          try {
            const fitJsonStr = JSON.stringify(split.fittingDoc);
            lastContentJsonRef.current = fitJsonStr;
            editorInstance
              .chain()
              .setMeta('skipInkAnimation', true)
              .setContent(split.fittingDoc, { emitUpdate: false })
              .run();
            onOverflow(pageNumber, split);
          } finally {
            window.setTimeout(() => {
              isApplyingSplitRef.current = false;
            }, 0);
          }
        }
      },
      [onOverflow, pageNumber]
    );

    const editor = useEditor({
      extensions: [
        StarterKit.configure({
          heading: { levels: [2, 3] },
          codeBlock: false,
          horizontalRule: false,
        }),
        Placeholder.configure({
          placeholder: placeholder ?? '',
        }),
        FountainInkExtension,
      ],
      content,
      editable: isEditable,
      editorProps: {
        attributes: {
          class: 'diary-prosemirror',
          spellcheck: 'true',
          'aria-label': `Diary page ${pageNumber}`,
        },
        handleTextInput(view, from, to, text) {
          if (scriptModeRef.current === 'telugu' && /^[\s.,!?;:)\]]$/.test(text) && from === to) {
            const $from = view.state.doc.resolve(from);
            const textBefore = $from.parent.textBetween(
              0,
              $from.parentOffset,
              undefined,
              '\ufffc'
            );
            const match = textBefore.match(/([A-Za-z]+)$/);
            if (match) {
              const latinWord = match[1];
              const teluguWord = transliterateTenglishWord(latinWord);
              const wordStart = from - latinWord.length;
              const tr = view.state.tr.insertText(teluguWord + text, wordStart, to);
              view.dispatch(tr);
              setTeluguHint(null);
              lastTypedAtRef.current = Date.now();
              return true;
            }
          }
          return false;
        },
        handleKeyDown(view, event) {
          if (event.key === 'Backspace') {
            const { from, empty } = view.state.selection;
            if (empty && from <= 1 && pageNumber > 1) {
              event.preventDefault();
              onBackspaceAtStart(pageNumber);
              return true;
            }
          }
          if (event.key === 'Enter' && scriptModeRef.current === 'telugu') {
            const { from, to } = view.state.selection;
            if (from === to) {
              const $from = view.state.doc.resolve(from);
              const textBefore = $from.parent.textBetween(
                0,
                $from.parentOffset,
                undefined,
                '\ufffc'
              );
              const match = textBefore.match(/([A-Za-z]+)$/);
              if (match) {
                const latinWord = match[1];
                const teluguWord = transliterateTenglishWord(latinWord);
                const wordStart = from - latinWord.length;
                view.dispatch(view.state.tr.insertText(teluguWord, wordStart, to));
                setTeluguHint(null);
              }
            }
          }
          if (event.key.length === 1 || event.key === 'Enter') {
            lastTypedAtRef.current = Date.now();
          }
          return false;
        },
      },
      onFocus({ editor: ed }) {
        onFocusPage(pageNumber);
        reportCursor(ed, false);
      },
      onBlur() {
        setTeluguHint(null);
        onCursorMove({
          pageNumber,
          clientX: 0,
          clientY: 0,
          active: false,
          typed: false,
        });
      },
      onSelectionUpdate({ editor: ed }) {
        if (ed.isFocused) {
          const typedRecently = Date.now() - lastTypedAtRef.current < 160;
          reportCursor(ed, typedRecently);
        }
      },
      onUpdate({ editor: ed }) {
        if (isApplyingSplitRef.current) return;
        const json = ed.getJSON();
        const serialized = JSON.stringify(json);
        lastContentJsonRef.current = serialized;
        onChangeContent(pageNumber, json);

        if (scriptModeRef.current === 'telugu' && ed.isFocused && containerRef.current) {
          const { from } = ed.state.selection;
          const $from = ed.state.doc.resolve(from);
          const before = $from.parent.textBetween(0, $from.parentOffset, undefined, '\ufffc');
          const m = before.match(/([A-Za-z]+)$/);
          if (m) {
            try {
              const coords = ed.view.coordsAtPos(from);
              const cRect = containerRef.current.getBoundingClientRect();
              const scale =
                containerRef.current.offsetWidth > 0
                  ? cRect.width / containerRef.current.offsetWidth
                  : 1;
              setTeluguHint({
                latin: m[1],
                telugu: transliterateTenglishWord(m[1]),
                left: Math.max(0, Math.min(260, (coords.left - cRect.left) / scale)),
                top: Math.max(0, (coords.top - cRect.top) / scale - 28),
              });
            } catch {
              setTeluguHint(null);
            }
          } else {
            setTeluguHint(null);
          }
        } else {
          setTeluguHint(null);
        }

        const typedRecently = Date.now() - lastTypedAtRef.current < 180;
        reportCursor(ed, typedRecently);

        requestAnimationFrame(() => {
          runOverflowCheck(ed);
        });
      },
    });

    // Keep editable flag in sync when toggling Freehand vs Type mode
    useEffect(() => {
      if (editor && !editor.isDestroyed) {
        editor.setEditable(isEditable);
      }
    }, [editor, isEditable]);

    // Sync external content changes (e.g. from cascade overflow or Supabase cloud sync)
    useEffect(() => {
      if (!editor || editor.isDestroyed || isApplyingSplitRef.current || dictationRangeRef.current) return;
      const incoming = JSON.stringify(content);
      if (incoming !== lastContentJsonRef.current) {
        lastContentJsonRef.current = incoming;
        isApplyingSplitRef.current = true;
        try {
          editor
            .chain()
            .setMeta('skipInkAnimation', true)
            .setContent(content, { emitUpdate: false })
            .run();
        } finally {
          window.setTimeout(() => {
            isApplyingSplitRef.current = false;
            requestAnimationFrame(() => runOverflowCheck(editor));
          }, 0);
        }
      }
    }, [content, editor, runOverflowCheck]);

    useImperativeHandle(
      ref,
      () => ({
        focusAt(blockIndex: number, inlineOffset: number) {
          if (!editor || editor.isDestroyed) return;
          const pos = resolveBlockPosition(editor.state.doc, blockIndex, inlineOffset);
          editor.commands.focus(pos);
          requestAnimationFrame(() => reportCursor(editor, false));
        },
        focusEnd() {
          if (!editor || editor.isDestroyed) return;
          editor.commands.focus('end');
          requestAnimationFrame(() => reportCursor(editor, false));
        },
        setDictationInterim(text: string) {
          if (!editor || editor.isDestroyed) return;
          if (!editor.isEditable) editor.setEditable(true);
          const clean = text.trim();
          const { doc } = editor.state;
          const maxPos = Math.max(1, doc.content.size - 1);

          isApplyingSplitRef.current = true;
          try {
            if (dictationRangeRef.current) {
              const from = Math.max(1, Math.min(dictationRangeRef.current.from, maxPos));
              const to = Math.max(from, Math.min(dictationRangeRef.current.to, maxPos));
              if (!clean) {
                if (to > from) {
                  editor.view.dispatch(
                    editor.state.tr
                      .delete(from, to)
                      .setMeta('addToHistory', false)
                      .setMeta('skipInkAnimation', true)
                  );
                }
                dictationRangeRef.current = null;
              } else {
                const prevChar = from > 1 ? doc.textBetween(Math.max(0, from - 1), from) : '';
                const needsSpace = prevChar.length > 0 && !/\s/.test(prevChar);
                const inserted = (needsSpace ? ' ' : '') + clean;
                editor.view.dispatch(
                  editor.state.tr
                    .insertText(inserted, from, to)
                    .setMeta('addToHistory', false)
                    .setMeta('skipInkAnimation', true)
                );
                dictationRangeRef.current = { from, to: from + inserted.length };
              }
            } else if (clean) {
              const prevChar = maxPos > 1 ? doc.textBetween(Math.max(0, maxPos - 1), maxPos) : '';
              const needsSpace = prevChar.length > 0 && !/\s/.test(prevChar);
              const inserted = (needsSpace ? ' ' : '') + clean;
              editor.view.dispatch(
                editor.state.tr
                  .insertText(inserted, maxPos, maxPos)
                  .setMeta('addToHistory', false)
                  .setMeta('skipInkAnimation', true)
              );
              dictationRangeRef.current = { from: maxPos, to: maxPos + inserted.length };
            }
          } finally {
            isApplyingSplitRef.current = false;
          }
          requestAnimationFrame(() => reportCursor(editor, true));
        },
        appendDictatedText(text: string) {
          if (!editor || editor.isDestroyed) return;
          if (!editor.isEditable) editor.setEditable(true);
          const clean = text.trim();
          const { doc } = editor.state;
          const maxPos = Math.max(1, doc.content.size - 1);
          lastTypedAtRef.current = Date.now();

          if (dictationRangeRef.current) {
            const from = Math.max(1, Math.min(dictationRangeRef.current.from, maxPos));
            const to = Math.max(from, Math.min(dictationRangeRef.current.to, maxPos));
            dictationRangeRef.current = null;
            if (!clean) {
              if (to > from) {
                editor.chain().deleteRange({ from, to }).run();
              }
              return;
            }
            const prevChar = from > 1 ? doc.textBetween(Math.max(0, from - 1), from) : '';
            const needsSpace = prevChar.length > 0 && !/\s/.test(prevChar);
            editor
              .chain()
              .focus()
              .insertContentAt({ from, to }, (needsSpace ? ' ' : '') + clean)
              .run();
            requestAnimationFrame(() => reportCursor(editor, true));
            return;
          }

          if (!clean) return;
          const prevChar = maxPos > 1 ? doc.textBetween(Math.max(0, maxPos - 1), maxPos) : '';
          const needsSpace = prevChar.length > 0 && !/\s/.test(prevChar);
          editor
            .chain()
            .focus('end')
            .insertContent((needsSpace ? ' ' : '') + clean)
            .run();
          requestAnimationFrame(() => reportCursor(editor, true));
        },
        syncExternalContent(nextContent: JSONContent) {
          if (!editor || editor.isDestroyed) return;
          dictationRangeRef.current = null;
          const serialized = JSON.stringify(nextContent);
          lastContentJsonRef.current = serialized;
          isApplyingSplitRef.current = true;
          try {
            editor
              .chain()
              .setMeta('skipInkAnimation', true)
              .setContent(nextContent, { emitUpdate: false })
              .run();
          } finally {
            window.setTimeout(() => {
              isApplyingSplitRef.current = false;
              requestAnimationFrame(() => runOverflowCheck(editor));
            }, 0);
          }
        },
        checkOverflowNow() {
          if (editor) runOverflowCheck(editor);
        },
      }),
      [editor, reportCursor, runOverflowCheck]
    );

    const ink = INK_PALETTE[inkColor];

    return (
      <div
        ref={containerRef}
        className={`page-editor-wrap ${isActivePage ? 'is-active-editor' : ''}`}
        style={
          {
            '--ink-color': ink.color,
            '--ink-wet-color': ink.wetColor,
            '--ink-halo': ink.halo,
          } as React.CSSProperties
        }
        onMouseDown={(e) => {
          // Prevent StPageFlip from intercepting clicks/text selection inside writing area
          e.stopPropagation();
        }}
        onTouchStart={(e) => {
          e.stopPropagation();
        }}
      >
        <EditorContent editor={editor} className="diary-editor-root" />
        {scriptMode === 'telugu' && teluguHint && (
          <div
            className="tenglish-live-preview"
            style={{ top: `${teluguHint.top}px`, left: `${teluguHint.left}px` }}
            aria-live="polite"
          >
            <span className="tenglish-latin">{teluguHint.latin}</span>
            <span className="tenglish-arrow">→</span>
            <span className="tenglish-telugu">{teluguHint.telugu}</span>
          </div>
        )}
      </div>
    );
  }
);
