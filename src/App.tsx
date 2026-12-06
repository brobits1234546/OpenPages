import { useCallback, useEffect, useRef, useState } from 'react';
import { MotionConfig, motion } from 'motion/react';
import { Header, type SignedInUser } from './components/Header';
import { HeroSection } from './components/HeroSection';
import { TrendingSection } from './components/TrendingSection';
import { HomeCuratedCatalog } from './components/HomeCuratedCatalog';
import { Footer } from './components/Footer';
import { LoginPage } from './pages/LoginPage';
import { AboutPage } from './pages/AboutPage';
import { DashboardPage } from './pages/DashboardPage';
import { BookDetailPage } from './pages/BookDetailPage';
import { BookReaderPage } from './pages/BookReaderPage';
import {
  CATALOG_BOOKS,
  EDITORIAL_SPREADS,
  type BookCoverId,
  type CatalogBook,
  type EditorialSpread,
  type PageRoute,
} from './data/books';
import { fetchHeroRecommendedSpreads } from './services/booksApi';
import { useAudiobookPlayer } from './hooks/useAudiobookPlayer';
import {
  hydrateReadingStatesFromServer,
  registerReadingSyncHandlers,
} from './services/archiveReaderApi';
import { hydrateReaderSearchesFromServer } from './services/searchFeedService';
import {
  DEFAULT_FREE_ENTITLEMENTS,
  fetchUserEntitlements,
  fetchUserLibraryData,
  hasMemoryAuthToken,
  logoutServerSession,
  restoreAuthSession,
  setMemoryAuthToken,
  syncClearReadingProgressInDb,
  syncReadingProgressToDb,
  syncRemoveBookFromDb,
  syncRemoveReadingProgressFromDb,
  syncSaveBookToDb,
  type ProBillingCycle,
  type UserEntitlements,
  type UserPreferencesPayload,
} from './services/userApi';
import {
  ProUpgradeModal,
  type ProUpgradeReason,
} from './components/ProUpgradeModal';

export default function App() {
  const [signedInUser, setSignedInUser] = useState<SignedInUser | null>(null);
  const [sessionChecked, setSessionChecked] = useState(false);
  const [authErrorNotice, setAuthErrorNotice] = useState<string | null>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const err = params.get('auth_error');
      if (err) {
        params.delete('auth_error');
        const qs = params.toString();
        const nextUrl = `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', nextUrl);
        return err;
      }
    } catch {
      // Ignore query parse error
    }
    return null;
  });
  const [pendingDashboardSection, setPendingDashboardSection] = useState<
    'history' | 'discover' | null
  >(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const section = params.get('section')?.trim().toLowerCase();
      if (section === 'history') {
        params.delete('section');
        const qs = params.toString();
        const nextUrl = `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', nextUrl);
        return 'history';
      }
    } catch {
      // Ignore query parse error
    }
    return null;
  });
  const [pendingChapaRef, setPendingChapaRef] = useState<string | null>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const ref = params.get('chapa_ref')?.trim();
      if (ref) {
        params.delete('chapa_ref');
        const qs = params.toString();
        const nextUrl = `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', nextUrl);
        return ref;
      }
    } catch {
      // Ignore query parse error
    }
    return null;
  });
  const [entitlements, setEntitlements] = useState<UserEntitlements>(
    DEFAULT_FREE_ENTITLEMENTS
  );
  const [proModalOpen, setProModalOpen] = useState(false);
  const [proModalReason, setProModalReason] = useState<ProUpgradeReason>('general');
  const [proModalBillingCycle, setProModalBillingCycle] =
    useState<ProBillingCycle>('monthly');
  const [pendingUpgradeAfterLogin, setPendingUpgradeAfterLogin] = useState(false);
  const [pendingUpgradeCycleAfterLogin, setPendingUpgradeCycleAfterLogin] =
    useState<ProBillingCycle>('monthly');
  const [currentRoute, setCurrentRoute] = useState<PageRoute>(() =>
    authErrorNotice || pendingDashboardSection === 'history' ? 'login' : 'home'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [landingSearching, setLandingSearching] = useState(false);
  const [savedIds, setSavedIds] = useState<BookCoverId[]>([
    'first-90-days',
    'atomic-habits',
  ]);
  const [selectedBookId, setSelectedBookId] = useState<BookCoverId | null>(null);
  const [readingBookId, setReadingBookId] = useState<BookCoverId | null>(null);
  const [readingInitialMode, setReadingInitialMode] = useState<
    'text' | 'epub' | undefined
  >(undefined);
  const [readingBookLang, setReadingBookLang] = useState<string | undefined>(
    undefined
  );
  const [pendingReadBookId, setPendingReadBookId] = useState<BookCoverId | null>(null);
  const [pendingListenBookId, setPendingListenBookId] = useState<BookCoverId | null>(null);
  const [pendingDownloadBookId, setPendingDownloadBookId] = useState<BookCoverId | null>(null);
  const [syncedPrefs, setSyncedPrefs] = useState<UserPreferencesPayload | null>(null);
  const [syncVersion, setSyncVersion] = useState(0);
  const audioPlayer = useAudiobookPlayer();
  const [heroSpreads, setHeroSpreads] =
    useState<EditorialSpread[]>(EDITORIAL_SPREADS);
  const [bookMap, setBookMap] = useState<Record<string, CatalogBook>>(() =>
    Object.fromEntries(CATALOG_BOOKS.map((book) => [book.id, book]))
  );

  const registerBooks = useCallback((books: CatalogBook[]) => {
    setBookMap((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const book of books) {
        const existing = next[book.id];
        if (!existing) {
          next[book.id] = book;
          changed = true;
        } else if (
          (book.iaIds?.length && !existing.iaIds?.length) ||
          (book.coverUrl && !existing.coverUrl)
        ) {
          next[book.id] = {
            ...existing,
            ...book,
            iaIds: book.iaIds?.length ? book.iaIds : existing.iaIds,
            coverUrl: book.coverUrl || existing.coverUrl,
          };
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, []);

  const hydrateFromDatabase = useCallback(async (userIdOverride?: string) => {
    try {
      const bundle = await fetchUserLibraryData();
      if (!hasMemoryAuthToken()) return;
      if (bundle.savedBooks.length > 0) {
        registerBooks(bundle.savedBooks);
      }
      setSavedIds(bundle.savedBookIds);
      if (bundle.readingProgress) {
        hydrateReadingStatesFromServer(bundle.readingProgress);
        setSyncVersion((v) => v + 1);
      }
      if (bundle.preferences) {
        setSyncedPrefs(bundle.preferences);
      }
      if (bundle.entitlements) {
        setEntitlements(bundle.entitlements);
      }
      const targetUserKey = userIdOverride || signedInUser?.email;
      if (targetUserKey && bundle.searchHistory) {
        hydrateReaderSearchesFromServer(targetUserKey.toLowerCase(), bundle.searchHistory);
      }
    } catch {
      // Keep local view intact if sync fails transiently
    }
  }, [registerBooks, signedInUser?.email]);

  // Restore server-verified session on startup (if Keep me signed in cookie is valid)
  useEffect(() => {
    let active = true;
    restoreAuthSession()
      .then((res) => {
        if (!active) return;
        if (res?.user) {
          setSignedInUser(res.user);
          if (res.entitlements) {
            setEntitlements(res.entitlements);
          }
          setCurrentRoute('dashboard');
          void hydrateFromDatabase(res.user.email);
        }
      })
      .finally(() => {
        if (active) setSessionChecked(true);
      });
    return () => {
      active = false;
    };
  }, [hydrateFromDatabase]);

  // Auto-open Chapa verification or pending Pro upgrade modal once authenticated
  useEffect(() => {
    if (!signedInUser) return;
    if (pendingChapaRef) {
      setProModalReason('general');
      setProModalOpen(true);
      return;
    }
    if (pendingUpgradeAfterLogin) {
      setPendingUpgradeAfterLogin(false);
      setProModalBillingCycle(pendingUpgradeCycleAfterLogin);
      setProModalReason('general');
      setProModalOpen(true);
    }
  }, [
    signedInUser,
    pendingChapaRef,
    pendingUpgradeAfterLogin,
    pendingUpgradeCycleAfterLogin,
  ]);

  // Register live Turso database progress sync whenever signed in
  useEffect(() => {
    if (!signedInUser) {
      registerReadingSyncHandlers({});
      return;
    }
    registerReadingSyncHandlers({
      onSave: (bookId, state) => {
        void syncReadingProgressToDb(bookId, state);
      },
      onRemove: (bookId) => {
        void syncRemoveReadingProgressFromDb(bookId);
      },
      onClear: () => {
        void syncClearReadingProgressInDb();
      },
    });
    return () => registerReadingSyncHandlers({});
  }, [signedInUser]);

  useEffect(() => {
    const controller = new AbortController();
    fetchHeroRecommendedSpreads(controller.signal).then(
      ({ spreads, catalogBooks }) => {
        if (controller.signal.aborted) return;
        setHeroSpreads(spreads);
        registerBooks(catalogBooks);
      }
    );
    return () => controller.abort();
  }, [registerBooks]);

  const selectedBook = selectedBookId ? bookMap[selectedBookId] ?? null : null;
  const readingBook =
    signedInUser && readingBookId ? bookMap[readingBookId] ?? null : null;

  const savedLandingScrollYRef = useRef(0);
  const savedDashboardScrollYRef = useRef(0);
  const prevSelectedBookIdRef = useRef<BookCoverId | null>(null);
  const prevReadingBookIdRef = useRef<BookCoverId | null>(null);
  const prevSignedInRef = useRef<boolean>(Boolean(signedInUser));
  const prevRouteRef = useRef<PageRoute>(currentRoute);

  const handleSelectBook = useCallback(
    (id: BookCoverId) => {
      if (!selectedBookId) {
        if (signedInUser) {
          savedDashboardScrollYRef.current = window.scrollY;
        } else {
          savedLandingScrollYRef.current = window.scrollY;
        }
      }
      setSelectedBookId(id);
    },
    [selectedBookId, signedInUser]
  );

  useEffect(() => {
    const prevSelected = prevSelectedBookIdRef.current;
    const prevReading = prevReadingBookIdRef.current;
    const prevSignedIn = prevSignedInRef.current;
    const prevRoute = prevRouteRef.current;

    prevSelectedBookIdRef.current = selectedBookId;
    prevReadingBookIdRef.current = readingBookId;
    prevSignedInRef.current = Boolean(signedInUser);
    prevRouteRef.current = currentRoute;

    // Returning from BookReaderPage -> restore Dashboard scroll without resetting search/view
    if (prevReading && !readingBookId && signedInUser) {
      window.requestAnimationFrame(() => {
        window.scrollTo({ top: savedDashboardScrollYRef.current, behavior: 'auto' });
      });
      return;
    }

    // Returning from BookDetailPage -> restore exact scroll position in Search/Discover/Catalog
    if (prevSelected && !selectedBookId) {
      if (signedInUser) {
        window.requestAnimationFrame(() => {
          window.scrollTo({ top: savedDashboardScrollYRef.current, behavior: 'auto' });
        });
        return;
      }
      if (currentRoute === 'home') {
        const restoreY = savedLandingScrollYRef.current;
        window.requestAnimationFrame(() => {
          if (restoreY > 0) {
            window.scrollTo({ top: restoreY, behavior: 'auto' });
          } else if (searchQuery.trim().length > 0) {
            document
              .getElementById('curated-catalog')
              ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        });
        return;
      }
    }

    if (
      prevRoute !== currentRoute ||
      prevSignedIn !== Boolean(signedInUser) ||
      selectedBookId ||
      readingBookId
    ) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [currentRoute, signedInUser, selectedBookId, readingBookId, searchQuery]);

  const handleRequestReadBook = (
    id: BookCoverId,
    mode?: 'text' | 'epub',
    translateLang?: string
  ) => {
    if (!signedInUser) {
      setPendingReadBookId(id);
      setPendingListenBookId(null);
      setPendingDownloadBookId(null);
      setSelectedBookId(null);
      setCurrentRoute('login');
      return;
    }
    if (signedInUser && !readingBookId) {
      savedDashboardScrollYRef.current = window.scrollY;
    }
    setReadingInitialMode(mode);
    setReadingBookLang(translateLang);
    setReadingBookId(id);
  };

  const openProUpgradeModal = useCallback((reason: ProUpgradeReason = 'general') => {
    setProModalReason(reason);
    setProModalOpen(true);
    if (hasMemoryAuthToken()) {
      void fetchUserEntitlements()
        .then((res) => {
          if (res?.entitlements) {
            setEntitlements(res.entitlements);
          }
        })
        .catch(() => {
          // Ignore transient refresh failures
        });
    }
  }, []);

  const handleRequestListenBook = (id: BookCoverId) => {
    if (!signedInUser) {
      setPendingListenBookId(id);
      setPendingReadBookId(null);
      setPendingDownloadBookId(null);
      setSelectedBookId(null);
      setCurrentRoute('login');
      return;
    }
    if (!entitlements.canUseAudiobooks) {
      openProUpgradeModal('audiobook');
      return;
    }
    const targetBook = bookMap[id];
    if (targetBook) {
      if (audioPlayer.currentTrack?.bookId === targetBook.id) {
        audioPlayer.togglePlayPause();
      } else {
        void audioPlayer.playBook(targetBook);
      }
    }
  };

  const handleRequestDownloadBook = (id: BookCoverId) => {
    if (!signedInUser) {
      setPendingDownloadBookId(id);
      setPendingReadBookId(null);
      setPendingListenBookId(null);
      setSelectedBookId(null);
      setCurrentRoute('login');
      return;
    }
    setSelectedBookId(id);
  };

  const handleAddBookToQueue = (book: CatalogBook) => {
    if (signedInUser && !entitlements.canUseAudiobooks) {
      openProUpgradeModal('audiobook');
      return;
    }
    registerBooks([book]);
    void audioPlayer.enqueueBook(book);
  };

  const handleSignIn = (
    user: SignedInUser,
    token: string,
    initialEntitlements?: UserEntitlements | null
  ) => {
    setMemoryAuthToken(token);
    const nextBookToRead = pendingReadBookId;
    const nextBookToListen = pendingListenBookId;
    const nextBookToDownload = pendingDownloadBookId;
    setSignedInUser(user);
    if (initialEntitlements) {
      setEntitlements(initialEntitlements);
    }
    setPendingReadBookId(null);
    setPendingListenBookId(null);
    setPendingDownloadBookId(null);
    setSelectedBookId(nextBookToListen ?? nextBookToDownload ?? null);
    setReadingBookId(nextBookToRead ?? null);
    setCurrentRoute('dashboard');
    void hydrateFromDatabase(user.email);
  };

  const handleSignOut = async () => {
    audioPlayer.stopPlayer();
    registerReadingSyncHandlers({});
    await logoutServerSession();
    try {
      window.localStorage.removeItem('openpages_dashboard_theme_v1');
      window.localStorage.removeItem('openpages_dashboard_theme_v2');
      delete document.documentElement.dataset.dashTheme;
    } catch {
      // Ignore storage error
    }
    setSignedInUser(null);
    setEntitlements(DEFAULT_FREE_ENTITLEMENTS);
    setProModalOpen(false);
    setPendingChapaRef(null);
    setPendingUpgradeAfterLogin(false);
    setPendingUpgradeCycleAfterLogin('monthly');
    setProModalBillingCycle('monthly');
    setSyncedPrefs(null);
    setSavedIds(['first-90-days', 'atomic-habits']);
    setSelectedBookId(null);
    setReadingBookId(null);
    setPendingReadBookId(null);
    setPendingListenBookId(null);
    setPendingDownloadBookId(null);
    setCurrentRoute('home');
  };

  const handleNavigate = (route: PageRoute) => {
    setSelectedBookId(null);
    setReadingBookId(null);
    if (route === 'home') {
      setPendingReadBookId(null);
      setPendingListenBookId(null);
      setPendingDownloadBookId(null);
      setPendingUpgradeAfterLogin(false);
    }
    if (signedInUser) {
      setCurrentRoute('dashboard');
      return;
    }
    setCurrentRoute(route);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const scrollToCatalog = () => {
    setSelectedBookId(null);
    const scrollNow = () => {
      const target = document.getElementById('curated-catalog');
      target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    if (currentRoute !== 'home') {
      setCurrentRoute('home');
      window.setTimeout(scrollNow, 280);
    } else {
      scrollNow();
    }
  };

  const handleSearchChange = (value: string) => {
    setSearchQuery(value);
  };

  const handleSearchSubmit = () => {
    if (signedInUser) return;
    scrollToCatalog();
  };

  const handleToggleSave = (id: BookCoverId) => {
    const isCurrentlySaved = savedIds.includes(id);
    setSavedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
    if (signedInUser) {
      if (isCurrentlySaved) {
        void syncRemoveBookFromDb(id);
      } else {
        const target = bookMap[id];
        if (target) {
          void syncSaveBookToDb(target);
        }
      }
    }
  };

  if (!sessionChecked && !signedInUser) {
    return (
      <div className="min-h-screen bg-[#DFD9D3] flex items-center justify-center">
        <div className="font-display font-black text-[24px] tracking-[-0.045em] text-[#141414]">
          OpenPages.
        </div>
      </div>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative min-h-dvh bg-[#DFD9D3] text-[#141414] overflow-x-clip flex flex-col">
        {/* Subtle Editorial Matte Paper Grain Atmosphere (Desktop only for 60fps mobile scroll) */}
        <div
          aria-hidden="true"
          className="hidden md:block pointer-events-none fixed inset-0 z-0 paper-grain opacity-55 mix-blend-multiply"
        />

        {/* Delicate Soft Ambient Studio Lighting Vignette */}
        <div
          aria-hidden="true"
          className="hidden md:block pointer-events-none fixed inset-0 z-0"
          style={{
            background:
              'radial-gradient(ellipse 85% 65% at 62% 24%, rgba(255, 253, 249, 0.34) 0%, rgba(223, 217, 211, 0) 70%)',
          }}
        />

        <div className="relative z-10 flex-1 flex flex-col">
          {readingBook && (
            <motion.div
              key={`reader-${readingBook.id}`}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              className="flex-1 flex flex-col min-h-0"
            >
              <BookReaderPage
                book={readingBook}
                isSaved={savedIds.includes(readingBook.id)}
                initialViewMode={readingInitialMode}
                initialLanguage={readingBookLang}
                canTranslate={entitlements.canUseMultiLanguage}
                onRequireProUpgrade={() => openProUpgradeModal('languages')}
                onBack={() => {
                  setReadingBookId(null);
                  setReadingInitialMode(undefined);
                  setReadingBookLang(undefined);
                }}
                onFindOtherBooks={() => {
                  setReadingBookId(null);
                  setReadingInitialMode(undefined);
                  setReadingBookLang(undefined);
                  setSelectedBookId(null);
                  if (signedInUser) {
                    setPendingDashboardSection('discover');
                  } else {
                    setCurrentRoute('home');
                    window.setTimeout(() => scrollToCatalog(), 120);
                  }
                }}
                onToggleSave={handleToggleSave}
              />
            </motion.div>
          )}

          {signedInUser ? (
            <div
              className={readingBook ? 'hidden' : 'flex-1 flex flex-col'}
              aria-hidden={Boolean(readingBook) || undefined}
            >
              <DashboardPage
                user={signedInUser}
                entitlements={entitlements}
                onEntitlementsChange={setEntitlements}
                onOpenProUpgrade={openProUpgradeModal}
                bookMap={bookMap}
                savedIds={savedIds}
                selectedBookId={selectedBookId}
                audioPlayer={audioPlayer}
                initialPreferences={syncedPrefs}
                initialSection={pendingDashboardSection ?? undefined}
                onConsumeInitialSection={() => setPendingDashboardSection(null)}
                syncVersion={syncVersion}
                isReaderOpen={Boolean(readingBook)}
                onSelectBook={handleSelectBook}
                onCloseBook={() => setSelectedBookId(null)}
                onToggleSave={handleToggleSave}
                onReadBook={(id, mode, lang) =>
                  handleRequestReadBook(id, mode, lang)
                }
                onListenNow={handleRequestListenBook}
                onAddToQueue={handleAddBookToQueue}
                onRegisterBooks={registerBooks}
                onUpdateUserName={(nextName) =>
                  setSignedInUser((prev) =>
                    prev ? { ...prev, name: nextName } : prev
                  )
                }
                onSignOut={handleSignOut}
              />
            </div>
          ) : (
            <>
              <Header
                currentRoute={currentRoute}
                onNavigate={handleNavigate}
                searchQuery={searchQuery}
                onSearchChange={handleSearchChange}
                onSearchSubmit={handleSearchSubmit}
                user={null}
                onSignOut={handleSignOut}
                isSearching={landingSearching}
              />

              <main className="flex-1">
                {currentRoute === 'home' ? (
                  <>
                    <div className={selectedBook ? 'hidden' : ''}>
                      <HeroSection
                        spreads={heroSpreads}
                        onExplore={scrollToCatalog}
                        onSelectBook={handleSelectBook}
                      />
                      <TrendingSection
                        onStartFree={() => {
                          setPendingUpgradeAfterLogin(false);
                          handleNavigate('login');
                        }}
                        onUpgradePro={(cycle) => {
                          setPendingUpgradeCycleAfterLogin(
                            cycle === 'yearly' ? 'yearly' : 'monthly'
                          );
                          setPendingUpgradeAfterLogin(true);
                          handleNavigate('login');
                        }}
                      />
                      <HomeCuratedCatalog
                        searchQuery={searchQuery}
                        onClearSearch={() => setSearchQuery('')}
                        onSelectBook={handleSelectBook}
                        onRegisterBooks={registerBooks}
                        onNavigate={handleNavigate}
                        onSearchingChange={setLandingSearching}
                      />
                    </div>

                    {selectedBook && (
                      <motion.div
                        key={`public-book-detail-${selectedBook.id}`}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                        className="max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-14 py-5 sm:py-12 transform-gpu"
                      >
                        <BookDetailPage
                          book={selectedBook}
                          isSaved={savedIds.includes(selectedBook.id)}
                          isAuthenticated={false}
                          onBack={() => setSelectedBookId(null)}
                          onReadNow={handleRequestReadBook}
                          onListenNow={handleRequestListenBook}
                          onDownloadBook={handleRequestDownloadBook}
                          onToggleSave={handleToggleSave}
                          onSelectBook={handleSelectBook}
                          onRegisterBooks={registerBooks}
                          onRequireAuth={() => {
                            setSelectedBookId(null);
                            setCurrentRoute('login');
                          }}
                        />
                      </motion.div>
                    )}
                  </>
                ) : currentRoute === 'about' ? (
                  <AboutPage
                    onNavigate={handleNavigate}
                    onExploreCatalog={scrollToCatalog}
                  />
                ) : (
                    <motion.div
                      key="page-login"
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                      className="transform-gpu"
                    >
                      <LoginPage
                        onSignIn={(user, token) => {
                          setAuthErrorNotice(null);
                          handleSignIn(user, token);
                        }}
                        onNavigate={(route) => {
                          setAuthErrorNotice(null);
                          handleNavigate(route);
                        }}
                        authNotice={
                          pendingUpgradeAfterLogin
                            ? 'Sign in or create an account to upgrade to OpenPages Pro.'
                            : pendingReadBookId
                            ? 'Sign in or create an account to read this book.'
                            : pendingListenBookId
                            ? 'Sign in or create an account to listen to this audiobook.'
                            : pendingDownloadBookId
                            ? 'Sign in or create an account to download this book.'
                            : pendingDashboardSection === 'history'
                            ? 'Sign in to open your Reading History and continue your unfinished books.'
                            : undefined
                        }
                        initialError={authErrorNotice}
                      />
                    </motion.div>
                  )}
              </main>

              {currentRoute !== 'login' && (
                <Footer currentRoute={currentRoute} onNavigate={handleNavigate} />
              )}
            </>
          )}
        </div>

        {signedInUser && (
          <ProUpgradeModal
            open={proModalOpen}
            reason={proModalReason}
            initialBillingCycle={proModalBillingCycle}
            entitlements={entitlements}
            initialVerifyRef={pendingChapaRef}
            onClose={() => {
              setProModalOpen(false);
              setPendingChapaRef(null);
            }}
            onUpgraded={(nextEntitlements) => {
              setEntitlements(nextEntitlements);
              setPendingChapaRef(null);
              setSyncVersion((v) => v + 1);
            }}
          />
        )}
      </div>
    </MotionConfig>
  );
}
