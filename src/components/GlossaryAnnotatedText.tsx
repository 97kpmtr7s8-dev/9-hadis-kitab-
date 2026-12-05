import React, { useMemo } from 'react';
import { splitHighlightSegments } from '../utils/formatters.ts';
import { segmentTextWithGlossary } from '../utils/glossaryMatcher.ts';
import { openGlossaryTooltip } from './GlossaryTooltipPopover.tsx';

interface GlossaryAnnotatedTextProps {
  text: string;
  highlightQuery?: string;
  enabled?: boolean;
}

/**
 * Renders Turkish hadith prose with both search query highlighting (<mark>)
 * and subtle interactive underlines on rare, archaic, or classical religious
 * terms backed by the Diyanet Hadis Sözlüğü. Clicking any underlined term
 * opens an instant floating definition tooltip.
 */
export const GlossaryAnnotatedText: React.FC<GlossaryAnnotatedTextProps> = ({
  text,
  highlightQuery = '',
  enabled = true,
}) => {
  const glossarySegments = useMemo(() => {
    if (!enabled) {
      return [{ text }];
    }
    return segmentTextWithGlossary(text);
  }, [text, enabled]);

  const renderHighlighted = (chunk: string, keyPrefix: string) => {
    if (!highlightQuery || highlightQuery.trim().length < 2) {
      return chunk;
    }
    const parts = splitHighlightSegments(chunk, highlightQuery);
    return parts.map((seg, i) =>
      seg.match ? (
        <mark
          key={`${keyPrefix}-${i}`}
          className="rounded-xs bg-[#14532D]/14 px-0.5 font-medium text-stone-950 dark:bg-emerald-500/25 dark:text-emerald-100"
        >
          {seg.text}
        </mark>
      ) : (
        <React.Fragment key={`${keyPrefix}-${i}`}>{seg.text}</React.Fragment>
      ),
    );
  };

  return (
    <>
      {glossarySegments.map((seg, idx) => {
        if (!seg.entry) {
          return (
            <React.Fragment key={`p-${idx}`}>
              {renderHighlighted(seg.text, `p-${idx}`)}
            </React.Fragment>
          );
        }

        const entry = seg.entry;
        return (
          <button
            key={`g-${idx}-${entry.id}`}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              openGlossaryTooltip(e.currentTarget, entry, seg.text);
            }}
            title={`Diyanet Hadis Sözlüğü: ${entry.term} — Anlamını görmek için tıklayın`}
            aria-label={`${seg.text} — Diyanet Hadis Sözlüğü anlamını göster`}
            className="inline cursor-pointer rounded-[2px] border-0 bg-transparent p-0 text-left font-inherit text-inherit underline decoration-dotted decoration-[#854D0E]/65 decoration-[1.5px] underline-offset-[4px] transition-colors duration-150 hover:bg-[#854D0E]/10 hover:text-[#14532D] hover:decoration-[#14532D] focus-visible:bg-[#854D0E]/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D]/60 dark:decoration-amber-400/60 dark:hover:bg-amber-900/25 dark:hover:text-emerald-300 dark:hover:decoration-emerald-400"
          >
            {renderHighlighted(seg.text, `g-${idx}`)}
          </button>
        );
      })}
    </>
  );
};
