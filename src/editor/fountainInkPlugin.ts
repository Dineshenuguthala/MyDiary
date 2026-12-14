import { Extension } from '@tiptap/react';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

interface FreshInkSpan {
  from: number;
  to: number;
  expiresAt: number;
  seed: number;
}

interface FountainInkState {
  spans: FreshInkSpan[];
}

export const fountainInkPluginKey = new PluginKey<FountainInkState>('fountainInk');

const INK_DRY_MS = 560;

export const FountainInkExtension = Extension.create({
  name: 'fountainInk',

  addProseMirrorPlugins() {
    let cleanupTimer: number | null = null;

    return [
      new Plugin<FountainInkState>({
        key: fountainInkPluginKey,

        state: {
          init: () => ({ spans: [] }),
          apply(tr, value) {
            const now = Date.now();
            // Map existing non-expired spans across document edits
            let spans = value.spans
              .filter((s) => s.expiresAt > now)
              .map((s) => ({
                ...s,
                from: tr.mapping.map(s.from, 1),
                to: tr.mapping.map(s.to, -1),
              }))
              .filter((s) => s.from < s.to);

            if (tr.getMeta('clearFreshInk')) {
              return { spans: [] };
            }

            if (tr.docChanged && !tr.getMeta('skipInkAnimation')) {
              const newSpans: FreshInkSpan[] = [];
              tr.steps.forEach((step, idx) => {
                const stepMap = step.getMap();
                stepMap.forEach((_oldStart, _oldEnd, newStart, newEnd) => {
                  if (newEnd > newStart && newEnd - newStart <= 16) {
                    // Map through subsequent steps in the same transaction
                    let mappedFrom = newStart;
                    let mappedTo = newEnd;
                    for (let j = idx + 1; j < tr.steps.length; j++) {
                      const nextMap = tr.steps[j].getMap();
                      mappedFrom = nextMap.map(mappedFrom, 1);
                      mappedTo = nextMap.map(mappedTo, -1);
                    }
                    // Animate character-by-character for progressive ink flow
                    for (let pos = mappedFrom; pos < mappedTo; pos++) {
                      const node = tr.doc.nodeAt(pos);
                      if (node && node.isText) {
                        newSpans.push({
                          from: pos,
                          to: pos + 1,
                          expiresAt: now + INK_DRY_MS,
                          seed: ((pos * 19 + now) % 7) + 1,
                        });
                      }
                    }
                  }
                });
              });
              spans = [...spans, ...newSpans];
            }

            return { spans };
          },
        },

        props: {
          decorations(state) {
            const pluginState = fountainInkPluginKey.getState(state);
            if (!pluginState || pluginState.spans.length === 0) {
              return DecorationSet.empty;
            }
            const now = Date.now();
            const decos: Decoration[] = [];
            for (const s of pluginState.spans) {
              if (s.expiresAt > now && s.from < s.to && s.to <= state.doc.content.size) {
                decos.push(
                  Decoration.inline(s.from, s.to, {
                    class: `ink-fresh-char ink-var-${s.seed}`,
                  })
                );
              }
            }
            return DecorationSet.create(state.doc, decos);
          },
        },

        view(editorView) {
          const scheduleCleanup = () => {
            if (cleanupTimer !== null) {
              window.clearTimeout(cleanupTimer);
              cleanupTimer = null;
            }
            const st = fountainInkPluginKey.getState(editorView.state);
            if (!st || st.spans.length === 0) return;

            const soonest = Math.min(...st.spans.map((s) => s.expiresAt));
            const wait = Math.max(40, soonest - Date.now() + 20);
            cleanupTimer = window.setTimeout(() => {
              cleanupTimer = null;
              if (!editorView.isDestroyed) {
                const tr = editorView.state.tr.setMeta('pruneInk', true);
                editorView.dispatch(tr);
              }
            }, wait);
          };

          return {
            update(view, prevState) {
              if (view.state.doc !== prevState.doc || fountainInkPluginKey.getState(view.state)?.spans.length) {
                scheduleCleanup();
              }
            },
            destroy() {
              if (cleanupTimer !== null) {
                window.clearTimeout(cleanupTimer);
                cleanupTimer = null;
              }
            },
          };
        },
      }),
    ];
  },
});
