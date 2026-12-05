import { useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { LogOut, Menu, Search, X } from 'lucide-react';
import type { PageRoute } from '../data/books';
import { SearchingDots } from './SearchingDots';

export interface SignedInUser {
  name: string;
  email: string;
  provider: 'Google' | 'Microsoft' | 'Email';
}

interface HeaderProps {
  currentRoute: PageRoute;
  onNavigate: (route: PageRoute) => void;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  onSearchSubmit: () => void;
  user: SignedInUser | null;
  onSignOut: () => void;
  isSearching?: boolean;
}

export function Header({
  currentRoute,
  onNavigate,
  searchQuery,
  onSearchChange,
  onSearchSubmit,
  user,
  onSignOut,
  isSearching = false,
}: HeaderProps) {
  const [searchFocused, setSearchFocused] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSearchSubmit();
    setMobileMenuOpen(false);
  };

  return (
    <motion.header
      initial={{ opacity: 0, y: -12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
      className="relative z-30 w-full"
    >
      <div className="px-4 sm:px-10 lg:px-14">
        <div className="flex items-center justify-between gap-3 sm:gap-6 py-4 sm:py-7 lg:py-8">
          {/* Zone 1: Wordmark */}
          <motion.a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('home');
            }}
            whileHover="hover"
            className="inline-flex items-baseline font-display font-black text-[24px] sm:text-[29px] tracking-[-0.045em] text-[#141414] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#141414]"
          >
            <span>OpenPages</span>
            <motion.span
              variants={{
                hover: {
                  y: [-1, -5, 0],
                  transition: { duration: 0.36, ease: [0.16, 1, 0.3, 1] },
                },
              }}
              className="inline-block text-[#141414]"
            >
              .
            </motion.span>
          </motion.a>

          {/* Zone 2: Crisp Search Input & Bordered Action Button */}
          <div className="hidden lg:flex items-center gap-4 shrink-0">
            <motion.form
              onSubmit={handleFormSubmit}
              animate={{
                boxShadow: searchFocused
                  ? '0 8px 24px -8px rgba(20, 18, 16, 0.16), 0 0 0 1.5px #141414'
                  : '0 2px 8px -2px rgba(20, 18, 16, 0.06), 0 0 0 1px rgba(20, 18, 16, 0.04)',
              }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="relative flex items-center bg-white h-[44px] w-[225px] xl:w-[250px] px-4"
            >
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setSearchFocused(false)}
                placeholder="Search book here..."
                aria-label="Search books"
                className="w-full bg-transparent text-[13.5px] text-[#141414] placeholder:text-[#8E8983] focus:outline-none pr-3"
              />
              {isSearching && <SearchingDots size="sm" className="mr-1.5" />}
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  aria-label="Clear search"
                  className="text-[#6F6A64] hover:text-[#141414] transition-colors p-0.5 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" strokeWidth={2.2} />
                </button>
              ) : (
                <button
                  type="submit"
                  aria-label="Submit search"
                  className="cursor-pointer inline-flex items-center justify-center"
                >
                  <Search
                    className={`w-4 h-4 shrink-0 transition-transform duration-200 ${
                      searchFocused ? 'scale-110 text-[#141414]' : 'text-[#1A1918]'
                    }`}
                    strokeWidth={2.1}
                  />
                </button>
              )}
            </motion.form>

            {user ? (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onNavigate('dashboard')}
                  className="h-[44px] px-4 border-[1.5px] border-[#141414] bg-[#141414] text-[#F4F0EC] text-[13.5px] font-semibold whitespace-nowrap shrink-0 cursor-pointer hover:bg-[#23211F] transition-colors"
                >
                  {user.name}
                </button>
                <button
                  type="button"
                  onClick={onSignOut}
                  aria-label="Sign out"
                  title="Sign out"
                  className="h-[44px] w-[44px] border-[1.5px] border-[#141414] inline-flex items-center justify-center text-[#141414] hover:bg-[#141414] hover:text-[#F4F0EC] transition-colors cursor-pointer shrink-0"
                >
                  <LogOut className="w-4 h-4" strokeWidth={2} />
                </button>
              </div>
            ) : (
              <motion.button
                type="button"
                onClick={() => onNavigate('login')}
                whileHover="hover"
                whileTap={{ scale: 0.97 }}
                transition={{ type: 'spring', stiffness: 420, damping: 28 }}
                className={`group relative overflow-hidden h-[44px] px-6 border-[1.5px] border-[#141414] text-[13.5px] font-semibold whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#141414] ${
                  currentRoute === 'login'
                    ? 'bg-[#141414] text-[#F4F0EC]'
                    : 'text-[#141414]'
                }`}
              >
                {currentRoute !== 'login' && (
                  <motion.span
                    aria-hidden="true"
                    variants={{
                      hover: { y: '0%' },
                    }}
                    initial={{ y: '102%' }}
                    transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                    className="absolute inset-0 bg-[#141414]"
                  />
                )}
                <span
                  className={`relative z-10 transition-colors duration-200 ${
                    currentRoute === 'login'
                      ? 'text-[#F4F0EC]'
                      : 'group-hover:text-[#F4F0EC]'
                  }`}
                >
                  Get Started
                </span>
              </motion.button>
            )}
          </div>

          {/* Mobile / Tablet Compact Controls */}
          <div className="flex lg:hidden items-center gap-2 shrink-0">
            {user ? (
              <button
                type="button"
                onClick={() => onNavigate('dashboard')}
                className="h-10 px-3.5 border-[1.5px] border-[#141414] bg-[#141414] text-[#F4F0EC] text-[13px] font-semibold whitespace-nowrap cursor-pointer"
              >
                Library
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onNavigate('login');
                  setMobileMenuOpen(false);
                }}
                className={`h-10 px-4 border-[1.5px] border-[#141414] text-[13px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                  currentRoute === 'login'
                    ? 'bg-[#141414] text-[#F4F0EC]'
                    : 'text-[#141414] hover:bg-[#141414] hover:text-[#F4F0EC]'
                }`}
              >
                Get Started
              </button>
            )}

            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? 'Close search menu' : 'Open search menu'}
              aria-expanded={mobileMenuOpen}
              className="w-10 h-10 border-[1.5px] border-[#141414] inline-flex items-center justify-center text-[#141414] cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Search className="w-4 h-4" />}
            </motion.button>
          </div>
        </div>

        {/* Hairline Divider */}
        <motion.div
          initial={{ scaleX: 0 }}
          animate={{ scaleX: 1 }}
          transition={{ duration: 0.75, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
          className="h-[1px] w-full origin-left bg-[#B9B2AA]/90"
        />
      </div>

      {/* Collapsible Mobile / Tablet Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            className="lg:hidden overflow-hidden border-b border-[#B9B2AA] bg-[#DFD9D3]/95 backdrop-blur-sm"
          >
            <div className="w-full px-4 sm:px-10 py-4">
              <form
                onSubmit={handleFormSubmit}
                className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 sm:gap-3"
              >
                <div className="flex items-center bg-white h-11 px-3.5 flex-1 border border-[#141414]/15 focus-within:border-[#141414]">
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => onSearchChange(e.target.value)}
                    placeholder="Search book here..."
                    aria-label="Search books"
                    className="w-full bg-transparent text-[16px] sm:text-[14px] text-[#141414] placeholder:text-[#8E8983] focus:outline-none pr-2"
                  />
                  {isSearching && <SearchingDots size="sm" className="mr-1.5" />}
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => onSearchChange('')}
                      aria-label="Clear search"
                      className="p-1 text-[#6F6A64] hover:text-[#141414] cursor-pointer mr-1"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="submit"
                    aria-label="Submit search"
                    className="p-1 cursor-pointer inline-flex items-center justify-center"
                  >
                    <Search className="w-4 h-4 text-[#141414] shrink-0" />
                  </button>
                </div>
                {user ? (
                  <button
                    type="button"
                    onClick={() => {
                      onSignOut();
                      setMobileMenuOpen(false);
                    }}
                    className="h-11 px-6 border-[1.5px] border-[#141414] bg-[#141414] text-[#F4F0EC] text-[14px] font-semibold cursor-pointer whitespace-nowrap"
                  >
                    Sign Out ({user.name})
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      onNavigate('login');
                      setMobileMenuOpen(false);
                    }}
                    className="h-11 px-6 border-[1.5px] border-[#141414] text-[14px] font-semibold text-[#141414] hover:bg-[#141414] hover:text-[#F4F0EC] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Get Started
                  </button>
                )}
              </form>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.header>
  );
}
