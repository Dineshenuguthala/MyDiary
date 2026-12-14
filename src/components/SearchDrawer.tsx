import { useMemo, useState } from 'react';
import { Bookmark, Calendar, Search, X } from 'lucide-react';
import { formatShortDate } from '../lib/dateUtils';
import { extractPlainText } from '../lib/pagination';
import type { DiaryPageData } from '../types/diary';

interface SearchDrawerProps {
  open: boolean;
  pages: DiaryPageData[];
  onClose: () => void;
  onJumpToPage: (pageNumber: number) => void;
}

export function SearchDrawer({ open, pages, onClose, onJumpToPage }: SearchDrawerProps) {
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<'all' | 'bookmarks'>('all');

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return pages
      .map((p) => {
        const bodyText = extractPlainText(p.contentJson).trim();
        const stickyText = (p.stickyNotes ?? [])
          .map((s) => s.text.trim())
          .filter(Boolean)
          .join(' • ');
        const captionText = (p.images ?? [])
          .map((img) => img.caption.trim())
          .filter(Boolean)
          .join(' • ');
        const text = [bodyText, stickyText, captionText].filter(Boolean).join('\n');
        return { page: p, text };
      })
      .filter(({ page, text }) => {
        if (tab === 'bookmarks' && !page.bookmarked) return false;
        if (!q) {
          return (
            text.length > 0 ||
            page.bookmarked ||
            page.handwritingStrokes.length > 0 ||
            (page.images?.length ?? 0) > 0 ||
            (page.stickyNotes?.length ?? 0) > 0
          );
        }
        return (
          text.toLowerCase().includes(q) ||
          page.entryDate.includes(q) ||
          page.heading.toLowerCase().includes(q) ||
          `page ${page.pageNumber}`.includes(q)
        );
      });
  }, [pages, query, tab]);

  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <aside
        className="parchment-drawer"
        onClick={(e) => e.stopPropagation()}
        aria-label="Diary index and search"
      >
        <div className="drawer-head">
          <h2>Diary Index &amp; Search</h2>
          <button type="button" className="icon-close-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="drawer-search-box">
          <Search size={15} />
          <input
            type="text"
            placeholder="Search entries, words, or dates..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoFocus
          />
        </div>

        <div className="drawer-tabs">
          <button
            type="button"
            className={tab === 'all' ? 'is-active' : ''}
            onClick={() => setTab('all')}
          >
            All Pages ({pages.length})
          </button>
          <button
            type="button"
            className={tab === 'bookmarks' ? 'is-active' : ''}
            onClick={() => setTab('bookmarks')}
          >
            <Bookmark size={12} /> Bookmarks ({pages.filter((p) => p.bookmarked).length})
          </button>
        </div>

        <div className="drawer-results">
          {results.length === 0 ? (
            <p className="drawer-empty">No matching pages found.</p>
          ) : (
            results.map(({ page, text }) => (
              <button
                key={page.id}
                type="button"
                className="drawer-result-card"
                onClick={() => {
                  onJumpToPage(page.pageNumber);
                  onClose();
                }}
              >
                <div className="result-meta">
                  <span className="result-page-badge">Page {page.pageNumber}</span>
                  <span className="result-date">
                    <Calendar size={11} /> {formatShortDate(page.entryDate)}
                  </span>
                  {page.bookmarked && (
                    <Bookmark size={12} className="result-bookmark-icon" fill="currentColor" />
                  )}
                </div>
                <p className="result-snippet">
                  {text
                    ? text.slice(0, 140) + (text.length > 140 ? '…' : '')
                    : page.handwritingStrokes.length > 0
                      ? '[Freehand handwritten ink page]'
                      : '[Empty page]'}
                </p>
              </button>
            ))
          )}
        </div>
      </aside>
    </div>
  );
}
