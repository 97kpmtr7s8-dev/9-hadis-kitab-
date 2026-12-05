import { BOOKS_BY_ID, KUTUBI_TISA_BOOKS } from '../data/booksMeta.ts';
import type {
  BookId,
  HadithRecord,
  QuizChoice,
  QuizModeFilter,
  QuizQuestionResponse,
  QuizQuestionType,
} from '../types/hadith.ts';
import { CANONICAL_NARRATORS, type CachedNarratorIndex } from './narratorStats.ts';

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function normalizeForLeakCheck(text: string): string {
  return text
    .replace(/İ/g, 'i')
    .replace(/I/g, 'ı')
    .toLowerCase()
    .replace(/[âàá]/g, 'a')
    .replace(/[îìí]/g, 'i')
    .replace(/[ûùúü]/g, 'u')
    .replace(/[ö]/g, 'o')
    .replace(/[ş]/g, 's')
    .replace(/[ğ]/g, 'g')
    .replace(/[ç]/g, 'c')
    .replace(/[ı]/g, 'i')
    .replace(/[’'`‘"“”«».,;:!?()[\]{}\-–—]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isReadableTurkishHadith(record: HadithRecord, minLen: number, maxLen: number): boolean {
  const tr = (record.textTr ?? '').trim();
  if (tr.length < minLen || tr.length > maxLen) return false;
  if (tr.includes('harekeli Arapça aslıyla arşivlenmiştir')) return false;
  if (tr.includes('Arapça asıl metni')) return false;
  return true;
}

/**
 * Strips leading Turkish narrator / isnâd attribution so narrator-quiz prompts
 * show only the prophetic matn without leaking the Companion's name.
 */
function extractSpoilerFreeTurkishMatn(rawTr: string): { text: string; trimmed: boolean } | null {
  const cleaned = rawTr.replace(/\s+/g, ' ').trim();
  if (!cleaned) return null;

  const cutPatterns: RegExp[] = [
    /(?:şöyle\s+buyurdu|şöyle\s+buyurmuştur|buyurdu\s+ki|buyurmuştur\s+ki|şöyle\s+demiştir|şöyle\s+dedi|dedi\s+ki)\s*[:;,\-–—]?\s*/i,
    /(?:res[ûu]lullah|ras[ûu]lullah|allah\s+res[ûu]l[üu]|peygamberimiz|peygamber|neb[îi](?:yy-i\s+\w+)?)\s*(?:\([^)]{1,35}\)|sallallahu\s+aleyhi\s+ve\s*sellem|s\.a\.v\.?)?\s*(?:şöyle\s+)?(?:buyurdu|buyurmuştur|dedi|demiştir|buyururken|şöyle\s+buyururken)\s*[:;,\-–—]?\s*/i,
    /(?:nakledildiğine|rivayet\s+edildiğine|bildirildiğine)\s+göre\s*[,:]?\s*/i,
  ];

  let bestCutEnd = -1;
  for (const re of cutPatterns) {
    const match = re.exec(cleaned);
    if (!match) continue;
    const endIdx = match.index + match[0].length;
    // Must occur in the opening half (isnâd window) and leave enough matn afterward
    if (match.index <= 260 && cleaned.length - endIdx >= 48) {
      if (endIdx > bestCutEnd) {
        bestCutEnd = endIdx;
      }
    }
  }

  if (bestCutEnd <= 0) return null;

  let matn = cleaned
    .slice(bestCutEnd)
    .replace(/^[\s:;,\-–—"'“”«»]+/, '')
    .replace(/[\s"'“”«»]+$/, '')
    .trim();

  if (matn.length < 45) return null;

  // Capitalize opening character cleanly for Turkish display
  matn = matn.charAt(0).toLocaleUpperCase('tr-TR') + matn.slice(1);
  return { text: matn, trimmed: true };
}

/**
 * Checks whether the correct narrator's distinctive name leaks inside the prompt text.
 */
function doesNarratorLeakInText(narratorId: string, promptText: string): boolean {
  const def = CANONICAL_NARRATORS.find((n) => n.id === narratorId);
  if (!def) return true;
  const norm = normalizeForLeakCheck(promptText);
  if (!norm) return true;

  for (const pat of def.trPatterns) {
    if (pat.test(norm)) return true;
  }

  // Additional core surname/given-name guards for top narrators
  const extraTokens: Record<string, string[]> = {
    'ebu-hureyre': ['hureyre', 'hureyreden'],
    'hz-aise': ['aise', 'aiseden', 'aiseye'],
    'enes-b-malik': ['enes', 'enesten'],
    'ibn-omer': ['ibn omer', 'abdullah bin omer', 'omerin oglu'],
    'ibn-abbas': ['ibn abbas', 'abbas'],
    'cabir-b-abdullah': ['cabir'],
    'ebu-said-hudri': ['hudri', 'ebu said'],
    'ibn-mesud': ['mesud', 'mesut'],
    'ali-b-ebi-talib': ['ali bin', 'hz ali', 'hazreti ali', 'ebu talib'],
    'omer-b-hattab': ['hattab', 'hz omer', 'hazreti omer'],
    'ebu-bekir': ['ebu bekir', 'ebu bekr', 'siddik'],
    'osman-b-affan': ['osman', 'affan'],
    'ebu-musa-esari': ['ebu musa', 'esari'],
    'ummu-seleme': ['ummu seleme', 'seleme'],
    'abdullah-b-amr': ['amr bin', 'ibn amr'],
    'bera-b-azib': ['bera'],
    'ebu-zer': ['ebu zer', 'gifari'],
    'muaz-b-cebel': ['muaz', 'cebel'],
  };

  const guards = extraTokens[narratorId] ?? [];
  const padded = ` ${norm} `;
  for (const g of guards) {
    if (padded.includes(` ${g}`)) return true;
  }
  return false;
}

/**
 * Removes any rare explicit source book citation or trailing compiler grading note
 * inside a hadith text so book-source questions remain completely spoiler-free.
 */
function sanitizeBookSpoilers(text: string): string {
  return text
    .replace(
      /\((?:Buhârî|Buhari|Müslim|Muslim|Ebû Dâvûd|Ebu Davud|Tirmizî|Tirmizi|Nesâî|Nesai|İbn Mâce|İbn Mace|Muvatta|Müsned|Ahmed|Dârimî|Darimi)[^)]*\)/gi,
      '',
    )
    .replace(
      /\s*(?:Tirmiz[îi]|Eb[ûu]\s+[Îİi]s[âa]|Eb[ûu]\s+D[âa]v[ûu]d|İbn\s+M[âa]ce|İmam\s+M[âa]lik|Nes[âa][îi]|Buh[âa]r[îi]|M[üu]slim)\s*(?:riv[âa]yet\s+etmiştir|dedi\s+ki|der\s+ki|:)[\s\S]*$/i,
      '',
    )
    .replace(/\s+/g, ' ')
    .trim();
}

function buildCitation(record: HadithRecord): string {
  const sec = record.sectionNameTr ? `, ${record.sectionNameTr}` : '';
  return `${record.citationPrefix}${sec}, ${record.hadithNumber}`;
}

function generateBookQuestion(
  recordsByBook: Map<BookId, HadithRecord[]>,
  narratorIndex: CachedNarratorIndex,
  excludeSet: Set<string>,
): QuizQuestionResponse | null {
  // Pick uniformly among books that have readable Turkish hadiths
  const eligibleBookIds = KUTUBI_TISA_BOOKS.map((b) => b.id).filter((id) => {
    const list = recordsByBook.get(id) ?? [];
    return list.some((r) => !excludeSet.has(r.id) && isReadableTurkishHadith(r, 70, 560));
  });

  if (eligibleBookIds.length < 4) return null;

  const shuffledBookIds = shuffleArray(eligibleBookIds);
  let chosenRecord: HadithRecord | null = null;

  for (const bookId of shuffledBookIds) {
    const candidates = (recordsByBook.get(bookId) ?? []).filter(
      (r) => !excludeSet.has(r.id) && isReadableTurkishHadith(r, 70, 560),
    );
    if (candidates.length === 0) continue;

    // Try up to 12 random draws to find one with clean spoiler-free prose
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const pick = candidates[Math.floor(Math.random() * candidates.length)];
      const sanitized = sanitizeBookSpoilers(pick.textTr);
      if (sanitized.length >= 65) {
        chosenRecord = pick;
        break;
      }
    }
    if (chosenRecord) break;
  }

  if (!chosenRecord) return null;

  const correctMeta = BOOKS_BY_ID[chosenRecord.bookId];
  const distractors = shuffleArray(
    KUTUBI_TISA_BOOKS.filter((b) => b.id !== correctMeta.id),
  ).slice(0, 3);

  const choices: QuizChoice[] = shuffleArray([correctMeta, ...distractors]).map((b) => ({
    id: b.id,
    label: b.title,
    sublabel: `${b.author} (${b.authorDeathHijri})`,
    arabicLabel: b.arabicTitle,
  }));

  // Find companion narrator name if indexed for extra educational context
  let narratorDef: (typeof CANONICAL_NARRATORS)[number] | undefined;
  for (const def of CANONICAL_NARRATORS) {
    const list = narratorIndex.byNarrator.get(def.id);
    if (list && list.some((h) => h.id === chosenRecord!.id)) {
      narratorDef = def;
      break;
    }
  }

  const promptTextTr = sanitizeBookSpoilers(chosenRecord.textTr);
  const hintParts: string[] = [];
  if (chosenRecord.sectionNameTr && !/^müsnedü/i.test(chosenRecord.sectionNameTr)) {
    hintParts.push(`Bölüm: ${chosenRecord.sectionNameTr}`);
  }
  if (narratorDef) {
    hintParts.push(`Sahâbî Râvî: ${narratorDef.nameTr}`);
  }
  hintParts.push(`Tasnif türü: ${correctMeta.category}`);

  return {
    questionId: `book-${chosenRecord.id}-${Date.now()}`,
    type: 'book',
    promptTitle: 'Bu hadis Kütüb-i Tis’a’nın hangi kaynağında yer almaktadır?',
    promptTextTr,
    promptTextAr:
      chosenRecord.textAr && chosenRecord.textAr.length <= 420 ? chosenRecord.textAr : undefined,
    hintText: hintParts.join(' · '),
    choices,
    correctChoiceId: correctMeta.id,
    explanation: {
      bookId: chosenRecord.bookId,
      bookTitle: correctMeta.title,
      sectionNameTr: chosenRecord.sectionNameTr || 'Genel Bölüm',
      hadithNumber: chosenRecord.hadithNumber,
      citation: buildCitation(chosenRecord),
      narratorNameTr: narratorDef?.nameTr,
      narratorNameAr: narratorDef?.nameAr,
      narratorNote: narratorDef?.roleNote,
      fullTextTr: chosenRecord.textTr,
      fullTextAr: chosenRecord.textAr,
      matnWasTrimmed: false,
    },
    hadith: chosenRecord,
  };
}

function generateNarratorQuestion(
  narratorIndex: CachedNarratorIndex,
  excludeSet: Set<string>,
): QuizQuestionResponse | null {
  // Focus on well-known canonical companions with ample readable Turkish narrations
  const topNarrators = narratorIndex.stats.narrators
    .filter((n) => n.totalCount >= 40)
    .slice(0, 18);

  if (topNarrators.length < 4) return null;

  const shuffledNarrators = shuffleArray(topNarrators);

  for (const narratorStat of shuffledNarrators) {
    const allRecords = narratorIndex.byNarrator.get(narratorStat.id) ?? [];
    const turkishCandidates = allRecords.filter(
      (r) => !excludeSet.has(r.id) && isReadableTurkishHadith(r, 85, 640),
    );
    if (turkishCandidates.length === 0) continue;

    // Try up to 18 random hadiths for this companion until one produces a clean spoiler-free matn
    for (let attempt = 0; attempt < 18; attempt += 1) {
      const candidate = turkishCandidates[Math.floor(Math.random() * turkishCandidates.length)];
      const extracted = extractSpoilerFreeTurkishMatn(candidate.textTr);
      if (!extracted) continue;
      if (doesNarratorLeakInText(narratorStat.id, extracted.text)) continue;

      const distractorPool = topNarrators.filter((n) => n.id !== narratorStat.id);
      const distractors = shuffleArray(distractorPool).slice(0, 3);
      const choices: QuizChoice[] = shuffleArray([narratorStat, ...distractors]).map((n) => ({
        id: n.id,
        label: n.nameTr,
        sublabel: `${n.deathHijri} · ${n.roleNote}`,
        arabicLabel: n.nameAr,
      }));

      const bookMeta = BOOKS_BY_ID[candidate.bookId];
      const hintParts = [
        `Kaynak: ${bookMeta.title}`,
        candidate.sectionNameTr && !/^müsnedü/i.test(candidate.sectionNameTr)
          ? `Bölüm: ${candidate.sectionNameTr}`
          : null,
        `Dönem: ${narratorStat.deathHijri}`,
      ].filter(Boolean);

      return {
        questionId: `narrator-${candidate.id}-${Date.now()}`,
        type: 'narrator',
        promptTitle: 'Aşağıdaki hadisi nakleden sahâbî râvî kimdir?',
        promptTextTr: extracted.text,
        // Omit raw Arabic during the prompt so the Arabic isnâd cannot spoil the companion name
        promptTextAr: undefined,
        hintText: hintParts.join(' · '),
        choices,
        correctChoiceId: narratorStat.id,
        explanation: {
          bookId: candidate.bookId,
          bookTitle: bookMeta.title,
          sectionNameTr: candidate.sectionNameTr || 'Genel Bölüm',
          hadithNumber: candidate.hadithNumber,
          citation: buildCitation(candidate),
          narratorNameTr: narratorStat.nameTr,
          narratorNameAr: narratorStat.nameAr,
          narratorNote: `${narratorStat.deathHijri} · ${narratorStat.roleNote}`,
          fullTextTr: candidate.textTr,
          fullTextAr: candidate.textAr,
          matnWasTrimmed: extracted.trimmed,
        },
        hadith: candidate,
      };
    }
  }

  return null;
}

export function generateQuizQuestion(params: {
  recordsByBook: Map<BookId, HadithRecord[]>;
  narratorIndex: CachedNarratorIndex;
  mode: QuizModeFilter;
  excludeIds?: string[];
}): QuizQuestionResponse | null {
  const { recordsByBook, narratorIndex, mode, excludeIds = [] } = params;
  const excludeSet = new Set(excludeIds);

  const chosenType: QuizQuestionType =
    mode === 'mixed' ? (Math.random() < 0.5 ? 'book' : 'narrator') : mode;

  if (chosenType === 'narrator') {
    const narratorQ = generateNarratorQuestion(narratorIndex, excludeSet);
    if (narratorQ) return narratorQ;
    if (mode === 'mixed') {
      return generateBookQuestion(recordsByBook, narratorIndex, excludeSet);
    }
    // Retry without exclusions if user exhausted pool
    return generateNarratorQuestion(narratorIndex, new Set());
  }

  const bookQ = generateBookQuestion(recordsByBook, narratorIndex, excludeSet);
  if (bookQ) return bookQ;
  if (mode === 'mixed') {
    return generateNarratorQuestion(narratorIndex, excludeSet);
  }
  return generateBookQuestion(recordsByBook, narratorIndex, new Set());
}
