import { BOOKS_BY_ID } from '../data/booksMeta.ts';
import type {
  BookId,
  HadithIsnadNetworkResponse,
  HadithRecord,
  IsnadAuthenticityLevel,
  IsnadChainAuthenticitySummary,
  IsnadChainSummary,
  IsnadGraphEdge,
  IsnadGraphNode,
  IsnadNodeRole,
  IsnadReliabilityTier,
  IsnadSampleHadith,
} from '../types/hadith.ts';
import {
  CANONICAL_NARRATORS,
  detectCanonicalNarratorId,
  type CachedNarratorIndex,
} from './narratorStats.ts';

const ALL_BOOK_IDS: BookId[] = [
  'bukhari',
  'muslim',
  'abudawud',
  'tirmidhi',
  'nasai',
  'ibnmajah',
  'malik',
  'ahmad',
  'darimi',
];

function emptyBookCounts(): Record<BookId, number> {
  return {
    bukhari: 0,
    muslim: 0,
    abudawud: 0,
    tirmidhi: 0,
    nasai: 0,
    ibnmajah: 0,
    malik: 0,
    ahmad: 0,
    darimi: 0,
  };
}

interface ScholarlyNarratorProfile {
  id: string;
  nameTr: string;
  nameAr: string;
  role: 'sahabi' | 'tabiin' | 'etba' | 'seyh';
  deathHijri: string;
  bioNote: string;
  arPatterns: RegExp[];
  searchTokensAr: string[];
}

/**
 * Curated biographical registry of frequently recurring Tâbiîn, Etbâu't-Tâbiîn,
 * and major Muhaddis teachers across the Kütüb-i Tis'a.
 */
const FAMOUS_TRANSMITTERS: ScholarlyNarratorProfile[] = [
  // Tâbiîn & Medine / Kûfe / Basra / Mekke büyükleri
  {
    id: 'ibn-sihab-zuhri',
    nameTr: 'İbn Şihâb ez-Zührî',
    nameAr: 'ابن شهاب الزهري',
    role: 'tabiin',
    deathHijri: 'ö. 124/742',
    bioNote: 'Hadis tedvîninin öncü imamı ve Medine fıkıh okulunun merkezi râvîsi',
    arPatterns: [/ابن\s+شهاب/, /الزهري/, /محمد\s+بن\s+مسلم\s+بن\s+عبيد/],
    searchTokensAr: ['ابن شهاب', 'الزهري'],
  },
  {
    id: 'nafi-mevla-ibn-omer',
    nameTr: 'Nâfi‘ (Mevlâ İbn Ömer)',
    nameAr: 'نافع مولى ابن عمر',
    role: 'tabiin',
    deathHijri: 'ö. 117/735',
    bioNote: 'Silsiletü’z-zeheb’in (Mâlik → Nâfi‘ → İbn Ömer) meşhur tâbiî râvîsi',
    arPatterns: [/^نافع(?:$|\s)/, /نافع\s+مولي/],
    searchTokensAr: ['عن نافع', 'نافع عن'],
  },
  {
    id: 'urve-b-zubeyr',
    nameTr: 'Urve b. ez-Zübeyr',
    nameAr: 'عروة بن الزبير',
    role: 'tabiin',
    deathHijri: 'ö. 94/713',
    bioNote: 'Medine’nin yedi fakihinden (Fukaha-i Seb‘a); Hz. Âişe’nin yeğeni',
    arPatterns: [/عروه\s+بن\s+الزبير/, /^عروه(?:$|\s)/],
    searchTokensAr: ['عن عروه', 'عروه بن الزبير'],
  },
  {
    id: 'hisam-b-urve',
    nameTr: 'Hişâm b. Urve',
    nameAr: 'هشام بن عروة',
    role: 'etba',
    deathHijri: 'ö. 146/763',
    bioNote: 'Babasından ve Hz. Âişe tarîkinden en güvenilir nakilcilerden',
    arPatterns: [/هشام\s+بن\s+عروه/, /^هشام(?:$|\s)/],
    searchTokensAr: ['هشام بن عروه', 'عن هشام'],
  },
  {
    id: 'said-b-museyyeb',
    nameTr: 'Saîd b. el-Müseyyeb',
    nameAr: 'سعيد بن المسيب',
    role: 'tabiin',
    deathHijri: 'ö. 94/713',
    bioNote: 'Seyyidü’t-Tâbiîn · Medine’nin yedi fakihinin önderi',
    arPatterns: [/سعيد\s+بن\s+المسيب/, /ابن\s+المسيب/],
    searchTokensAr: ['سعيد بن المسيب', 'ابن المسيب'],
  },
  {
    id: 'abdurrahman-el-arec',
    nameTr: 'Abdurrahman el-A‘rec',
    nameAr: 'عبد الرحمن بن هرمز الأعرج',
    role: 'tabiin',
    deathHijri: 'ö. 117/735',
    bioNote: 'Ebû Hüreyre’nin en seçkin talebelerinden (Ebü’z-Zinâd → A‘rec zinciri)',
    arPatterns: [/الاعرج/, /عبد\s+الرحمن\s+بن\s+هرمز/],
    searchTokensAr: ['الاعرج'],
  },
  {
    id: 'ebuz-zinad',
    nameTr: 'Ebü’z-Zinâd',
    nameAr: 'أبو الزناد عبد الله بن ذكوان',
    role: 'etba',
    deathHijri: 'ö. 130/748',
    bioNote: 'Medine fakihi ve A‘rec’in en meşhur râvîsi',
    arPatterns: [/اب[وي]\s+الزناد/],
    searchTokensAr: ['ابي الزناد', 'ابو الزناد'],
  },
  {
    id: 'ebu-salih-semman',
    nameTr: 'Ebû Sâlih es-Semmân',
    nameAr: 'أبو صالح ذكوان السمان',
    role: 'tabiin',
    deathHijri: 'ö. 101/719',
    bioNote: 'Ebû Hüreyre ve Ebû Saîd el-Hudrî’nin sika tâbiî râvîsi',
    arPatterns: [/اب[وي]\s+صالح/],
    searchTokensAr: ['ابي صالح', 'ابو صالح'],
  },
  {
    id: 'ebu-seleme-b-abdurrahman',
    nameTr: 'Ebû Seleme b. Abdurrahman',
    nameAr: 'أبو سلمة بن عبد الرحمن بن عوف',
    role: 'tabiin',
    deathHijri: 'ö. 94/713',
    bioNote: 'Medine’nin yedi fakihinden; Abdurrahman b. Avf’ın oğlu',
    arPatterns: [/اب[وي]\s+سلمه/],
    searchTokensAr: ['ابي سلمه', 'ابو سلمه'],
  },
  {
    id: 'salim-b-abdullah',
    nameTr: 'Sâlim b. Abdullah b. Ömer',
    nameAr: 'سالم بن عبد الله بن عمر',
    role: 'tabiin',
    deathHijri: 'ö. 106/725',
    bioNote: 'Abdullah b. Ömer’in oğlu ve Medine fakihlerinden',
    arPatterns: [/سالم\s+بن\s+عبد\s+الله/, /^سالم(?:$|\s)/],
    searchTokensAr: ['سالم بن عبد الله', 'عن سالم'],
  },
  {
    id: 'alkame-b-vakkas',
    nameTr: 'Alkame b. Vakkâs el-Leysî',
    nameAr: 'علقمة بن وقاص الليثي',
    role: 'tabiin',
    deathHijri: 'ö. ~80/700',
    bioNote: 'Niyet hadisini Hz. Ömer’den rivayet eden Medineli tâbiî',
    arPatterns: [/علقمه\s+بن\s+وقاص/],
    searchTokensAr: ['علقمه بن وقاص'],
  },
  {
    id: 'alkame-b-kays',
    nameTr: 'Alkame b. Kays en-Nehaî',
    nameAr: 'علقمة بن قيس النخعي',
    role: 'tabiin',
    deathHijri: 'ö. 62/682',
    bioNote: 'İbn Mes‘ûd’un Kûfe’deki en önde gelen talebesi',
    arPatterns: [/علقمه\s+بن\s+قيس/, /^علقمه(?:$|\s)/],
    searchTokensAr: ['عن علقمه'],
  },
  {
    id: 'muhammed-b-ibrahim-teymi',
    nameTr: 'Muhammed b. İbrâhim et-Teymî',
    nameAr: 'محمد بن إبراهيم التيمي',
    role: 'tabiin',
    deathHijri: 'ö. 120/738',
    bioNote: 'Medineli sika tâbiî; niyet hadisinin temel râvîlerinden',
    arPatterns: [/محمد\s+بن\s+ابراهيم\s+التيمي/, /محمد\s+بن\s+ابراهيم/],
    searchTokensAr: ['محمد بن ابراهيم'],
  },
  {
    id: 'yahya-b-said-ensari',
    nameTr: 'Yahyâ b. Saîd el-Ensârî',
    nameAr: 'يحيى بن سعيد الأنصاري',
    role: 'etba',
    deathHijri: 'ö. 143/760',
    bioNote: 'Medine kadısı ve büyük hadis hâfızı',
    arPatterns: [/يحيي\s+بن\s+سعيد\s+الانصاري/, /^يحيي\s+بن\s+سعيد$/],
    searchTokensAr: ['يحيي بن سعيد'],
  },
  {
    id: 'katade-b-diame',
    nameTr: 'Katâde b. Diâme',
    nameAr: 'قتادة بن دعامة السدوسي',
    role: 'tabiin',
    deathHijri: 'ö. 117/735',
    bioNote: 'Basra’nın en büyük tâbiî hadis ve tefsir hâfızı; Enes b. Mâlik’in talebesi',
    arPatterns: [/قتاده/],
    searchTokensAr: ['قتاده'],
  },
  {
    id: 'suleyman-el-ames',
    nameTr: 'Süleyman el-A‘meş',
    nameAr: 'سليمان بن مهران الأعمش',
    role: 'tabiin',
    deathHijri: 'ö. 148/765',
    bioNote: 'Kûfe hadis mektebinin önde gelen hâfız ve kurrâsı',
    arPatterns: [/الاعمش/, /سليمان\s+بن\s+مهران/],
    searchTokensAr: ['الاعمش'],
  },
  {
    id: 'muhammed-b-sirin',
    nameTr: 'Muhammed b. Sîrîn',
    nameAr: 'محمد بن سيرين البصري',
    role: 'tabiin',
    deathHijri: 'ö. 110/729',
    bioNote: 'Basralı tâbiî; isnâd tenkidinin öncülerinden',
    arPatterns: [/ابن\s+سيرين/, /محمد\s+بن\s+سيرين/],
    searchTokensAr: ['ابن سيرين', 'محمد بن سيرين'],
  },
  {
    id: 'hasan-el-basri',
    nameTr: 'Hasan-ı Basrî',
    nameAr: 'الحسن البصري',
    role: 'tabiin',
    deathHijri: 'ö. 110/728',
    bioNote: 'Basra ilim ve zühd mektebinin önder tâbiîsi',
    arPatterns: [/^الحسن$/, /الحسن\s+البصري/],
    searchTokensAr: ['عن الحسن'],
  },
  {
    id: 'ata-b-ebi-rebah',
    nameTr: 'Atâ b. Ebî Rebâh',
    nameAr: 'عطاء بن أبي رباح',
    role: 'tabiin',
    deathHijri: 'ö. 114/732',
    bioNote: 'Mekke müftüsü ve İbn Abbâs’ın seçkin talebesi',
    arPatterns: [/عطاء\s+بن\s+ابي\s+رباح/, /^عطاء(?:$|\s)/],
    searchTokensAr: ['عن عطاء', 'عطاء بن ابي رباح'],
  },
  {
    id: 'mucahid-b-cebr',
    nameTr: 'Mücâhid b. Cebr',
    nameAr: 'مجاهد بن جبر المكي',
    role: 'tabiin',
    deathHijri: 'ö. 103/721',
    bioNote: 'İbn Abbâs’ın tefsir ve hadis talebesi',
    arPatterns: [/مجاهد/],
    searchTokensAr: ['مجاهد'],
  },
  {
    id: 'ikrimet-mevla-ibn-abbas',
    nameTr: 'İkrime (Mevlâ İbn Abbâs)',
    nameAr: 'عكرمة مولى ابن عباس',
    role: 'tabiin',
    deathHijri: 'ö. 105/723',
    bioNote: 'İbn Abbâs’ın ilmini nakleden önde gelen tâbiî',
    arPatterns: [/عكرمه/],
    searchTokensAr: ['عكرمه'],
  },
  {
    id: 'tavus-b-keysan',
    nameTr: 'Tâvûs b. Keysân',
    nameAr: 'طاووس بن كيسان اليماني',
    role: 'tabiin',
    deathHijri: 'ö. 106/724',
    bioNote: 'Yemenli büyük tâbiî ve İbn Abbâs’ın talebesi',
    arPatterns: [/طاووس/, /طاوس/],
    searchTokensAr: ['طاووس', 'طاوس'],
  },
  {
    id: 'amir-es-sabi',
    nameTr: 'Âmir eş-Şa‘bî',
    nameAr: 'عامر بن شراحيل الشعبي',
    role: 'tabiin',
    deathHijri: 'ö. 104/722',
    bioNote: 'Kûfe’nin büyük tâbiî hâfızı',
    arPatterns: [/الشعبي/, /عامر\s+الشعبي/],
    searchTokensAr: ['الشعبي'],
  },
  {
    id: 'ibrahim-en-nehai',
    nameTr: 'İbrâhim en-Nehaî',
    nameAr: 'إبراهيم بن يزيد النخعي',
    role: 'tabiin',
    deathHijri: 'ö. 96/714',
    bioNote: 'Kûfe fıkıh okulunun önde gelen tâbiî fakihi',
    arPatterns: [/ابراهيم\s+النخعي/, /^ابراهيم$/],
    searchTokensAr: ['عن ابراهيم'],
  },
  {
    id: 'mesruk-b-ecda',
    nameTr: 'Mesrûk b. el-Ecda‘',
    nameAr: 'مسروق بن الأجدع',
    role: 'tabiin',
    deathHijri: 'ö. 63/683',
    bioNote: 'Hz. Âişe ve İbn Mes‘ûd’un Kûfeli muhadram talebesi',
    arPatterns: [/مسروق/],
    searchTokensAr: ['مسروق'],
  },
  {
    id: 'esved-b-yezid',
    nameTr: 'Esved b. Yezîd',
    nameAr: 'الأسود بن يزيد النخعي',
    role: 'tabiin',
    deathHijri: 'ö. 75/694',
    bioNote: 'Hz. Âişe ve İbn Mes‘ûd’dan rivayette bulunan büyük tâbiî',
    arPatterns: [/الاسود\s+بن\s+يزيد/, /^الاسود(?:$|\s)/],
    searchTokensAr: ['الاسود'],
  },
  {
    id: 'sabit-el-bunani',
    nameTr: 'Sâbit el-Bünânî',
    nameAr: 'ثابت بن أسلم البناني',
    role: 'tabiin',
    deathHijri: 'ö. 127/745',
    bioNote: 'Enes b. Mâlik’in kırk yıl sohbetinde bulunan Basralı tâbiî',
    arPatterns: [/ثابت\s+البناني/, /^ثابت(?:$|\s)/],
    searchTokensAr: ['عن ثابت', 'ثابت البناني'],
  },
  {
    id: 'hemmm-b-munebbih',
    nameTr: 'Hemmâm b. Münebbih',
    nameAr: 'همام بن منبه',
    role: 'tabiin',
    deathHijri: 'ö. 131/749',
    bioNote: 'es-Sahîfetü’s-Sahîha’nın müellifi; Ebû Hüreyre’nin talebesi',
    arPatterns: [/همام\s+بن\s+منبه/, /^همام(?:$|\s)/],
    searchTokensAr: ['همام'],
  },
  {
    id: 'amr-b-dinar',
    nameTr: 'Amr b. Dînâr',
    nameAr: 'عمرو بن دينار المكي',
    role: 'tabiin',
    deathHijri: 'ö. 126/744',
    bioNote: 'Mekke’nin önde gelen tâbiî hadis ve fıkıh âlimi',
    arPatterns: [/عمرو\s+بن\s+دينار/, /^عمرو$/],
    searchTokensAr: ['عمرو بن دينار'],
  },
  {
    id: 'ebu-ishak-es-sebii',
    nameTr: 'Ebû İshâk es-Sebîî',
    nameAr: 'أبو إسحاق عمرو بن عبد الله السبيعي',
    role: 'tabiin',
    deathHijri: 'ö. 127/745',
    bioNote: 'Kûfe’nin meşhur tâbiî muhaddisi',
    arPatterns: [/اب[وي]\s+اسحاق/],
    searchTokensAr: ['ابي اسحاق', 'ابو اسحاق'],
  },
  {
    id: 'ebuz-zubeyr-mekki',
    nameTr: 'Ebü’z-Zübeyr el-Mekkî',
    nameAr: 'أبو الزبير محمد بن مسلم المكي',
    role: 'tabiin',
    deathHijri: 'ö. 126/744',
    bioNote: 'Câbir b. Abdullah’ın rivayetlerini nakleden Mekkeli tâbiî',
    arPatterns: [/اب[وي]\s+الزبير/],
    searchTokensAr: ['ابي الزبير', 'ابو الزبير'],
  },
  {
    id: 'humeyd-et-tavil',
    nameTr: 'Humeyd et-Tavîl',
    nameAr: 'حميد بن أبي حميد الطويل',
    role: 'tabiin',
    deathHijri: 'ö. 142/759',
    bioNote: 'Enes b. Mâlik’ten rivayetleriyle tanınan Basralı muhaddis',
    arPatterns: [/حميد\s+الطويل/, /^حميد(?:$|\s)/],
    searchTokensAr: ['عن حميد'],
  },
  {
    id: 'kasim-b-muhammed',
    nameTr: 'Kâsım b. Muhammed b. Ebî Bekir',
    nameAr: 'القاسم بن محمد بن أبي بكر',
    role: 'tabiin',
    deathHijri: 'ö. 107/725',
    bioNote: 'Medine’nin yedi fakihinden; Hz. Ebû Bekir’in torunu',
    arPatterns: [/القاسم\s+بن\s+محمد/, /^القاسم(?:$|\s)/],
    searchTokensAr: ['القاسم بن محمد', 'عن القاسم'],
  },
  {
    id: 'said-el-makburi',
    nameTr: 'Saîd el-Makburî',
    nameAr: 'سعيد بن أبي سعيد المقبري',
    role: 'tabiin',
    deathHijri: 'ö. 123/741',
    bioNote: 'Ebû Hüreyre’nin Medineli sika râvîsi',
    arPatterns: [/سعيد\s+المقبري/, /المقبري/, /سعيد\s+بن\s+ابي\s+سعيد/],
    searchTokensAr: ['المقبري', 'سعيد بن ابي سعيد'],
  },
  {
    id: 'ibn-munekdir',
    nameTr: 'Muhammed b. el-Münkedir',
    nameAr: 'محمد بن المنكدر التيمي',
    role: 'tabiin',
    deathHijri: 'ö. 130/748',
    bioNote: 'Medine’nin zahid ve sika tâbiî muhaddisi',
    arPatterns: [/ابن\s+المنكدر/, /محمد\s+بن\s+المنكدر/],
    searchTokensAr: ['ابن المنكدر'],
  },

  // Etbâu't-Tâbiîn (Büyük Hadis İmamları & Medâr Râvîler)
  {
    id: 'imam-malik',
    nameTr: 'İmâm Mâlik b. Enes',
    nameAr: 'مالك بن أنس الأصبحي',
    role: 'etba',
    deathHijri: 'ö. 179/795',
    bioNote: 'Dârü’l-Hicre imamı · Muvatta’nın müellifi ve Mâlikî mezhebinin kurucusu',
    arPatterns: [/^مالك$/, /مالك\s+بن\s+انس/],
    searchTokensAr: ['عن مالك', 'مالك عن', 'حدثنا مالك', 'اخبرنا مالك'],
  },
  {
    id: 'sufyan-b-uyeyne',
    nameTr: 'Süfyân b. Uyeyne',
    nameAr: 'سفيان بن عيينة الهلالي',
    role: 'etba',
    deathHijri: 'ö. 198/814',
    bioNote: 'Mekke’nin büyük hadis hâfızı ve Şâfiî ile Ahmed’in hocası',
    arPatterns: [/سفيان\s+بن\s+عيينه/, /ابن\s+عيينه/],
    searchTokensAr: ['ابن عيينه', 'سفيان بن عيينه'],
  },
  {
    id: 'sufyan-es-sevri',
    nameTr: 'Süfyân es-Sevrî',
    nameAr: 'سفيان بن سعيد الثوري',
    role: 'etba',
    deathHijri: 'ö. 161/778',
    bioNote: 'Emîrü’l-Mü’minîn fi’l-Hadîs · Kûfe hadis imamı',
    arPatterns: [/سفيان\s+الثوري/, /الثوري/],
    searchTokensAr: ['الثوري', 'سفيان الثوري'],
  },
  {
    id: 'sufyan',
    nameTr: 'Süfyân (İbn Uyeyne / es-Sevrî)',
    nameAr: 'سفيان',
    role: 'etba',
    deathHijri: 'ö. 161 / 198 H.',
    bioNote: 'İsnâdlarda şöhreti sebebiyle yalnızca "Süfyân" olarak zikredilen medâr imam',
    arPatterns: [/^سفيان$/],
    searchTokensAr: ['حدثنا سفيان', 'اخبرنا سفيان', 'عن سفيان'],
  },
  {
    id: 'sube-b-haccac',
    nameTr: 'Şu‘be b. el-Haccâc',
    nameAr: 'شعبة بن الحجاج العتكي',
    role: 'etba',
    deathHijri: 'ö. 160/776',
    bioNote: 'Emîrü’l-Mü’minîn fi’l-Hadîs · Cerh ve ta‘dîl ilminin kurucularından',
    arPatterns: [/شعبه/],
    searchTokensAr: ['شعبه'],
  },
  {
    id: 'leyst-b-sad',
    nameTr: 'Leys b. Sa‘d',
    nameAr: 'الليث بن سعد الفهمي',
    role: 'etba',
    deathHijri: 'ö. 175/791',
    bioNote: 'Mısır’ın büyük fakih ve muhaddisi',
    arPatterns: [/الليث\s+بن\s+سعد/, /^الليث$/, /^ليث$/],
    searchTokensAr: ['الليث', 'ليث'],
  },
  {
    id: 'mamer-b-rasid',
    nameTr: 'Ma‘mer b. Râşid',
    nameAr: 'معمر بن راشد الأزدي',
    role: 'etba',
    deathHijri: 'ö. 153/770',
    bioNote: 'Zührî’nin en seçkin talebesi ve Yemen’de hadis tedvîn eden âlim',
    arPatterns: [/معمر/],
    searchTokensAr: ['معمر'],
  },
  {
    id: 'ibn-cureyc',
    nameTr: 'İbn Cüreyc',
    nameAr: 'عبد الملك بن عبد العزيز بن جريج',
    role: 'etba',
    deathHijri: 'ö. 150/767',
    bioNote: 'Hicaz’da ilk musannef eserleri tasnif eden Mekkeli imam',
    arPatterns: [/ابن\s+جريج/],
    searchTokensAr: ['ابن جريج'],
  },
  {
    id: 'hammad-b-zeyd',
    nameTr: 'Hammâd b. Zeyd',
    nameAr: 'حماد بن زيد البصري',
    role: 'etba',
    deathHijri: 'ö. 179/795',
    bioNote: 'Basra’nın en güvenilir hadis imamlarından',
    arPatterns: [/حماد\s+بن\s+زيد/],
    searchTokensAr: ['حماد بن زيد'],
  },
  {
    id: 'hammad-b-seleme',
    nameTr: 'Hammâd b. Seleme',
    nameAr: 'حماد بن سلمة البصري',
    role: 'etba',
    deathHijri: 'ö. 167/784',
    bioNote: 'Sâbit el-Bünânî’nin rivayetlerinde en yetkin Basralı imam',
    arPatterns: [/حماد\s+بن\s+سلمه/, /^حماد$/],
    searchTokensAr: ['حماد بن سلمه', 'حدثنا حماد'],
  },
  {
    id: 'eyyub-es-sahtiyani',
    nameTr: 'Eyyûb es-Sahtiyânî',
    nameAr: 'أيوب بن أبي تميمة السختياني',
    role: 'etba',
    deathHijri: 'ö. 131/749',
    bioNote: 'Basra’nın seyyidi · Sika hadis ve fıkıh imamı',
    arPatterns: [/ايوب\s+السختياني/, /^ايوب$/],
    searchTokensAr: ['عن ايوب', 'ايوب عن'],
  },
  {
    id: 'mansur-b-mutemir',
    nameTr: 'Mansûr b. el-Mu‘temir',
    nameAr: 'منصور بن المعتمر السلمي',
    role: 'etba',
    deathHijri: 'ö. 132/750',
    bioNote: 'Kûfe’nin en sağlam râvîlerinden',
    arPatterns: [/منصور\s+بن\s+المعتمر/, /^منصور$/],
    searchTokensAr: ['عن منصور', 'منصور بن المعتمر'],
  },
  {
    id: 'evzai',
    nameTr: 'İmâm Evzâî',
    nameAr: 'عبد الرحمن بن عمرو الأوزاعي',
    role: 'etba',
    deathHijri: 'ö. 157/774',
    bioNote: 'Şam bölgesinin büyük hadis ve fıkıh imamı',
    arPatterns: [/الاوزاعي/],
    searchTokensAr: ['الاوزاعي'],
  },
  {
    id: 'yunus-b-yezid',
    nameTr: 'Yûnus b. Yezîd el-Eylî',
    nameAr: 'يونس بن يزيد الأيلي',
    role: 'etba',
    deathHijri: 'ö. 159/776',
    bioNote: 'Zührî’nin rivayetlerini kitapla koruyan önde gelen talebesi',
    arPatterns: [/يونس\s+بن\s+يزيد/, /^يونس$/],
    searchTokensAr: ['عن يونس', 'يونس بن يزيد'],
  },
  {
    id: 'ukayl-b-halid',
    nameTr: 'Ukayl b. Hâlid el-Eylî',
    nameAr: 'عقيل بن خالد الأيلي',
    role: 'etba',
    deathHijri: 'ö. 144/761',
    bioNote: 'İbn Şihâb ez-Zührî’nin en güvenilir râvîlerinden',
    arPatterns: [/عقيل/],
    searchTokensAr: ['عقيل'],
  },
  {
    id: 'suayb-b-ebi-hamza',
    nameTr: 'Şuayb b. Ebî Hamza',
    nameAr: 'شعيب بن أبي حمزة الحمصي',
    role: 'etba',
    deathHijri: 'ö. 162/779',
    bioNote: 'Zührî’nin Şam’daki kâtibi ve sika râvîsi',
    arPatterns: [/شعيب\s+بن\s+ابي\s+حمزه/, /^شعيب$/],
    searchTokensAr: ['شعيب'],
  },
  {
    id: 'ubeydullah-b-omer',
    nameTr: 'Ubeydullah b. Ömer el-Ömerî',
    nameAr: 'عبيد الله بن عمر العمري',
    role: 'etba',
    deathHijri: 'ö. 147/764',
    bioNote: 'Nâfi‘den rivayette İmâm Mâlik’e denk tutulan Medineli imam',
    arPatterns: [/عبيد\s+الله\s+بن\s+عمر/, /^عبيد\s+الله$/],
    searchTokensAr: ['عبيد الله بن عمر', 'عن عبيد الله'],
  },
  {
    id: 'ismail-b-cafer',
    nameTr: 'İsmâil b. Ca‘fer',
    nameAr: 'إسماعيل بن جعفر المدني',
    role: 'etba',
    deathHijri: 'ö. 180/796',
    bioNote: 'Medine kurrâsı ve sika hadis râvîsi',
    arPatterns: [/اسماعيل\s+بن\s+جعفر/],
    searchTokensAr: ['اسماعيل بن جعفر'],
  },
  {
    id: 'ibrahim-b-sad',
    nameTr: 'İbrâhim b. Sa‘d ez-Zührî',
    nameAr: 'إبراهيم بن سعد الزهري',
    role: 'etba',
    deathHijri: 'ö. 185/801',
    bioNote: 'Bağdat’a yerleşen Medineli sika muhaddis',
    arPatterns: [/ابراهيم\s+بن\s+سعد/],
    searchTokensAr: ['ابراهيم بن سعد'],
  },
  {
    id: 'abdurrezzak-sanani',
    nameTr: 'Abdürrezzâk es-San‘ânî',
    nameAr: 'عبد الرزاق بن همام الصنعاني',
    role: 'etba',
    deathHijri: 'ö. 211/827',
    bioNote: 'el-Musannef’in müellifi · İmâm Ahmed ve İshâk’ın hocası',
    arPatterns: [/عبد\s+الرزاق/],
    searchTokensAr: ['عبد الرزاق'],
  },
  {
    id: 'veki-b-cerrah',
    nameTr: 'Vekî‘ b. el-Cerrâh',
    nameAr: 'وكيع بن الجراح الرؤاسي',
    role: 'etba',
    deathHijri: 'ö. 197/812',
    bioNote: 'Kûfe’nin büyük hâfızı; İmâm Şâfiî ve Ahmed’in hocası',
    arPatterns: [/وكيع/],
    searchTokensAr: ['وكيع'],
  },
  {
    id: 'abdullah-b-mubarek',
    nameTr: 'Abdullah b. el-Mübârek',
    nameAr: 'عبد الله بن المبارك المروزي',
    role: 'etba',
    deathHijri: 'ö. 181/797',
    bioNote: 'Horasan’ın büyük âlimi, muhaddis ve zâhid imam',
    arPatterns: [/ابن\s+المبارك/, /عبد\s+الله\s+بن\s+المبارك/],
    searchTokensAr: ['ابن المبارك', 'عبد الله بن المبارك'],
  },
  {
    id: 'yahya-b-said-kattan',
    nameTr: 'Yahyâ b. Saîd el-Kattân',
    nameAr: 'يحيى بن سعيد القطان',
    role: 'etba',
    deathHijri: 'ö. 198/813',
    bioNote: 'Basra’da ricâl tenkidinin büyük otoritesi',
    arPatterns: [/يحيي\s+بن\s+سعيد\s+القطان/, /القطان/],
    searchTokensAr: ['يحيي بن سعيد', 'القطان'],
  },
  {
    id: 'abdurrahman-b-mehdi',
    nameTr: 'Abdurrahman b. Mehdî',
    nameAr: 'عبد الرحمن بن مهدي البصري',
    role: 'etba',
    deathHijri: 'ö. 198/814',
    bioNote: 'Basra’nın büyük hadis münekkidi ve hâfızı',
    arPatterns: [/عبد\s+الرحمن\s+بن\s+مهدي/, /ابن\s+مهدي/],
    searchTokensAr: ['عبد الرحمن بن مهدي', 'ابن مهدي'],
  },
  {
    id: 'ebu-muaviye-darir',
    nameTr: 'Ebû Muâviye ed-Darîr',
    nameAr: 'أبو معاوية محمد بن خازم الضرير',
    role: 'etba',
    deathHijri: 'ö. 195/811',
    bioNote: 'A‘meş’in rivayetlerinde en sağlam Kûfeli muhaddis',
    arPatterns: [/اب[وي]\s+معاويه/],
    searchTokensAr: ['ابو معاويه', 'ابي معاويه'],
  },
  {
    id: 'cerir-b-abdulhamid',
    nameTr: 'Cerîr b. Abdülhamîd',
    nameAr: 'جرير بن عبد الحميد الضبي',
    role: 'etba',
    deathHijri: 'ö. 188/804',
    bioNote: 'Rey kadısı ve Kûfe rivayetlerinin sika nakilcisi',
    arPatterns: [/جرير\s+بن\s+عبد\s+الحميد/, /^جرير$/],
    searchTokensAr: ['حدثنا جرير', 'اخبرنا جرير', 'جرير بن عبد الحميد'],
  },
  {
    id: 'huseym-b-besir',
    nameTr: 'Hüşeym b. Beşîr',
    nameAr: 'هشيم بن بشير الواسطي',
    role: 'etba',
    deathHijri: 'ö. 183/799',
    bioNote: 'Vâsıt ve Bağdat’ın meşhur muhaddisi',
    arPatterns: [/هشيم/],
    searchTokensAr: ['هشيم'],
  },
  {
    id: 'yezid-b-harun',
    nameTr: 'Yezîd b. Hârûn',
    nameAr: 'يزيد بن هارون الواسطي',
    role: 'etba',
    deathHijri: 'ö. 206/821',
    bioNote: 'Vâsıt’ın büyük hâfızı; İmâm Ahmed’in önde gelen hocası',
    arPatterns: [/يزيد\s+بن\s+هارون/],
    searchTokensAr: ['يزيد بن هارون'],
  },
  {
    id: 'yahya-b-ebi-kesir',
    nameTr: 'Yahyâ b. Ebî Kesîr',
    nameAr: 'يحيى بن أبي كثير اليمامي',
    role: 'tabiin',
    deathHijri: 'ö. 129/747',
    bioNote: 'Yemâme’nin büyük hâfız ve muhaddisi',
    arPatterns: [/يحيي\s+بن\s+ابي\s+كثير/],
    searchTokensAr: ['يحيي بن ابي كثير'],
  },
  {
    id: 'ebu-avane',
    nameTr: 'Ebû Avâne el-Vaddâh',
    nameAr: 'أبو عوانة الوضاح بن عبد الله اليشكري',
    role: 'etba',
    deathHijri: 'ö. 176/792',
    bioNote: 'Katâde ve A‘meş’in Basralı sika talebesi',
    arPatterns: [/اب[وي]\s+عوانه/],
    searchTokensAr: ['ابو عوانه', 'ابي عوانه'],
  },
  {
    id: 'said-b-ebi-arube',
    nameTr: 'Saîd b. Ebî Arûbe',
    nameAr: 'سعيد بن أبي عروبة',
    role: 'etba',
    deathHijri: 'ö. 156/773',
    bioNote: 'Basra’da ilk tasnif yapan âlimlerden; Katâde’nin baş talebesi',
    arPatterns: [/سعيد\s+بن\s+ابي\s+عروبه/, /ابن\s+ابي\s+عروبه/],
    searchTokensAr: ['سعيد بن ابي عروبه', 'ابن ابي عروبه'],
  },

  // Kütüb-i Tis'a Müelliflerinin Doğrudan Hocaları (Şeyhler)
  {
    id: 'kuteybe-b-said',
    nameTr: 'Kuteybe b. Saîd',
    nameAr: 'قتيبة بن سعيد البلخي',
    role: 'seyh',
    deathHijri: 'ö. 240/854',
    bioNote: 'Buhârî, Müslim, Ebû Dâvûd, Tirmizî ve Nesâî’nin ortak şeyhi',
    arPatterns: [/قتيبه\s+بن\s+سعيد/, /^قتيبه(?:$|\s)/],
    searchTokensAr: ['قتيبه'],
  },
  {
    id: 'ebu-bekir-b-ebi-seybe',
    nameTr: 'Ebû Bekir b. Ebî Şeybe',
    nameAr: 'أبو بكر بن أبي شيبة العبسي',
    role: 'seyh',
    deathHijri: 'ö. 235/849',
    bioNote: 'el-Musannef müellifi · Müslim ve İbn Mâce’nin başlıca şeyhi',
    arPatterns: [/اب[وي]\s+بكر\s+بن\s+ابي\s+شيبه/, /ابن\s+ابي\s+شيبه/],
    searchTokensAr: ['ابو بكر بن ابي شيبه', 'ابي شيبه'],
  },
  {
    id: 'musedded-b-muserhed',
    nameTr: 'Müsedded b. Müserhed',
    nameAr: 'مسدد بن مسرهد البصري',
    role: 'seyh',
    deathHijri: 'ö. 228/843',
    bioNote: 'Basra’da ilk Müsned müellifi · Buhârî ve Ebû Dâvûd’un şeyhi',
    arPatterns: [/مسدد/],
    searchTokensAr: ['مسدد'],
  },
  {
    id: 'humeydi',
    nameTr: 'Abdullah b. Zübeyr el-Humeydî',
    nameAr: 'الحميدي عبد الله بن الزبير',
    role: 'seyh',
    deathHijri: 'ö. 219/834',
    bioNote: 'İmâm Buhârî’nin Sahîh’ini kendisinden aldığı niyet hadisiyle başlattığı hocası',
    arPatterns: [/الحميدي/],
    searchTokensAr: ['الحميدي'],
  },
  {
    id: 'yahya-b-yahya-temimi',
    nameTr: 'Yahyâ b. Yahyâ et-Temîmî',
    nameAr: 'يحيى بن يحيى التميمي النيسابوري',
    role: 'seyh',
    deathHijri: 'ö. 226/841',
    bioNote: 'Nîşâbur’un büyük imamı · Buhârî ve Müslim’in hocası',
    arPatterns: [/يحيي\s+بن\s+يحيي/],
    searchTokensAr: ['يحيي بن يحيي'],
  },
  {
    id: 'zuheyr-b-harb',
    nameTr: 'Züheyr b. Harb (Ebû Hayseme)',
    nameAr: 'زهير بن حرب أبو خيثمة',
    role: 'seyh',
    deathHijri: 'ö. 234/849',
    bioNote: 'Buhârî, Müslim ve Ebû Dâvûd’un Bağdatlı sika hocası',
    arPatterns: [/زهير\s+بن\s+حرب/, /اب[وي]\s+خيثمه/],
    searchTokensAr: ['زهير بن حرب'],
  },
  {
    id: 'muhammed-b-musenna',
    nameTr: 'Muhammed b. el-Müsennâ',
    nameAr: 'محمد بن المثنى العنزي (الزمن)',
    role: 'seyh',
    deathHijri: 'ö. 252/866',
    bioNote: 'Kütüb-i Sitte müelliflerinin tamamının ortak hocası',
    arPatterns: [/محمد\s+بن\s+المثني/, /ابن\s+المثني/],
    searchTokensAr: ['محمد بن المثني', 'ابن المثني'],
  },
  {
    id: 'muhammed-b-bessar',
    nameTr: 'Muhammed b. Beşşâr (Bündâr)',
    nameAr: 'محمد بن بشار (بندار)',
    role: 'seyh',
    deathHijri: 'ö. 252/866',
    bioNote: 'Kütüb-i Sitte imamlarının ortak Basralı şeyhi',
    arPatterns: [/محمد\s+بن\s+بشار/, /ابن\s+بشار/, /بندار/],
    searchTokensAr: ['محمد بن بشار', 'ابن بشار'],
  },
  {
    id: 'ishak-b-rahuye',
    nameTr: 'İshâk b. Râhûye',
    nameAr: 'إسحاق بن إبراهيم الحنظلي (ابن راهويه)',
    role: 'seyh',
    deathHijri: 'ö. 238/853',
    bioNote: 'Buhârî’ye Sahîh’ini telif etmesini ilham eden Horasan imamı',
    arPatterns: [/اسحاق\s+بن\s+ابراهيم/, /ابن\s+راهويه/],
    searchTokensAr: ['اسحاق بن ابراهيم'],
  },
  {
    id: 'ali-b-medini',
    nameTr: 'Ali b. el-Medînî',
    nameAr: 'علي بن عبد الله المديني',
    role: 'seyh',
    deathHijri: 'ö. 234/849',
    bioNote: 'İlel ilminin zirvesi · İmâm Buhârî’nin en çok istifade ettiği hocası',
    arPatterns: [/علي\s+بن\s+عبد\s+الله/, /علي\s+بن\s+المديني/],
    searchTokensAr: ['علي بن عبد الله'],
  },
  {
    id: 'ebul-yeman',
    nameTr: 'Ebü’l-Yemân el-Hakem b. Nâfi‘',
    nameAr: 'أبو اليمان الحكم بن نافع الحمصي',
    role: 'seyh',
    deathHijri: 'ö. 222/837',
    bioNote: 'Buhârî’nin Şuayb → Zührî tarîkindeki başlıca şeyhi',
    arPatterns: [/اب[وي]\s+اليمان/],
    searchTokensAr: ['ابو اليمان', 'ابي اليمان'],
  },
  {
    id: 'abdullah-b-yusuf-tinnisi',
    nameTr: 'Abdullah b. Yûsuf et-Tinnîsî',
    nameAr: 'عبد الله بن يوسف التنيسي',
    role: 'seyh',
    deathHijri: 'ö. 218/833',
    bioNote: 'Buhârî’nin İmâm Mâlik’in Muvatta’ını kendisinden rivayet ettiği şeyhi',
    arPatterns: [/عبد\s+الله\s+بن\s+يوسف/],
    searchTokensAr: ['عبد الله بن يوسف'],
  },
  {
    id: 'yahya-b-bukeyr',
    nameTr: 'Yahyâ b. Bükeyr',
    nameAr: 'يحيى بن عبد الله بن بكير',
    role: 'seyh',
    deathHijri: 'ö. 231/845',
    bioNote: 'Buhârî’nin Leys b. Sa‘d ve Mâlik tarîkindeki Mısırlı hocası',
    arPatterns: [/يحيي\s+بن\s+بكير/],
    searchTokensAr: ['يحيي بن بكير'],
  },
  {
    id: 'adem-b-ebi-iyas',
    nameTr: 'Âdem b. Ebî İyâs',
    nameAr: 'آدم بن أبي إياس العسقلاني',
    role: 'seyh',
    deathHijri: 'ö. 220/835',
    bioNote: 'Buhârî’nin Şu‘be tarîkindeki Askalânlı hocası',
    arPatterns: [/ادم\s+بن\s+ابي\s+اياس/, /^ادم$/],
    searchTokensAr: ['حدثنا ادم', 'ادم بن ابي اياس'],
  },
  {
    id: 'affan-b-muslim',
    nameTr: 'Affân b. Müslim',
    nameAr: 'عفان بن مسلم الصفار',
    role: 'seyh',
    deathHijri: 'ö. 220/835',
    bioNote: 'İmâm Ahmed ve Buhârî’nin Basralı büyük hadis hocası',
    arPatterns: [/عفان/],
    searchTokensAr: ['عفان'],
  },
  {
    id: 'muhammed-b-rafi',
    nameTr: 'Muhammed b. Râfi‘',
    nameAr: 'محمد بن رافع النيسابوري',
    role: 'seyh',
    deathHijri: 'ö. 245/859',
    bioNote: 'Buhârî ve Müslim’in Nîşâburlu zâhid hocası',
    arPatterns: [/محمد\s+بن\s+رافع/, /ابن\s+رافع/],
    searchTokensAr: ['محمد بن رافع'],
  },
  {
    id: 'harmele-b-yahya',
    nameTr: 'Harmele b. Yahyâ',
    nameAr: 'حرملة بن يحيى التجيبي',
    role: 'seyh',
    deathHijri: 'ö. 243/858',
    bioNote: 'İmâm Müslim’in İbn Vehb → Yûnus → Zührî tarîkindeki hocası',
    arPatterns: [/حرمله/],
    searchTokensAr: ['حرمله'],
  },
  {
    id: 'ibn-vehb',
    nameTr: 'Abdullah b. Vehb',
    nameAr: 'عبد الله بن وهب المصري',
    role: 'etba',
    deathHijri: 'ö. 197/813',
    bioNote: 'Mısır’ın fakih ve muhaddisi; İmâm Mâlik’in önde gelen talebesi',
    arPatterns: [/ابن\s+وهب/, /عبد\s+الله\s+بن\s+وهب/],
    searchTokensAr: ['ابن وهب', 'عبد الله بن وهب'],
  },
  {
    id: 'muhammed-b-mukatil',
    nameTr: 'Muhammed b. Mukâtil',
    nameAr: 'محمد بن مقاتل المروزي',
    role: 'seyh',
    deathHijri: 'ö. 226/841',
    bioNote: 'Buhârî’nin İbnü’l-Mübârek tarîkindeki şeyhi',
    arPatterns: [/محمد\s+بن\s+مقاتل/],
    searchTokensAr: ['محمد بن مقاتل'],
  },
  {
    id: 'ebu-kureyb',
    nameTr: 'Ebû Küreyb Muhammed b. el-Alâ',
    nameAr: 'أبو كريب محمد بن العلاء الهمداني',
    role: 'seyh',
    deathHijri: 'ö. 248/862',
    bioNote: 'Kütüb-i Sitte imamlarının ortak Kûfeli şeyhi',
    arPatterns: [/اب[وي]\s+كريب/],
    searchTokensAr: ['ابو كريب', 'ابي كريب'],
  },
  {
    id: 'hennad-b-seri',
    nameTr: 'Hennâd b. es-Serî',
    nameAr: 'هناد بن السري الكوفي',
    role: 'seyh',
    deathHijri: 'ö. 243/857',
    bioNote: 'Kitâbü’z-Zühd müellifi · Müslim ve Sünen imamlarının hocası',
    arPatterns: [/هناد/],
    searchTokensAr: ['هناد'],
  },
  {
    id: 'said-b-mansur',
    nameTr: 'Saîd b. Mansûr',
    nameAr: 'سعيد بن منصور الخراساني',
    role: 'seyh',
    deathHijri: 'ö. 227/842',
    bioNote: 'es-Sünen müellifi · Müslim ve Ebû Dâvûd’un hocası',
    arPatterns: [/سعيد\s+بن\s+منصور/],
    searchTokensAr: ['سعيد بن منصور'],
  },
  {
    id: 'amru-n-nakid',
    nameTr: 'Amr en-Nâkıd',
    nameAr: 'عمرو بن محمد الناقد',
    role: 'seyh',
    deathHijri: 'ö. 232/847',
    bioNote: 'Buhârî, Müslim ve Ebû Dâvûd’un Bağdatlı hâfız hocası',
    arPatterns: [/عمرو\s+الناقد/, /الناقد/],
    searchTokensAr: ['عمرو الناقد'],
  },
  {
    id: 'ibn-numeyr',
    nameTr: 'Muhammed b. Abdullah b. Nümeyr',
    nameAr: 'محمد بن عبد الله بن نمير',
    role: 'seyh',
    deathHijri: 'ö. 234/849',
    bioNote: 'Kûfe’nin hâfızı · Buhârî ve Müslim’in hocası',
    arPatterns: [/ابن\s+نمير/, /محمد\s+بن\s+عبد\s+الله\s+بن\s+نمير/],
    searchTokensAr: ['ابن نمير'],
  },
  {
    id: 'hafz-b-omer',
    nameTr: 'Hafs b. Ömer el-Havdî',
    nameAr: 'حفص بن عمر الحوضي',
    role: 'seyh',
    deathHijri: 'ö. 225/840',
    bioNote: 'Buhârî ve Ebû Dâvûd’un Basralı hocası',
    arPatterns: [/حفص\s+بن\s+عمر/],
    searchTokensAr: ['حفص بن عمر'],
  },
  {
    id: 'abdan-b-osman',
    nameTr: 'Abdân (Abdullah b. Osman)',
    nameAr: 'عبدان عبد الله بن عثمان المروزي',
    role: 'seyh',
    deathHijri: 'ö. 221/836',
    bioNote: 'Buhârî’nin Mervli büyük hocası',
    arPatterns: [/عبدان/],
    searchTokensAr: ['عبدان'],
  },
  {
    id: 'ebu-nuaym-fadl',
    nameTr: 'Ebû Nuaym el-Fadl b. Dükeyn',
    nameAr: 'أبو نعيم الفضل بن دكين',
    role: 'seyh',
    deathHijri: 'ö. 219/834',
    bioNote: 'Kûfe’nin büyük hâfızı · Buhârî’nin önde gelen hocalarından',
    arPatterns: [/اب[وي]\s+نعيم/],
    searchTokensAr: ['ابو نعيم', 'ابي نعيم'],
  },
  {
    id: 'osman-b-ebi-seybe',
    nameTr: 'Osman b. Ebî Şeybe',
    nameAr: 'عثمان بن أبي شيبة العبسي',
    role: 'seyh',
    deathHijri: 'ö. 239/853',
    bioNote: 'Buhârî, Müslim ve Ebû Dâvûd’un Kûfeli hocası',
    arPatterns: [/عثمان\s+بن\s+ابي\s+شيبه/],
    searchTokensAr: ['عثمان بن ابي شيبه'],
  },
  {
    id: 'suleyman-b-harb',
    nameTr: 'Süleyman b. Harb',
    nameAr: 'سليمان بن حرب الأزدي',
    role: 'seyh',
    deathHijri: 'ö. 224/839',
    bioNote: 'Mekke kadısı · Buhârî ve Ebû Dâvûd’un büyük hocası',
    arPatterns: [/سليمان\s+بن\s+حرب/],
    searchTokensAr: ['سليمان بن حرب'],
  },
  {
    id: 'kabisa-b-ukbe',
    nameTr: 'Kabîsa b. Ukbe',
    nameAr: 'قبيصة بن عقبة السوائي',
    role: 'seyh',
    deathHijri: 'ö. 215/830',
    bioNote: 'Buhârî’nin Süfyân es-Sevrî tarîkindeki Kûfeli hocası',
    arPatterns: [/قبيصه/],
    searchTokensAr: ['قبيصه'],
  },
  {
    id: 'muhammed-b-yusuf-firyabi',
    nameTr: 'Muhammed b. Yûsuf el-Firyâbî',
    nameAr: 'محمد بن يوسف الفريابي',
    role: 'seyh',
    deathHijri: 'ö. 212/827',
    bioNote: 'Buhârî’nin Süfyân es-Sevrî tarîkindeki sika hocası',
    arPatterns: [/محمد\s+بن\s+يوسف/],
    searchTokensAr: ['محمد بن يوسف'],
  },
  // Sünen ve Müsned kaynaklarında sık geçen Hasen (Sadûk) ve Zayıf râvîler
  {
    id: 'muhammed-b-ishak',
    nameTr: 'Muhammed b. İshâk',
    nameAr: 'محمد بن إسحاق بن يسار',
    role: 'etba',
    deathHijri: 'ö. 151/768',
    bioNote: 'Sîret ve megâzî imamı · Semâ tasrihiyle nakilleri hasen kabul edilir',
    arPatterns: [/محمد\s+بن\s+اسحاق/, /ابن\s+اسحاق/],
    searchTokensAr: ['محمد بن اسحاق', 'ابن اسحاق'],
  },
  {
    id: 'muhammed-b-amr-alkame',
    nameTr: 'Muhammed b. Amr b. Alkame',
    nameAr: 'محمد بن عمرو بن علقمة',
    role: 'etba',
    deathHijri: 'ö. 145/762',
    bioNote: 'Ebû Seleme → Ebû Hüreyre tarîkiyle tanınan Medineli hasenü’l-hadîs râvîsi',
    arPatterns: [/محمد\s+بن\s+عمرو/],
    searchTokensAr: ['محمد بن عمرو'],
  },
  {
    id: 'amr-b-suayb',
    nameTr: 'Amr b. Şuayb',
    nameAr: 'عمرو بن شعيب',
    role: 'tabiin',
    deathHijri: 'ö. 118/736',
    bioNote: 'Babası ve dedesi Abdullah b. Amr nüshasından (es-Sahîfetü’s-Sâdıka) nakleden râvî',
    arPatterns: [/عمرو\s+بن\s+شعيب/],
    searchTokensAr: ['عمرو بن شعيب'],
  },
  {
    id: 'behz-b-hakim',
    nameTr: 'Behz b. Hakîm',
    nameAr: 'بهز بن حكيم',
    role: 'etba',
    deathHijri: 'ö. ~140/757',
    bioNote: 'Babası ve dedesi Muâviye b. Hayde’den nakilleri hasen kabul edilen Basralı râvî',
    arPatterns: [/بهز\s+بن\s+حكيم/],
    searchTokensAr: ['بهز بن حكيم'],
  },
  {
    id: 'asim-b-behdele',
    nameTr: 'Âsım b. Behdele (Ebü’n-Necûd)',
    nameAr: 'عاصم بن بهدلة',
    role: 'tabiin',
    deathHijri: 'ö. 127/745',
    bioNote: 'Kırâat-ı seb‘a imamı · Hadis rivayetinde sadûk (hasen) mertebesindedir',
    arPatterns: [/عاصم\s+بن\s+(?:بهدله|ابي\s+النجود)/],
    searchTokensAr: ['عاصم بن بهدله', 'عاصم بن ابي النجود'],
  },
  {
    id: 'ibn-lehia',
    nameTr: 'Abdullah b. Lehîa',
    nameAr: 'عبد الله بن لهيعة',
    role: 'etba',
    deathHijri: 'ö. 174/790',
    bioNote: 'Mısır kadısı · Kitaplarının yanmasından sonraki rivayetleri ihtilât sebebiyle zayıftır',
    arPatterns: [/ابن\s+لهيعه/, /عبد\s+الله\s+بن\s+لهيعه/],
    searchTokensAr: ['ابن لهيعه'],
  },
  {
    id: 'atiyye-el-avfi',
    nameTr: 'Atıyye b. Sa‘d el-Avfî',
    nameAr: 'عطية بن سعد العوفي',
    role: 'tabiin',
    deathHijri: 'ö. 111/729',
    bioNote: 'Kûfeli tâbiî · Tedlîs ve zayıf hıfzı sebebiyle hadis tenkitçilerince zayıf sayılmıştır',
    arPatterns: [/عطيه\s+(?:بن\s+سعد|العوفي)/, /^عطيه$/],
    searchTokensAr: ['عطيه العوفي', 'عن عطيه'],
  },
  {
    id: 'sehr-b-havseb',
    nameTr: 'Şehr b. Havşeb',
    nameAr: 'شهر بن حوشب',
    role: 'tabiin',
    deathHijri: 'ö. 100/718',
    bioNote: 'Şamlı tâbiî · İrsâl ve vehimleri sebebiyle cerh-ta‘dîlde zayıf/leyyin değerlendirilir',
    arPatterns: [/شهر\s+بن\s+حوشب/],
    searchTokensAr: ['شهر بن حوشب'],
  },
  {
    id: 'haris-el-aver',
    nameTr: 'el-Hâris b. Abdullah el-A‘ver',
    nameAr: 'الحارث الأعور',
    role: 'tabiin',
    deathHijri: 'ö. 65/684',
    bioNote: 'Kûfeli tâbiî · Hadis imamlarının çoğunluğu tarafından zayıf kabul edilmiştir',
    arPatterns: [/الحارث\s+الاعور/, /الحارث\s+بن\s+عبد\s+الله/],
    searchTokensAr: ['الحارث الاعور'],
  },
  {
    id: 'leys-b-ebi-suleym',
    nameTr: 'Leys b. Ebî Süleym',
    nameAr: 'ليث بن أبي سليم',
    role: 'etba',
    deathHijri: 'ö. 143/760',
    bioNote: 'Kûfeli râvî · Ömrünün sonundaki ihtilâtı sebebiyle rivayetleri zayıf sayılmıştır',
    arPatterns: [/ليث\s+بن\s+ابي\s+سليم/],
    searchTokensAr: ['ليث بن ابي سليم'],
  },
  {
    id: 'haccac-b-ertat',
    nameTr: 'Haccâc b. Ertât',
    nameAr: 'حجاج بن أرطاة',
    role: 'etba',
    deathHijri: 'ö. 145/762',
    bioNote: 'Kûfeli fakih · Çokça tedlîs ve hatası sebebiyle münferit rivayetleri zayıf görülür',
    arPatterns: [/حجاج\s+بن\s+ارطاه/],
    searchTokensAr: ['حجاج بن ارطاه'],
  },
  {
    id: 'yezid-b-ebi-ziyad',
    nameTr: 'Yezîd b. Ebî Ziyâd',
    nameAr: 'يزيد بن أبي زياد',
    role: 'etba',
    deathHijri: 'ö. 136/754',
    bioNote: 'Kûfeli râvî · İleri yaşta hafıza zayıflığı (ihtilât) sebebiyle zayıf değerlendirilir',
    arPatterns: [/يزيد\s+بن\s+ابي\s+زياد/],
    searchTokensAr: ['يزيد بن ابي زياد'],
  },
  {
    id: 'ibn-ebi-leyla',
    nameTr: 'Muhammed b. Ebî Leylâ',
    nameAr: 'محمد بن عبد الرحمن بن أبي ليلى',
    role: 'etba',
    deathHijri: 'ö. 148/765',
    bioNote: 'Kûfe kadısı ve fakihi · Hadis hıfzındaki zaaf sebebiyle zayıf değerlendirilir',
    arPatterns: [/ابن\s+ابي\s+ليلي/, /محمد\s+بن\s+عبد\s+الرحمن\s+بن\s+ابي\s+ليلي/],
    searchTokensAr: ['ابن ابي ليلي'],
  },
  {
    id: 'mucalid-b-said',
    nameTr: 'Mücâlid b. Saîd',
    nameAr: 'مجالد بن سعيد',
    role: 'etba',
    deathHijri: 'ö. 144/761',
    bioNote: 'Şa‘bî tarîkinden nakleden Kûfeli râvî · Hıfzı sebebiyle zayıf sayılmıştır',
    arPatterns: [/مجالد\s+بن\s+سعيد/, /^مجالد$/],
    searchTokensAr: ['مجالد بن سعيد', 'عن مجالد'],
  },
  {
    id: 'abdurrahman-el-ifriki',
    nameTr: 'Abdurrahman b. Ziyâd el-İfrîkî',
    nameAr: 'عبد الرحمن بن زياد الإفريقي',
    role: 'etba',
    deathHijri: 'ö. 156/773',
    bioNote: 'İfrîkiyye kadısı · Hıfzı bakımından hadis tenkitçilerince zayıf görülmüştür',
    arPatterns: [/الافريقي/, /عبد\s+الرحمن\s+بن\s+زياد/],
    searchTokensAr: ['الافريقي'],
  },
  {
    id: 'ebu-maser-sindi',
    nameTr: 'Ebû Ma‘şer es-Sindî (Necîh)',
    nameAr: 'أبو معشر السندي',
    role: 'etba',
    deathHijri: 'ö. 170/787',
    bioNote: 'Megâzî âlimi · İsnâd ve hıfz yönünden hadis tenkitçilerince zayıf sayılmıştır',
    arPatterns: [/اب[وي]\s+معشر/],
    searchTokensAr: ['ابو معشر', 'ابي معشر'],
  },
  {
    id: 'cabir-el-cufi',
    nameTr: 'Câbir b. Yezîd el-Cu‘fî',
    nameAr: 'جابر الجعفي',
    role: 'etba',
    deathHijri: 'ö. 128/746',
    bioNote: 'Kûfeli râvî · Hadis imamlarının ekseriyeti tarafından zayıf kabul edilmiştir',
    arPatterns: [/جابر\s+الجعفي/],
    searchTokensAr: ['جابر الجعفي'],
  },
];

const ROLE_LABELS_TR: Record<IsnadNodeRole, string> = {
  prophet: 'Kaynak (Risâlet)',
  sahabi: 'Sahâbî (1. Tabaka)',
  tabiin: 'Tâbiîn (2. Tabaka)',
  etba: 'Etbâu’t-Tâbiîn (3. Tabaka)',
  seyh: 'Şeyh / Muhaddis',
  compiler: 'Musannif (Müellif)',
  book: 'Kütüb-i Tis’a Kaynağı',
};

function normalizeAr(input: string): string {
  return input
    .replace(/[\u064B-\u065F\u0670\u0640\u06D6-\u06ED\u200E\u200F]/g, '')
    .replace(/[\uFD40-\uFD4F\uFDF0-\uFDFF]/g, ' ')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/[ىئ]/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/[«»"'()[\]{}:،؛.؟!ـ\-–—]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Clean Arabic-to-Turkish scholarly transliterator for uncatalogued intermediate narrators.
 */
function transliterateArabicNameToTurkish(rawAr: string): string {
  const cleaned = rawAr
    .replace(/[\u064B-\u065F\u0670\u0640\u06D6-\u06ED]/g, '')
    .replace(/[«»"'()[\]{}:،؛.؟!]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return '';

  const wordMap: Record<string, string> = {
    'عبد': 'Abd',
    'الله': 'Allah',
    'بن': 'b.',
    'ابن': 'İbn',
    'أبو': 'Ebû',
    'ابو': 'Ebû',
    'أبي': 'Ebî',
    'ابي': 'Ebî',
    'أبا': 'Ebâ',
    'ابا': 'Ebâ',
    'أم': 'Ümmü',
    'ام': 'Ümmü',
    'بنت': 'bint',
    'محمد': 'Muhammed',
    'أحمد': 'Ahmed',
    'احمد': 'Ahmed',
    'إبراهيم': 'İbrâhim',
    'ابراهيم': 'İbrâhim',
    'إسماعيل': 'İsmâil',
    'اسماعيل': 'İsmâil',
    'إسحاق': 'İshâk',
    'اسحاق': 'İshâk',
    'يحيى': 'Yahyâ',
    'يحيي': 'Yahyâ',
    'سعيد': 'Saîd',
    'سعد': 'Sa‘d',
    'عمر': 'Ömer',
    'عمرو': 'Amr',
    'علي': 'Ali',
    'عثمان': 'Osman',
    'خالد': 'Hâlid',
    'زيد': 'Zeyd',
    'يزيد': 'Yezîd',
    'يوسف': 'Yûsuf',
    'موسى': 'Mûsâ',
    'عيسى': 'Îsâ',
    'سليمان': 'Süleyman',
    'داود': 'Dâvûd',
    'يعقوب': 'Ya‘kûb',
    'أيوب': 'Eyyûb',
    'ايوب': 'Eyyûb',
    'يونس': 'Yûnus',
    'صالح': 'Sâlih',
    'جعفر': 'Ca‘fer',
    'الحسن': 'el-Hasan',
    'حسن': 'Hasan',
    'الحسين': 'el-Hüseyin',
    'حسين': 'Hüseyin',
    'الرحمن': 'er-Rahmân',
    'الرحيم': 'er-Rahîm',
    'الملك': 'el-Melik',
    'العزيز': 'el-Azîz',
    'الكريم': 'el-Kerîm',
    'الوهاب': 'el-Vehhâb',
    'الرزاق': 'er-Rezzâk',
    'الحميد': 'el-Hamîd',
    'المجيد': 'el-Mecîd',
    'الواحد': 'el-Vâhid',
    'الوارث': 'el-Vâris',
    'الأعلى': 'el-A‘lâ',
    'الاعلى': 'el-A‘lâ',
    'الزبير': 'ez-Zübeyr',
    'العباس': 'el-Abbâs',
    'عباس': 'Abbâs',
    'عبيد': 'Ubeyd',
    'سفيان': 'Süfyân',
    'مالك': 'Mâlik',
    'شعبة': 'Şu‘be',
    'الوليد': 'el-Velîd',
    'وليد': 'Velîd',
    'مسلم': 'Müslim',
    'معاوية': 'Muâviye',
    'هشام': 'Hişâm',
    'بكر': 'Bekir',
    'حفص': 'Hafs',
    'حماد': 'Hammâd',
    'حمزة': 'Hamza',
    'طلحة': 'Talha',
    'سلمة': 'Seleme',
    'سالم': 'Sâlim',
    'نافع': 'Nâfi‘',
    'عطاء': 'Atâ',
    'جابر': 'Câbir',
    'أنس': 'Enes',
    'انس': 'Enes',
    'بلال': 'Bilâl',
    'ثابت': 'Sâbit',
    'هارون': 'Hârûn',
    'عاصم': 'Âsım',
    'منصور': 'Mansûr',
    'عامر': 'Âmir',
    'الفضل': 'el-Fadl',
    'فضل': 'Fadl',
    'الحكم': 'el-Hakem',
    'حكم': 'Hakem',
    'وهب': 'Vehb',
    'حرب': 'Harb',
    'الأشعث': 'el-Eş‘as',
    'الأنصاري': 'el-Ensârî',
    'الانصاري': 'el-Ensârî',
    'القرشي': 'el-Kureşî',
    'المدني': 'el-Medenî',
    'المكي': 'el-Mekkî',
    'البصري': 'el-Basrî',
    'الكوفي': 'el-Kûfî',
    'الشامي': 'eş-Şâmî',
    'المصري': 'el-Mısrî',
    'الزهري': 'ez-Zührî',
    'التيمي': 'et-Teymî',
    'الليثي': 'el-Leysî',
    'التميمي': 'et-Temîmî',
    'الأزدي': 'el-Ezdî',
    'الثقفي': 'es-Sekafî',
    'المخزومي': 'el-Mahzûmî',
    'الهمداني': 'el-Hemedânî',
    'النخعي': 'en-Nehaî',
    'السلمي': 'es-Sülemî',
    'الجهني': 'el-Cühenî',
    'المزني': 'el-Müzenî',
    'الغفاري': 'el-Gıfârî',
    'الدوسي': 'ed-Devsî',
    'الأشعري': 'el-Eş‘arî',
    'العنزي': 'el-Anezî',
  };

  const charMap: Record<string, string> = {
    'ا': 'a',
    'أ': 'e',
    'إ': 'i',
    'آ': 'â',
    'ب': 'b',
    'ت': 't',
    'ث': 's',
    'ج': 'c',
    'ح': 'h',
    'خ': 'h',
    'د': 'd',
    'ذ': 'z',
    'ر': 'r',
    'ز': 'z',
    'س': 's',
    'ش': 'ş',
    'ص': 's',
    'ض': 'd',
    'ط': 't',
    'ظ': 'z',
    'ع': 'a',
    'غ': 'g',
    'ف': 'f',
    'ق': 'k',
    'ك': 'k',
    'ل': 'l',
    'م': 'm',
    'ن': 'n',
    'ه': 'h',
    'ة': 'e',
    'و': 'v',
    'ي': 'y',
    'ى': 'â',
    'ئ': 'i',
    'ؤ': 'ü',
    'ء': '’',
  };

  const words = cleaned.split(' ').filter(Boolean);
  const out: string[] = [];

  for (let i = 0; i < words.length; i += 1) {
    const w = words[i];
    const next = words[i + 1];

    // Compound "عبد الله" -> "Abdullah", "عبد الرحمن" -> "Abdurrahman", etc.
    if (w === 'عبد' && next) {
      if (next === 'الله') {
        out.push('Abdullah');
        i += 1;
        continue;
      }
      if (next === 'الرحمن') {
        out.push('Abdurrahman');
        i += 1;
        continue;
      }
      if (next === 'العزيز') {
        out.push('Abdülaziz');
        i += 1;
        continue;
      }
      if (next === 'الملك') {
        out.push('Abdülmelik');
        i += 1;
        continue;
      }
      if (next === 'الوهاب') {
        out.push('Abdülvehhâb');
        i += 1;
        continue;
      }
      if (next === 'الرزاق') {
        out.push('Abdürrezzâk');
        i += 1;
        continue;
      }
      if (next === 'الحميد') {
        out.push('Abdülhamîd');
        i += 1;
        continue;
      }
      if (next === 'الكريم') {
        out.push('Abdülkerîm');
        i += 1;
        continue;
      }
      if (next === 'الوارث') {
        out.push('Abdülvâris');
        i += 1;
        continue;
      }
      if (next === 'الواحد') {
        out.push('Abdülvâhid');
        i += 1;
        continue;
      }
      if (next === 'الأعلى' || next === 'الاعلى') {
        out.push('Abdüla‘lâ');
        i += 1;
        continue;
      }
    }

    if (w === 'عبيد' && next === 'الله') {
      out.push('Ubeydullah');
      i += 1;
      continue;
    }

    if (wordMap[w]) {
      out.push(wordMap[w]);
      continue;
    }

    // Fallback transliteration
    let body = w;
    let prefix = '';
    if (body.startsWith('ال') && body.length > 3) {
      prefix = 'el-';
      body = body.slice(2);
    }

    let tr = '';
    for (let cIdx = 0; cIdx < body.length; cIdx += 1) {
      const ch = body[cIdx];
      if (ch === 'ي' && cIdx === body.length - 1) {
        tr += 'î';
      } else if (ch === 'و' && cIdx > 0 && cIdx < body.length - 1) {
        tr += 'û';
      } else {
        tr += charMap[ch] ?? '';
      }
    }

    if (!tr) continue;
    const capitalized = tr.charAt(0).toLocaleUpperCase('tr-TR') + tr.slice(1);
    out.push(prefix ? `${prefix}${capitalized}` : capitalized);
  }

  return out.join(' ').trim();
}

interface ParsedTransmissionHop {
  rawAr: string;
  normAr: string;
  transmissionTermAr: string;
  transmissionTermTr: string;
  transmissionCategory: 'sema' | 'kiraat' | 'anane';
}

interface ParsedChain {
  /** Ordered from Compiler's direct teacher (index 0) down to the earliest narrator / Sahâbî (last) */
  hops: Array<{
    narrators: ParsedTransmissionHop[]; // Usually 1, or 2+ for joint teachers "حدثنا فلان وفلان"
    transmissionTermAr: string;
    transmissionTermTr: string;
    transmissionCategory: 'sema' | 'kiraat' | 'anane';
  }>;
}

const TRANSMISSION_VERBS: Array<{
  regex: RegExp;
  labelAr: string;
  labelTr: string;
  category: 'sema' | 'kiraat' | 'anane';
}> = [
  { regex: /^(?:و|ف)?حدثنا$/, labelAr: 'حَدَّثَنَا', labelTr: 'Semâ (Haddesenâ)', category: 'sema' },
  { regex: /^(?:و|ف)?حدثني$/, labelAr: 'حَدَّثَنِي', labelTr: 'Semâ (Haddesenî)', category: 'sema' },
  { regex: /^(?:و|ف)?اخبرنا$/, labelAr: 'أَخْبَرَنَا', labelTr: 'Kıraat (Ahberenâ)', category: 'kiraat' },
  { regex: /^(?:و|ف)?اخبرني$/, labelAr: 'أَخْبَرَنِي', labelTr: 'Kıraat (Ahberenî)', category: 'kiraat' },
  { regex: /^(?:و|ف)?انبانا$/, labelAr: 'أَنْبَأَنَا', labelTr: 'İnbâ (Enbeenâ)', category: 'kiraat' },
  { regex: /^(?:و|ف)?انباني$/, labelAr: 'أَنْبَأَنِي', labelTr: 'İnbâ (Enbeenî)', category: 'kiraat' },
  { regex: /^(?:و|ف)?سمعت$/, labelAr: 'سَمِعْتُ', labelTr: 'Semâ (Semi‘tü)', category: 'sema' },
  { regex: /^(?:و)?انه\s+سمع$/, labelAr: 'سَمِعَ', labelTr: 'Semâ (Semi‘a)', category: 'sema' },
  { regex: /^(?:و)?سمع$/, labelAr: 'سَمِعَ', labelTr: 'Semâ (Semi‘a)', category: 'sema' },
  { regex: /^(?:و)?عن$/, labelAr: 'عَنْ', labelTr: 'An‘ane (An)', category: 'anane' },
];

/**
 * Extracts the raw Arabic isnâd portion preceding the prophetic matn.
 */
function extractRawArabicIsnad(textAr: string): { isnadAr: string; hasProphetCue: boolean } {
  // Strip leading hadith number markers like "١ - ", "1 - (8) "
  const cleaned = textAr
    .replace(/^[\s٠-٩\d\-–—().م]+(?=[أإآا-ي])/, '')
    .replace(/\u200f|\u200e/g, '')
    .trim();

  if (!cleaned) return { isnadAr: '', hasProphetCue: false };

  // Build parallel map from stripped-index to original-index so we slice the vocalized text accurately
  const chars: string[] = [];
  const origIndices: number[] = [];
  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    if (/[\u064B-\u065F\u0670\u0640\u06D6-\u06ED]/.test(ch)) continue;
    let mapped = ch;
    if (ch === 'أ' || ch === 'إ' || ch === 'آ' || ch === 'ٱ') mapped = 'ا';
    else if (ch === 'ة') mapped = 'ه';
    else if (ch === 'ى' || ch === 'ئ') mapped = 'ي';
    else if (ch === 'ؤ') mapped = 'و';
    chars.push(mapped);
    origIndices.push(i);
  }
  const stripped = chars.join('');

  const prophetCues = [
    'قال رسول الله',
    'ان رسول الله',
    'عن رسول الله',
    'سمعت رسول الله',
    'سمع رسول الله',
    'سال رسول الله',
    'سالت رسول الله',
    'رايت رسول الله',
    'اتيت رسول الله',
    'ان النبي',
    'عن النبي',
    'قال النبي',
    'سمعت النبي',
    'سمع النبي',
    'رايت النبي',
    'رسول الله صلي',
    'النبي صلي',
    'رسول الله ﷺ',
    'النبي ﷺ',
    'صلي الله عليه وسلم',
  ];

  let cutStrippedIdx = -1;
  let hasProphetCue = false;

  for (const cue of prophetCues) {
    const pos = stripped.indexOf(cue);
    if (pos >= 3 && (cutStrippedIdx === -1 || pos < cutStrippedIdx)) {
      cutStrippedIdx = pos;
      hasProphetCue = true;
    }
  }

  // Also check quote opener « if it appears earlier than a late prophetic cue
  const quotePos = stripped.indexOf('«');
  if (quotePos >= 10 && (cutStrippedIdx === -1 || quotePos < cutStrippedIdx)) {
    cutStrippedIdx = quotePos;
  }

  // Limit isnad window to reasonable length (up to 680 stripped chars)
  if (cutStrippedIdx === -1) {
    const colonPos = stripped.indexOf(':');
    if (colonPos >= 12 && colonPos <= 480) {
      cutStrippedIdx = colonPos;
    } else {
      cutStrippedIdx = Math.min(stripped.length, 320);
    }
  } else {
    cutStrippedIdx = Math.min(cutStrippedIdx, 680);
  }

  const origEnd = origIndices[cutStrippedIdx] ?? cleaned.length;
  return { isnadAr: cleaned.slice(0, origEnd).trim(), hasProphetCue };
}

/**
 * Cleans an individual narrator name segment extracted between two transmission verbs.
 */
function cleanNarratorSegmentAr(raw: string): string {
  let s = raw
    .replace(/[\uFD40-\uFD4F\uFDF0-\uFDFF]/g, ' ')
    .replace(/[«»"'()[\]{}:،؛.؟!]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Remove trailing/inline honorifics and narration commentary fillers
  const stripPatterns = [
    /(?:رَ?ضِ?يَ?\s+اللَّ?هُ?\s+عَ?نْ?هُ?(?:مَ?ا|مْ?|ا)?)/g,
    /(?:رَ?حِ?مَ?هُ?\s+اللَّ?هُ?)/g,
    /(?:عَ?لَ?يْ?هِ?\s+السَّ?لَ?امُ?)/g,
    /(?:وَاللَّ?فْ?ظُ?\s+لِ?\S+(?:\s+\S+)?)/g,
    /(?:^|\s)جَ?مِ?يعً?ا(?=$|\s)/g,
    /(?:^|\s)كِ?لَ?اهُ?مَ?ا(?=$|\s)/g,
    /(?:^|\s)قَ?الَ?ا(?=$|\s)/g,
    /(?:^|\s)قَ?الُ?وا(?=$|\s)/g,
    /(?:^|\s)قَ?الَ?تْ?(?=$|\s)/g,
    /(?:^|\s)قَ?الَ?(?=$|\s)/g,
    /(?:^|\s)يَ?قُ?ولُ?(?=$|\s)/g,
    /(?:عَ?لَ?ى\s+الْ?مِ?نْ?بَ?رِ?.*$)/g,
    /(?:فِ?ي\s+حَ?دِ?يثِ?هِ?.*$)/g,
    /(?:^|\s)أَ?نَّ?هُ?(?=$|\s)/g,
    /(?:^|\s)أَ?نَّ?هَ?ا(?=$|\s)/g,
    /(?:^|\s)أَ?نَّ?(?=$|\s)/g,
    /(?:^|\s)يُ?حَ?دِّ?ثُ?(?=$|\s)/g,
    /(?:^|\s)أَ?خْ?بَ?رَ?هُ?(?=$|\s)/g,
    /(?:^|\s)حَ?دَّ?ثَ?هُ?(?=$|\s)/g,
    /(?:مِ?نْ?\s+أَ?هْ?لِ?.*$)/g,
  ];

  for (const re of stripPatterns) {
    s = s.replace(re, ' ');
  }

  s = s
    .replace(/^(?:و|ف)\s+/, '')
    .replace(/\s+(?:و|ف|ثم)$/, '')
    .replace(/\s+/g, ' ')
    .trim();

  // Guard against overly long narrative text leaking into the last narrator name
  const words = s.split(' ').filter(Boolean);
  if (words.length > 7) {
    // Keep up to 5 words (enough for "عبد الله بن عمر بن الخطاب" or "أبو بكر بن أبي شيبة")
    s = words.slice(0, 5).join(' ');
  }

  return s.trim();
}

function isLikelyValidNarratorName(normAr: string): boolean {
  if (!normAr || normAr.length < 2 || normAr.length > 65) return false;
  // Reject non-name filler phrases
  const banned = new Set([
    'قال',
    'قالت',
    'قالا',
    'قالوا',
    'يقول',
    'ان',
    'انه',
    'انها',
    'عن',
    'من',
    'في',
    'الي',
    'علي',
    'هو',
    'هي',
    'هم',
    'كان',
    'كانت',
    'ثم',
    'وقد',
    'لقد',
    'بهذا',
    'مثله',
    'نحوه',
    'جميعا',
    'كلاهما',
    'ابي',
    'ابيه',
    'امه',
    'اخيه',
    'جده',
    'النبي',
    'رسول الله',
    'الله',
  ]);
  if (banned.has(normAr)) return false;
  if (/^(?:كان|كانت|لما|اذا|بينما|جاء|دخل|خرج|قام|صلي|سئل|انما|لا\s|من\s|ما\s)/.test(normAr)) {
    return false;
  }
  return true;
}

/**
 * Splits joint teachers in a single transmission hop, e.g.:
 * "أبو بكر بن أبي شيبة وزهير بن حرب" -> ["أبو بكر بن أبي شيبة", "زهير بن حرب"]
 * Avoids splitting inside phrases like "عبد الله" or "عمرو بن ...".
 */
function splitJointTeachers(cleanedAr: string): string[] {
  const words = cleanedAr.split(' ').filter(Boolean);
  if (words.length < 4) return [cleanedAr];

  const segments: string[] = [];
  let current: string[] = [];

  for (let i = 0; i < words.length; i += 1) {
    const w = words[i];
    const normW = normalizeAr(w);
    // Split on a word starting with "و" that is NOT "وهب", "وكيع", "وليد", "وقاص", "وهو", "واللفظ"
    const isConjunctionName =
      i >= 2 &&
      normW.startsWith('و') &&
      normW.length >= 3 &&
      !/^(?:وهب|وكيع|وليد|وقاص|وهو|وايل|واصل|ورقاء|وداعه|وهيب|وحشي)$/.test(normW) &&
      current.length >= 2;

    if (isConjunctionName) {
      segments.push(current.join(' '));
      // Strip leading و (with optional fatha)
      current = [w.replace(/^وَ?/, '')];
    } else {
      current.push(w);
    }
  }
  if (current.length > 0) {
    segments.push(current.join(' '));
  }

  return segments.length <= 3 ? segments : [cleanedAr];
}

/**
 * Parses a vocalized Arabic isnâd into 1 or more transmission pathways (splitting on `ح` tahwîl).
 */
function parseArabicIsnadChains(rawIsnadAr: string): ParsedChain[] {
  if (!rawIsnadAr) return [];

  // Split parallel chains on standalone tahwîl marker "ح"
  const rawChains = rawIsnadAr
    .split(/(?:\s|[،؛.])ح(?:\s|[،؛.]|$)/)
    .map((c) => c.trim())
    .filter((c) => c.length >= 4)
    .slice(0, 4); // Keep at most 4 parallel tarîks for visual clarity

  const parsedChains: ParsedChain[] = [];

  for (const chainText of rawChains) {
    // Split into words while retaining original vocalized words
    const words = chainText.split(/\s+/).filter(Boolean);
    const normWords = words.map((w) => normalizeAr(w));

    const tokens: Array<{
      verb?: (typeof TRANSMISSION_VERBS)[number];
      words: string[];
    }> = [];

    let current: { verb?: (typeof TRANSMISSION_VERBS)[number]; words: string[] } | null = null;

    for (let i = 0; i < words.length; i += 1) {
      const nw = normWords[i];
      const twoWord = i + 1 < normWords.length ? `${nw} ${normWords[i + 1]}` : nw;

      let matchedVerb: (typeof TRANSMISSION_VERBS)[number] | undefined;
      let consumedExtra = false;

      for (const v of TRANSMISSION_VERBS) {
        if (v.regex.test(twoWord) && v.regex.source.includes('\\s+')) {
          matchedVerb = v;
          consumedExtra = true;
          break;
        }
        if (v.regex.test(nw)) {
          matchedVerb = v;
          break;
        }
      }

      if (matchedVerb) {
        if (current && current.words.length > 0) {
          tokens.push(current);
        }
        current = { verb: matchedVerb, words: [] };
        if (consumedExtra) i += 1;
      } else {
        if (!current) {
          // Leading narrator before first verb (rare, e.g., mu'allaq or "قال مالك عن...")
          current = {
            verb: { regex: /^/, labelAr: 'عَنْ', labelTr: 'Rivayet (An)', category: 'anane' },
            words: [words[i]],
          };
        } else {
          current.words.push(words[i]);
        }
      }
    }
    if (current && current.words.length > 0) {
      tokens.push(current);
    }

    const hops: ParsedChain['hops'] = [];
    for (const tok of tokens) {
      const rawSeg = cleanNarratorSegmentAr(tok.words.join(' '));
      if (!rawSeg) continue;
      const parts = splitJointTeachers(rawSeg);
      const narrators: ParsedTransmissionHop[] = [];
      const verb = tok.verb ?? {
        labelAr: 'عَنْ',
        labelTr: 'An‘ane (An)',
        category: 'anane' as const,
      };

      for (const part of parts) {
        const cleanedPart = cleanNarratorSegmentAr(part);
        const normPart = normalizeAr(cleanedPart);
        if (!isLikelyValidNarratorName(normPart)) continue;
        narrators.push({
          rawAr: cleanedPart,
          normAr: normPart,
          transmissionTermAr: verb.labelAr,
          transmissionTermTr: verb.labelTr,
          transmissionCategory: verb.category,
        });
      }

      if (narrators.length > 0) {
        hops.push({
          narrators,
          transmissionTermAr: verb.labelAr,
          transmissionTermTr: verb.labelTr,
          transmissionCategory: verb.category,
        });
      }
    }

    if (hops.length > 0) {
      parsedChains.push({ hops });
    }
  }

  return parsedChains;
}

interface NarratorReliabilityMeta {
  reliabilityGrade: string;
  reliabilityTier: IsnadReliabilityTier;
  reliabilityNote: string;
  region?: string;
}

/**
 * Curated classical cerh & ta‘dîl grades (primarily İbn Hacer el-Askalânî's
 * Takrîbü’t-Tehzîb) and scholarly centers for major recurring transmitters.
 */
const TRANSMITTER_RELIABILITY_MAP: Record<string, NarratorReliabilityMeta> = {
  'ibn-sihab-zuhri': {
    reliabilityGrade: 'Fakîh · Hâfız · Müttefekun Aleyh İmam',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Celîlü’l-kadr, fakîh ve hâfız; tedvîn döneminin en güvenilir otoritelerindendir.',
    region: 'Medine / Şam',
  },
  'nafi-mevla-ibn-omer': {
    reliabilityGrade: 'Sika · Sebt · Fakîh',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sika, sebt ve meşhur fakîh; İbn Ömer rivayetlerinin en sağlam halkasıdır.',
    region: 'Medine',
  },
  'urve-b-zubeyr': {
    reliabilityGrade: 'Sika · Fakîh · Meşhur',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sika, fakîh ve Medine’nin yedi fakihinden (Fukaha-i Seb‘a); Hz. Âişe rivayetlerinde hüccettir.',
    region: 'Medine',
  },
  'hisam-b-urve': {
    reliabilityGrade: 'Sika · Fakîh',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sika ve fakîh; babası Urve’den nakillerinde Kütüb-i Sitte’nin temel râvîlerindendir.',
    region: 'Medine / Irak',
  },
  'said-b-museyyeb': {
    reliabilityGrade: 'Hüccet · Seyyidü’t-Tâbiîn',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Tâbiînin ulusu, fakîh ve sika sebt; Ebû Hüreyre’den rivayette en önde gelen râvîdir.',
    region: 'Medine',
  },
  'abdurrahman-el-arec': {
    reliabilityGrade: 'Sika · Sebt · Âlim',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sika, sebt ve âlim; Ebû Hüreyre’den en güvenilir nakilcilerdendir.',
    region: 'Medine / İskenderiye',
  },
  'ebuz-zinad': {
    reliabilityGrade: 'Sika · Fakîh',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sika ve fakîh; A‘rec → Ebû Hüreyre zincirinin meşhur Medineli râvîsidir.',
    region: 'Medine',
  },
  'ebu-salih-semman': {
    reliabilityGrade: 'Sika · Sebt',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sika ve sebt; Ebû Hüreyre’nin en çok hadis rivayet eden güvenilir talebesidir.',
    region: 'Medine',
  },
  'ebu-seleme-b-abdurrahman': {
    reliabilityGrade: 'Sika · Müksir · Fakîh',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sika, fakîh ve çok hadis nakleden Medineli tâbiî imamıdır.',
    region: 'Medine',
  },
  'salim-b-abdullah': {
    reliabilityGrade: 'Sika · Sebt · Fakîh',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Fukaha-i Seb‘a’dan, sebt ve âbid; babası İbn Ömer’den en sağlam rivayet zinciridir.',
    region: 'Medine',
  },
  'alkame-b-vakkas': {
    reliabilityGrade: 'Sika · Tâbiî',
    reliabilityTier: 'sika',
    reliabilityNote: 'Takrîb: Sika; “Ameller niyetlere göredir” hadisini Hz. Ömer’den nakleden Medineli tâbiîdir.',
    region: 'Medine',
  },
  'alkame-b-kays': {
    reliabilityGrade: 'Sika · Sebt · Fakîh',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sika, sebt, fakîh ve âbid; İbn Mes‘ûd’un Kûfe’deki en seçkin talebesidir.',
    region: 'Kûfe',
  },
  'muhammed-b-ibrahim-teymi': {
    reliabilityGrade: 'Sika',
    reliabilityTier: 'sika',
    reliabilityNote: 'Takrîb: Sika (bazı rivayetlerinde efrâd bulunsa da Kütüb-i Sitte râvîsidir).',
    region: 'Medine',
  },
  'yahya-b-said-ensari': {
    reliabilityGrade: 'Sika · Sebt',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sika ve sebt; Medine kadılığı yapmış büyük tâbiî hadis imamıdır.',
    region: 'Medine / Irak',
  },
  'katade-b-diame': {
    reliabilityGrade: 'Sika · Sebt (Hâfız)',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sika ve sebt hâfız; semâ tasrihiyle naklettiği rivayetler en üst derecede sahîhtir.',
    region: 'Basra',
  },
  'suleyman-el-ames': {
    reliabilityGrade: 'Sika · Hâfız · Ârif bi’l-Kırâe',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sika, hâfız ve kırâat âlimi; Kûfe hadis mektebinin temel direklerindendir.',
    region: 'Kûfe',
  },
  'muhammed-b-sirin': {
    reliabilityGrade: 'Sika · Sebt · Âbid',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sika, sebt, âbid ve büyük kadir sahibi Basralı tâbiî imamıdır.',
    region: 'Basra',
  },
  'hasan-el-basri': {
    reliabilityGrade: 'Sika · Fakîh · Fâzıl',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sika, fakîh ve meşhur imam; muttasıl semâ kayıtlarıyla nakilleri sahîhtir.',
    region: 'Basra',
  },
  'ata-b-ebi-rebah': {
    reliabilityGrade: 'Sika · Fakîh · Fâzıl',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sika ve fakîh; Mekke fıkıh ve hadis mektebinin müftüsüdür.',
    region: 'Mekke',
  },
  'mucahid-b-cebr': {
    reliabilityGrade: 'Sika · İmâm fi’t-Tefsîr',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sika, tefsir ve ilimde imam; İbn Abbâs’ın en önde gelen talebesidir.',
    region: 'Mekke',
  },
  'ikrimet-mevla-ibn-abbas': {
    reliabilityGrade: 'Sika · Sebt · Âlim bi’t-Tefsîr',
    reliabilityTier: 'sika',
    reliabilityNote: 'Takrîb: Sika ve sebt tefsir âlimi; Buhârî başta olmak üzere Kütüb-i Tis’a’da delil alınmıştır.',
    region: 'Mekke / Medine',
  },
  'tavus-b-keysan': {
    reliabilityGrade: 'Sika · Fakîh · Fâzıl',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sika, fakîh ve fâzıl; Yemen ve Mekke’nin büyük tâbiî râvîsidir.',
    region: 'Yemen',
  },
  'amir-es-sabi': {
    reliabilityGrade: 'Sika · Meşhur · Fakîh',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sika, meşhur fakîh ve fâzıl; Kûfe’de yüzlerce sahâbîye yetişmiştir.',
    region: 'Kûfe',
  },
  'ibrahim-en-nehai': {
    reliabilityGrade: 'Sika · Fakîh',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sika ve fakîh; Kûfe fıkıh geleneğinin merkezindeki tâbiî imamıdır.',
    region: 'Kûfe',
  },
  'mesruk-b-ecda': {
    reliabilityGrade: 'Sika · Fakîh · Âbid',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sika, fakîh, âbid ve muhadram; Hz. Âişe ve İbn Mes‘ûd’un seçkin talebesidir.',
    region: 'Kûfe',
  },
  'esved-b-yezid': {
    reliabilityGrade: 'Sika · Müksir · Fakîh',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sika, fakîh ve muhadram; İbn Mes‘ûd ve Hz. Âişe tarîkinin güvenilir râvîsidir.',
    region: 'Kûfe',
  },
  'sabit-el-bunani': {
    reliabilityGrade: 'Sika · Âbid',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sika ve âbid; Enes b. Mâlik’ten en sağlam rivayet nakleden Basralı tâbiîdir.',
    region: 'Basra',
  },
  'hemmm-b-munebbih': {
    reliabilityGrade: 'Sika',
    reliabilityTier: 'sika',
    reliabilityNote: 'Takrîb: Sika; Ebû Hüreyre’den yazılı olarak aktardığı es-Sahîfetü’s-Sahîha ile meşhurdur.',
    region: 'Yemen',
  },
  'amr-b-dinar': {
    reliabilityGrade: 'Sika · Sebt',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sika ve sebt; Mekke’nin müftüsü ve en güvenilir hadis hafızlarındandır.',
    region: 'Mekke',
  },
  'ebu-ishak-es-sebii': {
    reliabilityGrade: 'Sika · Müksir · Âbid',
    reliabilityTier: 'sika',
    reliabilityNote: 'Takrîb: Sika, çok rivayet eden âbid; ömrünün son dönemindeki rivayetler dışında hüccettir.',
    region: 'Kûfe',
  },
  'ebuz-zubeyr-mekki': {
    reliabilityGrade: 'Sadûk (Müslim Râvîsi)',
    reliabilityTier: 'saduk',
    reliabilityNote: 'Takrîb: Sadûk; Câbir b. Abdullah’tan semâ tasrihli rivayetleri Sahîh-i Müslim’de esas alınmıştır.',
    region: 'Mekke',
  },
  'humeyd-et-tavil': {
    reliabilityGrade: 'Sika',
    reliabilityTier: 'sika',
    reliabilityNote: 'Takrîb: Sika; Enes b. Mâlik’ten nakilleri Kütüb-i Sitte’de yaygın olarak yer alır.',
    region: 'Basra',
  },
  'kasim-b-muhammed': {
    reliabilityGrade: 'Sika · Hüccet · Fakîh',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sika ve Medine’nin yedi fakihinden biri; halası Hz. Âişe’den en sağlam râvîlerdendir.',
    region: 'Medine',
  },
  'said-el-makburi': {
    reliabilityGrade: 'Sika',
    reliabilityTier: 'sika',
    reliabilityNote: 'Takrîb: Sika; Ebû Hüreyre’den doğrudan rivayet eden Medineli râvîdir.',
    region: 'Medine',
  },
  'ibn-munekdir': {
    reliabilityGrade: 'Sika · Fâzıl',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sika ve fâzıl; Medine’nin meşhur âbid ve hadis râvîsidir.',
    region: 'Medine',
  },
  'imam-malik': {
    reliabilityGrade: 'İmâm-ı Dâri’l-Hicre · Hüccet',
    reliabilityTier: 'imam',
    reliabilityNote: 'Takrîb: Hadis ve fıkıhta re’sü’l-mütkinîn; el-Muvatta müellifi ve Mâlikî mezhebinin imamıdır.',
    region: 'Medine',
  },
  'sufyan-b-uyeyne': {
    reliabilityGrade: 'Sika · Hâfız · Fakîh · İmâm',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sika, hâfız, fakîh ve hüccet; Hicaz hadis okulunun büyük imamıdır.',
    region: 'Mekke',
  },
  'sufyan-es-sevri': {
    reliabilityGrade: 'Emîrü’l-Mü’minîn fi’l-Hadîs · Hüccet',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sika, hâfız, fakîh, âbid ve hüccet; hadis ilminde en yüksek ta‘dîl mertebesindedir.',
    region: 'Kûfe',
  },
  sufyan: {
    reliabilityGrade: 'Sika · Hâfız · İmâm',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sened bağlamına göre Süfyân es-Sevrî veya Süfyân b. Uyeyne; her ikisi de hüccet derecesinde hâfızdır.',
    region: 'Kûfe / Mekke',
  },
  'sube-b-haccac': {
    reliabilityGrade: 'Emîrü’l-Mü’minîn fi’l-Hadîs · Sika Sebt',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sika, hâfız ve mütkin; Irak’ta cerh ve ta‘dîl ilminin kurucu otoritesidir.',
    region: 'Basra',
  },
  'leyst-b-sad': {
    reliabilityGrade: 'Sika · Sebt · Fakîh · İmâm',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sika, sebt ve meşhur fakîh; Mısır’ın hadis ve fıkıh imamıdır.',
    region: 'Mısır',
  },
  'mamer-b-rasid': {
    reliabilityGrade: 'Sika · Sebt · Fâzıl',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sika, sebt ve fâzıl; Zührî’nin en güvenilir talebelerindendir.',
    region: 'Basra / Yemen',
  },
  'ibn-cureyc': {
    reliabilityGrade: 'Sika · Fakîh · Fâzıl',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sika, fakîh ve fâzıl; Mekke’de ilk tasnif eserlerinden birini telif etmiştir.',
    region: 'Mekke',
  },
  'hammad-b-zeyd': {
    reliabilityGrade: 'Sika · Sebt · Fakîh',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sika, sebt ve fakîh; Basra hadis hafızlarının en sağlamlarındandır.',
    region: 'Basra',
  },
  'hammad-b-seleme': {
    reliabilityGrade: 'Sika · Âbid',
    reliabilityTier: 'sika',
    reliabilityNote: 'Takrîb: Sika ve âbid; Sâbit el-Bünânî’den rivayette en yetkin isimdir.',
    region: 'Basra',
  },
  'eyyub-es-sahtiyani': {
    reliabilityGrade: 'Sika · Sebt · Hüccet',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sika, sebt ve hüccet; büyük tâbiî ve etbâ neslinin Basra’daki imamıdır.',
    region: 'Basra',
  },
  'mansur-b-mutemir': {
    reliabilityGrade: 'Sika · Sebt',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sika ve sebt; Kûfe’nin en sağlam ve tedlîsten uzak râvîlerindendir.',
    region: 'Kûfe',
  },
  evzai: {
    reliabilityGrade: 'Sika · Celîl · İmâm',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sika ve celîl; Şam bölgesinin fıkıh ve hadis imamıdır.',
    region: 'Şam / Beyrut',
  },
  'abdurrezzak-sanani': {
    reliabilityGrade: 'Sika · Hâfız · Musannif',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sika, hâfız ve meşhur musannif; el-Musannef’in müellifidir.',
    region: 'San‘â (Yemen)',
  },
  'veki-b-cerrah': {
    reliabilityGrade: 'Sika · Hâfız · Âbid',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sika, hâfız ve âbid; Kûfe’nin hadis otoritesi ve İmam Şâfiî’nin hocasıdır.',
    region: 'Kûfe',
  },
  'abdullah-b-mubarek': {
    reliabilityGrade: 'Sika · Sebt · Fakîh · Mücâhid',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sika, sebt, fakîh ve âlim; hayrın tüm hasletlerini kendinde toplayan Horasan imamıdır.',
    region: 'Merv (Horasan)',
  },
  'yahya-b-said-kattan': {
    reliabilityGrade: 'Sika · Mütkin · Hâfız · İmâm',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sika, mütkin, hâfız ve kudve; hadis tenkidi ve rical ilminin büyük imamıdır.',
    region: 'Basra',
  },
  'abdurrahman-b-mehdi': {
    reliabilityGrade: 'Sika · Sebt · Hâfız · Ârif bi’r-Ricâl',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sika, sebt, hâfız ve rical münekkidi; hadis ilminde hüccettir.',
    region: 'Basra',
  },
  'kuteybe-b-said': {
    reliabilityGrade: 'Sika · Sebt',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sika ve sebt; Buhârî, Müslim ve sünen imamlarının önde gelen hocasıdır.',
    region: 'Belh (Horasan)',
  },
  'ebu-bekir-b-ebi-seybe': {
    reliabilityGrade: 'Sika · Hâfız · Musannif',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sika, hâfız ve el-Musannef müellifi; Müslim ve İbn Mâce’nin başlıca hocasıdır.',
    region: 'Kûfe',
  },
  'musedded-b-muserhed': {
    reliabilityGrade: 'Sika · Hâfız',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sika ve hâfız; Basra’da ilk Müsned tasnif eden ve Buhârî’nin başlıca şeyhlerindendir.',
    region: 'Basra',
  },
  humeydi: {
    reliabilityGrade: 'Sika · Hâfız · Fakîh',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sika, hâfız ve fakîh; İmam Buhârî’nin Sahîh’indeki ilk hadisin şeyhidir.',
    region: 'Mekke',
  },
  'yahya-b-yahya-temimi': {
    reliabilityGrade: 'Sika · Sebt · İmâm',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sika, sebt ve imam; Nîşâbur’un hadis şeyhi ve Sahîhayn râvîsidir.',
    region: 'Nîşâbur',
  },
  'zuheyr-b-harb': {
    reliabilityGrade: 'Sika · Sebt',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sika ve sebt; Ebû Hayseme künyesiyle tanınan büyük Bağdat muhaddisidir.',
    region: 'Bağdat',
  },
  'ishak-b-rahuye': {
    reliabilityGrade: 'Sika · Hâfız · Müctehid',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sika, hâfız ve müctehid; Horasan’ın imamı ve Buhârî’nin hocasıdır.',
    region: 'Merv / Nîşâbur',
  },
  'ali-b-medini': {
    reliabilityGrade: 'Sika · Sebt · İmâm · A‘lemü’n-Nâs bi’l-İlel',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sika, sebt ve hadis ileli konusunda döneminin en büyük otoritesidir.',
    region: 'Basra',
  },
  'ebul-yeman': {
    reliabilityGrade: 'Sika · Sebt',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sika ve sebt; Şuayb → Zührî tarîkinin en sağlam nakilcisidir.',
    region: 'Humus (Şam)',
  },
  'abdullah-b-yusuf-tinnisi': {
    reliabilityGrade: 'Sika · Mütkin',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sika ve mütkin; İmam Mâlik’in Muvatta’ını en sağlam nakleden râvîlerdendir.',
    region: 'Dımaşk / Mısır',
  },
  'ibn-vehb': {
    reliabilityGrade: 'Sika · Hâfız · Âbid',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sika, hâfız ve âbid; Mâlik ve Leys’in Mısır’daki önde gelen talebesidir.',
    region: 'Mısır',
  },
  'affan-b-muslim': {
    reliabilityGrade: 'Sika · Sebt',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sika ve sebt; Basra ve Bağdat’ın büyük muhaddislerinden ve Buhârî’nin şeyhidir.',
    region: 'Basra / Bağdat',
  },
  'suleyman-b-harb': {
    reliabilityGrade: 'Sika · İmâm · Hâfız',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sika, imam ve hâfız; Mekke kadılığı yapmış büyük muhaddistir.',
    region: 'Basra',
  },
  'ebu-nuaym-fadl': {
    reliabilityGrade: 'Sika · Sebt',
    reliabilityTier: 'sika-sebt',
    reliabilityNote: 'Takrîb: Sika ve sebt; Buhârî’nin Kûfe’deki en önde gelen hocalarındandır.',
    region: 'Kûfe',
  },
  // Hasen (Sadûk) kategorisi
  'muhammed-b-ishak': {
    reliabilityGrade: 'Sadûk (Hasenü’l-Hadîs · Sîret İmamı)',
    reliabilityTier: 'saduk',
    reliabilityNote: 'Takrîb: Sadûk; semâ tasrihli rivayetleri hasen derecesinde delil alınır.',
    region: 'Medine / Irak',
  },
  'muhammed-b-amr-alkame': {
    reliabilityGrade: 'Sadûk (Hasenü’l-Hadîs)',
    reliabilityTier: 'saduk',
    reliabilityNote: 'Takrîb: Sadûk lehü evhâm; rivayetleri müstakilen hasen derecesinde kabul edilir.',
    region: 'Medine',
  },
  'amr-b-suayb': {
    reliabilityGrade: 'Sadûk (Hasenü’l-Hadîs)',
    reliabilityTier: 'saduk',
    reliabilityNote: 'Takrîb: Sadûk; babası ve dedesinden nakilleri cumhur muhaddislerce hasen görülür.',
    region: 'Tâif / Mekke',
  },
  'behz-b-hakim': {
    reliabilityGrade: 'Sadûk (Hasenü’l-Hadîs)',
    reliabilityTier: 'saduk',
    reliabilityNote: 'Takrîb: Sadûk; sünen kitaplarındaki rivayetleri hasen mertebesinde değerlendirilir.',
    region: 'Basra',
  },
  'asim-b-behdele': {
    reliabilityGrade: 'Sadûk (Hasenü’l-Hadîs · Kırâat İmamı)',
    reliabilityTier: 'saduk',
    reliabilityNote: 'Takrîb: Sadûk lehü evhâm, kırâatte hüccet; hadis rivayeti hasen derecesindedir.',
    region: 'Kûfe',
  },
  // Zayıf kategorisi
  'ibn-lehia': {
    reliabilityGrade: 'Zayıf (İhtilât Sonrası)',
    reliabilityTier: 'zayif',
    reliabilityNote: 'Takrîb: Sadûk ancak kitaplarının yanmasından sonra ihtilât ettiği için münferit nakli zayıftır.',
    region: 'Mısır',
  },
  'atiyye-el-avfi': {
    reliabilityGrade: 'Zayıf · Müdellis',
    reliabilityTier: 'zayif',
    reliabilityNote: 'Takrîb: Sadûk yuhtı’ kesîran, müdellis; hadis imamlarınca zayıf râvîler arasında sayılır.',
    region: 'Kûfe',
  },
  'sehr-b-havseb': {
    reliabilityGrade: 'Zayıf / Leyyinü’l-Hadîs',
    reliabilityTier: 'zayif',
    reliabilityNote: 'Takrîb: Sadûk kesîrü’l-irsâl ve’l-evhâm; münferit rivayetleri zayıf kabul edilir.',
    region: 'Şam',
  },
  'haris-el-aver': {
    reliabilityGrade: 'Zayıf',
    reliabilityTier: 'zayif',
    reliabilityNote: 'Takrîb: Hıfzı ve rivayet tenkidi bakımından zayıf değerlendirilen Kûfeli râvîdir.',
    region: 'Kûfe',
  },
  'leys-b-ebi-suleym': {
    reliabilityGrade: 'Zayıf (İhtilât)',
    reliabilityTier: 'zayif',
    reliabilityNote: 'Takrîb: Sadûk ancak sonradan şiddetli ihtilât ettiği için hadisi ayrıştırılamayıp terkedilmiştir.',
    region: 'Kûfe',
  },
  'haccac-b-ertat': {
    reliabilityGrade: 'Zayıf (Kesîrü’l-Hatâ ve’t-Tedlîs)',
    reliabilityTier: 'zayif',
    reliabilityNote: 'Takrîb: Fakîh olmakla birlikte çokça hata ve tedlîs yaptığı için münferit rivayeti zayıftır.',
    region: 'Kûfe',
  },
  'yezid-b-ebi-ziyad': {
    reliabilityGrade: 'Zayıf (İhtilât)',
    reliabilityTier: 'zayif',
    reliabilityNote: 'Takrîb: Zayıf; ileri yaşında hafızası değiştiği için rivayetleri tenkit edilmiştir.',
    region: 'Kûfe',
  },
  'ibn-ebi-leyla': {
    reliabilityGrade: 'Zayıf (Seyyiü’l-Hıfz)',
    reliabilityTier: 'zayif',
    reliabilityNote: 'Takrîb: Sadûk ancak hıfzı çok zayıf (seyyiü’l-hıfz cidden); fıkıhta imam, hadiste zayıftır.',
    region: 'Kûfe',
  },
  'mucalid-b-said': {
    reliabilityGrade: 'Zayıf',
    reliabilityTier: 'zayif',
    reliabilityNote: 'Takrîb: Leyse bi’l-kavî (kuvvetli değildir); ömrünün sonunda hıfzı değişmiştir.',
    region: 'Kûfe',
  },
  'abdurrahman-el-ifriki': {
    reliabilityGrade: 'Zayıf',
    reliabilityTier: 'zayif',
    reliabilityNote: 'Takrîb: Hıfzı zayıf; münferit rivayetleri cerh-ta‘dîl âlimlerince zayıf sayılmıştır.',
    region: 'İfrîkiyye (Tunus)',
  },
  'ebu-maser-sindi': {
    reliabilityGrade: 'Zayıf',
    reliabilityTier: 'zayif',
    reliabilityNote: 'Takrîb: Zayıf; megâzî ilminde mâhir olmakla birlikte hadis isnâdında zayıftır.',
    region: 'Medine / Bağdat',
  },
  'cabir-el-cufi': {
    reliabilityGrade: 'Zayıf',
    reliabilityTier: 'zayif',
    reliabilityNote: 'Takrîb: Zayıf; hadis imamlarının çoğunluğu rivayetini delil olarak kabul etmemiştir.',
    region: 'Kûfe',
  },
};

const AUTHENTICITY_LABELS_TR: Record<IsnadAuthenticityLevel, string> = {
  sahih: 'Sahîh',
  hasen: 'Hasen',
  zayif: 'Zayıf',
};

function tierToAuthenticityLevel(tier: IsnadReliabilityTier): IsnadAuthenticityLevel {
  if (tier === 'zayif') return 'zayif';
  if (tier === 'saduk') return 'hasen';
  return 'sahih';
}

function detectHadithGradeLevel(hadith: HadithRecord): IsnadAuthenticityLevel | null {
  if (hadith.bookId === 'bukhari' || hadith.bookId === 'muslim') {
    return 'sahih';
  }
  const grades = hadith.grades ?? [];
  if (grades.length === 0) return null;

  let hasSahih = false;
  let hasHasan = false;
  let hasWeak = false;

  for (const g of grades) {
    const text = (g.grade ?? '').toLowerCase();
    if (!text) continue;
    if (/(daif|da'if|daeef|weak|mawdu|maudu|munkar|batil|zay[ıi]f|uydurma|metruk)/.test(text)) {
      hasWeak = true;
    } else if (/(sahih|sahîh)/.test(text)) {
      hasSahih = true;
    } else if (/(hasan|hasen|jayyid|ceyyid)/.test(text)) {
      hasHasan = true;
    }
  }

  if (hasWeak && !hasSahih) return 'zayif';
  if (hasHasan && !hasSahih) return 'hasen';
  if (hasSahih) return 'sahih';
  if (hasWeak) return 'zayif';
  return null;
}

interface ResolvedReliabilityResult extends NarratorReliabilityMeta {
  authenticityLevel: IsnadAuthenticityLevel;
  authenticityLabelTr: string;
}

function resolveNarratorReliability(params: {
  role: IsnadNodeRole;
  profileId?: string;
  byBook: Record<BookId, number>;
  hadithGradeLevel?: IsnadAuthenticityLevel | null;
}): ResolvedReliabilityResult {
  const { role, profileId, byBook, hadithGradeLevel } = params;

  const finalize = (meta: NarratorReliabilityMeta): ResolvedReliabilityResult => {
    const level = tierToAuthenticityLevel(meta.reliabilityTier);
    return {
      ...meta,
      authenticityLevel: level,
      authenticityLabelTr: AUTHENTICITY_LABELS_TR[level],
    };
  };

  if (role === 'prophet') {
    return finalize({
      reliabilityGrade: 'Vahiy ve Sünnet Kaynağı',
      reliabilityTier: 'source',
      reliabilityNote: 'Tüm sahîh isnâd zincirlerinin kendisinde birleştiği nübüvvet kaynağıdır.',
      region: 'Mekke / Medine',
    });
  }

  if (role === 'compiler') {
    return finalize({
      reliabilityGrade: 'Hüccet · Kütüb-i Tis’a İmamı',
      reliabilityTier: 'imam',
      reliabilityNote: 'Kütüb-i Tis’a müellifi; hadis usûlü ve isnâd tenkidinde otorite musanniftir.',
    });
  }

  if (role === 'sahabi') {
    return finalize({
      reliabilityGrade: 'Sahâbî · Adîl (İcmâ ile Güvenilir)',
      reliabilityTier: 'sahabi',
      reliabilityNote:
        'Ehl-i sünnet hadis usûlü icmâına göre tüm sahâbîler adîldir; rivayetleri senedin ilk güvenilir halkasını oluşturur.',
      region: 'Medine / İslâm Beldeleri',
    });
  }

  if (profileId && TRANSMITTER_RELIABILITY_MAP[profileId]) {
    return finalize(TRANSMITTER_RELIABILITY_MAP[profileId]);
  }

  if (profileId) {
    return finalize({
      reliabilityGrade: 'Sika · Güvenilir (Kütüb-i Sitte Râvîsi)',
      reliabilityTier: 'sika',
      reliabilityNote:
        'Klasik rical kaynaklarında (Takrîbü’t-Tehzîb) güvenilir kabul edilen ve Kütüb-i Tis’a isnâdlarında sık geçen muhaddis.',
    });
  }

  const inSahihayn = (byBook.bukhari ?? 0) > 0 || (byBook.muslim ?? 0) > 0;
  if (inSahihayn) {
    return finalize({
      reliabilityGrade: 'Sika (Sahîhayn Ricâli)',
      reliabilityTier: 'sika',
      reliabilityNote:
        'Sahîh-i Buhârî ve/veya Sahîh-i Müslim isnâdlarında rivayeti bulunan râvî; ayrıntılı cerh-ta‘dîl kayıtları için rical tabakâtına başvurulur.',
    });
  }

  if (hadithGradeLevel === 'zayif') {
    return finalize({
      reliabilityGrade: 'Zayıf / Tenkitli Sened Halkası',
      reliabilityTier: 'zayif',
      reliabilityNote:
        'Bu hadis muhaddis kayıtlarında Zayıf hüküm aldığından Sahîhayn dışında kalan bu sened halkası tenkitli olarak işaretlenmiştir.',
    });
  }

  return finalize({
    reliabilityGrade: 'Sadûk / Hasen (Kütüb-i Tis’a Ricâli)',
    reliabilityTier: 'saduk',
    reliabilityNote:
      'Sünen ve Müsned kaynaklarının sened zincirinde nakli bulunan râvî; klasik rical tasnifinde Hasen/Sadûk bandında değerlendirilir.',
  });
}

interface ResolvedNarratorIdentity {
  nodeId: string;
  profileId?: string;
  nameTr: string;
  nameAr: string;
  roleHint?: 'sahabi' | 'tabiin' | 'etba' | 'seyh';
  deathHijri?: string;
  bioNote?: string;
  canonicalNarratorId?: string;
  searchTokensAr: string[];
}

function resolveNarratorIdentity(
  rawAr: string,
  normAr: string,
  isLastInChain: boolean,
): ResolvedNarratorIdentity {
  // 0. Exact/short canonical Sahâbî aliases (especially for Shamela chains like "عن ابن عمر", "عن عمر")
  const shortSahabiAliases: Array<[RegExp, string]> = [
    [/^(?:عبد\s+الله\s+بن\s+عمر|ابن\s+عمر|بن\s+عمر)(?:$|\s)/, 'ibn-omer'],
    [/^(?:عبد\s+الله\s+بن\s+عباس|ابن\s+عباس|بن\s+عباس)(?:$|\s)/, 'ibn-abbas'],
    [/^(?:عبد\s+الله\s+بن\s+مسعود|ابن\s+مسعود|بن\s+مسعود)(?:$|\s)/, 'ibn-mesud'],
    [/^(?:اب[وي]\s+هريره)(?:$|\s)/, 'ebu-hureyre'],
    [/^(?:عايشه)(?:$|\s)/, 'hz-aise'],
    [/^(?:انس(?:\s+بن\s+مالك)?)$/, 'enes-b-malik'],
    [/^(?:جابر(?:\s+بن\s+عبد\s+الله)?)$/, 'cabir-b-abdullah'],
    [/^(?:اب[وي]\s+سعيد(?:\s+الخدري)?)$/, 'ebu-said-hudri'],
    [/^(?:عمر(?:\s+بن\s+الخطاب)?)$/, 'omer-b-hattab'],
    [/^(?:علي(?:\s+بن\s+ابي\s+طالب)?)$/, 'ali-b-ebi-talib'],
    [/^(?:عثمان(?:\s+بن\s+عفان)?)$/, 'osman-b-affan'],
    [/^(?:اب[وي]\s+بكر(?:\s+الصديق)?)$/, 'ebu-bekir-siddik'],
    [/^(?:اب[وي]\s+موسي(?:\s+الاشعري)?)$/, 'ebu-musa-esari'],
  ];

  for (const [re, canonicalId] of shortSahabiAliases) {
    if (re.test(normAr)) {
      const needsTailGuard =
        canonicalId === 'omer-b-hattab' ||
        canonicalId === 'ali-b-ebi-talib' ||
        canonicalId === 'osman-b-affan' ||
        canonicalId === 'ebu-bekir-siddik';
      if (needsTailGuard && !isLastInChain && normAr.split(' ').length <= 2) {
        continue;
      }
      const sahabi = CANONICAL_NARRATORS.find((n) => n.id === canonicalId);
      if (sahabi) {
        return {
          nodeId: `narrator:${sahabi.id}`,
          profileId: sahabi.id,
          nameTr: sahabi.nameTr,
          nameAr: sahabi.nameAr,
          roleHint: 'sahabi',
          deathHijri: sahabi.deathHijri,
          bioNote: sahabi.roleNote,
          canonicalNarratorId: sahabi.id,
          searchTokensAr: [normalizeAr(sahabi.nameAr)],
        };
      }
    }
  }

  // 1. Check canonical Sahâbî registry (especially strong for the final narrator closest to Prophet)
  for (const sahabi of CANONICAL_NARRATORS) {
    // Allow matching Sahâbî anywhere if full name matches, or at the tail of chain for shorter forms
    const matched = sahabi.arPatterns.some((re) => re.test(normAr) || re.test(`عن ${normAr}`));
    if (matched) {
      // Avoid misclassifying "أبو بكر بن أبي شيبة" as "أبو بكر الصديق"
      if (sahabi.id === 'ebu-bekir-siddik' && /ابي\s+شيبه/.test(normAr)) continue;
      if (sahabi.id === 'ali-b-ebi-talib' && !isLastInChain && !/ابي\s+طالب/.test(normAr)) continue;
      if (sahabi.id === 'omer-b-hattab' && !isLastInChain && !/الخطاب/.test(normAr)) continue;
      if (sahabi.id === 'osman-b-affan' && !isLastInChain && !/عفان/.test(normAr)) continue;
      if (sahabi.id === 'sad-b-ebi-vakkas' && !isLastInChain && !/وقاص/.test(normAr)) continue;

      return {
        nodeId: `narrator:${sahabi.id}`,
        profileId: sahabi.id,
        nameTr: sahabi.nameTr,
        nameAr: sahabi.nameAr,
        roleHint: 'sahabi',
        deathHijri: sahabi.deathHijri,
        bioNote: sahabi.roleNote,
        canonicalNarratorId: sahabi.id,
        searchTokensAr: [normalizeAr(sahabi.nameAr)],
      };
    }
  }

  // 2. Check famous Tâbiîn / Etbâ / Şeyh registry
  for (const prof of FAMOUS_TRANSMITTERS) {
    if (prof.arPatterns.some((re) => re.test(normAr))) {
      return {
        nodeId: `narrator:${prof.id}`,
        profileId: prof.id,
        nameTr: prof.nameTr,
        nameAr: prof.nameAr,
        roleHint: prof.role,
        deathHijri: prof.deathHijri,
        bioNote: prof.bioNote,
        searchTokensAr: prof.searchTokensAr.map((t) => normalizeAr(t)),
      };
    }
  }

  // 3. Fallback: normalized custom narrator node with clean Turkish transliteration
  const compactKey = normAr
    .split(' ')
    .slice(0, 4)
    .join('-');
  const searchToken = normAr.split(' ').slice(0, 3).join(' ');

  return {
    nodeId: `raw:${compactKey}`,
    nameTr: transliterateArabicNameToTurkish(rawAr) || rawAr,
    nameAr: rawAr,
    searchTokensAr: searchToken.length >= 4 ? [searchToken] : [normAr],
  };
}

// ==================== CACHED 9-BOOK ISNAD CORPUS FOR FAST FREQUENCY QUERIES ====================

interface IndexedIsnadEntry {
  record: HadithRecord;
  bookId: BookId;
  normIsnadAr: string;
}

interface CachedIsnadCorpus {
  signature: string;
  totalIndexed: number;
  entries: IndexedIsnadEntry[];
  /** Per-token cache of matching entry indices (for fast node frequency + pairwise edge co-occurrence) */
  narratorMatchCache: Map<string, number[]>;
}

let cachedCorpus: CachedIsnadCorpus | null = null;

function buildOrGetIsnadCorpus(recordsByBook: Map<BookId, HadithRecord[]>): CachedIsnadCorpus {
  const sig = ALL_BOOK_IDS.map((b) => `${b}:${recordsByBook.get(b)?.length ?? 0}`).join('|');
  if (cachedCorpus && cachedCorpus.signature === sig) {
    return cachedCorpus;
  }

  const entries: IndexedIsnadEntry[] = [];
  let totalIndexed = 0;

  for (const bookId of ALL_BOOK_IDS) {
    const records = recordsByBook.get(bookId) ?? [];
    totalIndexed += records.length;
    for (const rec of records) {
      const prefixAr = rec.textAr ? normalizeAr(rec.textAr.slice(0, 360)) : '';
      entries.push({
        record: rec,
        bookId,
        normIsnadAr: prefixAr,
      });
    }
  }

  cachedCorpus = {
    signature: sig,
    totalIndexed,
    entries,
    narratorMatchCache: new Map(),
  };

  return cachedCorpus;
}

function getMatchingEntryIndices(
  corpus: CachedIsnadCorpus,
  cacheKey: string,
  searchTokensAr: string[],
  canonicalNarratorId: string | undefined,
  narratorIndex: CachedNarratorIndex,
): number[] {
  const cached = corpus.narratorMatchCache.get(cacheKey);
  if (cached) return cached;

  const matched: number[] = [];

  if (canonicalNarratorId) {
    const canonicalRecs = narratorIndex.byNarrator.get(canonicalNarratorId);
    if (canonicalRecs && canonicalRecs.length > 0) {
      const idSet = new Set(canonicalRecs.map((r) => r.id));
      for (let i = 0; i < corpus.entries.length; i += 1) {
        if (idSet.has(corpus.entries[i].record.id)) {
          matched.push(i);
        }
      }
      corpus.narratorMatchCache.set(cacheKey, matched);
      return matched;
    }
  }

  const validTokens = searchTokensAr.filter((t) => t.length >= 3);
  if (validTokens.length === 0) {
    corpus.narratorMatchCache.set(cacheKey, matched);
    return matched;
  }

  for (let i = 0; i < corpus.entries.length; i += 1) {
    const text = corpus.entries[i].normIsnadAr;
    if (!text) continue;
    for (let t = 0; t < validTokens.length; t += 1) {
      if (text.includes(validTokens[t])) {
        matched.push(i);
        break;
      }
    }
  }

  corpus.narratorMatchCache.set(cacheKey, matched);
  return matched;
}

function summarizeIndices(
  corpus: CachedIsnadCorpus,
  indices: number[],
  excludeHadithId: string,
): {
  totalOccurrences: number;
  byBook: Record<BookId, number>;
  booksCovered: number;
  sampleHadiths: IsnadSampleHadith[];
} {
  const byBook = emptyBookCounts();
  const sampleHadiths: IsnadSampleHadith[] = [];
  const sampledBooks = new Set<BookId>();

  for (let i = 0; i < indices.length; i += 1) {
    const entry = corpus.entries[indices[i]];
    byBook[entry.bookId] += 1;

    // Gather up to 4 diverse sample hadiths across different books (preferring Turkish translations)
    if (sampleHadiths.length < 4 && entry.record.id !== excludeHadithId) {
      const hasTr =
        entry.record.textTr &&
        !entry.record.textTr.includes('harekeli Arapça aslıyla arşivlenmiştir');
      if (hasTr && (!sampledBooks.has(entry.bookId) || sampleHadiths.length < 2)) {
        sampledBooks.add(entry.bookId);
        sampleHadiths.push({
          id: entry.record.id,
          bookId: entry.bookId,
          bookShortTitle: BOOKS_BY_ID[entry.bookId].shortTitle,
          hadithNumber: entry.record.hadithNumber,
          sectionNameTr: entry.record.sectionNameTr || BOOKS_BY_ID[entry.bookId].shortTitle,
          excerpt:
            entry.record.textTr.length > 135
              ? `${entry.record.textTr.slice(0, 135).trimEnd()}…`
              : entry.record.textTr,
        });
      }
    }
  }

  // Fill with Arabic-backed samples if Turkish samples were scarce
  if (sampleHadiths.length < 3) {
    for (let i = 0; i < indices.length && sampleHadiths.length < 3; i += 1) {
      const entry = corpus.entries[indices[i]];
      if (entry.record.id === excludeHadithId) continue;
      if (sampleHadiths.some((s) => s.id === entry.record.id)) continue;
      sampleHadiths.push({
        id: entry.record.id,
        bookId: entry.bookId,
        bookShortTitle: BOOKS_BY_ID[entry.bookId].shortTitle,
        hadithNumber: entry.record.hadithNumber,
        sectionNameTr: entry.record.sectionNameTr || BOOKS_BY_ID[entry.bookId].shortTitle,
        excerpt:
          entry.record.textTr.length > 135
            ? `${entry.record.textTr.slice(0, 135).trimEnd()}…`
            : entry.record.textTr,
      });
    }
  }

  const booksCovered = ALL_BOOK_IDS.filter((b) => byBook[b] > 0).length;
  return {
    totalOccurrences: indices.length,
    byBook,
    booksCovered,
    sampleHadiths,
  };
}

function countIntersection(sortedA: number[], sortedB: number[]): number {
  let i = 0;
  let j = 0;
  let count = 0;
  while (i < sortedA.length && j < sortedB.length) {
    if (sortedA[i] === sortedB[j]) {
      count += 1;
      i += 1;
      j += 1;
    } else if (sortedA[i] < sortedB[j]) {
      i += 1;
    } else {
      j += 1;
    }
  }
  return count;
}

/**
 * Builds the complete D3-ready Isnad Network Graph for a selected hadith,
 * enriched with real narrator frequencies and edge co-occurrence counts across all 9 books.
 */
export function buildHadithIsnadNetwork(params: {
  hadith: HadithRecord;
  recordsByBook: Map<BookId, HadithRecord[]>;
  narratorIndex: CachedNarratorIndex;
}): HadithIsnadNetworkResponse {
  const startedAt = Date.now();
  const { hadith, recordsByBook, narratorIndex } = params;
  const bookMeta = BOOKS_BY_ID[hadith.bookId];
  const corpus = buildOrGetIsnadCorpus(recordsByBook);

  const citation = `${bookMeta.citationPrefix}, ${hadith.sectionNameTr || 'Genel'}, ${hadith.hadithNumber}`;

  const rawAr = hadith.textAr?.trim() ?? '';
  const { isnadAr, hasProphetCue } = rawAr
    ? extractRawArabicIsnad(rawAr)
    : { isnadAr: '', hasProphetCue: false };

  let parsedChains = isnadAr ? parseArabicIsnadChains(isnadAr) : [];
  let sourceChannel: HadithIsnadNetworkResponse['sourceChannel'] =
    parsedChains.some((c) => c.hops.length >= 2)
      ? 'arabic-full'
      : parsedChains.length > 0
        ? 'arabic-short'
        : 'turkish-fallback';

  // Detect canonical companion narrator as fallback or anchor verification
  const detectedCanonicalId = detectCanonicalNarratorId(hadith);
  const detectedCanonicalDef = detectedCanonicalId
    ? CANONICAL_NARRATORS.find((n) => n.id === detectedCanonicalId)
    : undefined;

  if (parsedChains.length === 0 && detectedCanonicalDef) {
    sourceChannel = 'turkish-fallback';
    parsedChains = [
      {
        hops: [
          {
            narrators: [
              {
                rawAr: detectedCanonicalDef.nameAr,
                normAr: normalizeAr(detectedCanonicalDef.nameAr),
                transmissionTermAr: 'عَنْ',
                transmissionTermTr: 'Rivayet (An)',
                transmissionCategory: 'anane',
              },
            ],
            transmissionTermAr: 'عَنْ',
            transmissionTermTr: 'Rivayet (An)',
            transmissionCategory: 'anane',
          },
        ],
      },
    ];
  }

  const nodeMap = new Map<string, IsnadGraphNode>();
  const nodeSearchIndices = new Map<string, number[]>();
  const edgeMap = new Map<string, IsnadGraphEdge>();
  const chainsSummary: IsnadChainSummary[] = [];

  // 1. Add Prophet (Source) node at Tabaka 0 (unless clearly non-prophetic)
  const includeProphet = hasProphetCue || sourceChannel !== 'arabic-full' || parsedChains.length > 0;
  const prophetNodeId = 'source:prophet';

  if (includeProphet) {
    const bookCountsAll = emptyBookCounts();
    for (const b of ALL_BOOK_IDS) {
      bookCountsAll[b] = recordsByBook.get(b)?.length ?? 0;
    }
    const prophetRel = resolveNarratorReliability({
      role: 'prophet',
      byBook: bookCountsAll,
    });
    nodeMap.set(prophetNodeId, {
      id: prophetNodeId,
      nameTr: 'Hz. Peygamber (s.a.v.)',
      nameAr: 'رسول الله ﷺ',
      role: 'prophet',
      roleLabelTr: ROLE_LABELS_TR.prophet,
      tabakaIndex: 0,
      chainIndices: [],
      deathHijri: '11/632',
      bioNote: 'Hadis-i şeriflerin kaynağı · Kütüb-i Tis’a külliyatının merkezi',
      reliabilityGrade: prophetRel.reliabilityGrade,
      reliabilityTier: prophetRel.reliabilityTier,
      reliabilityNote: prophetRel.reliabilityNote,
      authenticityLevel: prophetRel.authenticityLevel,
      authenticityLabelTr: prophetRel.authenticityLabelTr,
      region: prophetRel.region,
      totalOccurrences: corpus.totalIndexed,
      booksCovered: ALL_BOOK_IDS.filter((b) => bookCountsAll[b] > 0).length,
      byBook: bookCountsAll,
      sampleHadiths: [],
    });
  }

  const hadithGradeLevel = detectHadithGradeLevel(hadith);

  // 2. Determine maximum hop depth across chains so Compiler sits cleanly on the rightmost column
  const maxChainHops = Math.max(1, ...parsedChains.map((c) => c.hops.length));
  const compilerTabaka = (includeProphet ? 1 : 0) + maxChainHops;
  const compilerNodeId = `compiler:${hadith.bookId}`;
  const compilerBookCounts = emptyBookCounts();
  const compilerCount = recordsByBook.get(hadith.bookId)?.length ?? 0;
  compilerBookCounts[hadith.bookId] = compilerCount;
  const compilerRel = resolveNarratorReliability({
    role: 'compiler',
    byBook: compilerBookCounts,
  });

  nodeMap.set(compilerNodeId, {
    id: compilerNodeId,
    nameTr: bookMeta.author,
    nameAr: bookMeta.arabicTitle,
    role: 'compiler',
    roleLabelTr: ROLE_LABELS_TR.compiler,
    tabakaIndex: compilerTabaka,
    chainIndices: [],
    deathHijri: `${bookMeta.authorDeathHijri} / ${bookMeta.authorDeathGregorian}`,
    bioNote: `${bookMeta.title} müellifi · Kütüb-i Tis’a kaynak imamı`,
    reliabilityGrade: compilerRel.reliabilityGrade,
    reliabilityTier: compilerRel.reliabilityTier,
    reliabilityNote: compilerRel.reliabilityNote,
    authenticityLevel: compilerRel.authenticityLevel,
    authenticityLabelTr: compilerRel.authenticityLabelTr,
    totalOccurrences: compilerCount,
    booksCovered: 1,
    byBook: compilerBookCounts,
    sampleHadiths: [],
  });

  // Helper to register or merge a narrator node and compute its Kütüb-i Tis'a frequency
  const ensureNarratorNode = (
    hopNarrator: ParsedTransmissionHop,
    positionFromSource: number, // 0 = earliest (Sahâbî), ascending toward compiler
    totalHopsInChain: number,
    chainIndex: number,
  ): IsnadGraphNode => {
    const isEarliest = positionFromSource === 0;
    const identity = resolveNarratorIdentity(hopNarrator.rawAr, hopNarrator.normAr, isEarliest);

    const existing = nodeMap.get(identity.nodeId);
    if (existing) {
      if (!existing.chainIndices.includes(chainIndex)) {
        existing.chainIndices.push(chainIndex);
      }
      return existing;
    }

    // Determine scholarly tabaka role
    let role: IsnadNodeRole = identity.roleHint ?? 'etba';
    if (!identity.roleHint) {
      if (isEarliest) {
        role = 'sahabi';
      } else if (positionFromSource === totalHopsInChain - 1 && totalHopsInChain >= 3) {
        role = 'seyh';
      } else if (positionFromSource === 1) {
        role = 'tabiin';
      } else {
        role = 'etba';
      }
    }

    // Align tabaka column proportionally from source (1) to compiler (compilerTabaka - 1)
    let tabakaIndex = (includeProphet ? 1 : 0) + positionFromSource;
    if (totalHopsInChain < maxChainHops && totalHopsInChain > 1) {
      const ratio = positionFromSource / (totalHopsInChain - 1);
      tabakaIndex =
        (includeProphet ? 1 : 0) + Math.round(ratio * (maxChainHops - 1));
    }

    const indices = getMatchingEntryIndices(
      corpus,
      identity.nodeId,
      identity.searchTokensAr,
      identity.canonicalNarratorId,
      narratorIndex,
    );
    nodeSearchIndices.set(identity.nodeId, indices);

    const summary = summarizeIndices(corpus, indices, hadith.id);
    // Ensure the current selected hadith itself is always counted at least once
    if (summary.byBook[hadith.bookId] === 0) {
      summary.byBook[hadith.bookId] = 1;
      summary.totalOccurrences += 1;
      summary.booksCovered = ALL_BOOK_IDS.filter((b) => summary.byBook[b] > 0).length;
    }

    const reliability = resolveNarratorReliability({
      role,
      profileId: identity.profileId,
      byBook: summary.byBook,
      hadithGradeLevel,
    });

    const node: IsnadGraphNode = {
      id: identity.nodeId,
      nameTr: identity.nameTr,
      nameAr: identity.nameAr,
      role,
      roleLabelTr: ROLE_LABELS_TR[role],
      tabakaIndex,
      chainIndices: [chainIndex],
      deathHijri: identity.deathHijri,
      bioNote: identity.bioNote,
      reliabilityGrade: reliability.reliabilityGrade,
      reliabilityTier: reliability.reliabilityTier,
      reliabilityNote: reliability.reliabilityNote,
      authenticityLevel: reliability.authenticityLevel,
      authenticityLabelTr: reliability.authenticityLabelTr,
      region: reliability.region,
      canonicalNarratorId: identity.canonicalNarratorId,
      totalOccurrences: summary.totalOccurrences,
      booksCovered: summary.booksCovered,
      byBook: summary.byBook,
      sampleHadiths: summary.sampleHadiths,
    };

    nodeMap.set(identity.nodeId, node);
    return node;
  };

  // Helper to add or merge a directed transmission edge (Teacher -> Student)
  const addEdge = (paramsEdge: {
    sourceId: string;
    targetId: string;
    chainIndex: number;
    termAr: string;
    termTr: string;
    category: IsnadGraphEdge['transmissionCategory'];
  }) => {
    if (paramsEdge.sourceId === paramsEdge.targetId) return;
    const edgeKey = `${paramsEdge.sourceId}->${paramsEdge.targetId}`;
    if (edgeMap.has(edgeKey)) return;

    let coCount = 1;
    const srcIndices = nodeSearchIndices.get(paramsEdge.sourceId);
    const tgtIndices = nodeSearchIndices.get(paramsEdge.targetId);

    if (paramsEdge.sourceId === prophetNodeId && tgtIndices) {
      coCount = Math.max(1, tgtIndices.length);
    } else if (paramsEdge.targetId === compilerNodeId && srcIndices) {
      const srcNode = nodeMap.get(paramsEdge.sourceId);
      coCount = Math.max(1, srcNode?.byBook[hadith.bookId] ?? 1);
    } else if (srcIndices && tgtIndices) {
      coCount = Math.max(1, countIntersection(srcIndices, tgtIndices));
    }

    edgeMap.set(edgeKey, {
      id: edgeKey,
      source: paramsEdge.sourceId,
      target: paramsEdge.targetId,
      chainIndex: paramsEdge.chainIndex,
      transmissionTermAr: paramsEdge.termAr,
      transmissionTermTr: paramsEdge.termTr,
      transmissionCategory: paramsEdge.category,
      corpusCoOccurrences: coCount,
    });
  };

  // 3. Assemble nodes & edges for every parsed tarîk (reversed so flow goes Source -> Sahâbî -> ... -> Compiler)
  parsedChains.forEach((chain, chainIndex) => {
    const chronologicalHops = [...chain.hops].reverse();
    const chainNodeIds: string[] = [];

    if (includeProphet) {
      const pNode = nodeMap.get(prophetNodeId)!;
      if (!pNode.chainIndices.includes(chainIndex)) pNode.chainIndices.push(chainIndex);
      chainNodeIds.push(prophetNodeId);
    }

    let previousLayerIds: string[] = includeProphet ? [prophetNodeId] : [];

    chronologicalHops.forEach((hop, posFromSource) => {
      const currentLayerIds: string[] = [];

      for (const hopNar of hop.narrators) {
        const node = ensureNarratorNode(
          hopNar,
          posFromSource,
          chronologicalHops.length,
          chainIndex,
        );
        if (!currentLayerIds.includes(node.id)) {
          currentLayerIds.push(node.id);
        }
        if (!chainNodeIds.includes(node.id)) {
          chainNodeIds.push(node.id);
        }
      }

      // Connect previous layer (Teacher) -> current layer (Student)
      // Note: the transmission term describing how Student received from Teacher is stored on the PREVIOUS hop in original Arabic order!
      const incomingHopInOriginalOrder =
        posFromSource === 0
          ? {
              transmissionTermAr: 'عَنْ',
              transmissionTermTr: 'Sohbet / Semâ',
              transmissionCategory: 'sema' as const,
            }
          : chronologicalHops[posFromSource - 1];

      for (const prevId of previousLayerIds) {
        for (const currId of currentLayerIds) {
          addEdge({
            sourceId: prevId,
            targetId: currId,
            chainIndex,
            termAr: incomingHopInOriginalOrder.transmissionTermAr,
            termTr: incomingHopInOriginalOrder.transmissionTermTr,
            category: incomingHopInOriginalOrder.transmissionCategory,
          });
        }
      }

      previousLayerIds = currentLayerIds;
    });

    // Connect Compiler's direct teacher(s) -> Compiler
    const compilerHop = chronologicalHops[chronologicalHops.length - 1];
    const compNode = nodeMap.get(compilerNodeId)!;
    if (!compNode.chainIndices.includes(chainIndex)) compNode.chainIndices.push(chainIndex);
    chainNodeIds.push(compilerNodeId);

    for (const teacherId of previousLayerIds) {
      addEdge({
        sourceId: teacherId,
        targetId: compilerNodeId,
        chainIndex,
        termAr: compilerHop?.transmissionTermAr ?? 'حَدَّثَنَا',
        termTr: compilerHop?.transmissionTermTr ?? 'Tahric / Te’lîf',
        category: compilerHop?.transmissionCategory ?? 'teelif',
      });
    }

    chainsSummary.push({
      chainIndex,
      label:
        parsedChains.length === 1
          ? 'Ana İsnâd Zinciri'
          : `${chainIndex + 1}. Tarîk${chainIndex > 0 ? ' (Tahvîl · ح)' : ''}`,
      nodeIds: chainNodeIds,
    });
  });

  // Fallback if no chain could be parsed at all: Prophet -> Compiler
  if (parsedChains.length === 0) {
    if (includeProphet) {
      addEdge({
        sourceId: prophetNodeId,
        targetId: compilerNodeId,
        chainIndex: 0,
        termAr: 'رَوَاهُ',
        termTr: 'Rivayet / Tahric',
        category: 'teelif',
      });
    }
    chainsSummary.push({
      chainIndex: 0,
      label: 'Kaynak İsnâdı',
      nodeIds: includeProphet ? [prophetNodeId, compilerNodeId] : [compilerNodeId],
    });
  }

  const allNodes = Array.from(nodeMap.values());
  const transmitterNodes = allNodes.filter(
    (n) => n.role !== 'prophet' && n.role !== 'compiler' && n.role !== 'book',
  );
  const counts = { sahih: 0, hasen: 0, zayif: 0 };
  for (const tn of transmitterNodes) {
    const lvl = tn.authenticityLevel ?? 'sahih';
    counts[lvl] += 1;
  }

  let overallLevel: IsnadAuthenticityLevel = 'sahih';
  if (hadithGradeLevel === 'zayif' || counts.zayif > 0) {
    overallLevel = 'zayif';
  } else if (hadithGradeLevel === 'hasen' || counts.hasen > 0) {
    overallLevel = 'hasen';
  }

  const chainAuthenticitySummary: IsnadChainAuthenticitySummary = {
    overallLevel,
    overallLabelTr: AUTHENTICITY_LABELS_TR[overallLevel],
    basisNote:
      overallLevel === 'sahih'
        ? 'Zincirdeki tüm râvîler sahîh (sika / adîl) mertebesindedir.'
        : overallLevel === 'hasen'
          ? 'Zincirde hasen/sadûk mertebesinde râvî bulunduğu için isnâd hasen bandında vurgulanmıştır.'
          : 'Zincirde zayıf/tenkitli halka bulunduğu için ilgili bağlantılar kırmızı renkle vurgulanmıştır.',
    counts,
  };

  return {
    hadithId: hadith.id,
    bookId: hadith.bookId,
    hadithNumber: hadith.hadithNumber,
    bookTitle: bookMeta.title,
    citation,
    sourceChannel,
    rawIsnadAr: isnadAr || undefined,
    totalIndexedCorpus: corpus.totalIndexed,
    chainCount: chainsSummary.length,
    chains: chainsSummary,
    chainAuthenticitySummary,
    nodes: allNodes,
    edges: Array.from(edgeMap.values()),
    tookMs: Date.now() - startedAt,
  };
}
