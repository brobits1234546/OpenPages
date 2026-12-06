export type BuiltInBookCoverId =
  | 'first-90-days'
  | 'hooked'
  | 'subtle-art'
  | 'atomic-habits'
  | 'deep-work'
  | 'zero-to-one'
  | 'thinking-fast-slow'
  | 'sapiens'
  | 'lean-startup'
  | 'psychology-of-money';

export type BookCoverId = string;

export type BookCategory =
  | 'Business'
  | 'Psychology'
  | 'Productivity'
  | 'Classics';

export interface ShowcaseBook {
  id: BookCoverId;
  title: string;
  author: string;
  accentHex: string;
  coverUrl?: string;
  workKey?: string;
}

export interface CatalogBook extends ShowcaseBook {
  category: BookCategory;
  year: number;
  pages: number;
  audioDuration: string;
  accessLabel: string;
  formats: ('eBook' | 'Audiobook')[];
  synopsis: string;
  excerpt: string;
  featuredTag?: string;
  rating?: number;
  subjects?: string[];
  iaIds?: string[];
  openLibraryUrl?: string;
}

export interface EditorialSpread {
  id: string;
  currentNumber: number;
  totalNumber: number;
  label: string;
  captionLine1: string;
  captionLine2: string;
  books: [ShowcaseBook, ShowcaseBook, ShowcaseBook];
}


export interface BlogArticle {
  id: string;
  index: string;
  category: string;
  date: string;
  readTime: string;
  title: string;
  deck: string;
  author: string;
  role: string;
  featuredCover: BookCoverId;
  body: string[];
}

export const EDITORIAL_SPREADS: EditorialSpread[] = [
  {
    id: 'spread-14',
    currentNumber: 14,
    totalNumber: 20,
    label: 'Writer',
    captionLine1: 'Best books and audiobooks',
    captionLine2: 'are waiting for you',
    books: [
      {
        id: 'first-90-days',
        title: 'The First 90 Days',
        author: 'Michael D. Watkins',
        accentHex: '#00A9B5',
      },
      {
        id: 'hooked',
        title: 'Hooked',
        author: 'Nir Eyal',
        accentHex: '#F7E300',
      },
      {
        id: 'subtle-art',
        title: 'The Subtle Art of Not Giving a F*ck',
        author: 'Mark Manson',
        accentHex: '#F2643D',
      },
    ],
  },
  {
    id: 'spread-15',
    currentNumber: 15,
    totalNumber: 20,
    label: 'Curator',
    captionLine1: 'Essential essays on craft,',
    captionLine2: 'focus, and lasting habits',
    books: [
      {
        id: 'atomic-habits',
        title: 'Atomic Habits',
        author: 'James Clear',
        accentHex: '#D8A24A',
      },
      {
        id: 'deep-work',
        title: 'Deep Work',
        author: 'Cal Newport',
        accentHex: '#1D4ED8',
      },
      {
        id: 'zero-to-one',
        title: 'Zero to One',
        author: 'Peter Thiel',
        accentHex: '#181A1F',
      },
    ],
  },
  {
    id: 'spread-16',
    currentNumber: 16,
    totalNumber: 20,
    label: 'Archive',
    captionLine1: 'Modern classics in thought,',
    captionLine2: 'history, and economics',
    books: [
      {
        id: 'thinking-fast-slow',
        title: 'Thinking, Fast and Slow',
        author: 'Daniel Kahneman',
        accentHex: '#0284C7',
      },
      {
        id: 'sapiens',
        title: 'Sapiens',
        author: 'Yuval Noah Harari',
        accentHex: '#C2593F',
      },
      {
        id: 'lean-startup',
        title: 'The Lean Startup',
        author: 'Eric Ries',
        accentHex: '#1E3A8A',
      },
    ],
  },
];

export const CATALOG_BOOKS: CatalogBook[] = [
  {
    id: 'psychology-of-money',
    title: 'The Psychology of Money',
    author: 'Morgan Housel',
    accentHex: '#3B9A6E',
    category: 'Psychology',
    year: 2020,
    pages: 256,
    audioDuration: '5h 48m',
    accessLabel: 'Open',
    formats: ['eBook', 'Audiobook'],
    featuredTag: 'Best Seller',
    synopsis:
      'Nineteen short stories exploring the strange ways people think about money, patience, compounding, and making sensible decisions under uncertainty.',
    excerpt:
      'Doing well with money has a little to do with how smart you are and a lot to do with how you behave. Behavior is hard to teach, even to really smart people.',
  },
  {
    id: 'first-90-days',
    title: 'The First 90 Days',
    author: 'Michael D. Watkins',
    accentHex: '#00A9B5',
    category: 'Business',
    year: 2013,
    pages: 304,
    audioDuration: '8h 12m',
    accessLabel: 'Open',
    formats: ['eBook', 'Audiobook'],
    featuredTag: 'Editor Pick',
    synopsis:
      'Proven strategies for accelerating leadership transitions, diagnosing organizational momentum, and securing early wins in any new role.',
    excerpt:
      'Transitions are periods of opportunity, a chance to start fresh and to make needed changes in an organization—if you secure early momentum.',
  },
  {
    id: 'hooked',
    title: 'Hooked',
    author: 'Nir Eyal',
    accentHex: '#F7E300',
    category: 'Business',
    year: 2014,
    pages: 256,
    audioDuration: '4h 44m',
    accessLabel: 'Open',
    formats: ['eBook', 'Audiobook'],
    synopsis:
      'A practical four-step framework examining how everyday products shape user habits through trigger, action, variable reward, and investment.',
    excerpt:
      'Habits are defined as behaviors done with little or no conscious thought. Products that form habits quietly bridge the gap between pain and relief.',
  },
  {
    id: 'subtle-art',
    title: 'The Subtle Art of Not Giving a F*ck',
    author: 'Mark Manson',
    accentHex: '#F2643D',
    category: 'Psychology',
    year: 2016,
    pages: 224,
    audioDuration: '5h 17m',
    accessLabel: 'Open',
    formats: ['eBook', 'Audiobook'],
    featuredTag: 'Trending',
    synopsis:
      'A candid, counterintuitive look at choosing better values, embracing healthy limits, and investing attention only in what genuinely matters.',
    excerpt:
      'Who you are is defined by what you are willing to struggle for. Clarity comes from deciding carefully where your finite care belongs.',
  },
  {
    id: 'atomic-habits',
    title: 'Atomic Habits',
    author: 'James Clear',
    accentHex: '#C68E2F',
    category: 'Productivity',
    year: 2018,
    pages: 320,
    audioDuration: '5h 35m',
    accessLabel: 'Open',
    formats: ['eBook', 'Audiobook'],
    featuredTag: 'Reader Favorite',
    synopsis:
      'An actionable manual on designing resilient daily systems where tiny one-percent improvements compound into durable personal mastery.',
    excerpt:
      'You do not rise to the level of your goals. You fall to the level of your systems. Every action is a vote for the person you wish to become.',
  },
  {
    id: 'deep-work',
    title: 'Deep Work',
    author: 'Cal Newport',
    accentHex: '#1D4ED8',
    category: 'Productivity',
    year: 2016,
    pages: 304,
    audioDuration: '7h 44m',
    accessLabel: 'Open',
    formats: ['eBook', 'Audiobook'],
    synopsis:
      'Rules for cultivating distraction-free concentration in a hyper-connected economy to produce rare, high-craft creative and intellectual work.',
    excerpt:
      'The ability to perform deep work is becoming increasingly rare at exactly the same time it is becoming increasingly valuable in our economy.',
  },
  {
    id: 'zero-to-one',
    title: 'Zero to One',
    author: 'Peter Thiel',
    accentHex: '#181A1F',
    category: 'Business',
    year: 2014,
    pages: 224,
    audioDuration: '4h 50m',
    accessLabel: 'Open',
    formats: ['eBook', 'Audiobook'],
    synopsis:
      'Notes on startups and building the future—arguing that true progress creates something genuinely new rather than copying what already works.',
    excerpt:
      'Every moment in business happens only once. The next breakthrough will not look like the last one; it will solve an unasked question.',
  },
  {
    id: 'thinking-fast-slow',
    title: 'Thinking, Fast and Slow',
    author: 'Daniel Kahneman',
    accentHex: '#0284C7',
    category: 'Psychology',
    year: 2011,
    pages: 499,
    audioDuration: '20h 02m',
    accessLabel: 'Open',
    formats: ['eBook', 'Audiobook'],
    featuredTag: 'Essential',
    synopsis:
      'Nobel laureate Daniel Kahneman maps the two systems that drive human judgment: fast, intuitive impulse and slow, deliberate reasoning.',
    excerpt:
      'Nothing in life is as important as you think it is, while you are thinking about it. Attention quietly bends how we weigh evidence.',
  },
  {
    id: 'sapiens',
    title: 'Sapiens',
    author: 'Yuval Noah Harari',
    accentHex: '#C2593F',
    category: 'Classics',
    year: 2015,
    pages: 464,
    audioDuration: '15h 18m',
    accessLabel: 'Open',
    formats: ['eBook', 'Audiobook'],
    synopsis:
      'A sweeping narrative tracing how shared myths, language, money, and science transformed Homo sapiens from foragers into global architects.',
    excerpt:
      'Large numbers of strangers can cooperate successfully by believing in common stories—from legal codes to currencies and institutions.',
  },
  {
    id: 'lean-startup',
    title: 'The Lean Startup',
    author: 'Eric Ries',
    accentHex: '#1E3A8A',
    category: 'Classics',
    year: 2011,
    pages: 336,
    audioDuration: '8h 38m',
    accessLabel: 'Open',
    formats: ['eBook'],
    synopsis:
      'How modern teams apply validated learning, rapid experimentation, and iterative product discovery to build resilient companies under uncertainty.',
    excerpt:
      'The only way to win is to learn faster than anyone else. Build, measure, and learn in disciplined loops before scaling assumptions.',
  },
];


export const BLOG_ARTICLES: BlogArticle[] = [
  {
    id: 'quiet-art-of-rereading',
    index: '01',
    category: 'Editorial Essay',
    date: 'November 18, 2026',
    readTime: '6 min read',
    title: 'Why the Best Readers Finish Fewer Books—and Re-read the Great Ones Twice',
    deck: 'In an era of speed-reading summaries and paywalled queues, open access lets you slow down and return to great books without rushing.',
    author: 'Elena Vance',
    role: 'Managing Editor, OpenPages',
    featuredCover: 'psychology-of-money',
    body: [
      'Most reading lists are built like conveyor belts: finish one title, check a box, and hurry on to the next headline bestseller before the week closes. Yet when we ask founders, researchers, and essayists which books actually altered their trajectory, they rarely point to the fiftieth book they skimmed in a busy year.',
      'Instead, they return to three or four foundational works they read slowly—once to absorb the argument, and a second time two years later when their own lived context changed the meaning of every chapter. Reading The Psychology of Money at twenty-four feels like a primer on saving; revisiting it at thirty-five reads like a meditation on temperament and autonomy.',
      'At OpenPages, our volunteer editors keep every featured eBook and audiobook open to everyone so readers can move between deep evening study and reflective morning walks without a single paywall in the way.',
    ],
  },
  {
    id: 'first-ninety-days-playbook',
    index: '02',
    category: 'Curator Notes',
    date: 'November 09, 2026',
    readTime: '5 min read',
    title: 'Designing a Reading Syllabus for Your Next Career Chapter',
    deck: 'How pairing strategy, behavioral design, and deliberate focus helps new leaders listen first and build real momentum.',
    author: 'Marcus Lindholm',
    role: 'Senior Library Curator',
    featuredCover: 'first-90-days',
    body: [
      'Stepping into an unfamiliar role tests two opposite instincts at once: the urge to prove yourself immediately and the discipline to map the landscape before moving a single piece. Michael D. Watkins wrote the definitive field guide for balancing those tensions.',
      'When we assemble our quarterly OpenPages Writer & Curator spreads, we intentionally place tactical leadership titles beside books on habit formation and focus—all readable in the browser or via narrated audio.',
      'Start by choosing just three complementary titles for the season—one for craft, one for human behavior, and one broad historical work to keep your perspective wide.',
    ],
  },
  {
    id: 'typography-of-iconic-covers',
    index: '03',
    category: 'Print & Design',
    date: 'October 28, 2026',
    readTime: '4 min read',
    title: 'Why Bold Swiss Typography Still Owns the Modern Bookshelf',
    deck: 'From electric yellow jackets to understated emerald serifs, what makes a book cover unmistakable from twenty feet away.',
    author: 'Sora Takahashi',
    role: 'Art Director, OpenPages',
    featuredCover: 'hooked',
    body: [
      'Walk into any public reading room and notice which jackets stop you mid-stride. Almost never are they cluttered collages. They are disciplined essays in contrast: one unmistakable hue, generous negative space, and typography confident enough to carry the entire frame.',
      'That same graphic restraint guided the OpenPages reading room—warm matte stone paper that rests the eyes, sharp architectural rules instead of noisy chrome, and full color reserved for the books themselves.',
    ],
  },
  {
    id: 'deep-work-in-a-noisy-decade',
    index: '04',
    category: 'Reading Habits',
    date: 'October 14, 2026',
    readTime: '5 min read',
    title: 'Building a Forty-Minute Evening Reading Ritual That Actually Sticks',
    deck: 'Small environmental cues beat willpower every time when reclaiming quiet evenings from endless notification feeds.',
    author: 'Clara Osei',
    role: 'Open Audio Producer',
    featuredCover: 'deep-work',
    body: [
      'Every reader knows the friction of wanting to read after a long workday only to surrender thirty minutes to algorithmic feeds. The cure is almost always architectural rather than motivational: open a book in a quiet room before opening anything else.',
      'Pair a fixed evening lamp, a warm beverage, and a modest twenty-page floor. Within two weeks, the mind begins anticipating the quiet transition long before you open the first page.',
    ],
  },
];

export interface TrendingAuthor {
  id: string;
  name: string;
  initials: string;
  accentHex: string;
  specialty: string;
  bookIds: BookCoverId[];
  defaultFollowed: boolean;
}

export interface ReadingProgressItem {
  bookId: BookCoverId;
  currentPage: number;
  totalPages: number;
}

export const TRENDING_AUTHORS: TrendingAuthor[] = [
  {
    id: 'morgan-housel',
    name: 'Morgan Housel',
    initials: 'MH',
    accentHex: '#529B72',
    specialty: 'Behavioral Finance',
    bookIds: ['psychology-of-money'],
    defaultFollowed: false,
  },
  {
    id: 'michael-watkins',
    name: 'Michael D. Watkins',
    initials: 'MW',
    accentHex: '#00A9B5',
    specialty: 'Leadership & Strategy',
    bookIds: ['first-90-days'],
    defaultFollowed: false,
  },
  {
    id: 'nir-eyal',
    name: 'Nir Eyal',
    initials: 'NE',
    accentHex: '#141414',
    specialty: 'Habit Design',
    bookIds: ['hooked'],
    defaultFollowed: false,
  },
  {
    id: 'james-clear',
    name: 'James Clear',
    initials: 'JC',
    accentHex: '#C68E2F',
    specialty: 'Systems & Focus',
    bookIds: ['atomic-habits'],
    defaultFollowed: false,
  },
  {
    id: 'cal-newport',
    name: 'Cal Newport',
    initials: 'CN',
    accentHex: '#1D4ED8',
    specialty: 'Deep Work',
    bookIds: ['deep-work'],
    defaultFollowed: true,
  },
];

export const INITIAL_READING_PROGRESS: ReadingProgressItem[] = [
  { bookId: 'psychology-of-money', currentPage: 164, totalPages: 256 },
  { bookId: 'atomic-habits', currentPage: 144, totalPages: 320 },
  { bookId: 'deep-work', currentPage: 158, totalPages: 304 },
];

export type PageRoute = 'home' | 'about' | 'login' | 'dashboard';
