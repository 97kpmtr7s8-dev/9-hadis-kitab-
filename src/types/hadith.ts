export type BookId =
  | 'bukhari'
  | 'muslim'
  | 'abudawud'
  | 'tirmidhi'
  | 'nasai'
  | 'ibnmajah'
  | 'malik'
  | 'ahmad'
  | 'darimi';

export type CorpusCoverage = 'full' | 'curated';

export interface BookMeta {
  id: BookId;
  order: number;
  title: string;
  shortTitle: string;
  arabicTitle: string;
  author: string;
  authorDeathHijri: string;
  authorDeathGregorian: string;
  category: 'Sahîhayn' | 'Sünen-i Erbaa' | 'Muvatta / Müsned / Dârimî';
  citationPrefix: string;
  description: string;
  traditionalCount: string;
  coverage: CorpusCoverage;
  apiSlug?: string;
}

export interface HadithGrade {
  name: string;
  grade: string;
}

export interface HadithRecord {
  id: string; // e.g., "bukhari:1"
  bookId: BookId;
  bookTitle: string;
  citationPrefix: string;
  hadithNumber: number;
  arabicNumber?: number | string;
  sectionNumber?: number;
  sectionName?: string;
  sectionNameTr?: string;
  textTr: string;
  textAr?: string;
  narrator?: string;
  grades?: HadithGrade[];
  topics?: string[];
  sourceNote?: string;
  sourceUrl?: string;
  babNameAr?: string;
  footnoteAr?: string;
}

export interface BookSectionInfo {
  sectionNumber: number;
  nameEn: string;
  nameTr: string;
  hadithCount: number;
  firstHadith: number;
  lastHadith: number;
}

export interface SourceGroupedSearchBucket {
  bookId: BookId;
  order: number;
  bookTitle: string;
  bookShortTitle: string;
  arabicTitle: string;
  author: string;
  category: BookMeta['category'];
  totalCount: number;
  items: HadithRecord[];
  hasMore: boolean;
}

export interface SearchAppliedFilters {
  keywords: string;
  narrator: string;
  resolvedNarratorName?: string;
  topic: string;
  resolvedTopicTitle?: string;
}

export interface SearchResponse {
  query: string;
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  tookMs: number;
  bookCounts: Record<string, number>;
  results: HadithRecord[];
  groupedBySource: SourceGroupedSearchBucket[];
  appliedFilters: SearchAppliedFilters;
  loadedBooks: string[];
  parsedLookup?: {
    bookId?: BookId;
    hadithNumber?: number;
  };
}

export interface BookStats {
  id: BookId;
  indexedCount: number;
  sectionCount: number;
  loaded: boolean;
  coverage: CorpusCoverage;
}

export interface SavedHadithEntry {
  hadith: HadithRecord;
  savedAt: string;
  note: string;
}

export interface TopicGateway {
  id: string;
  title: string;
  arabicTitle: string;
  subtitle: string;
  query: string;
  keywords: string[];
}

export type ClassificationMatchSource = 'bab' | 'metin' | 'karma';

export interface SubCategoryStats {
  id: string;
  parentId: string;
  title: string;
  arabicTitle: string;
  description: string;
  count: number;
}

export interface MainCategoryStats {
  id: string;
  order: number;
  title: string;
  arabicTitle: string;
  description: string;
  count: number;
  subCategories: SubCategoryStats[];
}

export interface ClassifiedHadithRecord extends HadithRecord {
  classificationScore?: number;
  matchedBy?: ClassificationMatchSource;
  matchedSubCategories?: string[];
}

export interface CategoriesTreeResponse {
  totalIndexedHadiths: number;
  totalClassifiedHadiths: number;
  categories: MainCategoryStats[];
}

export interface CategoryHadithsResponse {
  category: {
    id: string;
    title: string;
    arabicTitle: string;
    description: string;
  };
  subCategory?: {
    id: string;
    title: string;
    arabicTitle: string;
    description: string;
  };
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  tookMs: number;
  bookCounts: Record<string, number>;
  results: ClassifiedHadithRecord[];
}

export type VariantMatchType = 'lafzi' | 'manevi';

export interface HadithVariantMatch {
  hadith: HadithRecord;
  similarityScore: number;
  similarityPct: number;
  matchType: VariantMatchType;
  sharedTerms: string[];
  matchedVia: 'tr' | 'ar' | 'both';
}

export interface HadithVariantsResponse {
  sourceHadith: HadithRecord;
  tookMs: number;
  totalVariants: number;
  bookCounts: Record<string, number>;
  variants: HadithVariantMatch[];
}

export interface SharhBookMeta {
  shamelaBookId: number;
  titleTr: string;
  titleAr: string;
  authorTr: string;
  authorAr: string;
  authorDeath: string;
  editionNote?: string;
  shamelaBookUrl: string;
  isPrimary?: boolean;
  isCrossBook?: boolean;
}

export interface SharhMatchLocation {
  pageId: number;
  vol: string;
  printedPage: number;
  headings: string[];
  snippet: string;
  score: number;
  shamelaUrl: string;
}

export interface SharhPageContent {
  shamelaBookId: number;
  pageId: number;
  vol: string;
  printedPage: number;
  headings: string[];
  paragraphs: string[];
  footnote?: string;
  shamelaUrl: string;
  source: 'shamela-index' | 'shamela-live';
}

export interface HadithSharhResponse {
  bookId: BookId;
  hadithNumber: number;
  availableSharhs: SharhBookMeta[];
  activeSharh: SharhBookMeta;
  matched: boolean;
  confidence: 'high' | 'medium' | 'broad' | 'none';
  matchedQuery?: string;
  page?: SharhPageContent;
  otherLocations: SharhMatchLocation[];
  tookMs: number;
  message?: string;
}

export type NarratorGroup = 'muksirun' | 'hulefa' | 'hanim' | 'diger';

export interface NarratorStatItem {
  id: string;
  nameTr: string;
  nameAr: string;
  deathHijri: string;
  group: NarratorGroup;
  roleNote: string;
  totalCount: number;
  sharePct: number;
  byBook: Record<BookId, number>;
  booksCovered: number;
}

export interface NarratorStatsResponse {
  totalIndexedHadiths: number;
  totalAttributedHadiths: number;
  attributionCoveragePct: number;
  totalTrackedNarrators: number;
  bookTotals: Record<BookId, number>;
  bookAttributedTotals: Record<BookId, number>;
  narrators: NarratorStatItem[];
  tookMs: number;
}

export interface NarratorHadithsResponse {
  narrator: NarratorStatItem;
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  bookCounts: Record<BookId, number>;
  results: HadithRecord[];
  tookMs: number;
}

export type BookTextBasis = 'tr' | 'ar' | 'mixed';

export interface BookDataStatItem {
  id: BookId;
  order: number;
  title: string;
  shortTitle: string;
  category: BookMeta['category'];
  indexedCount: number;
  sectionCount: number;
  sharePct: number;
  avgCharLength: number;
  medianCharLength: number;
  avgWordCount: number;
  minCharLength: number;
  maxCharLength: number;
  turkishTextCount: number;
  arabicTextCount: number;
  textBasis: BookTextBasis;
  loaded: boolean;
}

export interface BooksDataStatsResponse {
  totalIndexedHadiths: number;
  totalSections: number;
  weightedAvgCharLength: number;
  weightedAvgWordCount: number;
  largestBookId: BookId;
  longestAvgBookId: BookId;
  shortestAvgBookId: BookId;
  books: BookDataStatItem[];
  tookMs: number;
}

export type QuizQuestionType = 'book' | 'narrator';
export type QuizModeFilter = 'mixed' | 'book' | 'narrator';

export interface QuizChoice {
  id: string;
  label: string;
  sublabel?: string;
  arabicLabel?: string;
}

export interface QuizQuestionResponse {
  questionId: string;
  type: QuizQuestionType;
  promptTitle: string;
  promptTextTr: string;
  promptTextAr?: string;
  hintText: string;
  choices: QuizChoice[];
  correctChoiceId: string;
  explanation: {
    bookId: BookId;
    bookTitle: string;
    sectionNameTr: string;
    hadithNumber: number;
    citation: string;
    narratorNameTr?: string;
    narratorNameAr?: string;
    narratorNote?: string;
    fullTextTr: string;
    fullTextAr?: string;
    matnWasTrimmed: boolean;
  };
  hadith: HadithRecord;
}

export type IsnadNodeRole =
  | 'prophet'
  | 'sahabi'
  | 'tabiin'
  | 'etba'
  | 'seyh'
  | 'compiler'
  | 'book';

export type IsnadAuthenticityLevel = 'sahih' | 'hasen' | 'zayif';

export type IsnadReliabilityTier =
  | 'source'
  | 'sahabi'
  | 'sika-sebt'
  | 'sika'
  | 'saduk'
  | 'zayif'
  | 'imam'
  | 'book';

export interface IsnadSampleHadith {
  id: string;
  bookId: BookId;
  bookShortTitle: string;
  hadithNumber: number;
  sectionNameTr: string;
  excerpt: string;
}

export interface IsnadGraphNode {
  id: string;
  nameTr: string;
  nameAr: string;
  role: IsnadNodeRole;
  roleLabelTr: string;
  tabakaIndex: number;
  chainIndices: number[];
  deathHijri?: string;
  bioNote?: string;
  reliabilityGrade?: string;
  reliabilityTier?: IsnadReliabilityTier;
  reliabilityNote?: string;
  authenticityLevel?: IsnadAuthenticityLevel;
  authenticityLabelTr?: string;
  region?: string;
  canonicalNarratorId?: string;
  totalOccurrences: number;
  booksCovered: number;
  byBook: Record<BookId, number>;
  sampleHadiths: IsnadSampleHadith[];
}

export interface IsnadGraphEdge {
  id: string;
  source: string;
  target: string;
  chainIndex: number;
  transmissionTermAr: string;
  transmissionTermTr: string;
  transmissionCategory: 'sema' | 'kiraat' | 'anane' | 'teelif' | 'crossbook';
  corpusCoOccurrences: number;
}

export interface IsnadChainSummary {
  chainIndex: number;
  label: string;
  nodeIds: string[];
}

export interface IsnadChainAuthenticitySummary {
  overallLevel: IsnadAuthenticityLevel;
  overallLabelTr: string;
  basisNote: string;
  counts: {
    sahih: number;
    hasen: number;
    zayif: number;
  };
}

export interface HadithIsnadNetworkResponse {
  hadithId: string;
  bookId: BookId;
  hadithNumber: number;
  bookTitle: string;
  citation: string;
  sourceChannel: 'arabic-full' | 'arabic-short' | 'turkish-fallback';
  rawIsnadAr?: string;
  totalIndexedCorpus: number;
  chainCount: number;
  chains: IsnadChainSummary[];
  chainAuthenticitySummary?: IsnadChainAuthenticitySummary;
  nodes: IsnadGraphNode[];
  edges: IsnadGraphEdge[];
  tookMs: number;
}

export type ComparisonMapMatchType = 'lafzi' | 'manevi' | 'ortak-konu' | 'ayri';

export interface ComparisonMapTopicHit {
  mainCategoryId: string;
  mainCategoryTitle: string;
  subCategoryId: string;
  subCategoryTitle: string;
  arabicTitle: string;
  score: number;
  matchedBy: ClassificationMatchSource;
}

export interface ComparisonMapHadithNode {
  id: string;
  index: number;
  shortLabel: string;
  citation: string;
  bookId: BookId;
  bookShortTitle: string;
  hadithNumber: number;
  hadith: HadithRecord;
  wordCountTr: number;
  wordCountAr: number;
  topics: ComparisonMapTopicHit[];
  mainCategoryIds: string[];
  mainCategoryTitles: string[];
  keywordsTr: string[];
  keywordsAr: string[];
}

export interface ComparisonMapPair {
  id: string;
  sourceId: string;
  targetId: string;
  textSimilarityPct: number;
  textSimilarityTrPct: number;
  textSimilarityArPct: number;
  topicSimilarityPct: number;
  combinedScorePct: number;
  matchType: ComparisonMapMatchType;
  sharedTermsTr: string[];
  sharedTermsAr: string[];
  sharedPhrasesTr: string[];
  sharedTopicIds: string[];
  sharedTopicTitles: string[];
  sharedMainCategoryTitles: string[];
}

export interface ComparisonMapTopicCluster {
  topicId: string;
  title: string;
  arabicTitle: string;
  mainCategoryId: string;
  mainCategoryTitle: string;
  hadithIds: string[];
  matchDetails: Record<string, { score: number; matchedBy: ClassificationMatchSource }>;
  coveragePct: number;
}

export interface ComparisonMapSharedTerm {
  term: string;
  lang: 'tr' | 'ar';
  hadithIds: string[];
}

export interface ComparisonMapResponse {
  hadiths: ComparisonMapHadithNode[];
  pairs: ComparisonMapPair[];
  topicClusters: ComparisonMapTopicCluster[];
  sharedTerms: ComparisonMapSharedTerm[];
  summary: {
    hadithCount: number;
    pairCount: number;
    avgTextSimilarityPct: number;
    avgTopicSimilarityPct: number;
    strongestTextPairId: string | null;
    strongestTopicPairId: string | null;
    commonTopicsCount: number;
    totalTopicsCount: number;
    sharedTermsCount: number;
  };
  tookMs: number;
}
