import type { ClassificationMatchSource, HadithRecord } from '../types/hadith.ts';

export interface SubCategoryRule {
  id: string;
  parentId: string;
  title: string;
  arabicTitle: string;
  description: string;
  /** Regex patterns matching classical Turkish/Arabic Kitâb & Bâb titles (high-confidence structural signal) */
  sectionPatterns: RegExp[];
  /** Normalized Turkish text keywords (folded: lowercase, no diacritics) */
  keywordsTr: string[];
  /** Normalized Arabic text keywords (no harakat, unified alif/ya/ta marbuta) */
  keywordsAr: string[];
  /** Curated topic tags from CURATED_HADITHS */
  curatedTopics?: string[];
  /** Minimum combined score required to assign this sub-category */
  minScore?: number;
}

export interface MainCategoryDefinition {
  id: string;
  order: number;
  title: string;
  arabicTitle: string;
  description: string;
  subCategories: SubCategoryRule[];
}

/**
 * Normalizes Turkish & Arabic text identically to server search indexing
 * so classification rules run deterministically over all 9 books.
 */
export function normalizeForClassification(input: string): string {
  return input
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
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

/**
 * Logical 2-level scholarly taxonomy for Kütüb-i Tis'a:
 * 8 Major Islamic Disciplines -> 31 Sub-Categories.
 */
export const HADITH_TAXONOMY: MainCategoryDefinition[] = [
  {
    id: 'akaid',
    order: 1,
    title: 'Akaid ve İman',
    arabicTitle: 'الإيمان والعقيدة',
    description:
      'İmanın şartları, tevhid, kader inancı, yaratılış, kıyamet alâmetleri ve ahiret ahvâline dair rivayetler.',
    subCategories: [
      {
        id: 'akaid-iman',
        parentId: 'akaid',
        title: 'İman, İslam ve Tevhid',
        arabicTitle: 'الإيمان والتوحيد',
        description: 'İmanın esasları, kelime-i tevhid, Allah’ın isim ve sıfatları, ihlas ve nifak alâmetleri.',
        sectionPatterns: [/\biman\b/, /\btevhid\b/, /\bmunafik/],
        keywordsTr: ['iman', 'tevhid', 'la ilahe illallah', 'sehadet', 'mumin', 'sirk', 'nifak', 'munafik', 'ihlas'],
        keywordsAr: ['الايمان', 'لا اله الا الله', 'التوحيد', 'المومن', 'الشرك', 'المنافق'],
        curatedTopics: ['iman'],
      },
      {
        id: 'akaid-kader',
        parentId: 'akaid',
        title: 'Kader ve Kazâ',
        arabicTitle: 'القدر والقضاء',
        description: 'İlahi takdir, rızık ve ecelin yazılması, tevekkül ve kadere iman.',
        sectionPatterns: [/\bkader\b/, /\bkaza\b/],
        keywordsTr: ['kader', 'takdir', 'levh', 'tevekkul', 'ecel', 'rizik yazil'],
        keywordsAr: ['القدر', 'قدر الله', 'المقادير', 'توكل'],
      },
      {
        id: 'akaid-gayb',
        parentId: 'akaid',
        title: 'Yaratılış, Melekler ve Gayb',
        arabicTitle: 'بدء الخلق والملائكة',
        description: 'Yaratılışın başlangıcı, melekler, cinler ve gayb âlemine dair haberler.',
        sectionPatterns: [/yaratilis/, /\bmelek/, /bed u l halk/],
        keywordsTr: ['yaratilis', 'melek', 'cebrail', 'mikail', 'israfil', 'ars', 'kursi', 'cin'],
        keywordsAr: ['بدء الخلق', 'الملائكه', 'جبريل', 'العرش'],
      },
      {
        id: 'akaid-ahiret',
        parentId: 'akaid',
        title: 'Kıyamet, Fiten ve Ahiret',
        arabicTitle: 'الفتن وأشراط الساعة والجنة والنار',
        description: 'Kıyamet alâmetleri, fitneler, hesap, mizan, şefaat, cennet ve cehennem tasvirleri.',
        sectionPatterns: [/\bfiten\b/, /kiyamet/, /cennet/, /cehennem/, /ahiret/, /sefaat/],
        keywordsTr: ['kiyamet', 'fitne', 'deccal', 'cennet', 'cehennem', 'sefaat', 'hesap gunu', 'sirat', 'mizan', 'hasir'],
        keywordsAr: ['القيامه', 'الفتن', 'الجنه', 'النار', 'الشفاعه', 'الدجال', 'الساعه'],
      },
    ],
  },
  {
    id: 'ibadat',
    order: 2,
    title: 'Fıkıh — İbadât',
    arabicTitle: 'فقه العبادات',
    description:
      'Temizlik, namaz, zekât, oruç, hac, kurban ve cenaze ahkâmını kapsayan temel ibadet fıkhı.',
    subCategories: [
      {
        id: 'ibadat-taharet',
        parentId: 'ibadat',
        title: 'Tahâret, Abdest ve Gusül',
        arabicTitle: 'الطهارة والوضوء والغسل',
        description: 'Abdest, gusül, teyemmüm, mestler üzerine mesh, sular ve hayız hükümleri.',
        sectionPatterns: [/taharet/, /abdest/, /gusul/, /teyemmum/, /hayiz/, /temizlik/, /sular/],
        keywordsTr: ['abdest', 'gusul', 'teyemmum', 'taharet', 'mesh', 'misvak', 'necaset', 'hayiz', 'cunup'],
        keywordsAr: ['الوضوء', 'الطهاره', 'الغسل', 'التيمم', 'السواك', 'الحيض'],
      },
      {
        id: 'ibadat-namaz',
        parentId: 'ibadat',
        title: 'Namaz, Ezan ve Mescidler',
        arabicTitle: 'الصلاة والأذان والمساجد',
        description: 'Namaz vakitleri, ezan, cemaat, cuma, bayram, vitir, teheccüd, seferî ve küsûf namazları.',
        sectionPatterns: [/salat/, /namaz/, /ezan/, /mescid/, /cuma/, /bayram/, /vitir/, /teheccud/, /sehv/, /kusuf/, /istiska/, /korku namaz/, /kible/, /imamet/],
        keywordsTr: ['namaz', 'secde', 'ruku', 'ezan', 'kamet', 'mescid', 'cemaat', 'cuma namazi', 'vitir', 'teheccud', 'kible', 'imam'],
        keywordsAr: ['الصلاه', 'الاذان', 'المسجد', 'الركوع', 'السجود', 'الجمعه', 'الوتر'],
        curatedTopics: ['namaz'],
      },
      {
        id: 'ibadat-zekat',
        parentId: 'ibadat',
        title: 'Zekât ve Sadaka',
        arabicTitle: 'الزكاة والصدقة',
        description: 'Zekât nisabı, fıtır sadakası, infakın fazileti ve sadaka-i câriye.',
        sectionPatterns: [/zekat/, /sadaka/, /infak/, /fitir/],
        keywordsTr: ['zekat', 'sadaka', 'infak', 'fitre', 'nisap', 'fukara', 'yetim'],
        keywordsAr: ['الزكاه', 'الصدقه', 'الانفاق', 'زكاه الفطر'],
        curatedTopics: ['sadaka'],
      },
      {
        id: 'ibadat-oruc',
        parentId: 'ibadat',
        title: 'Oruç, Ramazan ve İtikâf',
        arabicTitle: 'الصيام والاعتكاف',
        description: 'Ramazan orucu, sahur, iftar, Kadir gecesi, nafile oruçlar ve itikâf ahkâmı.',
        sectionPatterns: [/savm/, /siyam/, /oruc/, /ramazan/, /itikaf/, /kadir/, /teravih/],
        keywordsTr: ['oruc', 'ramazan', 'sahur', 'iftar', 'itikaf', 'kadir gecesi', 'teravih', 'asure'],
        keywordsAr: ['الصيام', 'الصوم', 'رمضان', 'السحور', 'الافطار', 'الاعتكاف', 'ليله القدر'],
        curatedTopics: ['oruc'],
      },
      {
        id: 'ibadat-hac',
        parentId: 'ibadat',
        title: 'Hac, Umre ve Kurban',
        arabicTitle: 'الحج والعمرة والأضاحي',
        description: 'İhram, tavaf, sa‘y, Arafat, cemreler, umre, Medine’nin fazileti, kurban ve akîka.',
        sectionPatterns: [/\bhac\b/, /menasik/, /umre/, /kurban/, /edahi/, /akika/, /medine nin fazilet/],
        keywordsTr: ['hac', 'umre', 'ihram', 'tavaf', 'arafat', 'kabe', 'kurban', 'akika', 'mina', 'muzdelfe', 'telbiye'],
        keywordsAr: ['الحج', 'العمره', 'الاحرام', 'الطواف', 'عرفه', 'الاضحيه', 'المناسك'],
      },
      {
        id: 'ibadat-cenaiz',
        parentId: 'ibadat',
        title: 'Cenâiz (Ölüm, Kabir ve Taziye)',
        arabicTitle: 'الجنائز والموت',
        description: 'Hasta ziyareti, ölüm anı, cenaze namazı, defin, kabir ziyareti ve taziye adabı.',
        sectionPatterns: [/cenaiz/, /cenaze/, /kabir/, /olum/],
        keywordsTr: ['cenaze', 'kefen', 'kabir', 'taziye', 'defin', 'olume', 'hasta ziyaret'],
        keywordsAr: ['الجنائز', 'الجنازه', 'القبر', 'الكفن', 'الميت'],
      },
    ],
  },
  {
    id: 'muamelat',
    order: 3,
    title: 'Fıkıh — Muâmelât ve Hukuk',
    arabicTitle: 'المعاملات والأحكام الشرعية',
    description:
      'Ticaret, aile hukuku, miras, ceza hukuku, yargı, devlet idaresi ile helal-haram hükümleri.',
    subCategories: [
      {
        id: 'muamelat-ticaret',
        parentId: 'muamelat',
        title: 'Büyû (Ticaret, Borç ve Rehin)',
        arabicTitle: 'البيوع والمعاملات المالية',
        description: 'Alışveriş, faiz yasağı, selem, şuf‘a, icâre, borç, kefalet, rehin, hibe, vakıf ve ziraat.',
        sectionPatterns: [/buyu/, /alisveris/, /ticaret/, /selem/, /sufa/, /icare/, /kiralama/, /havale/, /vekalet/, /ziraat/, /musakat/, /borc/, /rehin/, /hibe/, /vakif/, /sirket/, /lukata/, /gasp/, /kefalet/],
        keywordsTr: ['alisveris', 'ticaret', 'faiz', 'riba', 'borc', 'rehin', 'kira', 'hibe', 'vakif', 'kazanc', 'helal kazanc', 'olcu', 'tarti'],
        keywordsAr: ['البيوع', 'البيع', 'الربا', 'الدين', 'الرهن', 'الهبه', 'الوقف', 'الاجاره'],
        curatedTopics: ['ticaret'],
      },
      {
        id: 'muamelat-aile',
        parentId: 'muamelat',
        title: 'Nikâh, Talâk ve Aile Hukuku',
        arabicTitle: 'النكاح والطلاق والأسرة',
        description: 'Evlilik, mehir, süt akrabalığı, nafaka, boşanma, iddet, liân ve aile içi haklar.',
        sectionPatterns: [/nikah/, /talak/, /bosanma/, /nafaka/, /sut akraba/, /rada/, /aile/],
        keywordsTr: ['nikah', 'evlilik', 'mehir', 'talak', 'bosanma', 'iddet', 'nafaka', 'zevce', 'sut kardes'],
        keywordsAr: ['النكاح', 'الطلاق', 'الصداق', 'العده', 'النفقه', 'الرضاع'],
      },
      {
        id: 'muamelat-miras',
        parentId: 'muamelat',
        title: 'Ferâiz (Miras) ve Vasiyetler',
        arabicTitle: 'الفرائض والوصايا',
        description: 'Miras payları, tereke taksimi, vasiyet hükümleri ve köle azadı.',
        sectionPatterns: [/feraiz/, /miras/, /vesaya/, /vasiyet/, /itk/, /azad/, /mukateb/, /mudebber/],
        keywordsTr: ['miras', 'feraiz', 'vasiyet', 'varis', 'tereke', 'azad', 'kole'],
        keywordsAr: ['الفرائض', 'الوصايا', 'الميراث', 'العتق'],
      },
      {
        id: 'muamelat-ceza',
        parentId: 'muamelat',
        title: 'Hudûd, Diyet, Yargı ve Şahitlik',
        arabicTitle: 'الحدود والديات والأقضية',
        description: 'Had cezaları, kısas ve diyetler, mahkeme usulü, şahitlik, yemin ve sulh.',
        sectionPatterns: [/hudud/, /diyat/, /diyet/, /ahk[aâ]m/, /yargi/, /kaz[aâ]/, /sahit/, /sehadet/, /sulh/, /ikrah/, /hiyel/, /murted/, /kasame/],
        keywordsTr: ['kisas', 'diyet', 'had cezasi', 'sahitlik', 'kadi', 'hukum', 'yargi', 'hirsizlik', 'zina', 'sulh'],
        keywordsAr: ['الحدود', 'الديات', 'القصاص', 'القضاء', 'الشهادات', 'الاحكام'],
      },
      {
        id: 'muamelat-siyaset',
        parentId: 'muamelat',
        title: 'İdare, Cihad ve Siyer-i Hukuk',
        arabicTitle: 'الإمارة والجهاد والسير',
        description: 'Yönetim, biat, adalet, cihad ahkâmı, ganimet, cizye ve devletler hukuku.',
        sectionPatterns: [/imare/, /yonetim/, /idare/, /cihad/, /\bsiyer\b/, /humus/, /cizye/, /hara[cç]/, /ganimet/, /beyat/, /biat/],
        keywordsTr: ['cihad', 'biat', 'halife', 'emir', 'adalet', 'ganimet', 'cizye', 'fey', 'sehit'],
        keywordsAr: ['الجهاد', 'الاماره', 'السير', 'البيعه', 'الغنيمه', 'الجزيه'],
      },
      {
        id: 'muamelat-helal',
        parentId: 'muamelat',
        title: 'Yiyecek, İçecek, Av ve Yeminler',
        arabicTitle: 'الأطعمة والأشربة والصيد والأيمان',
        description: 'Helal-haram gıdalar, içecekler, av ve kesim, adaklar, yeminler ve keffâret.',
        sectionPatterns: [/etime/, /yiyecek/, /esribe/, /icecek/, /sayd/, /\bav\b/, /zebaih/, /kesim/, /eyman/, /yemin/, /nuzur/, /adak/, /keffaret/],
        keywordsTr: ['yiyecek', 'icecek', 'icki', 'sarap', 'avlan', 'kesim', 'yemin', 'adak', 'keffaret', 'helal', 'haram'],
        keywordsAr: ['الاطعمه', 'الاشربه', 'الصيد', 'الذبائح', 'الايمان', 'النذور', 'الكفاره'],
      },
    ],
  },
  {
    id: 'ahlak',
    order: 4,
    title: 'Ahlak, Edeb ve Zühd',
    arabicTitle: 'الأخلاق والآداب والرقاق',
    description:
      'Güzel ahlak, anne-baba ve akraba hakkı, selam ve muaşeret adabı, zühd, sabır, dua ve zikir.',
    subCategories: [
      {
        id: 'ahlak-birr',
        parentId: 'ahlak',
        title: 'Birr, Sıla-i Rahim ve Anne-Baba Hakkı',
        arabicTitle: 'البر والصلة وحقوق الوالدين',
        description: 'Anne-babaya iyilik, akrabalık bağları, komşuluk hakkı ve Müslüman kardeşliği.',
        sectionPatterns: [/birr/, /sila/, /iyilik ve akraba/, /anne baba/],
        keywordsTr: ['anne', 'baba', 'valide', 'akraba', 'sila i rahim', 'komsu', 'kardes', 'merhamet', 'yetim'],
        keywordsAr: ['البر', 'الصله', 'الوالدين', 'الرحم', 'الجار', 'الاخوه'],
        curatedTopics: ['aile', 'kardeslik'],
      },
      {
        id: 'ahlak-edeb',
        parentId: 'ahlak',
        title: 'Güzel Ahlak, Edeb ve İsti’zân',
        arabicTitle: 'حسن الخلق والأدب والاستئذان',
        description: 'Doğruluk, haya, yumuşak huyluluk, selamlaşma, izin isteme, dil âfetleri ve nezaket.',
        sectionPatterns: [/\bedeb\b/, /edep/, /istizan/, /izin isteme/, /selam/, /siir/, /ahlak/],
        keywordsTr: ['ahlak', 'haya', 'edep', 'edeb', 'dogruluk', 'yalan', 'giybet', 'selam', 'tebessum', 'yumusak', 'rifk', 'ofke', 'izin iste', 'tesekkur'],
        keywordsAr: ['الادب', 'الاخلاق', 'الحياء', 'الرفق', 'الاستئذان', 'السلام', 'الصدق'],
        curatedTopics: ['ahlak', 'edeb'],
      },
      {
        id: 'ahlak-rikak',
        parentId: 'ahlak',
        title: 'Rikâk, Zühd ve Kalp İnceliği',
        arabicTitle: 'الرقاق والزهد والورع',
        description: 'Dünyaya karşı zühd, kanaat, sabır, şükür, takvâ ve kalbi incelten öğütler.',
        sectionPatterns: [/rikak/, /zuhd/, /kalp inceligi/, /ver[aâ]/],
        keywordsTr: ['zuhd', 'sabir', 'sukur', 'takva', 'kanaat', 'dunya hayati', 'tevazu', 'kibir', 'kalp', 'huzun'],
        keywordsAr: ['الرقاق', 'الزهد', 'الصبر', 'الشكر', 'التقوي', 'التواضع'],
        curatedTopics: ['sabir', 'takva'],
      },
      {
        id: 'ahlak-dua',
        parentId: 'ahlak',
        title: 'Dua, Zikir, İstiğfar ve Tövbe',
        arabicTitle: 'الدعوات والذكر والتوبة',
        description: 'Peygamber Efendimiz’in duaları, tesbih, tahmid, istiğfar ve tövbenin kabulü.',
        sectionPatterns: [/deavat/, /\bdua\b/, /dualar/, /\bzikir\b/, /tovbe/, /istigfar/],
        keywordsTr: ['dua', 'zikir', 'tesbih', 'istigfar', 'tovbe', 'subhanallah', 'elhamdulillah', 'allahim', 'salavat'],
        keywordsAr: ['الدعوات', 'الدعاء', 'الذكر', 'التوبه', 'الاستغفار', 'سبحان الله'],
        curatedTopics: ['dua'],
      },
    ],
  },
  {
    id: 'tefsir',
    order: 5,
    title: 'Kur’ân ve Tefsir',
    arabicTitle: 'القرآن الكريم والتفسير',
    description:
      'Vahyin başlangıcı, sûre ve âyetlerin nebevî tefsiri, Kur’ân’ın faziletleri ve kıraat adabı.',
    subCategories: [
      {
        id: 'tefsir-vahiy',
        parentId: 'tefsir',
        title: 'Vahyin Başlangıcı ve Nüzûl',
        arabicTitle: 'بدء الوحي وأسباب النزول',
        description: 'Vahyin geliş şekilleri, Hira’daki ilk vahiy ve âyetlerin iniş sebepleri.',
        sectionPatterns: [/vahy/, /vahiy/, /nuzul/],
        keywordsTr: ['vahiy', 'nazil', 'indi', 'hira', 'ayet indi', 'nuzul'],
        keywordsAr: ['الوحي', 'بدء الوحي', 'نزلت هذه الايه', 'انزل الله'],
        curatedTopics: ['peygamberlik'],
      },
      {
        id: 'tefsir-sureler',
        parentId: 'tefsir',
        title: 'Tefsîrü’l-Kur’ân (Sûre ve Âyet Tefsirleri)',
        arabicTitle: 'تفسير القرآن الكريم',
        description: 'Resûlullah’tan (s.a.v.) ve sahâbeden nakledilen sûre ve âyet açıklamaları.',
        sectionPatterns: [/tefsir/],
        keywordsTr: ['tefsir', 'ayetinde', 'suresi', 'buyurdugu ayet', 'kur an da', 'fatiha', 'bakara', 'ihlas'],
        keywordsAr: ['التفسير', 'في قوله تعالي', 'سوره', 'تفسير القران'],
      },
      {
        id: 'tefsir-fezail',
        parentId: 'tefsir',
        title: 'Fezâilü’l-Kur’ân ve Kıraat',
        arabicTitle: 'فضائل القرآن والقراءات',
        description: 'Kur’ân okumanın, öğrenmenin ve öğretmenin fazileti, yedi harf ve tilavet adabı.',
        sectionPatterns: [/fezailu l kur an/, /kur an in fazilet/, /kiraat/, /kur an/],
        keywordsTr: ['kuran', 'kur an', 'tilavet', 'kiraat', 'hafiz', 'hatim', 'mushaf', 'yedi harf'],
        keywordsAr: ['فضائل القران', 'القران', 'قراءه القران', 'سبعه احرف'],
        curatedTopics: ['kuran'],
      },
    ],
  },
  {
    id: 'siyer',
    order: 6,
    title: 'Siyer, Megâzî ve Menâkıb',
    arabicTitle: 'السيرة النبوية والمغازي والمناقب',
    description:
      'Önceki peygamberler, Peygamber Efendimiz’in şemâili, gazveleri ve sahâbe-i kirâmın menkıbeleri.',
    subCategories: [
      {
        id: 'siyer-peygamber',
        parentId: 'siyer',
        title: 'Enbiyâ ve Şemâil-i Şerîf',
        arabicTitle: 'أحاديث الأنبياء والشمائل',
        description: 'Peygamberler tarihi, Resûlullah’ın (s.a.v.) üstün vasıfları, mucizeleri ve şemâili.',
        sectionPatterns: [/enbiya/, /peygamberler/, /semail/, /fezail$/],
        keywordsTr: ['peygamberler', 'ibrahim', 'musa', 'isa', 'yusuf', 'nuh', 'adem', 'mucize', 'semail', 'mirac', 'isra'],
        keywordsAr: ['الانبياء', 'الشمائل', 'المعراج', 'ابراهيم', 'موسي', 'عيسي'],
      },
      {
        id: 'siyer-megazi',
        parentId: 'siyer',
        title: 'Megâzî (Gazveler ve Hicret)',
        arabicTitle: 'المغازي والهجرة',
        description: 'Hicret, Bedir, Uhud, Hendek, Hudeybiye, Mekke’nin fethi, Huneyn, Tebük ve Veda Haccı.',
        sectionPatterns: [/megazi/, /gazve/, /hicret/],
        keywordsTr: ['bedir', 'uhud', 'hendek', 'hudeybiye', 'hayber', 'huneyn', 'tebuk', 'hicret', 'mekke nin fethi', 'veda hutbesi', 'gazve'],
        keywordsAr: ['المغازي', 'غزوه', 'بدر', 'احد', 'الخندق', 'الحديبيه', 'الهجره'],
      },
      {
        id: 'siyer-sahabe',
        parentId: 'siyer',
        title: 'Ashâb-ı Kirâm’ın Faziletleri (Menâkıb)',
        arabicTitle: 'مناقب الصحابة وفضائلهم',
        description: 'Hulefâ-yi Râşidîn, Aşere-i Mübeşşere, Ehl-i Beyt, Muhacirler ve Ensâr’ın menkıbeleri.',
        sectionPatterns: [/menakib/, /ashab/, /sahabe/, /ensar in menakib/, /sahabenin fazilet/],
        keywordsTr: ['sahabe', 'ashab', 'ensar', 'muhacir', 'ehl i beyt', 'ebu bekir', 'omer', 'osman', 'ali', 'fatima', 'hasan', 'huseyin', 'aise'],
        keywordsAr: ['المناقب', 'فضائل الصحابه', 'الانصار', 'المهاجرين', 'اهل البيت'],
      },
    ],
  },
  {
    id: 'ilim',
    order: 7,
    title: 'İlim ve Sünnet Usûlü',
    arabicTitle: 'العلم والاعتصام بالكتاب والسنة',
    description:
      'İlim öğrenmenin fazileti, âlimlerin sorumluluğu, haber-i vâhid ve Kitap ile Sünnete sarılma.',
    subCategories: [
      {
        id: 'ilim-talep',
        parentId: 'ilim',
        title: 'Kitâbü’l-İlim (İlim Öğrenme ve Öğretme)',
        arabicTitle: 'كتاب العلم وفضله',
        description: 'İlim meclisleri, ilim talebinin sevabı, hadis rivayet adabı ve fetva sorumluluğu.',
        sectionPatterns: [/\bilim\b/, /mukaddime/],
        keywordsTr: ['ilim', 'alim', 'ogren', 'ogret', 'hikmet', 'fetva', 'hadis rivayet', 'fikh'],
        keywordsAr: ['العلم', 'العلماء', 'طلب العلم', 'الحكمه', 'الفقيه'],
        curatedTopics: ['ilim'],
      },
      {
        id: 'ilim-sunnet',
        parentId: 'ilim',
        title: 'Kitap ve Sünnete Sarılma (İ‘tisâm)',
        arabicTitle: 'الاعتصام بالكتاب والسنة',
        description: 'Sünnete ittibâ, bid‘atlerden sakınma, icmâ ve haber-i vâhid delili.',
        sectionPatterns: [/itisam/, /sunnet/, /haber i vahid/, /ahad/],
        keywordsTr: ['sunnet', 'bidat', 'itisam', 'ictihad', 'kitap ve sunnet', 'haber i vahid'],
        keywordsAr: ['الاعتصام', 'السنه', 'البدعه', 'المحدثات', 'الكتاب والسنه'],
      },
    ],
  },
  {
    id: 'hayat',
    order: 8,
    title: 'Tıb, Rüya ve Gündelik Hayat',
    arabicTitle: 'الطب النبوي والرؤيا واللباس',
    description:
      'Tıbb-ı Nebevî, hastalık ve tedavi adabı, salih rüyaların tabiri ile giyim-kuşam ölçüleri.',
    subCategories: [
      {
        id: 'hayat-tib',
        parentId: 'hayat',
        title: 'Tıbb-ı Nebevî ve Rukye',
        arabicTitle: 'الطب النبوي والرقى',
        description: 'Tedavi yolları, hacamat, bal, çörek otu, salgın tedbirleri ve meşrû rukye.',
        sectionPatterns: [/\btib\b/, /\btip\b/, /hasta/, /merda/, /rukye/],
        keywordsTr: ['sifa', 'tedavi', 'hacamat', 'rukye', 'corek otu', 'bal', 'humma', 'veba', 'taun', 'nazar', 'hastalik'],
        keywordsAr: ['الطب', 'الرقيه', 'الحجامه', 'الشفاء', 'المرض', 'الحبه السوداء'],
      },
      {
        id: 'hayat-ruya',
        parentId: 'hayat',
        title: 'Rüya ve Tabir',
        arabicTitle: 'تعبير الرؤيا',
        description: 'Salih rüyalar, mübeşşirât ve rüya yorumlama adabı.',
        sectionPatterns: [/ruya/, /tabir/],
        keywordsTr: ['ruya', 'ruyada', 'tabir', 'mubessirat', 'uyku'],
        keywordsAr: ['الرؤيا', 'الرويا', 'تعبير', 'المنام', 'المبشرات'],
      },
      {
        id: 'hayat-libas',
        parentId: 'hayat',
        title: 'Giyim, Kuşam ve Zînet',
        arabicTitle: 'اللباس والزينة',
        description: 'Giyinme adabı, fıtrat sünnetleri, koku sürünme, altın-ipek hükümleri ve sade görünüm.',
        sectionPatterns: [/libas/, /giyim/, /zinet/, /suss?lenme/, /kusam/],
        keywordsTr: ['elbise', 'giyim', 'ipek', 'yuzuk', 'sarigi', 'guzel koku', 'koku', 'fitrat', 'sac', 'sakal'],
        keywordsAr: ['اللباس', 'الزينه', 'الحرير', 'الخاتم', 'الطيب', 'الفطره'],
      },
    ],
  },
];

export const MAIN_CATEGORIES_BY_ID: Record<string, MainCategoryDefinition> = HADITH_TAXONOMY.reduce(
  (acc, cat) => {
    acc[cat.id] = cat;
    return acc;
  },
  {} as Record<string, MainCategoryDefinition>,
);

export const ALL_SUBCATEGORIES: SubCategoryRule[] = HADITH_TAXONOMY.flatMap((c) => c.subCategories);

export const SUBCATEGORIES_BY_ID: Record<string, SubCategoryRule> = ALL_SUBCATEGORIES.reduce(
  (acc, sub) => {
    acc[sub.id] = sub;
    return acc;
  },
  {} as Record<string, SubCategoryRule>,
);

export interface SubCategoryHit {
  subCategoryId: string;
  mainCategoryId: string;
  score: number;
  matchedBy: ClassificationMatchSource;
}

/**
 * Multi-signal deterministic classification algorithm for a single hadith:
 *  - Signal 1 (Structural, +60): Canonical Kitâb/Bâb heading matches sub-category regex patterns
 *  - Signal 2 (Curated tag, +45): Verified topic metadata matches sub-category
 *  - Signal 3 (Lexical TR + AR, +14 per hit, capped): Turkish translation & normalized Arabic matn keyword matches
 */
export function classifyHadithRecord(
  record: HadithRecord,
  normText: string,
  normSection: string,
): SubCategoryHit[] {
  const hits: SubCategoryHit[] = [];
  const paddedText = ` ${normText} `;
  const recordTopics = record.topics ?? [];

  for (const sub of ALL_SUBCATEGORIES) {
    let sectionScore = 0;
    let textScore = 0;

    // 1. Structural Kitâb/Bâb signal (only meaningful when book uses thematic chapters)
    if (normSection) {
      for (const pattern of sub.sectionPatterns) {
        if (pattern.test(normSection)) {
          sectionScore = 60;
          break;
        }
      }
    }

    // 2. Curated topic metadata signal
    if (sub.curatedTopics && recordTopics.length > 0) {
      for (const tag of sub.curatedTopics) {
        if (recordTopics.includes(tag)) {
          textScore += 45;
          break;
        }
      }
    }

    // 3. Turkish & Arabic lexical content signals
    let keywordMatches = 0;
    for (const kw of sub.keywordsTr) {
      if (kw.includes(' ')) {
        if (paddedText.includes(kw)) {
          keywordMatches += 1;
        }
      } else if (paddedText.includes(` ${kw}`)) {
        keywordMatches += 1;
      }
      if (keywordMatches >= 4) break;
    }

    if (keywordMatches < 4) {
      for (const kwAr of sub.keywordsAr) {
        if (paddedText.includes(kwAr)) {
          keywordMatches += 1;
          if (keywordMatches >= 4) break;
        }
      }
    }

    textScore += keywordMatches * 14;

    const totalScore = sectionScore + textScore;
    const minScore = sub.minScore ?? 24;

    if (totalScore >= minScore) {
      let matchedBy: ClassificationMatchSource = 'metin';
      if (sectionScore > 0 && textScore > 0) {
        matchedBy = 'karma';
      } else if (sectionScore > 0) {
        matchedBy = 'bab';
      }

      hits.push({
        subCategoryId: sub.id,
        mainCategoryId: sub.parentId,
        score: totalScore,
        matchedBy,
      });
    }
  }

  hits.sort((a, b) => b.score - a.score);
  return hits;
}
