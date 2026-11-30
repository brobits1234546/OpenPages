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

function mapDocToCatalogBook(
  doc: OpenLibrarySearchDoc,
  index: number,
  fallbackCategory: BookCategory = 'Business'
): CatalogBook | null {
  if (!doc.key || !doc.title || !doc.cover_i) return null;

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
    fields:
      'key,title,author_name,first_publish_year,cover_i,number_of_pages_median,subject,ratings_average,first_sentence,edition_count,ia',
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
  signal?: AbortSignal
): Promise<CatalogBook[]> {
  try {
    const sort = tab === 'New' ? 'new' : 'rating';
    const books = await queryOpenLibrary(
      {
        q: DASHBOARD_TAB_QUERY[tab],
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

/** Live Open Library book search for both Landing Page and Dashboard */
export async function searchBooksApi(
  query: string,
  limit = 10,
  signal?: AbortSignal
): Promise<CatalogBook[]> {
  const cleanQuery = query.trim();
  if (!cleanQuery) return [];

  try {
    const books = await queryOpenLibrary(
      {
        q: cleanQuery,
        limit: String(limit + 6),
      },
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

/** Fetch standout books for the Dashboard Home editorial book slider */
export async function fetchFeaturedSliderBooks(
  signal?: AbortSignal
): Promise<CatalogBook[]> {
  try {
    const books = await queryOpenLibrary(
      {
        q: 'subject:(bestseller OR classic literature OR psychology OR leadership) language:eng',
        sort: 'rating',
        limit: '14',
      },
      'Business',
      signal
    );
    if (books.length >= 4) {
      return books.slice(0, 7);
    }
  } catch {
    // Fall back to curated books
  }

  return CATALOG_BOOKS.slice(0, 6);
}

/** Fetch an endless page of recommended books for the infinite-scroll Home feed */
export async function fetchRecommendedFeedPage(
  page: number,
  limit = 10,
  signal?: AbortSignal
): Promise<CatalogBook[]> {
  const safePage = Math.max(1, page);
  const topicIndex = (safePage - 1) % ENDLESS_FEED_TOPICS.length;
  const topicCyclePage = Math.floor((safePage - 1) / ENDLESS_FEED_TOPICS.length) + 1;
  const topic = ENDLESS_FEED_TOPICS[topicIndex];

  try {
    const books = await queryOpenLibrary(
      {
        q: topic.query,
        sort: topicCyclePage % 2 === 1 ? 'rating' : 'editions',
        page: String(topicCyclePage),
        limit: String(limit + 6),
      },
      topic.fallbackCategory,
      signal
    );

    if (books.length > 0) {
      return books.slice(0, limit);
    }
  } catch {
    // Fall back gracefully below
  }

  // Deterministic rotated fallback so scrolling never stalls if offline
  const offset = ((safePage - 1) * 3) % CATALOG_BOOKS.length;
  const rotated = [
    ...CATALOG_BOOKS.slice(offset),
    ...CATALOG_BOOKS.slice(0, offset),
  ];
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
  } = {},
  signal?: AbortSignal
): Promise<PaginatedSearchResult> {
  const cleanQuery = query.trim();
  const page = Math.max(1, options.page ?? 1);
  const limit = options.limit ?? 12;
  const sort = options.sort ?? 'relevance';
  const category = options.category ?? 'All';
  const letter = options.letter?.trim().toUpperCase();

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

  const fullQuery = letter && /^[A-Z]$/.test(letter)
    ? `title:${letter}* language:eng${categoryClause}`
    : cleanQuery
      ? `${cleanQuery}${categoryClause}`
      : CATEGORY_SUBJECT_MAP[category];

  const params: Record<string, string> = {
    fields:
      'key,title,author_name,first_publish_year,cover_i,number_of_pages_median,subject,ratings_average,first_sentence,edition_count,ia',
    q: fullQuery,
    page: String(page),
    limit: String(limit + 8),
  };

  if (sort === 'rating') {
    params.sort = 'rating';
  } else if (sort === 'new') {
    params.sort = 'new';
  }

  const fallbackCategory: BookCategory =
    category === 'All' ? 'Business' : category;

  try {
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
      const matchesText =
        !lower ||
        b.title.toLowerCase().includes(lower) ||
        b.author.toLowerCase().includes(lower) ||
        b.category.toLowerCase().includes(lower);
      return matchesCategory && matchesText;
    });
    return {
      books: page === 1 ? filtered.slice(0, limit) : [],
      totalFound: filtered.length,
      hasMore: false,
    };
  }
}

/** Build live Hero 3-book recommended spreads from Open Library API */
export async function fetchHeroRecommendedSpreads(
  signal?: AbortSignal
): Promise<{ spreads: EditorialSpread[]; catalogBooks: CatalogBook[] }> {
  try {
    const [businessBooks, psychologyBooks, classicsBooks] = await Promise.all([
      fetchRecommendedBooks('Business', 6, signal),
      fetchRecommendedBooks('Psychology', 6, signal),
      fetchRecommendedBooks('Classics', 6, signal),
    ]);

    const combined = [...businessBooks, ...psychologyBooks, ...classicsBooks];
    const spread1Books = businessBooks.slice(0, 3);
    const spread2Books = psychologyBooks.slice(0, 3);
    const spread3Books = classicsBooks.slice(0, 3);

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

