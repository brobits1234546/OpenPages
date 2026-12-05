import {
  CATALOG_BOOKS,
  EDITORIAL_SPREADS,
  type BookCategory,
  type CatalogBook,
  type EditorialSpread,
} from '../data/books';

const OPEN_LIBRARY_BASE = 'https://openlibrary.org';
const COVERS_BASE = 'https://covers.openlibrary.org/b/id';

const ACCENT_PALETTE = [
  '#00A9B5',
  '#F7E300',
  '#F2643D',
  '#2E8B63',
  '#1D4ED8',
  '#C68E2F',
  '#C2593F',
  '#181A1F',
];

export type BookLanguageCode =
  | 'eng'
  | 'spa'
  | 'fre'
  | 'ger'
  | 'amh'
  | 'ara'
  | 'por'
  | 'ita'
  | 'jpn'
  | 'rus'
  | 'chi'
  | 'all';

export interface BookLanguageOption {
  code: BookLanguageCode;
  label: string;
  nativeLabel: string;
  proOnly: boolean;
}

export const BOOK_LANGUAGES: readonly BookLanguageOption[] = [
  { code: 'eng', label: 'English', nativeLabel: 'English', proOnly: false },
  { code: 'spa', label: 'Spanish', nativeLabel: 'Español', proOnly: true },
  { code: 'fre', label: 'French', nativeLabel: 'Français', proOnly: true },
  { code: 'ger', label: 'German', nativeLabel: 'Deutsch', proOnly: true },
  { code: 'amh', label: 'Amharic', nativeLabel: 'አማርኛ', proOnly: true },
  { code: 'ara', label: 'Arabic', nativeLabel: 'العربية', proOnly: true },
  { code: 'por', label: 'Portuguese', nativeLabel: 'Português', proOnly: true },
  { code: 'ita', label: 'Italian', nativeLabel: 'Italiano', proOnly: true },
  { code: 'jpn', label: 'Japanese', nativeLabel: '日本語', proOnly: true },
  { code: 'rus', label: 'Russian', nativeLabel: 'Русский', proOnly: true },
  { code: 'chi', label: 'Chinese', nativeLabel: '中文', proOnly: true },
  { code: 'all', label: 'All Languages', nativeLabel: 'Global', proOnly: true },
];

export function applyLanguageToQuery(
  rawQuery: string,
  language: BookLanguageCode = 'eng'
): string {
  const withoutLang = rawQuery.replace(/\blanguage:[a-z]{2,3}\b/gi, '').replace(/\s+/g, ' ').trim();
  if (language === 'all') {
    return withoutLang || 'subject:(literature OR history OR psychology)';
  }
  return withoutLang ? `${withoutLang} language:${language}` : `language:${language}`;
}

const CATEGORY_SUBJECT_MAP: Record<'All' | BookCategory, string> = {
  All: 'subject:(leadership OR psychology OR productivity OR economics) language:eng',
  Business: 'subject:business leadership strategy language:eng',
  Psychology: 'subject:psychology behavioral economics language:eng',
  Productivity: 'subject:(productivity OR self-help OR habits) language:eng',
  Classics: 'subject:(classic literature OR philosophy OR history) language:eng',
};

const DASHBOARD_TAB_QUERY: Record<'Popular' | 'Top Read' | 'New', string> = {
  Popular: 'subject:(nonfiction OR psychology OR business) language:eng',
  'Top Read': 'subject:(bestseller OR classic literature OR economics) language:eng',
  New: 'subject:(design OR productivity OR science) first_publish_year:[2018 TO 2026] language:eng',
};

interface OpenLibrarySearchDoc {
  key?: string;
  title?: string;
  author_name?: string[];
  first_publish_year?: number;
  cover_i?: number;
  number_of_pages_median?: number;
  subject?: string[];
  ratings_average?: number;
  first_sentence?: string | string[];
  edition_count?: number;
  ia?: string[];
  format?: string[];
  type?: string;
  ebook_access?: string;
  has_fulltext?: boolean;
}

interface OpenLibrarySearchResponse {
  numFound?: number;
  docs?: OpenLibrarySearchDoc[];
}

interface OpenLibraryWorkResponse {
  description?: string | { value?: string };
  first_sentence?: string | { value?: string };
  subjects?: string[];
}

const searchCache = new Map<string, CatalogBook[]>();
const metadataCache = new Map<string, Partial<CatalogBook>>();
const inFlightSearch = new Map<string, Promise<CatalogBook[]>>();

function inferCategory(subjects: string[] = [], fallback: BookCategory = 'Business'): BookCategory {
  const joined = subjects.join(' ').toLowerCase();
  if (
    joined.includes('psychology') ||
    joined.includes('behavior') ||
    joined.includes('mind') ||
    joined.includes('cognitive')
  ) {
    return 'Psychology';
  }
  if (
    joined.includes('productivity') ||
    joined.includes('habit') ||
    joined.includes('self-help') ||
    joined.includes('time management') ||
    joined.includes('focus')
  ) {
    return 'Productivity';
  }
  if (
    joined.includes('classic') ||
    joined.includes('history') ||
    joined.includes('philosophy') ||
    joined.includes('civilization')
  ) {
    return 'Classics';
  }
  if (
    joined.includes('business') ||
    joined.includes('management') ||
    joined.includes('entrepreneur') ||
    joined.includes('leadership') ||
    joined.includes('economics')
  ) {
    return 'Business';
  }
  return fallback;
}

function estimateAudioDuration(pages: number): string {
  const totalMinutes = Math.max(150, Math.round(pages * 1.45));
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return `${hours}h ${String(mins).padStart(2, '0')}m`;
}

function cleanText(raw?: string | { value?: string } | string[]): string {
  if (!raw) return '';
  const text = Array.isArray(raw)
    ? raw[0] ?? ''
    : typeof raw === 'string'
      ? raw
      : raw.value ?? '';
  return text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\r?\n+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const OPEN_LIBRARY_SEARCH_FIELDS =
  'key,title,author_name,first_publish_year,cover_i,number_of_pages_median,subject,ratings_average,first_sentence,edition_count,ia,format,type,ebook_access,has_fulltext';

const NON_BOOK_SUBJECT_RE =
  /\b(periodicals?|magazines?|newspapers?|comic\s+books?(?:,\s*strips)?|newsletters?|sheet\s+music|video\s+games?|board\s+games?|sound\s+recordings?|motion\s+pictures?|computer\s+software|calendars?|postage\s+stamps|postcards?)\b/i;

const NON_BOOK_FORMAT_RE =
  /\b(audio\s*cd|mp3\s*cd|audio\s*cassette|cassette|sound\s*recording|dvd|vhs|blu-?ray|cd-?rom|software|microfilm|microform|sheet\s*music|diary|calendar|board\s*game|poster|vinyl|lp|phonograph|preloaded\s*digital\s*audio)\b/i;

const BOOK_FORMAT_RE =
  /\b(paperback|hardcover|hardback|softcover|ebook|e-?book|epub|pdf|kindle|board\s*book|mass\s*market|library\s*binding|trade\s*paperback|perfect\s*paperback|large\s*print|spiral-?bound|unknown\s*binding|text|book|electronic\s*resource|print|prebound|turtleback|leather|flexibound|pocket\s*book|cloth)\b/i;

const NON_BOOK_TITLE_RE =
  /\b(magazine|magazines|newsletter|newsletters|newspaper|newspapers|datasheet|worksheet|press\s+release|product\s+catalog)\b/i;

const NON_BOOK_STUDY_CLUTTER_RE =
  /(?:^(?:summary|companion\s+workbook)\b|\b(?:workbook|study\s+guide|daily\s+journal|time-?block\s+planner|coloring\s+book)\b)/i;

function isBookCatalogDoc(doc: OpenLibrarySearchDoc): boolean {
  if (doc.type && doc.type.toLowerCase() !== 'work') {
    return false;
  }

  const title = (doc.title ?? '').trim();
  if (NON_BOOK_TITLE_RE.test(title)) {
    return false;
  }

  if (
    !doc.has_fulltext &&
    (!doc.ia || doc.ia.length === 0) &&
    doc.ebook_access === 'no_ebook' &&
    NON_BOOK_STUDY_CLUTTER_RE.test(title)
  ) {
    return false;
  }

  const subjects = doc.subject ?? [];
  if (subjects.some((sub) => NON_BOOK_SUBJECT_RE.test(sub))) {
    return false;
  }

  const formats = doc.format ?? [];
  if (formats.length > 0) {
    const hasBookFormat = formats.some((fmt) => BOOK_FORMAT_RE.test(fmt));
    const hasOnlyNonBookFormats = formats.every((fmt) => NON_BOOK_FORMAT_RE.test(fmt));
    if (!hasBookFormat && hasOnlyNonBookFormats) {
      return false;
    }
  }

  return true;
}

function mapDocToCatalogBook(
  doc: OpenLibrarySearchDoc,
  index: number,
  fallbackCategory: BookCategory = 'Business'
): CatalogBook | null {
  if (!doc.key || !doc.title || !doc.cover_i) return null;
  if (!isBookCatalogDoc(doc)) return null;

  const title = doc.title.trim();
  const author = doc.author_name?.[0]?.trim() || 'Featured Author';
  const pages = doc.number_of_pages_median || 240 + ((index * 27) % 180);
  const year = doc.first_publish_year || 2020;
  const subjects = (doc.subject ?? []).slice(0, 4);
  const category = inferCategory(subjects, fallbackCategory);
  const accentHex = ACCENT_PALETTE[index % ACCENT_PALETTE.length];
  const workKey = doc.key.startsWith('/works/') ? doc.key : `/works/${doc.key}`;
  const cleanId = `ol-${workKey.replace(/^\/works\//, '')}`;

  const firstSentence = cleanText(doc.first_sentence);
  const subjectSummary =
    subjects.length > 0
      ? `An acclaimed edition exploring ${subjects
          .slice(0, 3)
          .join(', ')
          .toLowerCase()}, written by ${author}.`
      : `An influential edition by ${author}, available to explore through the OpenPages catalog.`;

  return {
    id: cleanId,
    workKey,
    title,
    author,
    accentHex,
    coverUrl: `${COVERS_BASE}/${doc.cover_i}-L.jpg?default=false`,
    category,
    year,
    pages,
    audioDuration: estimateAudioDuration(pages),
    accessLabel: 'Open',
    formats: index % 4 === 3 ? ['eBook'] : ['eBook', 'Audiobook'],
    synopsis: subjectSummary,
    excerpt:
      firstSentence ||
      `First published in ${year}, ${title} by ${author} remains a widely read cornerstone in ${category.toLowerCase()}.`,
    rating: doc.ratings_average ? Number(doc.ratings_average.toFixed(1)) : undefined,
    subjects,
    iaIds: (doc.ia ?? []).slice(0, 4),
    openLibraryUrl: `${OPEN_LIBRARY_BASE}${workKey}`,
    featuredTag:
      (doc.edition_count ?? 0) > 25
        ? 'Popular'
        : doc.ratings_average && doc.ratings_average >= 4.2
          ? 'Top Rated'
          : undefined,
  };
}

async function queryOpenLibrary(
  params: Record<string, string>,
  fallbackCategory: BookCategory = 'Business',
  signal?: AbortSignal
): Promise<CatalogBook[]> {
  const qs = new URLSearchParams({
    fields: OPEN_LIBRARY_SEARCH_FIELDS,
    ...params,
  });

  const url = `${OPEN_LIBRARY_BASE}/search.json?${qs.toString()}`;
  const cached = searchCache.get(url);
  if (cached) return cached;

  const existing = inFlightSearch.get(url);
  if (existing && !signal) return existing;

  const task = (async () => {
    const res = await fetch(url, { signal });
    if (!res.ok) {
      throw new Error(`Open Library API returned ${res.status}`);
    }

    const data = (await res.json()) as OpenLibrarySearchResponse;
    const seen = new Set<string>();
    const books: CatalogBook[] = [];

    for (const [idx, doc] of (data.docs ?? []).entries()) {
      const mapped = mapDocToCatalogBook(doc, idx, fallbackCategory);
      if (!mapped) continue;
      const dedupeKey = `${mapped.title.toLowerCase()}::${mapped.author.toLowerCase()}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      books.push(mapped);
    }

    if (books.length > 0) {
      searchCache.set(url, books);
    }
    return books;
  })();

  if (!signal) {
    inFlightSearch.set(url, task);
  }
  try {
    return await task;
  } finally {
    if (!signal) {
      inFlightSearch.delete(url);
    }
  }
}

/** Fetch recommended books for the Landing Page Top Books or Discover shelves */
export async function fetchRecommendedBooks(
  category: 'All' | BookCategory = 'All',
  limit = 10,
  signal?: AbortSignal
): Promise<CatalogBook[]> {
  try {
    const fallbackCategory: BookCategory =
      category === 'All' ? 'Business' : category;
    const books = await queryOpenLibrary(
      {
        q: CATEGORY_SUBJECT_MAP[category],
        sort: 'rating',
        limit: String(limit + 8),
      },
      fallbackCategory,
      signal
    );

    const filtered = books
      .filter(
        (book) =>
          !book.title.toLowerCase().includes('psychology of money')
      )
      .slice(0, limit);

    if (filtered.length > 0) {
      return filtered;
    }
  } catch {
    // Fall back gracefully to built-in curated catalog if offline or aborted
  }

  const fallbackPool = CATALOG_BOOKS.filter((b) => b.id !== 'psychology-of-money');
  return (
    category === 'All'
      ? fallbackPool
      : fallbackPool.filter((b) => b.category === category)
  ).slice(0, limit);
}

/** Fetch live recommended books for the Dashboard tabs (Popular, Top Read, New) */
export async function fetchDashboardShelfBooks(
  tab: 'Popular' | 'Top Read' | 'New',
  limit = 12,
  signal?: AbortSignal,
  language: BookLanguageCode = 'eng'
): Promise<CatalogBook[]> {
  try {
    const sort = tab === 'New' ? 'new' : 'rating';
    const books = await queryOpenLibrary(
      {
        q: applyLanguageToQuery(DASHBOARD_TAB_QUERY[tab], language),
        sort,
        limit: String(limit + 8),
      },
      tab === 'New' ? 'Productivity' : 'Business',
      signal
    );

    if (books.length >= 5) {
      return books.slice(0, limit);
    }
  } catch {
    // Fall back gracefully to curated catalog
  }

  if (tab === 'Top Read') {
    return [
      ...CATALOG_BOOKS.filter((b) => b.featuredTag),
      ...CATALOG_BOOKS.filter((b) => !b.featuredTag),
    ].slice(0, limit);
  }
  if (tab === 'New') {
    return [...CATALOG_BOOKS].sort((a, b) => b.year - a.year).slice(0, limit);
  }
  return CATALOG_BOOKS.slice(0, limit);
}

const LETTER_TITLE_KEYWORDS: Record<string, string> = {
  A: 'atomic OR alice OR alchemy OR atlas OR animal OR adventures OR architecture OR astronomy',
  B: 'brave OR becoming OR beloved OR brothers OR brief OR blood OR black OR babel OR blink',
  C: 'crime OR catching OR chaos OR cosmos OR catcher OR clockwork OR circe OR chronicle OR confidence',
  D: 'dune OR dracula OR deep OR design OR dark OR david OR dorian OR diary OR dawn',
  E: 'educated OR emma OR enders OR endurance OR eclipse OR euripides OR elements',
  F: 'foundation OR frankenstein OR fahrenheit OR future OR freedom OR fire OR flow OR fellowship',
  G: 'gatsby OR grit OR gulliver OR gideon OR grapes OR gilead OR galileo',
  H: 'hobbit OR hooked OR hamlet OR hitchhiker OR hyperion OR huckleberry OR hiroshima',
  I: 'ikigai OR iliad OR invisible OR innovators OR island OR infinite OR inferno OR intelligence',
  J: 'jane OR journey OR jungle OR justice OR joy OR jazz OR jurassic OR journal',
  K: 'kafka OR kingdom OR kite OR klara OR knowledge OR keys OR knight OR karma',
  L: 'lean OR little OR letters OR lord OR life OR light OR leadership OR lolita',
  M: 'meditations OR mindset OR mastery OR metamorphosis OR middlemarch OR macbeth OR moby OR mistborn',
  N: 'neuromancer OR narnia OR norwegian OR nineteen OR nightfall OR nietzsche OR neurosis',
  O: 'odyssey OR outliers OR orwell OR othello OR olympus OR origami OR ovid',
  P: 'principles OR psychology OR pride OR philosophy OR power OR persuasion OR planet OR physics',
  Q: 'quiet OR quantum OR quixote OR quest OR queen OR questions OR quick',
  R: 'republic OR range OR road OR revolution OR reason OR red OR robinson OR remains',
  S: 'sapiens OR stoic OR siddhartha OR silence OR subtle OR secret OR shadow OR start OR science',
  T: 'thinking OR time OR theory OR tale OR tomorrow OR tao OR treasure OR threshold',
  U: 'ulysses OR unbroken OR universe OR utopia OR understanding OR ultra OR unknown OR unity',
  V: 'values OR voyage OR vision OR victory OR velvet OR voice OR virtue OR valley',
  W: 'wuthering OR walden OR wealth OR wisdom OR watchmen OR wasteland OR waves',
  X: 'xenogenesis OR xenophon OR xenon OR xavier OR xenos OR xray',
  Y: 'yellow OR yesterday OR youth OR yoga OR year OR young',
  Z: 'zero OR zen OR zodiac OR zarathustra OR zone OR zoo OR zorba',
};

export function titleStartsWithLetter(title: string, letter: string): boolean {
  const cleanLetter = letter.trim().toUpperCase();
  if (!cleanLetter || cleanLetter === 'ALL') return true;
  const normalized = title
    .trim()
    .replace(/^[^A-Za-z0-9]+/, '')
    .toUpperCase();
  return normalized.startsWith(cleanLetter);
}

/** Live Open Library book search for both Landing Page and Dashboard */
export async function searchBooksApi(
  query: string,
  limit = 10,
  signal?: AbortSignal,
  sort?: 'relevance' | 'rating' | 'new' | 'editions',
  language?: BookLanguageCode
): Promise<CatalogBook[]> {
  const cleanQuery = query.trim();
  if (!cleanQuery) return [];

  try {
    const queryParams: Record<string, string> = {
      q: language ? applyLanguageToQuery(cleanQuery, language) : cleanQuery,
      limit: String(limit + 8),
    };
    if (sort === 'rating' || sort === 'new' || sort === 'editions') {
      queryParams.sort = sort;
    }
    const books = await queryOpenLibrary(
      queryParams,
      'Business',
      signal
    );
    if (books.length > 0) {
      return books.slice(0, limit);
    }
  } catch {
    // Fall back to local filter on network error
  }

  const lower = cleanQuery.toLowerCase();
  return CATALOG_BOOKS.filter(
    (b) =>
      b.title.toLowerCase().includes(lower) ||
      b.author.toLowerCase().includes(lower) ||
      b.category.toLowerCase().includes(lower)
  ).slice(0, limit);
}

const ENDLESS_FEED_TOPICS: { query: string; fallbackCategory: BookCategory }[] = [
  {
    query: 'subject:(psychology OR behavioral economics OR decision making) language:eng',
    fallbackCategory: 'Psychology',
  },
  {
    query: 'subject:(business OR leadership OR strategy OR entrepreneurship) language:eng',
    fallbackCategory: 'Business',
  },
  {
    query: 'subject:(productivity OR habits OR creativity OR focus) language:eng',
    fallbackCategory: 'Productivity',
  },
  {
    query: 'subject:(philosophy OR history OR classic literature) language:eng',
    fallbackCategory: 'Classics',
  },
  {
    query: 'subject:(design OR architecture OR typography OR art) language:eng',
    fallbackCategory: 'Productivity',
  },
  {
    query: 'subject:(science OR innovation OR technology OR future) language:eng',
    fallbackCategory: 'Business',
  },
  {
    query: 'subject:(biography OR memoir OR essays) language:eng',
    fallbackCategory: 'Classics',
  },
  {
    query: 'subject:(communication OR negotiation OR influence) language:eng',
    fallbackCategory: 'Psychology',
  },
];

export interface SearchPersonalizationProfile {
  queries: string[];
  subjects?: string[];
  authors?: string[];
  preferredCategories?: BookCategory[];
}

export interface RecommendedFeedOptions {
  category?: 'All' | BookCategory;
  profile?: SearchPersonalizationProfile;
  excludeIds?: string[];
  language?: BookLanguageCode;
}

function buildCategoryClause(category: 'All' | BookCategory): string {
  if (category === 'All') return '';
  if (category === 'Business') return ' subject:(business OR economics OR leadership)';
  if (category === 'Psychology') return ' subject:(psychology OR behavior OR cognition)';
  if (category === 'Productivity') return ' subject:(productivity OR habits OR self-help)';
  return ' subject:(classic OR philosophy OR history)';
}

function interleaveUniqueBooks(
  buckets: CatalogBook[][],
  limit: number,
  excludeIds?: Set<string>
): CatalogBook[] {
  const result: CatalogBook[] = [];
  const seenKeys = new Set<string>();
  const cursors = buckets.map(() => 0);
  let remaining = true;

  while (result.length < limit && remaining) {
    remaining = false;
    for (let i = 0; i < buckets.length; i++) {
      const bucket = buckets[i];
      while (cursors[i] < bucket.length) {
        const candidate = bucket[cursors[i]];
        cursors[i] += 1;
        if (excludeIds?.has(candidate.id)) continue;
        const dedupeKey = `${candidate.title.toLowerCase()}::${candidate.author.toLowerCase()}`;
        if (seenKeys.has(candidate.id) || seenKeys.has(dedupeKey)) continue;
        seenKeys.add(candidate.id);
        seenKeys.add(dedupeKey);
        result.push(candidate);
        remaining = true;
        break;
      }
      if (result.length >= limit) break;
    }
  }

  return result;
}

const RANDOM_SLIDER_TOPICS: readonly { q: string; category: BookCategory }[] = [
  { q: 'subject:(psychology OR behavioral economics) language:eng', category: 'Psychology' },
  { q: 'subject:(classic literature OR philosophy) language:eng', category: 'Classics' },
  { q: 'subject:(science fiction OR speculative fiction) language:eng', category: 'Classics' },
  { q: 'subject:(leadership OR strategy OR entrepreneurship) language:eng', category: 'Business' },
  { q: 'subject:(habits OR productivity OR focus) language:eng', category: 'Productivity' },
  { q: 'subject:(mystery OR thriller OR detective) language:eng', category: 'Classics' },
  { q: 'subject:(history OR biography OR memoir) language:eng', category: 'Classics' },
  { q: 'subject:(design OR architecture OR creativity) language:eng', category: 'Productivity' },
  { q: 'subject:(astronomy OR physics OR neuroscience) language:eng', category: 'Business' },
  { q: 'subject:(economics OR finance OR innovation) language:eng', category: 'Business' },
  { q: 'subject:(mythology OR folklore OR world literature) language:eng', category: 'Classics' },
  { q: 'subject:(communication OR persuasion OR cognition) language:eng', category: 'Psychology' },
];

function shuffleBooks<T>(items: readonly T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

const SLIDER_NOISY_SUBJECTS = new Set([
  'accessible book',
  'protected daisy',
  'in library',
  'overdrive',
  'lending library',
  'large type',
  'large print',
  'internet archive',
  'open library',
  'general',
  'fiction',
  'nonfiction',
  'english',
  'english language',
  'translations',
  'books',
]);

function extractDynamicSubjectsFromBooks(books: CatalogBook[]): string[] {
  const counts = new Map<string, number>();
  for (const b of books.slice(0, 8)) {
    for (const raw of b.subjects ?? []) {
      const clean = raw
        .split('--')[0]
        .replace(/\([^)]*\)/g, '')
        .replace(/\s+/g, ' ')
        .trim();
      const lower = clean.toLowerCase();
      if (clean.length < 3 || clean.length > 36) continue;
      if (SLIDER_NOISY_SUBJECTS.has(lower)) continue;
      if (
        lower.includes('accessible book') ||
        lower.includes('protected daisy') ||
        lower.includes('nyt:') ||
        lower.includes('overdrive')
      ) {
        continue;
      }
      counts.set(clean, (counts.get(clean) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([sub]) => sub);
}

/** Fetch randomized standout books for the Dashboard Home editorial book slider */
export async function fetchFeaturedSliderBooks(
  signal?: AbortSignal,
  _profile?: SearchPersonalizationProfile
): Promise<CatalogBook[]> {
  try {
    const pickedTopics = shuffleBooks(RANDOM_SLIDER_TOPICS).slice(0, 3);
    const settled = await Promise.allSettled(
      pickedTopics.map((topic, idx) => {
        const randomPage = 1 + Math.floor(Math.random() * 4);
        const sort = (idx + Math.floor(Math.random() * 2)) % 2 === 0 ? 'rating' : 'editions';
        return queryOpenLibrary(
          {
            q: topic.q,
            sort,
            page: String(randomPage),
            limit: '10',
          },
          topic.category,
          signal
        );
      })
    );

    const buckets = settled
      .filter(
        (res): res is PromiseFulfilledResult<CatalogBook[]> =>
          res.status === 'fulfilled' && res.value.length > 0
      )
      .map((res) => shuffleBooks(res.value));

    const combined = shuffleBooks(interleaveUniqueBooks(buckets, 12));
    if (combined.length >= 4) {
      return combined.slice(0, 7);
    }
  } catch {
    // Fall back gracefully below
  }

  return shuffleBooks(CATALOG_BOOKS).slice(0, 7);
}

/** Fetch a category-driven personalized or curated page of recommended books for the Home Feed System */
export async function fetchRecommendedFeedPage(
  page: number,
  limit = 12,
  signal?: AbortSignal,
  options: RecommendedFeedOptions = {}
): Promise<CatalogBook[]> {
  const safePage = Math.max(1, page);
  const category = options.category ?? 'All';
  const language: BookLanguageCode = options.language ?? 'eng';
  const fallbackCategory: BookCategory =
    category === 'All' ? 'Business' : category;
  const excludeSet = options.excludeIds ? new Set(options.excludeIds) : undefined;
  const categoryClause = buildCategoryClause(category);

  const queries = (options.profile?.queries ?? [])
    .map((q) => q.trim())
    .filter(Boolean);
  let subjects = (options.profile?.subjects ?? [])
    .map((s) => s.trim())
    .filter(Boolean);
  const authors = (options.profile?.authors ?? [])
    .map((a) => a.trim())
    .filter(Boolean);

  if (queries.length > 0 || subjects.length > 0) {
    try {
      // If a reader searched a title/term without cached subjects yet, infer its categories on the fly
      if (subjects.length === 0 && queries.length > 0) {
        const probeBooks = await queryOpenLibrary(
          {
            q: queries[0],
            limit: '6',
          },
          fallbackCategory,
          signal
        ).catch(() => [] as CatalogBook[]);
        const inferred = extractDynamicSubjectsFromBooks(probeBooks);
        if (inferred.length > 0) {
          subjects = inferred;
        }
      }

      // Build category-first sources derived from the reader's searched books
      const categorySources: { q: string; sort?: 'rating' | 'editions' }[] = [];

      for (const sub of subjects.slice(0, 6)) {
        const sanitized = sub.replace(/"/g, '').trim();
        if (!sanitized) continue;
        categorySources.push({
          q: `subject:"${sanitized}" language:eng${categoryClause}`,
          sort: 'rating',
        });
      }

      // Include direct topic & author similarity streams so niche searches expand smoothly
      for (const q of queries.slice(0, 3)) {
        categorySources.push({
          q: category === 'All' ? `${q} language:eng` : `${q}${categoryClause}`,
          sort: 'rating',
        });
      }
      for (const author of authors.slice(0, 2)) {
        const sanitizedAuthor = author.replace(/"/g, '').trim();
        if (!sanitizedAuthor) continue;
        categorySources.push({
          q: `author:"${sanitizedAuthor}" language:eng${categoryClause}`,
          sort: 'editions',
        });
      }

      if (safePage === 1 && categorySources.length > 0) {
        // Fetch across top searched categories so "Recommended for You" immediately shows more books in those categories
        const initialSources = categorySources.slice(0, Math.min(3, categorySources.length));
        const settled = await Promise.allSettled(
          initialSources.map((src, idx) =>
            queryOpenLibrary(
              {
                q: src.q,
                ...(src.sort ? { sort: src.sort } : {}),
                page: '1',
                limit: String(idx === 0 ? limit + 4 : Math.max(8, Math.ceil(limit * 0.75))),
              },
              fallbackCategory,
              signal
            )
          )
        );

        const buckets = settled
          .filter(
            (res): res is PromiseFulfilledResult<CatalogBook[]> =>
              res.status === 'fulfilled' && res.value.length > 0
          )
          .map((res) => res.value);

        // If a category filter tab narrowed results, supplement with category leaders
        if (category !== 'All' && buckets.flat().length < limit) {
          const catFallback = await queryOpenLibrary(
            {
              q: CATEGORY_SUBJECT_MAP[category],
              sort: 'rating',
              page: '1',
              limit: String(limit),
            },
            fallbackCategory,
            signal
          ).catch(() => [] as CatalogBook[]);
          if (catFallback.length > 0) buckets.push(catFallback);
        }

        const blended = interleaveUniqueBooks(buckets, limit, excludeSet);
        if (blended.length > 0) {
          return blended;
        }
      } else if (categorySources.length > 0) {
        // Subsequent infinite scroll pages keep pulling MORE books from the searched categories
        const streamPool = [
          ...categorySources,
          ...ENDLESS_FEED_TOPICS.map((t) => ({
            q: category === 'All' ? t.query : `${CATEGORY_SUBJECT_MAP[category]}`,
            sort: 'rating' as const,
          })),
        ];
        const sourceIdx = (safePage - 1) % streamPool.length;
        const cyclePage = Math.floor((safePage - 1) / streamPool.length) + 1;
        const chosen = streamPool[sourceIdx];

        const books = await queryOpenLibrary(
          {
            q: chosen.q,
            ...(chosen.sort ? { sort: chosen.sort } : {}),
            page: String(cyclePage + (sourceIdx < categorySources.length ? 1 : 0)),
            limit: String(limit + 8),
          },
          fallbackCategory,
          signal
        );

        const filtered = interleaveUniqueBooks([books], limit, excludeSet);
        if (filtered.length > 0) {
          return filtered;
        }
      }
    } catch {
      // Fall through cleanly to topic/catalog fallback
    }
  }

  // Default non-personalized (or category-filtered) endless feed pagination
  if (category !== 'All') {
    try {
      const sortMode = safePage % 3 === 0 ? 'editions' : 'rating';
      const books = await queryOpenLibrary(
        {
          q: applyLanguageToQuery(CATEGORY_SUBJECT_MAP[category], language),
          sort: sortMode,
          page: String(safePage),
          limit: String(limit + 8),
        },
        fallbackCategory,
        signal
      );
      const filtered = interleaveUniqueBooks([books], limit, excludeSet);
      if (filtered.length > 0) {
        return filtered;
      }
    } catch {
      // Fall through to local catalog fallback
    }
  }

  const topicIndex = (safePage - 1) % ENDLESS_FEED_TOPICS.length;
  const topicCyclePage = Math.floor((safePage - 1) / ENDLESS_FEED_TOPICS.length) + 1;
  const topic = ENDLESS_FEED_TOPICS[topicIndex];

  try {
    const books = await queryOpenLibrary(
      {
        q: applyLanguageToQuery(topic.query, language),
        sort: topicCyclePage % 2 === 1 ? 'rating' : 'editions',
        page: String(topicCyclePage),
        limit: String(limit + 6),
      },
      topic.fallbackCategory,
      signal
    );

    const filtered = interleaveUniqueBooks([books], limit, excludeSet);
    if (filtered.length > 0) {
      return filtered;
    }
  } catch {
    // Fall back gracefully below
  }

  // Deterministic rotated fallback so scrolling never stalls if offline
  const localPool =
    category === 'All'
      ? CATALOG_BOOKS
      : CATALOG_BOOKS.filter((b) => b.category === category);
  const pool = localPool.length > 0 ? localPool : CATALOG_BOOKS;
  const offset = ((safePage - 1) * 3) % pool.length;
  const rotated = [...pool.slice(offset), ...pool.slice(0, offset)];
  return rotated.slice(0, Math.min(limit, rotated.length));
}

export interface PaginatedSearchResult {
  books: CatalogBook[];
  totalFound: number;
  hasMore: boolean;
}

/** Dedicated paginated Open Library search with category, sort, and A-Z letter support */
export async function searchBooksPaginated(
  query: string,
  options: {
    page?: number;
    limit?: number;
    sort?: 'relevance' | 'rating' | 'new';
    category?: 'All' | BookCategory;
    letter?: string;
    language?: BookLanguageCode;
  } = {},
  signal?: AbortSignal
): Promise<PaginatedSearchResult> {
  const cleanQuery = query.trim();
  const page = Math.max(1, options.page ?? 1);
  const limit = options.limit ?? 12;
  const sort = options.sort ?? 'relevance';
  const category = options.category ?? 'All';
  const letter = options.letter?.trim().toUpperCase();
  const language: BookLanguageCode = options.language ?? 'eng';

  const categoryClause =
    category === 'All'
      ? ''
      : category === 'Business'
        ? ' subject:business'
        : category === 'Psychology'
          ? ' subject:psychology'
          : category === 'Productivity'
            ? ' subject:(productivity OR self-help)'
            : ' subject:(classic OR philosophy OR history)';

  const hasStrictLetter = Boolean(letter && /^[A-Z]$/.test(letter));
  const letterKeywords =
    hasStrictLetter && letter ? LETTER_TITLE_KEYWORDS[letter] ?? letter : '';

  const baseQuery = hasStrictLetter
    ? `title:(${letterKeywords})${categoryClause}`
    : cleanQuery
      ? `${cleanQuery}${categoryClause}`
      : CATEGORY_SUBJECT_MAP[category];
  const fullQuery = applyLanguageToQuery(baseQuery, language);

  const params: Record<string, string> = {
    fields: OPEN_LIBRARY_SEARCH_FIELDS,
    q: fullQuery,
    page: String(page),
    limit: String(limit + 12),
  };

  if (sort === 'rating') {
    params.sort = 'rating';
  } else if (sort === 'new') {
    params.sort = 'new';
  }

  const fallbackCategory: BookCategory =
    category === 'All' ? 'Business' : category;

  try {
    if (hasStrictLetter && letter) {
      const seen = new Set<string>();
      const collected: CatalogBook[] = [];
      let totalFound = 0;
      let rawBatchCount = 0;

      const batchParams: Record<string, string> = {
        fields: OPEN_LIBRARY_SEARCH_FIELDS,
        q: fullQuery,
        page: String(page),
        limit: '100',
      };
      if (sort === 'rating') {
        batchParams.sort = 'rating';
      } else if (sort === 'new') {
        batchParams.sort = 'new';
      }

      const qs = new URLSearchParams(batchParams);
      const url = `${OPEN_LIBRARY_BASE}/search.json?${qs.toString()}`;
      const res = await fetch(url, { signal });
      if (!res.ok) {
        throw new Error(`Open Library API returned ${res.status}`);
      }

      const data = (await res.json()) as OpenLibrarySearchResponse;
      totalFound = Math.max(totalFound, data.numFound ?? 0);
      const docs = data.docs ?? [];
      rawBatchCount = docs.length;

      for (const [idx, doc] of docs.entries()) {
        const mapped = mapDocToCatalogBook(
          doc,
          idx + (page - 1) * 100,
          fallbackCategory
        );
        if (!mapped) continue;
        if (!titleStartsWithLetter(mapped.title, letter)) continue;
        const dedupeKey = `${mapped.title.toLowerCase()}::${mapped.author.toLowerCase()}`;
        if (seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);
        collected.push(mapped);
        if (collected.length >= limit) break;
      }

      // Secondary exact-letter title lookup if first pass returned few items on page 1
      if (page === 1 && collected.length < Math.min(8, limit)) {
        const fallbackParams: Record<string, string> = {
          fields: OPEN_LIBRARY_SEARCH_FIELDS,
          title: letter,
          limit: '80',
        };
        if (language !== 'all') {
          fallbackParams.language = language;
        }
        const fallbackQs = new URLSearchParams(fallbackParams);
        try {
          const fallbackRes = await fetch(
            `${OPEN_LIBRARY_BASE}/search.json?${fallbackQs.toString()}`,
            { signal }
          );
          if (fallbackRes.ok) {
            const fallbackData =
              (await fallbackRes.json()) as OpenLibrarySearchResponse;
            for (const [idx, doc] of (fallbackData.docs ?? []).entries()) {
              const mapped = mapDocToCatalogBook(doc, idx, fallbackCategory);
              if (!mapped) continue;
              if (!titleStartsWithLetter(mapped.title, letter)) continue;
              const dedupeKey = `${mapped.title.toLowerCase()}::${mapped.author.toLowerCase()}`;
              if (seen.has(dedupeKey)) continue;
              seen.add(dedupeKey);
              collected.push(mapped);
              if (collected.length >= limit) break;
            }
          }
        } catch {
          // Ignore secondary lookup failure
        }
      }

      if (page === 1 && collected.length < limit) {
        for (const localBook of CATALOG_BOOKS) {
          if (!titleStartsWithLetter(localBook.title, letter)) continue;
          const dedupeKey = `${localBook.title.toLowerCase()}::${localBook.author.toLowerCase()}`;
          if (seen.has(dedupeKey)) continue;
          seen.add(dedupeKey);
          collected.push(localBook);
          if (collected.length >= limit) break;
        }
      }

      return {
        books: collected.slice(0, limit),
        totalFound: Math.max(collected.length, totalFound),
        hasMore: rawBatchCount === 100 && collected.length > 0 && page < 5,
      };
    }

    const qs = new URLSearchParams(params);
    const url = `${OPEN_LIBRARY_BASE}/search.json?${qs.toString()}`;
    const res = await fetch(url, { signal });
    if (!res.ok) {
      throw new Error(`Open Library API returned ${res.status}`);
    }

    const data = (await res.json()) as OpenLibrarySearchResponse;
    const seen = new Set<string>();
    const books: CatalogBook[] = [];

    for (const [idx, doc] of (data.docs ?? []).entries()) {
      const mapped = mapDocToCatalogBook(
        doc,
        idx + (page - 1) * limit,
        fallbackCategory
      );
      if (!mapped) continue;
      const dedupeKey = `${mapped.title.toLowerCase()}::${mapped.author.toLowerCase()}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      books.push(mapped);
      if (books.length >= limit) break;
    }

    const totalFound = data.numFound ?? books.length;
    return {
      books,
      totalFound,
      hasMore: page * limit < Math.min(totalFound, 240) && books.length > 0,
    };
  } catch {
    // Offline fallback
    const lower = cleanQuery.toLowerCase();
    const filtered = CATALOG_BOOKS.filter((b) => {
      const matchesCategory = category === 'All' || b.category === category;
      const matchesLetter =
        !hasStrictLetter || !letter || titleStartsWithLetter(b.title, letter);
      const matchesText =
        !lower ||
        b.title.toLowerCase().includes(lower) ||
        b.author.toLowerCase().includes(lower) ||
        b.category.toLowerCase().includes(lower);
      return matchesCategory && matchesLetter && matchesText;
    });
    return {
      books: page === 1 ? filtered.slice(0, limit) : [],
      totalFound: filtered.length,
      hasMore: false,
    };
  }
}

/** Build live randomized Hero 3-book recommended spreads from Open Library API */
export async function fetchHeroRecommendedSpreads(
  signal?: AbortSignal
): Promise<{ spreads: EditorialSpread[]; catalogBooks: CatalogBook[] }> {
  try {
    const [businessBooks, psychologyBooks, classicsBooks] = await Promise.all([
      fetchRecommendedBooks('Business', 10, signal),
      fetchRecommendedBooks('Psychology', 10, signal),
      fetchRecommendedBooks('Classics', 10, signal),
    ]);

    const shuffledBusiness = shuffleBooks(businessBooks);
    const shuffledPsychology = shuffleBooks(psychologyBooks);
    const shuffledClassics = shuffleBooks(classicsBooks);
    const combined = [...shuffledBusiness, ...shuffledPsychology, ...shuffledClassics];
    const spread1Books = shuffledBusiness.slice(0, 3);
    const spread2Books = shuffledPsychology.slice(0, 3);
    const spread3Books = shuffledClassics.slice(0, 3);

    if (
      spread1Books.length === 3 &&
      spread2Books.length === 3 &&
      spread3Books.length === 3
    ) {
      return {
        catalogBooks: combined,
        spreads: [
          {
            id: 'api-spread-14',
            currentNumber: 14,
            totalNumber: 20,
            label: 'Writer',
            captionLine1: 'Best books and audiobooks',
            captionLine2: 'are waiting for you',
            books: [spread1Books[0], spread1Books[1], spread1Books[2]],
          },
          {
            id: 'api-spread-15',
            currentNumber: 15,
            totalNumber: 20,
            label: 'Curator',
            captionLine1: 'Essential essays on craft,',
            captionLine2: 'focus, and lasting habits',
            books: [spread2Books[0], spread2Books[1], spread2Books[2]],
          },
          {
            id: 'api-spread-16',
            currentNumber: 16,
            totalNumber: 20,
            label: 'Archive',
            captionLine1: 'Modern classics in thought,',
            captionLine2: 'history, and economics',
            books: [spread3Books[0], spread3Books[1], spread3Books[2]],
          },
        ],
      };
    }
  } catch {
    // Graceful fallback
  }

  return {
    spreads: EDITORIAL_SPREADS,
    catalogBooks: CATALOG_BOOKS,
  };
}

/** Fetch detailed book metadata (description, first sentence, subjects, rating) for BookPreviewDrawer */
export async function fetchBookMetadata(
  book: CatalogBook,
  signal?: AbortSignal
): Promise<Partial<CatalogBook>> {
  const cacheKey = book.workKey || `${book.title}::${book.author}`;
  const cached = metadataCache.get(cacheKey);
  if (cached) return cached;

  try {
    let workKey = book.workKey;
    let extraFields: Partial<CatalogBook> = {};

    // If this is a local starter book without a workKey, look up its real Open Library metadata
    if (!workKey) {
      const searchQs = new URLSearchParams({
        title: book.title,
        author: book.author,
        limit: '1',
        fields:
          'key,first_publish_year,number_of_pages_median,ratings_average,subject,cover_i,first_sentence',
      });
      const lookupRes = await fetch(
        `${OPEN_LIBRARY_BASE}/search.json?${searchQs.toString()}`,
        { signal }
      );
      if (lookupRes.ok) {
        const lookupData = (await lookupRes.json()) as OpenLibrarySearchResponse;
        const firstDoc = lookupData.docs?.[0];
        if (firstDoc?.key) {
          workKey = firstDoc.key;
          extraFields = {
            workKey,
            year: firstDoc.first_publish_year || book.year,
            pages: firstDoc.number_of_pages_median || book.pages,
            rating: firstDoc.ratings_average
              ? Number(firstDoc.ratings_average.toFixed(1))
              : book.rating,
            subjects: (firstDoc.subject ?? []).slice(0, 4),
            openLibraryUrl: `${OPEN_LIBRARY_BASE}${workKey}`,
          };
          const firstSentence = cleanText(firstDoc.first_sentence);
          if (firstSentence) {
            extraFields.excerpt = firstSentence;
          }
        }
      }
    }

    if (workKey) {
      const normalizedWorkKey = workKey.startsWith('/works/')
        ? workKey
        : `/works/${workKey}`;
      const workRes = await fetch(
        `${OPEN_LIBRARY_BASE}${normalizedWorkKey}.json`,
        { signal }
      );
      if (workRes.ok) {
        const workData = (await workRes.json()) as OpenLibraryWorkResponse;
        const description = cleanText(workData.description);
        const firstSentence = cleanText(workData.first_sentence);
        if (description && description.length > 30) {
          extraFields.synopsis =
            description.length > 360
              ? `${description.slice(0, 357).trimEnd()}...`
              : description;
        }
        if (firstSentence && firstSentence.length > 20) {
          extraFields.excerpt = firstSentence;
        }
        if (workData.subjects && workData.subjects.length > 0) {
          extraFields.subjects = workData.subjects.slice(0, 4);
        }
      }
    }

    if (Object.keys(extraFields).length > 0) {
      metadataCache.set(cacheKey, extraFields);
    }
    return extraFields;
  } catch {
    return {};
  }
}

export interface BookEditionInfo {
  key: string;
  title: string;
  publishers: string[];
  publishDate?: string;
  pages?: number;
  physicalFormat?: string;
  isbn13?: string;
  isbn10?: string;
  languages: string[];
}

export interface BookAuthorInfo {
  key: string;
  name: string;
  bio?: string;
  birthDate?: string;
  deathDate?: string;
  alternateNames: string[];
  photoUrl?: string;
  openLibraryUrl: string;
}

export interface FullBookDetails {
  book: CatalogBook;
  workKey?: string;
  subtitle?: string;
  authors: string[];
  description: string;
  firstSentence?: string;
  excerpts: { text: string; comment?: string }[];
  firstPublishDate?: string;
  editionCount?: number;
  pages: number;
  languages: string[];
  publishers: string[];
  isbns: string[];
  ebookAccess?: string;
  iaIds: string[];
  subjects: string[];
  subjectPlaces: string[];
  subjectPeople: string[];
  subjectTimes: string[];
  deweyDecimals?: string[];
  lcClassifications?: string[];
  coverUrls: string[];
  ratingAverage?: number;
  ratingCount: number;
  ratingDistribution: Record<'1' | '2' | '3' | '4' | '5', number>;
  bookshelves: {
    wantToRead: number;
    currentlyReading: number;
    alreadyRead: number;
  };
  links: { title: string; url: string }[];
  editions: BookEditionInfo[];
  authorDetails?: BookAuthorInfo;
  createdDate?: string;
  lastModifiedDate?: string;
  openLibraryUrl?: string;
}

interface RichSearchDoc extends OpenLibrarySearchDoc {
  subtitle?: string;
  author_key?: string[];
  publisher?: string[];
  isbn?: string[];
  language?: string[];
  subject_place?: string[];
  subject_person?: string[];
  subject_time?: string[];
  ddc?: string[];
  lcc?: string[];
  ratings_count?: number;
  want_to_read_count?: number;
  currently_reading_count?: number;
  already_read_count?: number;
  ebook_access?: string;
  ia?: string[];
}

interface RichWorkResponse extends OpenLibraryWorkResponse {
  subtitle?: string;
  first_publish_date?: string;
  covers?: number[];
  subject_places?: string[];
  subject_people?: string[];
  subject_times?: string[];
  dewey_number?: string[];
  lc_classifications?: string[];
  excerpts?: { excerpt?: string | { value?: string }; comment?: string }[];
  links?: { title?: string; url?: string }[];
  authors?: { author?: { key?: string } }[];
  created?: { value?: string };
  last_modified?: { value?: string };
}

interface WorkRatingsResponse {
  summary?: {
    average?: number;
    count?: number;
  };
  counts?: Partial<Record<'1' | '2' | '3' | '4' | '5', number>>;
}

interface WorkBookshelvesResponse {
  counts?: {
    want_to_read?: number;
    currently_reading?: number;
    already_read?: number;
  };
}

interface WorkEditionsResponse {
  entries?: {
    key?: string;
    title?: string;
    publishers?: string[];
    publish_date?: string;
    number_of_pages?: number;
    physical_format?: string;
    isbn_13?: string[];
    isbn_10?: string[];
    languages?: { key?: string }[];
  }[];
}

interface AuthorResponse {
  key?: string;
  name?: string;
  bio?: string | { value?: string };
  birth_date?: string;
  death_date?: string;
  alternate_names?: string[];
  photos?: number[];
}

const fullDetailsCache = new Map<string, FullBookDetails>();
const inFlightDetails = new Map<string, Promise<FullBookDetails>>();

function formatIsoDate(raw?: string): string | undefined {
  if (!raw) return undefined;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw;
  return parsed.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function normalizeLangCode(raw: string): string {
  const code = raw.replace('/languages/', '').toUpperCase();
  const map: Record<string, string> = {
    ENG: 'English',
    FRE: 'French',
    SPA: 'Spanish',
    GER: 'German',
    ITA: 'Italian',
    POR: 'Portuguese',
    JPN: 'Japanese',
    CHI: 'Chinese',
    RUS: 'Russian',
    ARA: 'Arabic',
    DUT: 'Dutch',
    KOR: 'Korean',
  };
  return map[code] ?? code;
}

/** Fetch ALL available metadata from Open Library (search doc, work, ratings, bookshelves, editions, author) */
export async function fetchFullBookDetails(
  book: CatalogBook,
  signal?: AbortSignal
): Promise<FullBookDetails> {
  const cacheKey = book.workKey || book.id;
  const cached = fullDetailsCache.get(cacheKey);
  if (cached) return cached;

  const existing = inFlightDetails.get(cacheKey);
  if (existing && !signal) return existing;

  const run = async (): Promise<FullBookDetails> => {

  const baseResult: FullBookDetails = {
    book,
    workKey: book.workKey,
    authors: [book.author],
    description: book.synopsis,
    firstSentence: book.excerpt,
    excerpts: book.excerpt ? [{ text: book.excerpt }] : [],
    firstPublishDate: String(book.year),
    pages: book.pages,
    languages: ['English'],
    publishers: [],
    isbns: [],
    iaIds: [],
    subjects: book.subjects ?? [book.category],
    subjectPlaces: [],
    subjectPeople: [],
    subjectTimes: [],
    coverUrls: book.coverUrl ? [book.coverUrl] : [],
    ratingAverage: book.rating,
    ratingCount: 0,
    ratingDistribution: { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 },
    bookshelves: { wantToRead: 0, currentlyReading: 0, alreadyRead: 0 },
    links: [],
    editions: [],
    openLibraryUrl: book.openLibraryUrl,
  };

  try {
    // 1. Rich Search lookup (works for both starter books and OL works to pull ISBNs, publishers, IA IDs, languages)
    const searchParams = new URLSearchParams({
      fields:
        'key,title,subtitle,author_name,author_key,first_publish_year,publisher,isbn,language,number_of_pages_median,subject,subject_place,subject_person,subject_time,ddc,lcc,ratings_average,ratings_count,want_to_read_count,currently_reading_count,already_read_count,edition_count,first_sentence,ebook_access,ia,cover_i',
      limit: '1',
    });

    if (book.workKey) {
      const bareKey = book.workKey.replace(/^\/works\//, '');
      searchParams.set('q', `key:/works/${bareKey}`);
    } else {
      searchParams.set('title', book.title);
      searchParams.set('author', book.author);
    }

    let searchDoc: RichSearchDoc | undefined;
    try {
      const searchRes = await fetch(
        `${OPEN_LIBRARY_BASE}/search.json?${searchParams.toString()}`,
        { signal }
      );
      if (searchRes.ok) {
        const parsed = (await searchRes.json()) as { docs?: RichSearchDoc[] };
        searchDoc = parsed.docs?.[0];
      }
    } catch {
      // Continue with workKey if present
    }

    const rawWorkKey = book.workKey || searchDoc?.key;
    const normalizedWorkKey = rawWorkKey
      ? rawWorkKey.startsWith('/works/')
        ? rawWorkKey
        : `/works/${rawWorkKey}`
      : undefined;

    // 2. Parallel fetches for Work, Ratings, Bookshelves, Editions
    const [workRes, ratingsRes, shelvesRes, editionsRes] = normalizedWorkKey
      ? await Promise.all([
          fetch(`${OPEN_LIBRARY_BASE}${normalizedWorkKey}.json`, { signal }).catch(() => null),
          fetch(`${OPEN_LIBRARY_BASE}${normalizedWorkKey}/ratings.json`, { signal }).catch(() => null),
          fetch(`${OPEN_LIBRARY_BASE}${normalizedWorkKey}/bookshelves.json`, { signal }).catch(() => null),
          fetch(`${OPEN_LIBRARY_BASE}${normalizedWorkKey}/editions.json?limit=8`, { signal }).catch(() => null),
        ])
      : [null, null, null, null];

    const workData: RichWorkResponse | null =
      workRes && workRes.ok ? ((await workRes.json()) as RichWorkResponse) : null;
    const ratingsData: WorkRatingsResponse | null =
      ratingsRes && ratingsRes.ok
        ? ((await ratingsRes.json()) as WorkRatingsResponse)
        : null;
    const shelvesData: WorkBookshelvesResponse | null =
      shelvesRes && shelvesRes.ok
        ? ((await shelvesRes.json()) as WorkBookshelvesResponse)
        : null;
    const editionsData: WorkEditionsResponse | null =
      editionsRes && editionsRes.ok
        ? ((await editionsRes.json()) as WorkEditionsResponse)
        : null;

    // 3. Author details endpoint
    const rawAuthorKey =
      workData?.authors?.[0]?.author?.key ||
      (searchDoc?.author_key?.[0] ? `/authors/${searchDoc.author_key[0]}` : undefined);
    let authorDetails: BookAuthorInfo | undefined;

    if (rawAuthorKey) {
      const normalizedAuthorKey = rawAuthorKey.startsWith('/authors/')
        ? rawAuthorKey
        : `/authors/${rawAuthorKey}`;
      try {
        const authorRes = await fetch(
          `${OPEN_LIBRARY_BASE}${normalizedAuthorKey}.json`,
          { signal }
        );
        if (authorRes.ok) {
          const authorJson = (await authorRes.json()) as AuthorResponse;
          const olid = normalizedAuthorKey.replace(/^\/authors\//, '');
          const bio = cleanText(authorJson.bio);
          authorDetails = {
            key: normalizedAuthorKey,
            name: authorJson.name || searchDoc?.author_name?.[0] || book.author,
            bio: bio || undefined,
            birthDate: authorJson.birth_date,
            deathDate: authorJson.death_date,
            alternateNames: (authorJson.alternate_names ?? []).slice(0, 6),
            photoUrl:
              authorJson.photos && authorJson.photos[0] && authorJson.photos[0] > 0
                ? `https://covers.openlibrary.org/a/olid/${olid}-M.jpg?default=false`
                : undefined,
            openLibraryUrl: `${OPEN_LIBRARY_BASE}${normalizedAuthorKey}`,
          };
        }
      } catch {
        // Ignore author fetch errors
      }
    }

    // Merge all fields cleanly
    const description =
      cleanText(workData?.description) || book.synopsis;
    const firstSentence =
      cleanText(workData?.first_sentence) ||
      cleanText(searchDoc?.first_sentence) ||
      book.excerpt;

    const excerpts: { text: string; comment?: string }[] = [];
    for (const ex of workData?.excerpts ?? []) {
      const text = cleanText(ex.excerpt);
      if (text) {
        excerpts.push({ text, comment: ex.comment });
      }
    }
    if (excerpts.length === 0 && firstSentence) {
      excerpts.push({ text: firstSentence, comment: 'Opening passage' });
    }

    const coverIds = new Set<number>();
    if (searchDoc?.cover_i && searchDoc.cover_i > 0) coverIds.add(searchDoc.cover_i);
    for (const c of workData?.covers ?? []) {
      if (c > 0 && coverIds.size < 6) coverIds.add(c);
    }
    const coverUrls =
      coverIds.size > 0
        ? Array.from(coverIds).map((id) => `${COVERS_BASE}/${id}-L.jpg?default=false`)
        : book.coverUrl
          ? [book.coverUrl]
          : [];

    const editions: BookEditionInfo[] = (editionsData?.entries ?? []).map((ed, idx) => ({
      key: ed.key || `ed-${idx}`,
      title: ed.title || book.title,
      publishers: ed.publishers ?? [],
      publishDate: ed.publish_date,
      pages: ed.number_of_pages,
      physicalFormat: ed.physical_format,
      isbn13: ed.isbn_13?.[0],
      isbn10: ed.isbn_10?.[0],
      languages: (ed.languages ?? [])
        .map((l) => (l.key ? normalizeLangCode(l.key) : ''))
        .filter(Boolean),
    }));

    const mergedLanguages = Array.from(
      new Set([
        ...(searchDoc?.language ?? []).map(normalizeLangCode),
        ...editions.flatMap((e) => e.languages),
      ])
    ).slice(0, 10);

    const mergedPublishers = Array.from(
      new Set([
        ...(searchDoc?.publisher ?? []),
        ...editions.flatMap((e) => e.publishers),
      ])
    ).slice(0, 10);

    const mergedIsbns = Array.from(
      new Set([
        ...(searchDoc?.isbn ?? []),
        ...editions.map((e) => e.isbn13).filter((x): x is string => Boolean(x)),
        ...editions.map((e) => e.isbn10).filter((x): x is string => Boolean(x)),
      ])
    ).slice(0, 8);

    const mergedSubjects = Array.from(
      new Set([...(workData?.subjects ?? []), ...(searchDoc?.subject ?? [])])
    ).slice(0, 18);

    const mergedPlaces = Array.from(
      new Set([
        ...(workData?.subject_places ?? []),
        ...(searchDoc?.subject_place ?? []),
      ])
    ).slice(0, 10);

    const mergedPeople = Array.from(
      new Set([
        ...(workData?.subject_people ?? []),
        ...(searchDoc?.subject_person ?? []),
      ])
    ).slice(0, 10);

    const mergedTimes = Array.from(
      new Set([
        ...(workData?.subject_times ?? []),
        ...(searchDoc?.subject_time ?? []),
      ])
    ).slice(0, 10);

    const ratingAverage =
      ratingsData?.summary?.average ??
      searchDoc?.ratings_average ??
      book.rating;
    const ratingCount =
      ratingsData?.summary?.count ?? searchDoc?.ratings_count ?? 0;

    const details: FullBookDetails = {
      book: {
        ...book,
        workKey: normalizedWorkKey ?? book.workKey,
        coverUrl: coverUrls[0] ?? book.coverUrl,
        pages: searchDoc?.number_of_pages_median || book.pages,
        year: searchDoc?.first_publish_year || book.year,
        rating: ratingAverage ? Number(ratingAverage.toFixed(1)) : book.rating,
        iaIds: (searchDoc?.ia ?? book.iaIds ?? []).slice(0, 4),
        openLibraryUrl: normalizedWorkKey
          ? `${OPEN_LIBRARY_BASE}${normalizedWorkKey}`
          : book.openLibraryUrl,
      },
      workKey: normalizedWorkKey,
      subtitle: workData?.subtitle || searchDoc?.subtitle,
      authors:
        searchDoc?.author_name && searchDoc.author_name.length > 0
          ? searchDoc.author_name
          : [book.author],
      description,
      firstSentence,
      excerpts,
      firstPublishDate:
        workData?.first_publish_date ||
        (searchDoc?.first_publish_year
          ? String(searchDoc.first_publish_year)
          : String(book.year)),
      editionCount: searchDoc?.edition_count ?? (editions.length || undefined),
      pages: searchDoc?.number_of_pages_median || book.pages,
      languages: mergedLanguages.length > 0 ? mergedLanguages : ['English'],
      publishers: mergedPublishers,
      isbns: mergedIsbns,
      ebookAccess: searchDoc?.ebook_access,
      iaIds: (searchDoc?.ia ?? []).slice(0, 4),
      subjects: mergedSubjects.length > 0 ? mergedSubjects : [book.category],
      subjectPlaces: mergedPlaces,
      subjectPeople: mergedPeople,
      subjectTimes: mergedTimes,
      deweyDecimals: Array.from(
        new Set([...(workData?.dewey_number ?? []), ...(searchDoc?.ddc ?? [])])
      ).slice(0, 4),
      lcClassifications: Array.from(
        new Set([...(workData?.lc_classifications ?? []), ...(searchDoc?.lcc ?? [])])
      ).slice(0, 4),
      coverUrls,
      ratingAverage: ratingAverage ? Number(ratingAverage.toFixed(2)) : undefined,
      ratingCount,
      ratingDistribution: {
        '1': ratingsData?.counts?.['1'] ?? 0,
        '2': ratingsData?.counts?.['2'] ?? 0,
        '3': ratingsData?.counts?.['3'] ?? 0,
        '4': ratingsData?.counts?.['4'] ?? 0,
        '5': ratingsData?.counts?.['5'] ?? 0,
      },
      bookshelves: {
        wantToRead:
          shelvesData?.counts?.want_to_read ?? searchDoc?.want_to_read_count ?? 0,
        currentlyReading:
          shelvesData?.counts?.currently_reading ??
          searchDoc?.currently_reading_count ??
          0,
        alreadyRead:
          shelvesData?.counts?.already_read ?? searchDoc?.already_read_count ?? 0,
      },
      links: (workData?.links ?? [])
        .filter((l): l is { title: string; url: string } => Boolean(l.title && l.url))
        .slice(0, 6),
      editions,
      authorDetails,
      createdDate: formatIsoDate(workData?.created?.value),
      lastModifiedDate: formatIsoDate(workData?.last_modified?.value),
      openLibraryUrl: normalizedWorkKey
        ? `${OPEN_LIBRARY_BASE}${normalizedWorkKey}`
        : book.openLibraryUrl,
    };

    fullDetailsCache.set(cacheKey, details);
    return details;
  } catch {
    return baseResult;
  }
  };

  const task = run();
  if (!signal) {
    inFlightDetails.set(cacheKey, task);
  }
  try {
    return await task;
  } finally {
    if (!signal) {
      inFlightDetails.delete(cacheKey);
    }
  }
}

