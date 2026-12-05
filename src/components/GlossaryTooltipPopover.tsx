import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, BookOpen, Check, Copy, X } from 'lucide-react';
import { DIYANET_GLOSSARY_BY_ID } from '../data/diyanetHadithGlossary.ts';
import type { DiyanetGlossaryEntry } from '../types/glossary.ts';

interface ActiveTooltipState {
  anchorEl: HTMLElement;
  surfaceWord: string;
  entry: DiyanetGlossaryEntry;
}

type TooltipListener = (state: ActiveTooltipState | null) => void;

let currentTooltip: ActiveTooltipState | null = null;
const tooltipListeners = new Set<TooltipListener>();

function emitTooltipState() {
  for (const listener of tooltipListeners) {
    listener(currentTooltip);
  }
}

export function openGlossaryTooltip(
  anchorEl: HTMLElement,
  entry: DiyanetGlossaryEntry,
  surfaceWord: string,
): void {
  if (
    currentTooltip &&
    currentTooltip.anchorEl === anchorEl &&
    currentTooltip.entry.id === entry.id
  ) {
    currentTooltip = null;
  } else {
    currentTooltip = { anchorEl, entry, surfaceWord };
  }
  emitTooltipState();
}

export function closeGlossaryTooltip(): void {
  if (!currentTooltip) return;
  currentTooltip = null;
  emitTooltipState();
}

export function isGlossaryTooltipOpen(): boolean {
  return currentTooltip !== null;
}

export function subscribeGlossaryTooltip(listener: TooltipListener): () => void {
  tooltipListeners.add(listener);
  listener(currentTooltip);
  return () => {
    tooltipListeners.delete(listener);
  };
}

/**
 * Global singleton floating popover host for Diyanet Hadis Sözlüğü definitions.
 * Mounted once at the app root (or lazily when any tooltip opens) so tooltips
 * are never clipped by scroll containers or modal boundaries.
 */
export const GlossaryTooltipHost: React.FC = () => {
  const [active, setActive] = useState<ActiveTooltipState | null>(currentTooltip);
  const [historyStack, setHistoryStack] = useState<DiyanetGlossaryEntry[]>([]);
  const [displayedEntry, setDisplayedEntry] = useState<DiyanetGlossaryEntry | null>(null);
  const [copied, setCopied] = useState(false);

  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [position, setPosition] = useState<{
    top: number;
    left: number;
    placement: 'above' | 'below';
    arrowLeft: number;
    ready: boolean;
  }>({
    top: 0,
    left: 0,
    placement: 'below',
    arrowLeft: 24,
    ready: false,
  });

  useEffect(() => {
    return subscribeGlossaryTooltip((next) => {
      setActive(next);
      setDisplayedEntry(next?.entry ?? null);
      setHistoryStack([]);
      setCopied(false);
    });
  }, []);

  // Recalculate viewport-clamped anchor position whenever active word or entry changes
  useLayoutEffect(() => {
    if (!active || !displayedEntry) return;

    const updatePosition = () => {
      const anchor = active.anchorEl;
      if (!anchor || !document.body.contains(anchor)) {
        closeGlossaryTooltip();
        return;
      }

      const rect = anchor.getBoundingClientRect();
      // If anchor scrolled completely out of visible viewport, dismiss cleanly
      if (rect.bottom < 0 || rect.top > window.innerHeight) {
        closeGlossaryTooltip();
        return;
      }

      const popEl = popoverRef.current;
      const popWidth = popEl ? popEl.offsetWidth : Math.min(368, window.innerWidth - 24);
      const popHeight = popEl ? popEl.offsetHeight : 250;
      const margin = 12;
      const gap = 10;

      const anchorCenterX = rect.left + rect.width / 2;
      let left = anchorCenterX - popWidth / 2;
      left = Math.max(margin, Math.min(left, window.innerWidth - popWidth - margin));

      const spaceBelow = window.innerHeight - rect.bottom;
      const spaceAbove = rect.top;
      const placement: 'above' | 'below' =
        spaceBelow >= popHeight + gap + margin || spaceBelow >= spaceAbove ? 'below' : 'above';

      let top =
        placement === 'below' ? rect.bottom + gap : Math.max(margin, rect.top - popHeight - gap);

      // Final vertical clamp so tall popovers remain reachable on short screens
      top = Math.max(margin, Math.min(top, window.innerHeight - popHeight - margin));

      const arrowLeft = Math.max(18, Math.min(popWidth - 18, anchorCenterX - left));

      setPosition({ top, left, placement, arrowLeft, ready: true });
    };

    updatePosition();
    const rafId = window.requestAnimationFrame(updatePosition);

    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [active, displayedEntry]);

  // Outside click and Escape key handling (capture phase so Escape closes tooltip before parent modals)
  useEffect(() => {
    if (!active) return;

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (popoverRef.current?.contains(target)) return;
      if (active.anchorEl.contains(target)) return;
      closeGlossaryTooltip();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        closeGlossaryTooltip();
        active.anchorEl.focus?.();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown, true);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [active]);

  if (!active || !displayedEntry || typeof document === 'undefined') {
    return null;
  }

  const relatedEntries = (displayedEntry.relatedIds ?? [])
    .map((id) => DIYANET_GLOSSARY_BY_ID[id])
    .filter((item): item is DiyanetGlossaryEntry => Boolean(item && item.id !== displayedEntry.id));

  const handleSelectRelated = (nextEntry: DiyanetGlossaryEntry) => {
    setHistoryStack((prev) => [...prev, displayedEntry]);
    setDisplayedEntry(nextEntry);
    setCopied(false);
  };

  const handleBack = () => {
    setHistoryStack((prev) => {
      if (prev.length === 0) return prev;
      const nextStack = prev.slice(0, -1);
      const previousEntry = prev[prev.length - 1];
      setDisplayedEntry(previousEntry);
      setCopied(false);
      return nextStack;
    });
  };

  const handleCopyDefinition = async () => {
    const text = `${displayedEntry.term} (${displayedEntry.arabicTerm}): ${displayedEntry.shortMeaning} ${displayedEntry.explanation} — ${displayedEntry.sourceRef}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard blocked silently
    }
  };

  const isRootEntry = historyStack.length === 0;
  const showSurfaceNote =
    isRootEntry &&
    active.surfaceWord.trim().toLowerCase() !== displayedEntry.term.trim().toLowerCase();

  return createPortal(
    <div
      ref={popoverRef}
      role="dialog"
      aria-label={`Diyanet Hadis Sözlüğü: ${displayedEntry.term}`}
      style={{
        position: 'fixed',
        top: `${position.top}px`,
        left: `${position.left}px`,
        zIndex: 90,
      }}
      onClick={(e) => e.stopPropagation()}
      className={`w-[min(372px,calc(100vw-24px))] border border-stone-200/95 bg-[#FCFBF8] text-stone-900 shadow-[0_14px_38px_-10px_rgba(28,25,23,0.22)] transition-opacity duration-150 dark:border-stone-700 dark:bg-[#1E1D1A] dark:text-stone-100 dark:shadow-[0_18px_42px_-8px_rgba(0,0,0,0.65)] ${
        position.ready ? 'opacity-100' : 'opacity-0'
      }`}
    >
      {/* Directional pointer triangle */}
      <span
        aria-hidden="true"
        style={{ left: `${position.arrowLeft - 6}px` }}
        className={`pointer-events-none absolute h-3 w-3 rotate-45 border-stone-200/95 bg-[#FCFBF8] dark:border-stone-700 dark:bg-[#1E1D1A] ${
          position.placement === 'below'
            ? '-top-[7px] border-t border-l'
            : '-bottom-[7px] border-r border-b'
        }`}
      />

      {/* Top quiet metadata bar (zero pills) */}
      <div className="flex items-center justify-between gap-2 border-b border-stone-200/80 px-4 py-2.5 dark:border-stone-800">
        <div className="flex min-w-0 items-center gap-1.5 text-[11px] text-stone-500 dark:text-stone-400">
          {historyStack.length > 0 ? (
            <button
              type="button"
              onClick={handleBack}
              className="inline-flex items-center gap-1 font-medium text-[#14532D] hover:underline underline-offset-2 whitespace-nowrap shrink-0 dark:text-emerald-400"
            >
              <ArrowLeft className="h-3 w-3" aria-hidden="true" />
              <span>Geri</span>
            </button>
          ) : (
            <BookOpen
              className="h-3.5 w-3.5 shrink-0 text-[#854D0E] dark:text-amber-400"
              aria-hidden="true"
            />
          )}
          <span className="truncate font-medium text-[#854D0E] dark:text-amber-400">
            Diyanet Hadis Sözlüğü
          </span>
          <span aria-hidden="true" className="text-stone-300 dark:text-stone-600">
            ·
          </span>
          <span className="truncate">{displayedEntry.domain}</span>
        </div>

        <button
          type="button"
          onClick={closeGlossaryTooltip}
          aria-label="Sözlük penceresini kapat"
          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-stone-400 transition-colors hover:bg-stone-200/60 hover:text-stone-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] dark:text-stone-500 dark:hover:bg-stone-800 dark:hover:text-stone-200"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Headword, Arabic root & Definition Body */}
      <div className="px-4 py-3.5">
        <div className="flex items-baseline justify-between gap-3">
          <div className="min-w-0">
            <h3 className="font-display text-lg font-semibold leading-snug text-stone-900 dark:text-stone-100">
              {displayedEntry.term}
            </h3>
            <p className="mt-0.5 text-[11px] text-stone-500 dark:text-stone-400">
              <span>{displayedEntry.etymology}</span>
              {showSurfaceNote ? (
                <>
                  <span aria-hidden="true" className="mx-1.5 text-stone-300 dark:text-stone-600">
                    ·
                  </span>
                  <span>
                    Metinde: <em className="not-italic font-medium text-stone-700 dark:text-stone-300">“{active.surfaceWord}”</em>
                  </span>
                </>
              ) : null}
            </p>
          </div>

          <span
            lang="ar"
            dir="rtl"
            className="font-arabic shrink-0 text-lg leading-none text-[#14532D] dark:text-emerald-400"
          >
            {displayedEntry.arabicTerm}
          </span>
        </div>

        {/* Concise instant meaning */}
        <p className="mt-2.5 text-[13.5px] font-medium leading-relaxed text-stone-900 dark:text-stone-100">
          {displayedEntry.shortMeaning}
        </p>

        {/* Detailed Diyanet explanation */}
        <p className="mt-2 border-t border-stone-100 pt-2 text-xs leading-[1.65] text-stone-600 dark:border-stone-800/90 dark:text-stone-300">
          {displayedEntry.explanation}
        </p>

        {displayedEntry.usageNote ? (
          <p className="mt-2 bg-stone-100/75 px-2.5 py-1.5 text-[11.5px] leading-relaxed text-stone-700 dark:bg-stone-800/70 dark:text-stone-300">
            <span className="font-semibold text-stone-800 dark:text-stone-200">Not: </span>
            {displayedEntry.usageNote}
          </p>
        ) : null}

        {/* Cross-clickable Related Terms (zero pills, clean text separators) */}
        {relatedEntries.length > 0 ? (
          <div className="mt-3 flex flex-wrap items-center gap-x-1.5 gap-y-1 border-t border-stone-100 pt-2.5 text-[11.5px] dark:border-stone-800/90">
            <span className="text-stone-500 dark:text-stone-400">İlgili:</span>
            {relatedEntries.map((rel, idx) => (
              <React.Fragment key={rel.id}>
                {idx > 0 ? (
                  <span aria-hidden="true" className="text-stone-300 dark:text-stone-600">
                    ·
                  </span>
                ) : null}
                <button
                  type="button"
                  onClick={() => handleSelectRelated(rel)}
                  className="font-medium text-[#14532D] underline decoration-dotted underline-offset-2 transition-colors hover:text-[#166534] hover:decoration-solid focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] dark:text-emerald-400 dark:hover:text-emerald-300"
                >
                  {rel.term}
                </button>
              </React.Fragment>
            ))}
          </div>
        ) : null}
      </div>

      {/* Footer attribution & Copy action */}
      <div className="flex items-center justify-between gap-2 border-t border-stone-200/80 bg-[#F6F3EC]/80 px-4 py-2 text-[11px] text-stone-500 dark:border-stone-800 dark:bg-[#171614] dark:text-stone-400">
        <span className="truncate">{displayedEntry.sourceRef}</span>
        <button
          type="button"
          onClick={handleCopyDefinition}
          className="inline-flex items-center gap-1 font-medium text-stone-600 whitespace-nowrap shrink-0 transition-colors hover:text-[#14532D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] dark:text-stone-300 dark:hover:text-emerald-400"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
              <span className="text-[#14532D] dark:text-emerald-400">Kopyalandı</span>
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" aria-hidden="true" />
              <span>Kopyala</span>
            </>
          )}
        </button>
      </div>
    </div>,
    document.body,
  );
};
