import { jsPDF } from 'jspdf';
import { BOOKS_BY_ID } from '../data/booksMeta.ts';
import type {
  HadithIsnadNetworkResponse,
  HadithRecord,
  HadithVariantsResponse,
  IsnadGraphEdge,
  IsnadGraphNode,
} from '../types/hadith.ts';
import { formatAcademicCitation } from './formatters.ts';

export interface HadithPdfExportInput {
  hadith: HadithRecord;
  userNote?: string;
  isnadNetwork?: HadithIsnadNetworkResponse | null;
  variantsData?: HadithVariantsResponse | null;
}

// A4 at ~200 DPI (210mm x 297mm -> 1654 x 2339 px)
const PAGE_W = 1654;
const PAGE_H = 2339;
const FRAME_INSET = 52;
const MARGIN_X = 112;
const CONTENT_W = PAGE_W - MARGIN_X * 2;
const CONTENT_TOP_FIRST = 104;
const CONTENT_TOP_NEXT = 158;
const CONTENT_BOTTOM = 2190;
const FOOTER_RULE_Y = 2224;
const FOOTER_TEXT_Y = 2258;

const COLORS = {
  paper: '#FCFBF8',
  panelBg: '#F6F3EC',
  noteBg: '#F8F4EA',
  outerBorder: '#D6CEBE',
  innerBorder: '#E7E1D6',
  divider: '#DDD6C9',
  forest: '#14532D',
  bronze: '#854D0E',
  ink: '#1C1917',
  body: '#292524',
  muted: '#57534E',
  subtle: '#78716C',
  faint: '#A8A29E',
};

const FONT_DISPLAY = '"Cormorant Garamond", Georgia, serif';
const FONT_SANS = '"Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
const FONT_ARABIC = '"Amiri", "Traditional Arabic", Georgia, serif';

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  preserveEmptyLines = false,
): string[] {
  const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const paragraphs = normalized.split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      if (preserveEmptyLines && lines.length > 0) {
        lines.push('');
      }
      continue;
    }

    const words = trimmed.split(/\s+/).filter(Boolean);
    let current = words[0];

    for (let i = 1; i < words.length; i += 1) {
      const candidate = `${current} ${words[i]}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        // Handle extremely long single token (e.g. URL) cleanly
        if (ctx.measureText(words[i]).width > maxWidth) {
          let chunk = '';
          for (const ch of words[i]) {
            if (ctx.measureText(chunk + ch).width > maxWidth && chunk.length > 0) {
              lines.push(chunk);
              chunk = ch;
            } else {
              chunk += ch;
            }
          }
          current = chunk;
        } else {
          current = words[i];
        }
      }
    }
    if (current) lines.push(current);
  }

  return lines;
}

function drawCornerTicks(ctx: CanvasRenderingContext2D) {
  const x = FRAME_INSET - 4;
  const y = FRAME_INSET - 4;
  const w = PAGE_W - x * 2;
  const h = PAGE_H - y * 2;
  const len = 24;

  ctx.save();
  ctx.strokeStyle = COLORS.forest;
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

interface PageSurface {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
}

class ArchivalPdfComposer {
  pages: PageSurface[] = [];
  cursorY = CONTENT_TOP_FIRST;
  private runningTitle: string;
  private runningArabicTitle: string;
  private generatedDateStr: string;

  constructor(runningTitle: string, runningArabicTitle: string, generatedDateStr: string) {
    this.runningTitle = runningTitle;
    this.runningArabicTitle = runningArabicTitle;
    this.generatedDateStr = generatedDateStr;
    this.startNewPage(true);
  }

  get ctx(): CanvasRenderingContext2D {
    return this.pages[this.pages.length - 1].ctx;
  }

  startNewPage(isFirst = false) {
    const canvas = document.createElement('canvas');
    canvas.width = PAGE_W;
    canvas.height = PAGE_H;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Tarayıcı PDF belge oluşturma bağlamını başlatamadı.');
    }

    // Warm archival ivory sheet
    ctx.fillStyle = COLORS.paper;
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);

    // Subtle double hairline frame
    ctx.strokeStyle = COLORS.outerBorder;
    ctx.lineWidth = 1.4;
    ctx.strokeRect(
      FRAME_INSET,
      FRAME_INSET,
      PAGE_W - FRAME_INSET * 2,
      PAGE_H - FRAME_INSET * 2,
    );

    ctx.strokeStyle = COLORS.innerBorder;
    ctx.lineWidth = 1;
    ctx.strokeRect(
      FRAME_INSET + 10,
      FRAME_INSET + 10,
      PAGE_W - (FRAME_INSET + 10) * 2,
      PAGE_H - (FRAME_INSET + 10) * 2,
    );

    drawCornerTicks(ctx);

    this.pages.push({ canvas, ctx });

    if (isFirst) {
      this.cursorY = CONTENT_TOP_FIRST;
    } else {
      // Running header on continuation pages
      ctx.save();
      ctx.direction = 'ltr';
      ctx.textBaseline = 'alphabetic';
      ctx.textAlign = 'left';
      ctx.fillStyle = COLORS.muted;
      ctx.font = `600 18px ${FONT_SANS}`;
      ctx.fillText(this.runningTitle, MARGIN_X, 114);

      if (this.runningArabicTitle) {
        ctx.direction = 'rtl';
        ctx.textAlign = 'right';
        ctx.fillStyle = COLORS.bronze;
        ctx.font = `400 24px ${FONT_ARABIC}`;
        ctx.fillText(this.runningArabicTitle, PAGE_W - MARGIN_X, 115);
      }

      ctx.strokeStyle = COLORS.divider;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(MARGIN_X, 132);
      ctx.lineTo(PAGE_W - MARGIN_X, 132);
      ctx.stroke();
      ctx.restore();

      this.cursorY = CONTENT_TOP_NEXT;
    }
  }

  ensureSpace(neededHeight: number) {
    if (this.cursorY + neededHeight > CONTENT_BOTTOM) {
      this.startNewPage(false);
    }
  }

  drawSectionHeader(indexLabel: string, title: string, rightNote?: string) {
    // Keep heading paired with at least ~150px of content below it
    this.ensureSpace(170);

    const ctx = this.ctx;
    ctx.save();
    ctx.direction = 'ltr';
    ctx.textBaseline = 'alphabetic';

    // Editorial index + title
    ctx.textAlign = 'left';
    ctx.fillStyle = COLORS.bronze;
    ctx.font = `700 19px ${FONT_SANS}`;
    const idxText = `${indexLabel}. `;
    ctx.fillText(idxText, MARGIN_X, this.cursorY + 28);
    const idxW = ctx.measureText(idxText).width;

    ctx.fillStyle = COLORS.forest;
    ctx.font = `600 32px ${FONT_DISPLAY}`;
    ctx.fillText(title, MARGIN_X + idxW + 4, this.cursorY + 30);

    if (rightNote) {
      ctx.textAlign = 'right';
      ctx.fillStyle = COLORS.subtle;
      ctx.font = `500 17px ${FONT_SANS}`;
      ctx.fillText(rightNote, PAGE_W - MARGIN_X, this.cursorY + 28);
    }

    // Hairline rule under heading
    const ruleY = this.cursorY + 44;
    ctx.strokeStyle = COLORS.forest;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(MARGIN_X, ruleY);
    ctx.lineTo(MARGIN_X + 120, ruleY);
    ctx.stroke();

    ctx.strokeStyle = COLORS.divider;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(MARGIN_X + 120, ruleY);
    ctx.lineTo(PAGE_W - MARGIN_X, ruleY);
    ctx.stroke();

    ctx.restore();
    this.cursorY = ruleY + 28;
  }

  /**
   * Draws a multi-line LTR text block that automatically flows across pages.
   */
  drawFlowingLtrLines(
    lines: string[],
    opts: {
      font: string;
      color: string;
      lineHeight: number;
      x?: number;
      emptyLineHeight?: number;
    },
  ) {
    const x = opts.x ?? MARGIN_X;
    const emptyH = opts.emptyLineHeight ?? Math.round(opts.lineHeight * 0.55);

    for (const line of lines) {
      const h = line === '' ? emptyH : opts.lineHeight;
      this.ensureSpace(h);
      if (line !== '') {
        const ctx = this.ctx;
        ctx.save();
        ctx.direction = 'ltr';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.font = opts.font;
        ctx.fillStyle = opts.color;
        ctx.fillText(line, x, this.cursorY);
        ctx.restore();
      }
      this.cursorY += h;
    }
  }

  /**
   * Draws a multi-line RTL Arabic text block inside a subtle warm alabaster panel,
   * gracefully splitting into framed slices if the Arabic matn spans multiple pages.
   */
  drawFlowingArabicBox(opts: {
    babNameAr?: string;
    textAr: string;
    footnoteAr?: string;
    footnoteLabel?: string;
  }) {
    const padX = 36;
    const padY = 28;
    const innerWidth = CONTENT_W - padX * 2;
    const arFont = `400 35px ${FONT_ARABIC}`;
    const arLineH = 64;
    const babFont = `600 24px ${FONT_ARABIC}`;
    const babLineH = 44;
    const fnFont = `400 22px ${FONT_ARABIC}`;
    const fnLineH = 40;

    // Measure wrapped lines upfront
    const measureCtx = this.ctx;
    measureCtx.save();
    measureCtx.font = babFont;
    const babLines = opts.babNameAr ? wrapCanvasText(measureCtx, opts.babNameAr, innerWidth) : [];
    measureCtx.font = arFont;
    const arLines = wrapCanvasText(measureCtx, opts.textAr, innerWidth);
    measureCtx.font = fnFont;
    const fnLines = opts.footnoteAr ? wrapCanvasText(measureCtx, opts.footnoteAr, innerWidth) : [];
    measureCtx.restore();

    type ArabicRow =
      | { kind: 'bab'; text: string; h: number }
      | { kind: 'bab-sep'; h: number }
      | { kind: 'matn'; text: string; h: number }
      | { kind: 'fn-head'; text: string; h: number }
      | { kind: 'fn'; text: string; h: number };

    const rows: ArabicRow[] = [];
    for (const l of babLines) rows.push({ kind: 'bab', text: l, h: babLineH });
    if (babLines.length > 0) rows.push({ kind: 'bab-sep', h: 20 });
    for (const l of arLines) rows.push({ kind: 'matn', text: l, h: arLineH });
    if (fnLines.length > 0) {
      rows.push({
        kind: 'fn-head',
        text: opts.footnoteLabel || 'Tahkîk Hâmişi',
        h: 44,
      });
      for (const l of fnLines) rows.push({ kind: 'fn', text: l, h: fnLineH });
    }

    let idx = 0;
    while (idx < rows.length) {
      const avail = CONTENT_BOTTOM - this.cursorY - padY * 2;
      if (avail < arLineH + 20) {
        this.startNewPage(false);
        continue;
      }

      const maxBoxInnerH = CONTENT_BOTTOM - this.cursorY - padY * 2;
      const chunk: ArabicRow[] = [];
      let usedH = 0;

      while (idx < rows.length) {
        const nextRow = rows[idx];
        if (chunk.length > 0 && usedH + nextRow.h > maxBoxInnerH) {
          break;
        }
        chunk.push(nextRow);
        usedH += nextRow.h;
        idx += 1;
      }

      const boxH = usedH + padY * 2;
      const ctx = this.ctx;
      ctx.save();
      ctx.fillStyle = COLORS.panelBg;
      ctx.fillRect(MARGIN_X, this.cursorY, CONTENT_W, boxH);

      // Subtle top & bottom museum hairlines (no thick left accent border)
      ctx.strokeStyle = COLORS.divider;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(MARGIN_X, this.cursorY);
      ctx.lineTo(MARGIN_X + CONTENT_W, this.cursorY);
      ctx.moveTo(MARGIN_X, this.cursorY + boxH);
      ctx.lineTo(MARGIN_X + CONTENT_W, this.cursorY + boxH);
      ctx.stroke();

      let y = this.cursorY + padY;
      for (const row of chunk) {
        if (row.kind === 'bab') {
          ctx.direction = 'rtl';
          ctx.textAlign = 'right';
          ctx.textBaseline = 'top';
          ctx.font = babFont;
          ctx.fillStyle = COLORS.bronze;
          ctx.fillText(row.text, MARGIN_X + CONTENT_W - padX, y);
        } else if (row.kind === 'bab-sep') {
          ctx.strokeStyle = COLORS.divider;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(MARGIN_X + padX, y + 6);
          ctx.lineTo(MARGIN_X + CONTENT_W - padX, y + 6);
          ctx.stroke();
        } else if (row.kind === 'matn') {
          ctx.direction = 'rtl';
          ctx.textAlign = 'right';
          ctx.textBaseline = 'top';
          ctx.font = arFont;
          ctx.fillStyle = COLORS.ink;
          ctx.fillText(row.text, MARGIN_X + CONTENT_W - padX, y);
        } else if (row.kind === 'fn-head') {
          ctx.strokeStyle = COLORS.divider;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(MARGIN_X + padX, y + 6);
          ctx.lineTo(MARGIN_X + CONTENT_W - padX, y + 6);
          ctx.stroke();

          ctx.direction = 'ltr';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.font = `600 16px ${FONT_SANS}`;
          ctx.fillStyle = COLORS.subtle;
          ctx.fillText(row.text, MARGIN_X + padX, y + 16);
        } else if (row.kind === 'fn') {
          ctx.direction = 'rtl';
          ctx.textAlign = 'right';
          ctx.textBaseline = 'top';
          ctx.font = fnFont;
          ctx.fillStyle = COLORS.muted;
          ctx.fillText(row.text, MARGIN_X + CONTENT_W - padX, y);
        }
        y += row.h;
      }

      ctx.restore();
      this.cursorY += boxH + 18;
    }
  }

  stampAllFooters() {
    const total = this.pages.length;
    this.pages.forEach((page, idx) => {
      const { ctx } = page;
      ctx.save();
      ctx.strokeStyle = COLORS.divider;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(MARGIN_X, FOOTER_RULE_Y);
      ctx.lineTo(PAGE_W - MARGIN_X, FOOTER_RULE_Y);
      ctx.stroke();

      ctx.direction = 'ltr';
      ctx.textBaseline = 'alphabetic';
      ctx.font = `500 16px ${FONT_SANS}`;
      ctx.fillStyle = COLORS.subtle;
      ctx.textAlign = 'left';
      ctx.fillText(
        `Kütüb-i Tis’a Hadis Külliyatı Arşivi  ·  Oluşturulma: ${this.generatedDateStr}`,
        MARGIN_X,
        FOOTER_TEXT_Y,
      );

      ctx.textAlign = 'right';
      ctx.fillStyle = COLORS.muted;
      ctx.font = `600 16px ${FONT_SANS}`;
      ctx.fillText(`Sayfa ${idx + 1} / ${total}`, PAGE_W - MARGIN_X, FOOTER_TEXT_Y);
      ctx.restore();
    });
  }
}

export function buildHadithPdfFilename(hadith: HadithRecord): string {
  const safeBook = hadith.bookId.replace(/[^a-z0-9-]/gi, '').toLowerCase() || 'hadis';
  return `${safeBook}-${hadith.hadithNumber}-hadis-foyu.pdf`;
}

function formatTurkishExportDate(date: Date): string {
  try {
    return new Intl.DateTimeFormat('tr-TR', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

/**
 * Generates and downloads a museum-editorial multi-page A4 PDF dossier for a hadith,
 * including vocalized Arabic & Turkish matn, isnâd chain details, tahric/citation metadata,
 * cross-corpus parallel narrations, and personal study notes.
 */
export async function exportHadithToPdf(input: HadithPdfExportInput): Promise<string> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed cleanly if font API rejects
    }
  }

  const { hadith, userNote, isnadNetwork, variantsData } = input;
  const bookMeta = BOOKS_BY_ID[hadith.bookId];
  const citation = formatAcademicCitation(hadith);
  const dateStr = formatTurkishExportDate(new Date());

  const runningTitle = `${bookMeta.title} · Hadis No: ${hadith.hadithNumber}`;
  const composer = new ArchivalPdfComposer(runningTitle, bookMeta.arabicTitle, dateStr);

  // ==================== PAGE 1 EDITORIAL MASTHEAD ====================
  {
    const ctx = composer.ctx;
    ctx.save();
    ctx.direction = 'ltr';
    ctx.textBaseline = 'alphabetic';

    // Top archival kicker row
    ctx.textAlign = 'left';
    ctx.fillStyle = COLORS.bronze;
    ctx.font = `700 17px ${FONT_SANS}`;
    ctx.fillText("KÜTÜB-İ TİS'A HADİS KÜLLİYATI  ·  TAHRİC VE İNCELEME FÖYÜ", MARGIN_X, composer.cursorY + 18);

    if (bookMeta.arabicTitle) {
      ctx.direction = 'rtl';
      ctx.textAlign = 'right';
      ctx.fillStyle = COLORS.forest;
      ctx.font = `400 32px ${FONT_ARABIC}`;
      ctx.fillText(bookMeta.arabicTitle, PAGE_W - MARGIN_X, composer.cursorY + 24);
    }

    // Double editorial header rule
    const topRuleY = composer.cursorY + 38;
    ctx.strokeStyle = COLORS.forest;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(MARGIN_X, topRuleY);
    ctx.lineTo(PAGE_W - MARGIN_X, topRuleY);
    ctx.stroke();

    ctx.strokeStyle = COLORS.bronze;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(MARGIN_X, topRuleY + 5);
    ctx.lineTo(PAGE_W - MARGIN_X, topRuleY + 5);
    ctx.stroke();

    // Primary Display Headline
    ctx.direction = 'ltr';
    ctx.textAlign = 'left';
    ctx.fillStyle = COLORS.ink;
    ctx.font = `700 50px ${FONT_DISPLAY}`;
    const mainHeading = `${bookMeta.title} — Hadis No: ${hadith.hadithNumber}`;
    const headingLines = wrapCanvasText(ctx, mainHeading, CONTENT_W);
    let y = topRuleY + 62;
    for (const line of headingLines) {
      ctx.fillText(line, MARGIN_X, y);
      y += 56;
    }

    // Section / Bab & Academic Citation sub-line
    ctx.fillStyle = COLORS.muted;
    ctx.font = `500 21px ${FONT_SANS}`;
    const subtitleParts = [
      hadith.sectionNameTr || 'Genel Bölüm',
      `Atıf: ${citation}`,
      hadith.grades?.[0]?.grade ? `Sıhhat: ${hadith.grades[0].grade}` : null,
    ].filter(Boolean);
    const subLines = wrapCanvasText(ctx, subtitleParts.join('   ·   '), CONTENT_W);
    y += 4;
    for (const line of subLines) {
      ctx.fillText(line, MARGIN_X, y);
      y += 30;
    }

    ctx.restore();
    composer.cursorY = y + 26;
  }

  // ==================== 01. HADİS METNİ ====================
  composer.drawSectionHeader(
    '01',
    'Hadis Metni',
    hadith.textAr ? 'Harekeli Arapça Asıl ve Türkçe Tercüme' : 'Türkçe Metin',
  );

  if (hadith.textAr && hadith.textAr.trim().length > 0) {
    composer.drawFlowingArabicBox({
      babNameAr: hadith.babNameAr,
      textAr: hadith.textAr.trim(),
      footnoteAr: hadith.footnoteAr,
      footnoteLabel:
        hadith.bookId === 'muslim'
          ? 'Tahkîk Hâmişi (M. Fuâd Abdülbâkî)'
          : 'Nüsha ve Tahkîk Hâmişi (Shamela.ws)',
    });
    composer.cursorY += 12;
  }

  // Turkish translation label + full unclipped text
  {
    composer.ensureSpace(90);
    const ctx = composer.ctx;
    ctx.save();
    ctx.direction = 'ltr';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = `600 17px ${FONT_SANS}`;
    ctx.fillStyle = COLORS.subtle;
    ctx.fillText('TÜRKÇE TERCÜME', MARGIN_X, composer.cursorY);
    ctx.restore();
    composer.cursorY += 32;

    const trFont = `400 25px ${FONT_SANS}`;
    const measureCtx = composer.ctx;
    measureCtx.save();
    measureCtx.font = trFont;
    const trLines = wrapCanvasText(measureCtx, hadith.textTr.trim(), CONTENT_W, true);
    measureCtx.restore();

    composer.drawFlowingLtrLines(trLines, {
      font: trFont,
      color: COLORS.body,
      lineHeight: 42,
    });
    composer.cursorY += 34;
  }

  // ==================== 02. SENED BİLGİSİ (İSNÂD ZİNCİRİ) ====================
  {
    const channelLabel =
      isnadNetwork?.sourceChannel === 'arabic-full'
        ? 'Arapça tam isnâd kaydından'
        : isnadNetwork?.sourceChannel === 'arabic-short'
          ? 'Arapça isnâd kaydından'
          : isnadNetwork?.sourceChannel === 'turkish-fallback'
            ? 'Türkçe râvî kaydından'
            : undefined;

    composer.drawSectionHeader('02', 'Sened Bilgisi (İsnâd Zinciri)', channelLabel);

    const nodesById = new Map<string, IsnadGraphNode>();
    for (const node of isnadNetwork?.nodes ?? []) {
      nodesById.set(node.id, node);
    }

    const edgeByKey = new Map<string, IsnadGraphEdge>();
    for (const edge of isnadNetwork?.edges ?? []) {
      edgeByKey.set(`${edge.chainIndex}:${edge.source}->${edge.target}`, edge);
      edgeByKey.set(`${edge.source}->${edge.target}`, edge);
    }

    // Raw Arabic isnâd quote if available
    if (isnadNetwork?.rawIsnadAr && isnadNetwork.rawIsnadAr.trim().length > 0) {
      const padX = 28;
      const padY = 20;
      const innerW = CONTENT_W - padX * 2;
      const arFont = `400 26px ${FONT_ARABIC}`;
      const arLineH = 46;

      const mCtx = composer.ctx;
      mCtx.save();
      mCtx.font = arFont;
      const rawLines = wrapCanvasText(mCtx, isnadNetwork.rawIsnadAr.trim(), innerW);
      mCtx.restore();

      const blockH = 34 + rawLines.length * arLineH + padY * 2;
      composer.ensureSpace(Math.min(blockH, 360));

      const ctx = composer.ctx;
      ctx.save();
      ctx.fillStyle = COLORS.panelBg;
      ctx.fillRect(MARGIN_X, composer.cursorY, CONTENT_W, blockH);
      ctx.strokeStyle = COLORS.divider;
      ctx.lineWidth = 1;
      ctx.strokeRect(MARGIN_X, composer.cursorY, CONTENT_W, blockH);

      ctx.direction = 'ltr';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.font = `600 15px ${FONT_SANS}`;
      ctx.fillStyle = COLORS.subtle;
      ctx.fillText('ARAPÇA İSNÂD METNİ', MARGIN_X + padX, composer.cursorY + padY);

      let y = composer.cursorY + padY + 30;
      ctx.direction = 'rtl';
      ctx.textAlign = 'right';
      ctx.font = arFont;
      ctx.fillStyle = COLORS.ink;
      for (const line of rawLines) {
        ctx.fillText(line, MARGIN_X + CONTENT_W - padX, y);
        y += arLineH;
      }
      ctx.restore();
      composer.cursorY += blockH + 22;
    }

    const chains = isnadNetwork?.chains ?? [];
    if (chains.length > 0) {
      const chainsToRender = chains.slice(0, 2);
      for (const chain of chainsToRender) {
        if (chainsToRender.length > 1) {
          composer.ensureSpace(70);
          const ctx = composer.ctx;
          ctx.save();
          ctx.direction = 'ltr';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.font = `700 18px ${FONT_SANS}`;
          ctx.fillStyle = COLORS.bronze;
          ctx.fillText(chain.label, MARGIN_X, composer.cursorY);
          ctx.restore();
          composer.cursorY += 34;
        }

        for (let i = 0; i < chain.nodeIds.length; i += 1) {
          const node = nodesById.get(chain.nodeIds[i]);
          if (!node) continue;

          const nextNodeId = chain.nodeIds[i + 1];
          const edge = nextNodeId
            ? edgeByKey.get(`${chain.chainIndex}:${node.id}->${nextNodeId}`) ??
              edgeByKey.get(`${node.id}->${nextNodeId}`)
            : undefined;

          const rowH = edge ? 78 : 58;
          composer.ensureSpace(rowH);

          const ctx = composer.ctx;
          ctx.save();
          ctx.direction = 'ltr';

          // Step numeral marker
          const badgeX = MARGIN_X;
          const badgeY = composer.cursorY + 6;
          ctx.strokeStyle = node.role === 'prophet' ? COLORS.forest : COLORS.outerBorder;
          ctx.fillStyle = node.role === 'prophet' ? COLORS.forest : COLORS.panelBg;
          ctx.lineWidth = 1.2;
          ctx.fillRect(badgeX, badgeY, 36, 36);
          ctx.strokeRect(badgeX, badgeY, 36, 36);

          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.font = `700 17px ${FONT_SANS}`;
          ctx.fillStyle = node.role === 'prophet' ? '#FAF8F4' : COLORS.ink;
          ctx.fillText(String(i + 1), badgeX + 18, badgeY + 19);

          // Transmitter primary line (TR name + Role + Death Hijri)
          const textX = MARGIN_X + 54;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'alphabetic';
          ctx.font = `600 22px ${FONT_SANS}`;
          ctx.fillStyle = COLORS.ink;
          ctx.fillText(node.nameTr, textX, composer.cursorY + 25);

          const nameW = ctx.measureText(node.nameTr).width;
          const metaBits = [
            node.roleLabelTr,
            node.deathHijri ? `ö. ${node.deathHijri}` : null,
            node.totalOccurrences > 0
              ? `${node.totalOccurrences.toLocaleString('tr-TR')} rivayet (${node.booksCovered} kitap)`
              : null,
          ].filter(Boolean);

          ctx.font = `400 17px ${FONT_SANS}`;
          ctx.fillStyle = COLORS.muted;
          if (textX + nameW + 18 < PAGE_W - MARGIN_X - 300) {
            ctx.fillText(`·  ${metaBits.join('  ·  ')}`, textX + nameW + 14, composer.cursorY + 24);
          } else {
            ctx.fillText(metaBits.join('  ·  '), textX, composer.cursorY + 50);
          }

          // Right-aligned Arabic name if distinct
          if (node.nameAr) {
            ctx.direction = 'rtl';
            ctx.textAlign = 'right';
            ctx.font = `400 23px ${FONT_ARABIC}`;
            ctx.fillStyle = COLORS.muted;
            ctx.fillText(node.nameAr, PAGE_W - MARGIN_X, composer.cursorY + 25);
          }

          // Connector line & tahammül term to next narrator
          if (edge) {
            ctx.direction = 'ltr';
            ctx.strokeStyle = COLORS.outerBorder;
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(badgeX + 18, badgeY + 38);
            ctx.lineTo(badgeX + 18, composer.cursorY + rowH - 2);
            ctx.stroke();

            ctx.textAlign = 'left';
            ctx.font = `500 16px ${FONT_SANS}`;
            ctx.fillStyle = COLORS.bronze;
            const transLabel = edge.transmissionTermAr
              ? `↓  ${edge.transmissionTermTr}  (${edge.transmissionTermAr})`
              : `↓  ${edge.transmissionTermTr}`;
            ctx.fillText(transLabel, textX, composer.cursorY + 60);
          }

          ctx.restore();
          composer.cursorY += rowH;
        }
        composer.cursorY += 16;
      }
    } else if (hadith.narrator) {
      composer.drawFlowingLtrLines([`Râvî: ${hadith.narrator}`], {
        font: `500 22px ${FONT_SANS}`,
        color: COLORS.body,
        lineHeight: 36,
      });
      composer.cursorY += 16;
    } else {
      composer.drawFlowingLtrLines(
        ['Bu rivayet için ayrıştırılmış sened zinciri bilgisi bulunmamaktadır.'],
        {
          font: `400 20px ${FONT_SANS}`,
          color: COLORS.subtle,
          lineHeight: 34,
        },
      );
      composer.cursorY += 16;
    }

    composer.cursorY += 18;
  }

  // ==================== 03. TAHRİC VE KAYNAK VERİLERİ ====================
  {
    composer.drawSectionHeader('03', 'Tahric ve Kaynak Verileri', 'Kütüb-i Tis’a Künyesi');

    const gradesSummary =
      hadith.grades && hadith.grades.length > 0
        ? hadith.grades.map((g) => `${g.grade} (${g.name})`).join(' · ')
        : 'Kaynak nüshada ayrıca belirtilmemiş';

    const hadithNumberDisplay =
      hadith.arabicNumber && String(hadith.arabicNumber) !== String(hadith.hadithNumber)
        ? `${hadith.hadithNumber} (Arapça Sıra: ${hadith.arabicNumber})`
        : String(hadith.hadithNumber);

    const metadataPairs: Array<[string, string]> = [
      ['Eser', `${bookMeta.title} (${bookMeta.category})`],
      ['Müellif', `${bookMeta.author} (${bookMeta.authorDeathHijri} / ${bookMeta.authorDeathGregorian})`],
      ['Kitâb / Bâb', hadith.sectionNameTr || 'Genel Bölüm'],
      ['Hadis Numarası', hadithNumberDisplay],
      ['Akademik Atıf', citation],
      ['Sıhhat Değerlendirmesi', gradesSummary],
    ];

    if (hadith.narrator) {
      metadataPairs.push(['Sahâbî / İlk Râvî', hadith.narrator]);
    }
    if (hadith.sourceNote) {
      metadataPairs.push(['Dijital Kaynak Nüshası', hadith.sourceNote]);
    }

    // Render 2-column accession grid
    const colGap = 44;
    const colW = (CONTENT_W - colGap) / 2;

    for (let i = 0; i < metadataPairs.length; i += 2) {
      const left = metadataPairs[i];
      const right = metadataPairs[i + 1];

      const mCtx = composer.ctx;
      mCtx.save();
      mCtx.font = `500 21px ${FONT_SANS}`;
      const leftLines = wrapCanvasText(mCtx, left[1], colW);
      const rightLines = right ? wrapCanvasText(mCtx, right[1], colW) : [];
      mCtx.restore();

      const maxLines = Math.max(leftLines.length, rightLines.length, 1);
      const rowH = 30 + maxLines * 31 + 20;
      composer.ensureSpace(rowH);

      const ctx = composer.ctx;
      ctx.save();
      ctx.direction = 'ltr';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';

      // Left cell
      ctx.font = `600 15px ${FONT_SANS}`;
      ctx.fillStyle = COLORS.subtle;
      ctx.fillText(left[0].toUpperCase(), MARGIN_X, composer.cursorY);

      ctx.font = `500 21px ${FONT_SANS}`;
      ctx.fillStyle = left[0] === 'Akademik Atıf' ? COLORS.forest : COLORS.ink;
      let ly = composer.cursorY + 25;
      for (const l of leftLines) {
        ctx.fillText(l, MARGIN_X, ly);
        ly += 31;
      }

      // Right cell
      if (right) {
        const rx = MARGIN_X + colW + colGap;
        ctx.font = `600 15px ${FONT_SANS}`;
        ctx.fillStyle = COLORS.subtle;
        ctx.fillText(right[0].toUpperCase(), rx, composer.cursorY);

        ctx.font = `500 21px ${FONT_SANS}`;
        ctx.fillStyle =
          right[0] === 'Sıhhat Değerlendirmesi' ? COLORS.bronze : COLORS.ink;
        let ry = composer.cursorY + 25;
        for (const l of rightLines) {
          ctx.fillText(l, rx, ry);
          ry += 31;
        }
      }

      // Subtle hairline row divider
      ctx.strokeStyle = COLORS.innerBorder;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(MARGIN_X, composer.cursorY + rowH - 8);
      ctx.lineTo(PAGE_W - MARGIN_X, composer.cursorY + rowH - 8);
      ctx.stroke();

      ctx.restore();
      composer.cursorY += rowH;
    }

    // Cross-corpus parallel narrations (Tahric referansları)
    const variants = (variantsData?.variants ?? []).slice(0, 6);
    if (variants.length > 0) {
      composer.cursorY += 16;
      composer.ensureSpace(120);

      const ctx = composer.ctx;
      ctx.save();
      ctx.direction = 'ltr';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.font = `700 17px ${FONT_SANS}`;
      ctx.fillStyle = COLORS.forest;
      ctx.fillText(
        `DİĞER KÜLLİYATLARDAKİ TAHRİC VE PARALEL RİVAYETLER (${variantsData?.totalVariants ?? variants.length} KAYIT)`,
        MARGIN_X,
        composer.cursorY,
      );
      ctx.restore();
      composer.cursorY += 34;

      for (const item of variants) {
        const excerptRaw = item.hadith.textTr.replace(/\s+/g, ' ').trim();
        const excerpt =
          excerptRaw.length > 155 ? `${excerptRaw.slice(0, 152).trimEnd()}…` : excerptRaw;

        const mCtx = composer.ctx;
        mCtx.save();
        mCtx.font = `400 19px ${FONT_SANS}`;
        const exLines = wrapCanvasText(mCtx, excerpt, CONTENT_W - 24).slice(0, 2);
        mCtx.restore();

        const itemH = 34 + exLines.length * 28 + 18;
        composer.ensureSpace(itemH);

        const c = composer.ctx;
        c.save();
        c.direction = 'ltr';
        c.textBaseline = 'top';

        const vBook = BOOKS_BY_ID[item.hadith.bookId];
        const leftTitle = `${vBook?.title ?? item.hadith.bookTitle}, Hadis No: ${item.hadith.hadithNumber}${
          item.hadith.sectionNameTr ? `  ·  ${item.hadith.sectionNameTr}` : ''
        }`;
        c.textAlign = 'left';
        c.font = `600 19px ${FONT_SANS}`;
        c.fillStyle = COLORS.ink;
        c.fillText(leftTitle, MARGIN_X, composer.cursorY);

        const matchLabel =
          item.matchType === 'lafzi'
            ? `%${item.similarityPct} · Lafzî Varyant`
            : `%${item.similarityPct} · Paralel Konu`;
        c.textAlign = 'right';
        c.font = `600 17px ${FONT_SANS}`;
        c.fillStyle = item.matchType === 'lafzi' ? COLORS.forest : COLORS.bronze;
        c.fillText(matchLabel, PAGE_W - MARGIN_X, composer.cursorY + 2);

        c.textAlign = 'left';
        c.font = `400 19px ${FONT_SANS}`;
        c.fillStyle = COLORS.muted;
        let ey = composer.cursorY + 30;
        for (const line of exLines) {
          c.fillText(line, MARGIN_X, ey);
          ey += 28;
        }

        c.strokeStyle = COLORS.innerBorder;
        c.lineWidth = 1;
        c.beginPath();
        c.moveTo(MARGIN_X, composer.cursorY + itemH - 6);
        c.lineTo(PAGE_W - MARGIN_X, composer.cursorY + itemH - 6);
        c.stroke();

        c.restore();
        composer.cursorY += itemH;
      }
    }

    composer.cursorY += 28;
  }

  // ==================== 04. KİŞİSEL ÇALIŞMA NOTLARI ====================
  {
    const cleanNote = (userNote ?? '').trim();
    composer.drawSectionHeader(
      '04',
      'Kişisel Çalışma Notları',
      cleanNote ? 'Kullanıcı Araştırma Notu' : 'Not Alanı',
    );

    const padX = 32;
    const padY = 26;
    const innerW = CONTENT_W - padX * 2;

    if (cleanNote.length > 0) {
      const noteFont = `400 22px ${FONT_SANS}`;
      const noteLineH = 38;
      const mCtx = composer.ctx;
      mCtx.save();
      mCtx.font = noteFont;
      const noteLines = wrapCanvasText(mCtx, cleanNote, innerW, true);
      mCtx.restore();

      let idx = 0;
      while (idx < noteLines.length) {
        const avail = CONTENT_BOTTOM - composer.cursorY - padY * 2;
        if (avail < noteLineH + 20) {
          composer.startNewPage(false);
          continue;
        }
        const maxLines = Math.max(1, Math.floor(avail / noteLineH));
        const chunk = noteLines.slice(idx, idx + maxLines);
        idx += chunk.length;

        const boxH = chunk.length * noteLineH + padY * 2;
        const ctx = composer.ctx;
        ctx.save();
        ctx.fillStyle = COLORS.noteBg;
        ctx.fillRect(MARGIN_X, composer.cursorY, CONTENT_W, boxH);
        ctx.strokeStyle = COLORS.outerBorder;
        ctx.lineWidth = 1.2;
        ctx.strokeRect(MARGIN_X, composer.cursorY, CONTENT_W, boxH);

        ctx.direction = 'ltr';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.font = noteFont;
        ctx.fillStyle = COLORS.body;
        let y = composer.cursorY + padY;
        for (const line of chunk) {
          if (line !== '') {
            ctx.fillText(line, MARGIN_X + padX, y);
          }
          y += noteLineH;
        }
        ctx.restore();
        composer.cursorY += boxH + 16;
      }
    } else {
      const boxH = 190;
      composer.ensureSpace(boxH);
      const ctx = composer.ctx;
      ctx.save();
      ctx.fillStyle = COLORS.noteBg;
      ctx.fillRect(MARGIN_X, composer.cursorY, CONTENT_W, boxH);
      ctx.strokeStyle = COLORS.outerBorder;
      ctx.lineWidth = 1;
      ctx.strokeRect(MARGIN_X, composer.cursorY, CONTENT_W, boxH);

      ctx.direction = 'ltr';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.font = `400 19px ${FONT_SANS}`;
      ctx.fillStyle = COLORS.subtle;
      ctx.fillText(
        'Bu hadis için henüz dijital not eklenmemiştir. Çıktı üzerinde el yazısı notlar için ayrılmıştır:',
        MARGIN_X + padX,
        composer.cursorY + 24,
      );

      ctx.strokeStyle = COLORS.divider;
      ctx.lineWidth = 1;
      for (let r = 0; r < 3; r += 1) {
        const ly = composer.cursorY + 84 + r * 38;
        ctx.beginPath();
        ctx.moveTo(MARGIN_X + padX, ly);
        ctx.lineTo(MARGIN_X + CONTENT_W - padX, ly);
        ctx.stroke();
      }
      ctx.restore();
      composer.cursorY += boxH + 16;
    }
  }

  // Stamp page numbers & date on every rendered A4 page
  composer.stampAllFooters();

  // Assemble multi-page A4 PDF with embedded metadata
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  pdf.setProperties({
    title: `${bookMeta.title} - Hadis No: ${hadith.hadithNumber}`,
    subject: `${hadith.sectionNameTr || bookMeta.title} | ${citation}`,
    author: "Kütüb-i Tis'a Hadis Külliyatı Arşivi",
    creator: "Kütüb-i Tis'a Dijital Arşivi",
  });

  composer.pages.forEach((page, idx) => {
    if (idx > 0) {
      pdf.addPage('a4', 'portrait');
    }
    const imgData = page.canvas.toDataURL('image/jpeg', 0.93);
    pdf.addImage(imgData, 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
  });

  const filename = buildHadithPdfFilename(hadith);
  pdf.save(filename);
  return filename;
}
