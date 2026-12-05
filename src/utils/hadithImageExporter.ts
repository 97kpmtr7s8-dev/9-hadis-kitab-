import { BOOKS_BY_ID } from '../data/booksMeta.ts';
import type { HadithRecord } from '../types/hadith.ts';
import { formatAcademicCitation } from './formatters.ts';

export type ShareCardTheme = 'parchment' | 'emerald' | 'obsidian';
export type ShareCardAspect = 'square' | 'portrait' | 'landscape';

export interface ShareImageOptions {
  theme: ShareCardTheme;
  aspect: ShareCardAspect;
  includeArabic: boolean;
}

interface ThemePalette {
  bgTop: string;
  bgBottom: string;
  outerBorder: string;
  innerBorder: string;
  accent: string;
  accentMuted: string;
  headingText: string;
  bodyText: string;
  arabicText: string;
  metaText: string;
  divider: string;
  quoteGlyph: string;
}

const PALETTES: Record<ShareCardTheme, ThemePalette> = {
  parchment: {
    bgTop: '#FCFBF8',
    bgBottom: '#F3EFE6',
    outerBorder: '#D6CEBE',
    innerBorder: '#E5DFD3',
    accent: '#14532D',
    accentMuted: '#854D0E',
    headingText: '#1C1917',
    bodyText: '#292524',
    arabicText: '#141210',
    metaText: '#57534E',
    divider: '#D8D1C5',
    quoteGlyph: 'rgba(133, 77, 14, 0.14)',
  },
  emerald: {
    bgTop: '#165B33',
    bgBottom: '#0C351D',
    outerBorder: 'rgba(212, 175, 55, 0.45)',
    innerBorder: 'rgba(212, 175, 55, 0.22)',
    accent: '#E8C872',
    accentMuted: '#D6B35C',
    headingText: '#FAF8F4',
    bodyText: '#F3EFE6',
    arabicText: '#FFFFFF',
    metaText: '#C9DBD0',
    divider: 'rgba(232, 200, 114, 0.28)',
    quoteGlyph: 'rgba(232, 200, 114, 0.14)',
  },
  obsidian: {
    bgTop: '#1D1B18',
    bgBottom: '#12110F',
    outerBorder: 'rgba(200, 162, 74, 0.42)',
    innerBorder: 'rgba(255, 255, 255, 0.08)',
    accent: '#D4AF5A',
    accentMuted: '#6EE7B7',
    headingText: '#F5F2EB',
    bodyText: '#E7E2D8',
    arabicText: '#FAF8F4',
    metaText: '#A8A29E',
    divider: 'rgba(212, 175, 90, 0.26)',
    quoteGlyph: 'rgba(212, 175, 90, 0.12)',
  },
};

const DIMENSIONS: Record<ShareCardAspect, { width: number; height: number }> = {
  square: { width: 1080, height: 1080 },
  portrait: { width: 1080, height: 1350 },
  landscape: { width: 1280, height: 720 },
};

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const paragraphs = text.replace(/\r/g, '').split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;

    let current = words[0];
    for (let i = 1; i < words.length; i++) {
      const candidate = `${current} ${words[i]}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        current = words[i];
      }
    }
    lines.push(current);
  }

  return lines;
}

function truncateLinesToFit(
  ctx: CanvasRenderingContext2D,
  lines: string[],
  maxLines: number,
  maxWidth: number,
): string[] {
  if (lines.length <= maxLines) return lines;
  const trimmed = lines.slice(0, Math.max(1, maxLines));
  let last = trimmed[trimmed.length - 1].replace(/[.,;:\s]+$/, '');
  while (last.length > 8 && ctx.measureText(`${last}…`).width > maxWidth) {
    const parts = last.split(/\s+/);
    if (parts.length <= 1) {
      last = last.slice(0, -2);
    } else {
      parts.pop();
      last = parts.join(' ');
    }
  }
  trimmed[trimmed.length - 1] = `${last}…`;
  return trimmed;
}

function drawCornerOrnaments(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
) {
  const len = 26;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;

  // Top-left
  ctx.beginPath();
  ctx.moveTo(x, y + len);
  ctx.lineTo(x, y);
  ctx.lineTo(x + len, y);
  ctx.stroke();

  // Top-right
  ctx.beginPath();
  ctx.moveTo(x + w - len, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + len);
  ctx.stroke();

  // Bottom-left
  ctx.beginPath();
  ctx.moveTo(x, y + h - len);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x + len, y + h);
  ctx.stroke();

  // Bottom-right
  ctx.beginPath();
  ctx.moveTo(x + w - len, y + h);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x + w, y + h - len);
  ctx.stroke();

  ctx.restore();
}

/**
 * Renders a museum-editorial high-resolution archival hadith card onto an HTML5 Canvas.
 */
export async function renderHadithShareCanvas(
  hadith: HadithRecord,
  options: ShareImageOptions,
): Promise<HTMLCanvasElement> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed with fallback fonts if font loading throws
    }
  }

  const { width, height } = DIMENSIONS[options.aspect];
  const palette = PALETTES[options.theme];
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Tarayıcı görsel oluşturma bağlamını başlatamadı.');
  }

  // 1. Subtle archival background gradient
  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, palette.bgTop);
  grad.addColorStop(1, palette.bgBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // 2. Museum double hairline frame & corner marks
  const framePad = options.aspect === 'landscape' ? 38 : 48;
  const innerPad = framePad + 12;

  ctx.strokeStyle = palette.outerBorder;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(framePad, framePad, width - framePad * 2, height - framePad * 2);

  ctx.strokeStyle = palette.innerBorder;
  ctx.lineWidth = 1;
  ctx.strokeRect(innerPad, innerPad, width - innerPad * 2, height - innerPad * 2);

  drawCornerOrnaments(
    ctx,
    framePad - 5,
    framePad - 5,
    width - (framePad - 5) * 2,
    height - (framePad - 5) * 2,
    palette.accent,
  );

  // Layout geometry
  const contentPadX = options.aspect === 'landscape' ? 96 : 102;
  const maxTextWidth = width - contentPadX * 2;
  const headerY = innerPad + (options.aspect === 'landscape' ? 50 : 62);
  const footerBaselineY = height - innerPad - (options.aspect === 'landscape' ? 38 : 48);

  const bookMeta = BOOKS_BY_ID[hadith.bookId];
  const citation = formatAcademicCitation(hadith);
  const sectionLabel = (hadith.sectionNameTr || hadith.sectionName || 'Genel Bölüm').trim();

  // 3. Top Archival Kicker Row
  ctx.save();
  ctx.direction = 'ltr';
  ctx.textBaseline = 'alphabetic';

  ctx.fillStyle = palette.accent;
  ctx.font = `600 ${options.aspect === 'landscape' ? 18 : 20}px "Plus Jakarta Sans", sans-serif`;
  ctx.textAlign = 'left';
  ctx.fillText(
    `${hadith.bookTitle.toUpperCase()}  ·  HADİS NO: ${hadith.hadithNumber}`,
    contentPadX,
    headerY,
  );

  if (bookMeta?.arabicTitle) {
    ctx.direction = 'rtl';
    ctx.fillStyle = palette.accentMuted;
    ctx.font = `400 ${options.aspect === 'landscape' ? 24 : 26}px "Amiri", Georgia, serif`;
    ctx.textAlign = 'right';
    ctx.fillText(bookMeta.arabicTitle, width - contentPadX, headerY + 2);
  }
  ctx.restore();

  // Subtle horizontal divider below header
  const headerDividerY = headerY + (options.aspect === 'landscape' ? 24 : 28);
  ctx.strokeStyle = palette.divider;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(contentPadX, headerDividerY);
  ctx.lineTo(width - contentPadX, headerDividerY);
  ctx.stroke();

  // Subtle decorative opening quote mark
  ctx.save();
  ctx.fillStyle = palette.quoteGlyph;
  ctx.font = `600 ${options.aspect === 'landscape' ? 110 : 140}px "Cormorant Garamond", Georgia, serif`;
  ctx.textAlign = 'left';
  ctx.fillText('“', contentPadX - 16, headerDividerY + (options.aspect === 'landscape' ? 92 : 114));
  ctx.restore();

  // 4. Footer Citation Strip (measured first so we know exact available vertical budget)
  const footerDividerY = footerBaselineY - (options.aspect === 'landscape' ? 54 : 66);

  ctx.strokeStyle = palette.divider;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(contentPadX, footerDividerY);
  ctx.lineTo(width - contentPadX, footerDividerY);
  ctx.stroke();

  ctx.save();
  ctx.direction = 'ltr';
  ctx.textAlign = 'left';
  ctx.fillStyle = palette.headingText;
  ctx.font = `600 ${options.aspect === 'landscape' ? 22 : 25}px "Cormorant Garamond", Georgia, serif`;
  ctx.fillText(citation, contentPadX, footerDividerY + (options.aspect === 'landscape' ? 32 : 38));

  ctx.fillStyle = palette.metaText;
  ctx.font = `500 ${options.aspect === 'landscape' ? 14 : 16}px "Plus Jakarta Sans", sans-serif`;
  const subMeta = `${sectionLabel}${hadith.grades?.[0]?.grade ? `  ·  ${hadith.grades[0].grade}` : ''}`;
  const clippedMeta =
    ctx.measureText(subMeta).width > maxTextWidth * 0.68
      ? `${subMeta.slice(0, 56).trimEnd()}…`
      : subMeta;
  ctx.fillText(clippedMeta, contentPadX, footerBaselineY + 4);

  ctx.textAlign = 'right';
  ctx.fillStyle = palette.accent;
  ctx.font = `600 ${options.aspect === 'landscape' ? 15 : 17}px "Cormorant Garamond", Georgia, serif`;
  ctx.fillText("KÜTÜB-İ TİS'A ARŞİVİ", width - contentPadX, footerBaselineY + 4);
  ctx.restore();

  // 5. Auto-fit Body Region (Vocalized Arabic + Turkish Prose)
  const bodyTop = headerDividerY + (options.aspect === 'landscape' ? 28 : 40);
  const bodyBottom = footerDividerY - (options.aspect === 'landscape' ? 26 : 36);
  const availableHeight = bodyBottom - bodyTop;

  const hasArabic = Boolean(options.includeArabic && hadith.textAr && hadith.textAr.trim().length > 0);
  const cleanAr = (hadith.textAr ?? '').replace(/\s+/g, ' ').trim();
  const cleanTr = hadith.textTr.replace(/\s+/g, ' ').trim();

  // Adaptive scale tiers (largest readable first, stepping down cleanly for long hadiths)
  const scaleTiers =
    options.aspect === 'landscape'
      ? [
          { arSize: 30, arLine: 52, trSize: 27, trLine: 40, gap: 28 },
          { arSize: 26, arLine: 45, trSize: 23, trLine: 34, gap: 24 },
          { arSize: 23, arLine: 39, trSize: 20, trLine: 30, gap: 20 },
          { arSize: 20, arLine: 34, trSize: 18, trLine: 26, gap: 16 },
        ]
      : options.aspect === 'portrait'
        ? [
            { arSize: 38, arLine: 68, trSize: 34, trLine: 52, gap: 44 },
            { arSize: 33, arLine: 58, trSize: 29, trLine: 45, gap: 36 },
            { arSize: 28, arLine: 50, trSize: 25, trLine: 39, gap: 30 },
            { arSize: 24, arLine: 42, trSize: 22, trLine: 34, gap: 24 },
            { arSize: 21, arLine: 36, trSize: 19, trLine: 29, gap: 20 },
          ]
        : [
            { arSize: 34, arLine: 60, trSize: 31, trLine: 47, gap: 38 },
            { arSize: 30, arLine: 52, trSize: 27, trLine: 41, gap: 32 },
            { arSize: 26, arLine: 45, trSize: 23, trLine: 35, gap: 26 },
            { arSize: 22, arLine: 38, trSize: 20, trLine: 30, gap: 20 },
            { arSize: 19, arLine: 33, trSize: 18, trLine: 27, gap: 18 },
          ];

  let chosen = scaleTiers[scaleTiers.length - 1];
  let arLines: string[] = [];
  let trLines: string[] = [];

  for (const tier of scaleTiers) {
    let currAr: string[] = [];
    if (hasArabic) {
      ctx.font = `400 ${tier.arSize}px "Amiri", "Traditional Arabic", serif`;
      currAr = wrapLines(ctx, cleanAr, maxTextWidth);
    }

    ctx.font = `500 ${tier.trSize}px "Cormorant Garamond", Georgia, serif`;
    const currTr = wrapLines(ctx, cleanTr, maxTextWidth);

    const arBlockH = currAr.length > 0 ? currAr.length * tier.arLine : 0;
    const trBlockH = currTr.length * tier.trLine;
    const totalH = arBlockH + trBlockH + (currAr.length > 0 ? tier.gap : 0);

    chosen = tier;
    arLines = currAr;
    trLines = currTr;
    if (totalH <= availableHeight) {
      break;
    }
  }

  // If even the smallest tier exceeds availableHeight (e.g. very long multi-page hadith),
  // cleanly balance and truncate with an ellipsis so nothing ever overflows the frame.
  const totalUnclippedH =
    arLines.length * chosen.arLine +
    trLines.length * chosen.trLine +
    (arLines.length > 0 ? chosen.gap : 0);

  if (totalUnclippedH > availableHeight) {
    if (hasArabic && arLines.length > 0) {
      const maxArHeight = Math.floor((availableHeight - chosen.gap) * 0.44);
      const maxArLines = Math.max(2, Math.floor(maxArHeight / chosen.arLine));
      ctx.font = `400 ${chosen.arSize}px "Amiri", "Traditional Arabic", serif`;
      arLines = truncateLinesToFit(ctx, arLines, maxArLines, maxTextWidth);
    }
    const usedByAr = arLines.length > 0 ? arLines.length * chosen.arLine + chosen.gap : 0;
    const maxTrLines = Math.max(2, Math.floor((availableHeight - usedByAr) / chosen.trLine));
    ctx.font = `500 ${chosen.trSize}px "Cormorant Garamond", Georgia, serif`;
    trLines = truncateLinesToFit(ctx, trLines, maxTrLines, maxTextWidth);
  }

  const finalContentH =
    arLines.length * chosen.arLine +
    trLines.length * chosen.trLine +
    (arLines.length > 0 ? chosen.gap : 0);

  let cursorY = bodyTop + Math.max(0, (availableHeight - finalContentH) / 2);

  // Draw vocalized Arabic matn (RTL)
  if (arLines.length > 0) {
    ctx.save();
    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.fillStyle = palette.arabicText;
    ctx.font = `400 ${chosen.arSize}px "Amiri", "Traditional Arabic", serif`;

    for (const line of arLines) {
      ctx.fillText(line, width - contentPadX, cursorY);
      cursorY += chosen.arLine;
    }
    ctx.restore();

    // Small centered gold ornamental separator between Arabic and Turkish
    const midY = cursorY + chosen.gap * 0.42;
    const ruleW = 72;
    ctx.save();
    ctx.strokeStyle = palette.divider;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(width / 2 - ruleW, midY);
    ctx.lineTo(width / 2 + ruleW, midY);
    ctx.stroke();

    ctx.fillStyle = palette.accent;
    ctx.beginPath();
    ctx.arc(width / 2, midY, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    cursorY += chosen.gap;
  }

  // Draw Turkish translation (LTR)
  ctx.save();
  ctx.direction = 'ltr';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = palette.bodyText;
  ctx.font = `500 ${chosen.trSize}px "Cormorant Garamond", Georgia, serif`;

  for (const line of trLines) {
    ctx.fillText(line, contentPadX, cursorY);
    cursorY += chosen.trLine;
  }
  ctx.restore();

  return canvas;
}

export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error('PNG görseli oluşturulamadı.'));
      }
    }, 'image/png');
  });
}

export function buildHadithImageFilename(hadith: HadithRecord): string {
  const safeBook = hadith.bookId.replace(/[^a-z0-9-]/gi, '').toLowerCase() || 'hadis';
  return `${safeBook}-${hadith.hadithNumber}-hadis.png`;
}
