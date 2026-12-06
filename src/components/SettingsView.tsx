import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  ArrowUpRight,
  Camera,
  Check,
  Globe,
  Headphones,
  Loader2,
  Lock,
  LogOut,
  Mail,
  Moon,
  Search,
  Send,
  Sun,
  Trash2,
  Type,
  User,
  X,
} from 'lucide-react';
import { SupportContactPanel } from './SupportContactPanel';
import type { SignedInUser } from './Header';
import {
  updateMyProfile,
  type ReaderProfileView,
  type UserEntitlements,
} from '../services/userApi';
import {
  DASHBOARD_THEMES,
  isDarkDashboardTheme,
  type DashboardTheme,
} from '../constants/themes';
import { useDownloadLimitLift } from '../hooks/useDownloadLimitLift';

type ReaderFontPref = 'literata' | 'merriweather' | 'lora' | 'georgia';
type FontScalePref = 'Standard' | 'Editorial' | 'Large';
type AudioSpeedPref = '1.0x' | '1.25x' | '1.5x';
type SettingsSectionTab = 'all' | 'profile' | 'appearance' | 'reading' | 'reminders' | 'account';

interface SettingsViewProps {
  user: SignedInUser;
  myProfile: ReaderProfileView | null;
  entitlements?: UserEntitlements;
  onUpgradePro?: () => void;
  onProfileUpdated: (profile: ReaderProfileView) => void;
  onOpenProfile: () => void;
  dashTheme: DashboardTheme;
  onChangeDashTheme: (next: DashboardTheme) => void;
  readerFont: ReaderFontPref;
  onChangeReaderFont: (next: ReaderFontPref) => void;
  fontScale: FontScalePref;
  onChangeFontScale: (next: FontScalePref) => void;
  audioSpeed: AudioSpeedPref;
  onChangeAudioSpeed: (next: AudioSpeedPref) => void;
  dailyPageGoal: number;
  onChangeDailyPageGoal: (next: number) => void;
  readingRemindersEnabled: boolean;
  onChangeReadingRemindersEnabled: (next: boolean) => void;
  sendingReminderNow: boolean;
  reminderFeedback: { type: 'ok' | 'err'; text: string } | null;
  onSendReminderNow: () => void;
  prefsSavedToast: boolean;
  onSignOut: () => void;
}

const FONT_OPTIONS: Array<{
  id: ReaderFontPref;
  label: string;
  note: string;
  cssFamily: string;
}> = [
  { id: 'literata', label: 'Literata', note: 'Book serif', cssFamily: "'Literata', Georgia, serif" },
  { id: 'merriweather', label: 'Merriweather', note: 'Screen serif', cssFamily: "'Merriweather', Georgia, serif" },
  { id: 'lora', label: 'Lora', note: 'Editorial', cssFamily: "'Lora', Georgia, serif" },
  { id: 'georgia', label: 'Georgia', note: 'Classic', cssFamily: 'Georgia, serif' },
];

const GOAL_PRESETS = [15, 30, 50, 75] as const;

const SECTION_TABS: Array<{ id: SettingsSectionTab; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'profile', label: 'Profile' },
  { id: 'appearance', label: 'Appearance' },
  { id: 'reading', label: 'Reading & Audio' },
  { id: 'reminders', label: 'Reminders' },
  { id: 'account', label: 'Account' },
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'OP';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

async function compressAvatarFile(file: File): Promise<string> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Please choose a JPEG, PNG, or WebP image.');
  }
  if (file.size > 8 * 1024 * 1024) {
    throw new Error('Image is too large. Please select a photo under 8 MB.');
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const size = 256;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Image processing is not supported in this browser.'));
          return;
        }
        const minDim = Math.min(img.width, img.height);
        const sx = (img.width - minDim) / 2;
        const sy = (img.height - minDim) / 2;
        ctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, size, size);
        const dataUri = canvas.toDataURL('image/jpeg', 0.84);
        if (dataUri.length > 200_000) {
          resolve(canvas.toDataURL('image/jpeg', 0.68));
        } else {
          resolve(dataUri);
        }
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export function SettingsView({
  user,
  myProfile,
  entitlements,
  onUpgradePro,
  onProfileUpdated,
  onOpenProfile,
  dashTheme,
  onChangeDashTheme,
  readerFont,
  onChangeReaderFont,
  fontScale,
  onChangeFontScale,
  audioSpeed,
  onChangeAudioSpeed,
  dailyPageGoal,
  onChangeDailyPageGoal,
  readingRemindersEnabled,
  onChangeReadingRemindersEnabled,
  sendingReminderNow,
  reminderFeedback,
  onSendReminderNow,
  prefsSavedToast,
  onSignOut,
}: SettingsViewProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [activeTab, setActiveTab] = useState<SettingsSectionTab>('all');

  // Profile form state
  const [nameInput, setNameInput] = useState(myProfile?.name || user.name);
  const [usernameInput, setUsernameInput] = useState(myProfile?.username || '');
  const [bioInput, setBioInput] = useState(myProfile?.bio || '');
  const [avatarInput, setAvatarInput] = useState(myProfile?.avatarUrl || '');
  const [isPublicInput, setIsPublicInput] = useState(myProfile?.isPublic ?? true);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileFeedback, setProfileFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const { isAtFreeLimit, liftInfo } = useDownloadLimitLift(
    entitlements,
    !entitlements?.isPro
  );

  useEffect(() => {
    if (!myProfile) return;
    setNameInput(myProfile.name);
    setUsernameInput(myProfile.username);
    setBioInput(myProfile.bio);
    setAvatarInput(myProfile.avatarUrl);
    setIsPublicInput(myProfile.isPublic);
  }, [myProfile]);

  const savedName = myProfile?.name || user.name;
  const savedUsername = myProfile?.username || '';
  const savedBio = myProfile?.bio || '';
  const hasUnsavedIdentityChanges =
    nameInput.trim() !== savedName.trim() ||
    usernameInput.trim().toLowerCase() !== savedUsername.trim().toLowerCase() ||
    bioInput.trim() !== savedBio.trim();

  const q = searchTerm.trim().toLowerCase();
  const isSearching = q.length > 0;
  const matches = (...keywords: string[]) => {
    if (!q) return true;
    return keywords.some((kw) => kw.toLowerCase().includes(q));
  };

  const tabAllows = (section: Exclude<SettingsSectionTab, 'all'>) =>
    isSearching || activeTab === 'all' || activeTab === section;

  const showProfilePhoto = tabAllows('profile') && matches('profile', 'photo', 'avatar', 'image', 'picture', 'upload');
  const showProfileIdentity = tabAllows('profile') && matches('profile', 'name', 'username', 'handle', 'bio', 'about');
  const showProfilePrivacy = tabAllows('profile') && matches('profile', 'public', 'private', 'privacy', 'global', 'leaderboard', 'visibility', 'search');
  const showProfileSection = showProfilePhoto || showProfileIdentity || showProfilePrivacy;

  const showAppearance =
    tabAllows('appearance') &&
    matches(
      'appearance',
      'theme',
      'themes',
      'dark',
      'light',
      'warm',
      'paper',
      'cream',
      'parchment',
      'sepia',
      'sage',
      'green',
      'obsidian',
      'midnight',
      'blue',
      'navy',
      'forest',
      'olive',
      'mode',
      'color',
      'display'
    );

  const showFont = tabAllows('reading') && matches('reading', 'font', 'typeface', 'serif', 'literata', 'merriweather', 'lora', 'georgia');
  const showScale = tabAllows('reading') && matches('reading', 'size', 'scale', 'typography', 'text', 'standard', 'editorial', 'large');
  const showSpeed = tabAllows('reading') && matches('audio', 'audiobook', 'speed', 'playback', 'voice', 'narrator', '1.0x', '1.25x', '1.5x');
  const showGoal = tabAllows('reading') && matches('daily', 'goal', 'pages', 'reading', 'target', 'streak');
  const showReadingSection = showFont || showScale || showSpeed || showGoal;

  const showReminders = tabAllows('reminders') && matches('email', 'reminder', 'unfinished', 'notification', 'alert', '2 days', 'two days', 'send');
  const showSupportAccount = tabAllows('account') && matches('support', 'help', 'contact', 'account', 'email', 'sign out', 'logout', 'session', 'plan', 'pro', 'subscription', 'chapa', 'billing', 'upgrade');
  const showPlanInProfileTab = !isSearching && activeTab === 'profile';

  const planSummaryCard = (
    <div className="rounded-xl border border-[#141414]/15 dark:border-white/12 bg-[#ECE7E2]/65 dark:bg-[#161513] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="min-w-0">
        <div className="flex items-center gap-2.5">
          <p className="text-[15px] font-display font-bold text-[#141414] dark:text-[#F5F3EE]">
            {entitlements?.isPro
              ? `OpenPages Pro${
                  entitlements.billingCycle === 'yearly' ? ' · Yearly' : ''
                }`
              : 'Free Plan'}
          </p>
          {entitlements?.isPro && (
            <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#008C96] dark:text-[#29C8D3]">
              Active
            </span>
          )}
        </div>
        <p className="text-[12.5px] text-[#66605A] dark:text-[#9E978D] mt-1 tabular-nums">
          {entitlements?.isPro
            ? `Audiobooks, unlimited downloads & multi-language books active${
                entitlements.proExpiresAt
                  ? ` until ${new Date(entitlements.proExpiresAt).toLocaleDateString(
                      undefined,
                      { month: 'short', day: 'numeric', year: 'numeric' }
                    )}`
                  : ''
              }.`
            : `${entitlements?.weeklyDownloadsUsed ?? 0} of ${
                entitlements?.weeklyDownloadLimit ?? 4
              } weekly downloads used. Upgrade via Chapa for audiobooks, unlimited downloads & multiple languages.`}
        </p>
        {!entitlements?.isPro && isAtFreeLimit && liftInfo && (
          <p className="text-[12px] font-medium text-[#008C96] dark:text-[#29C8D3] mt-1.5 tabular-nums">
            {liftInfo.isLifted
              ? liftInfo.summaryText
              : `Limit lifts ${liftInfo.dateTimeLabel} (${liftInfo.countdownLabel}) · We'll email you when slots reopen.`}
          </p>
        )}
      </div>

      {onUpgradePro && !entitlements?.isPro && (
        <button
          type="button"
          onClick={onUpgradePro}
          className="h-10 px-4 rounded-lg bg-[#141414] dark:bg-[#F5F2EE] text-[#F5F2EE] dark:text-[#141414] hover:bg-[#008C96] dark:hover:bg-[#00A9B5] dark:hover:text-white text-[13px] font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer"
        >
          <span>Upgrade to Pro</span>
          <ArrowUpRight className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );

  const hasAnyMatch =
    showProfileSection ||
    showAppearance ||
    showReadingSection ||
    showReminders ||
    showSupportAccount;

  const handleAvatarFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setProfileFeedback(null);
    try {
      const compressed = await compressAvatarFile(file);
      setAvatarInput(compressed);
      setSavingProfile(true);
      const updated = await updateMyProfile({ avatarUrl: compressed });
      onProfileUpdated(updated);
      setProfileFeedback({ type: 'ok', text: 'Profile photo updated.' });
    } catch (err) {
      setProfileFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not upload profile photo.',
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setProfileFeedback(null);
    setAvatarInput('');
    setSavingProfile(true);
    try {
      const updated = await updateMyProfile({ avatarUrl: '' });
      onProfileUpdated(updated);
      setProfileFeedback({ type: 'ok', text: 'Profile photo removed.' });
    } catch (err) {
      setProfileFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not remove photo.',
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleTogglePublic = async () => {
    const nextPublic = !isPublicInput;
    setIsPublicInput(nextPublic);
    setProfileFeedback(null);
    setSavingProfile(true);
    try {
      const updated = await updateMyProfile({ isPublic: nextPublic });
      onProfileUpdated(updated);
      setProfileFeedback({
        type: 'ok',
        text: nextPublic
          ? 'Your profile is now public and visible on Global.'
          : 'Your profile is now private and hidden from Global.',
      });
    } catch (err) {
      setIsPublicInput(!nextPublic);
      setProfileFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not update visibility.',
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleDiscardIdentityChanges = () => {
    setNameInput(savedName);
    setUsernameInput(savedUsername);
    setBioInput(savedBio);
    setProfileFeedback(null);
  };

  const handleSaveProfileDetails = async () => {
    setProfileFeedback(null);
    const trimmedName = nameInput.trim();
    const cleanedUsername = usernameInput.trim().toLowerCase().replace(/^@+/, '');

    if (trimmedName.length < 2) {
      setProfileFeedback({
        type: 'err',
        text: 'Display name must be at least 2 characters.',
      });
      return;
    }
    if (!/^[a-z0-9._]{3,28}$/.test(cleanedUsername)) {
      setProfileFeedback({
        type: 'err',
        text: 'Username must be 3–28 characters (lowercase letters, numbers, dots, or underscores).',
      });
      return;
    }

    setSavingProfile(true);
    try {
      const updated = await updateMyProfile({
        name: trimmedName,
        username: cleanedUsername,
        bio: bioInput.trim(),
        avatarUrl: avatarInput,
        isPublic: isPublicInput,
      });
      onProfileUpdated(updated);
      setProfileFeedback({ type: 'ok', text: 'Profile saved.' });
    } catch (err) {
      setProfileFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not save profile.',
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const activeFontMeta =
    FONT_OPTIONS.find((f) => f.id === readerFont) ?? FONT_OPTIONS[0];
  const previewFontSizePx =
    fontScale === 'Large' ? 18 : fontScale === 'Editorial' ? 16 : 14;

  return (
    <div className="max-w-[1060px] pb-14">
      {/* Editorial Page Header */}
      <header className="pb-6 border-b border-[#141414]/12 dark:border-white/10 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[30px] sm:text-[38px] font-black tracking-[-0.035em] text-[#141414] dark:text-[#F5F3EE] leading-[1.08]">
            Settings
          </h1>
          <p className="mt-1.5 text-[14px] text-[#66605A] dark:text-[#9E978D]">
            Configure your public reader profile, reading typography, audiobook playback, and alerts.
          </p>
        </div>

        <div className="flex items-center gap-4 self-start sm:self-auto shrink-0">
          {prefsSavedToast && (
            <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#008C96] dark:text-[#29C8D3] whitespace-nowrap">
              <Check className="w-3.5 h-3.5" />
              Saved
            </span>
          )}
          <button
            type="button"
            onClick={onOpenProfile}
            className="h-9 px-3.5 rounded-lg border border-[#D4CEC4] dark:border-[#2E2A25] bg-white/80 dark:bg-[#161513] text-[12.5px] font-semibold text-[#141414] dark:text-[#F5F3EE] hover:border-[#141414] dark:hover:border-[#F5F3EE] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Open Profile</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* Two-Column Editorial Settings Layout */}
      <div className="mt-7 flex flex-col lg:flex-row items-start gap-8 lg:gap-12">
        {/* Left Sticky Utility Rail: Search + Section Nav */}
        <aside className="w-full lg:w-56 shrink-0 lg:sticky lg:top-6 space-y-4">
          {/* Search Input */}
          <div className="relative">
            <Search className="w-4 h-4 text-[#7D776F] dark:text-[#969086] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search settings..."
              aria-label="Search settings"
              className="w-full h-10 pl-9.5 pr-8 rounded-lg border border-[#D4CEC4] dark:border-[#2E2A25] bg-white dark:bg-[#161513] text-[13.5px] text-[#141414] dark:text-[#F5F3EE] placeholder:text-[#8E887E] focus:outline-none focus:border-[#141414] dark:focus:border-[#F5F3EE] transition-colors"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                aria-label="Clear settings search"
                className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded flex items-center justify-center text-[#7D776F] hover:text-[#141414] dark:hover:text-[#F5F3EE] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Section Filter Nav (Horizontal scroll on mobile, vertical editorial list on desktop) */}
          <nav
            aria-label="Settings categories"
            className="flex lg:flex-col gap-1 overflow-x-auto no-scrollbar pb-1 lg:pb-0"
          >
            {SECTION_TABS.map((tab) => {
              const isSelected = !isSearching && activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setSearchTerm('');
                    setActiveTab(tab.id);
                  }}
                  className={`px-3 py-2 rounded-lg text-left text-[13px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isSelected
                      ? 'bg-[#141414] dark:bg-[#F5F3EE] text-[#F5F2EE] dark:text-[#141414]'
                      : 'text-[#66605A] dark:text-[#9E978D] hover:text-[#141414] dark:hover:text-[#F5F3EE] hover:bg-[#141414]/[0.05] dark:hover:bg-white/[0.05]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Main Content Column — Open-Canvas Hairline Sections */}
        <div className="flex-1 min-w-0 w-full space-y-12">
          {!hasAnyMatch && (
            <div className="py-16 border-y border-[#141414]/12 dark:border-white/10 text-center">
              <p className="font-display text-[17px] font-bold text-[#141414] dark:text-[#F5F3EE]">
                No settings match &ldquo;{searchTerm.trim()}&rdquo;
              </p>
              <p className="mt-1 text-[13px] text-[#756F67] dark:text-[#969086]">
                Try searching for photo, public, theme, typeface, audio speed, goal, or reminders.
              </p>
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="mt-4 text-[13px] font-semibold text-[#141414] dark:text-[#F5F3EE] underline underline-offset-4 hover:text-[#008C96] dark:hover:text-[#29C8D3] cursor-pointer"
              >
                Reset search
              </button>
            </div>
          )}

          {/* 1. Profile & Visibility */}
          {showProfileSection && (
            <section className="space-y-6">
              <div className="pb-3 border-b border-[#141414]/12 dark:border-white/10 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <User className="w-4 h-4 text-[#008C96] dark:text-[#29C8D3]" />
                  <h2 className="font-display text-[20px] font-bold tracking-[-0.02em] text-[#141414] dark:text-[#F5F3EE]">
                    Profile &amp; Visibility
                  </h2>
                </div>
                <span className="text-[12px] text-[#7A746B] dark:text-[#928C82]">
                  {isPublicInput ? 'Public on Global' : 'Private'}
                </span>
              </div>

              <div className="divide-y divide-[#141414]/10 dark:divide-white/8">
                {/* Profile Photo Row */}
                {showProfilePhoto && (
                  <div className="pb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                      <button
                        type="button"
                        disabled={savingProfile}
                        onClick={() => fileInputRef.current?.click()}
                        aria-label="Upload new profile photo"
                        className="group relative w-16 h-16 rounded-full overflow-hidden shrink-0 ring-1 ring-[#141414]/15 dark:ring-white/15 bg-[#141414] dark:bg-[#F2EFE9] flex items-center justify-center cursor-pointer"
                      >
                        {avatarInput ? (
                          <img
                            src={avatarInput}
                            alt="Profile preview"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <span className="font-display text-[20px] font-black text-white dark:text-[#141414]">
                            {getInitials(nameInput || user.name)}
                          </span>
                        )}
                        <span className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                          <Camera className="w-4 h-4" />
                        </span>
                      </button>

                      <div>
                        <p className="text-[14.5px] font-bold text-[#141414] dark:text-[#F5F3EE]">
                          Profile Photo
                        </p>
                        <p className="text-[12.5px] text-[#6E6860] dark:text-[#989288] mt-0.5">
                          JPG, PNG, or WebP up to 8 MB. Cropped to a square portrait.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={handleAvatarFileChange}
                        className="hidden"
                      />
                      <button
                        type="button"
                        disabled={savingProfile}
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-[#D4CEC4] dark:border-[#322E29] bg-white dark:bg-[#161513] text-[12.5px] font-semibold text-[#141414] dark:text-[#F5F3EE] hover:border-[#141414] dark:hover:border-[#F5F3EE] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                      >
                        <Camera className="w-3.5 h-3.5" />
                        <span>{avatarInput ? 'Change Photo' : 'Upload Photo'}</span>
                      </button>
                      {avatarInput && (
                        <button
                          type="button"
                          disabled={savingProfile}
                          onClick={handleRemoveAvatar}
                          aria-label="Remove profile photo"
                          className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-[#E0DAD0] dark:border-[#2E2A25] bg-white/60 dark:bg-[#161513] text-[#7A746B] hover:text-[#B91C1C] dark:hover:text-[#F87171] hover:border-[#B91C1C]/40 transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* Public / Private Visibility Switch */}
                {showProfilePrivacy && (
                  <div className="py-6 flex items-center justify-between gap-6">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        {isPublicInput ? (
                          <Globe className="w-4 h-4 text-[#008C96] dark:text-[#29C8D3] shrink-0" />
                        ) : (
                          <Lock className="w-4 h-4 text-[#8A847C] shrink-0" />
                        )}
                        <p className="text-[14.5px] font-bold text-[#141414] dark:text-[#F5F3EE]">
                          Public Reader Profile
                        </p>
                      </div>
                      <p className="mt-1 text-[12.5px] text-[#6E6860] dark:text-[#989288] max-w-xl">
                        When enabled, other OpenPages readers can search for you on Global, view your shelf, like your profile, and see your rank in the Top 100.
                      </p>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={isPublicInput}
                      aria-label="Toggle public reader profile"
                      disabled={savingProfile}
                      onClick={handleTogglePublic}
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-60 ${
                        isPublicInput
                          ? 'bg-[#00A9B5]'
                          : 'bg-[#CFC8BE] dark:bg-[#3A352F]'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
                          isPublicInput ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>
                )}

                {/* Identity Form */}
                {showProfileIdentity && (
                  <div className="pt-6 space-y-5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label
                          htmlFor="settings-display-name"
                          className="block text-[12.5px] font-semibold text-[#4E4A44] dark:text-[#B8B2A8] mb-1.5"
                        >
                          Display Name
                        </label>
                        <input
                          id="settings-display-name"
                          type="text"
                          value={nameInput}
                          maxLength={60}
                          onChange={(e) => setNameInput(e.target.value)}
                          className="w-full h-10 px-3.5 rounded-lg border border-[#D8D2C8] dark:border-[#2E2A25] bg-white dark:bg-[#161513] text-[13.5px] text-[#141414] dark:text-[#F5F3EE] focus:outline-none focus:border-[#141414] dark:focus:border-[#F5F3EE] transition-colors"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="settings-username"
                          className="block text-[12.5px] font-semibold text-[#4E4A44] dark:text-[#B8B2A8] mb-1.5"
                        >
                          Username
                        </label>
                        <div className="relative">
                          <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[13.5px] font-mono text-[#8A847C]">
                            @
                          </span>
                          <input
                            id="settings-username"
                            type="text"
                            value={usernameInput}
                            maxLength={28}
                            onChange={(e) =>
                              setUsernameInput(
                                e.target.value.toLowerCase().replace(/[^a-z0-9._]/g, '')
                              )
                            }
                            className="w-full h-10 pl-8 pr-3.5 rounded-lg border border-[#D8D2C8] dark:border-[#2E2A25] bg-white dark:bg-[#161513] font-mono text-[13px] text-[#141414] dark:text-[#F5F3EE] focus:outline-none focus:border-[#141414] dark:focus:border-[#F5F3EE] transition-colors"
                          />
                        </div>
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label
                          htmlFor="settings-bio"
                          className="text-[12.5px] font-semibold text-[#4E4A44] dark:text-[#B8B2A8]"
                        >
                          Bio
                        </label>
                        <span className="font-mono text-[11.5px] text-[#8A847C] tabular-nums">
                          {bioInput.length} / 280
                        </span>
                      </div>
                      <textarea
                        id="settings-bio"
                        rows={3}
                        maxLength={280}
                        value={bioInput}
                        onChange={(e) => setBioInput(e.target.value)}
                        placeholder="Share your favorite genres, authors, or what you're reading next..."
                        className="w-full px-3.5 py-2.5 rounded-lg border border-[#D8D2C8] dark:border-[#2E2A25] bg-white dark:bg-[#161513] text-[13.5px] text-[#141414] dark:text-[#F5F3EE] placeholder:text-[#8E887E] focus:outline-none focus:border-[#141414] dark:focus:border-[#F5F3EE] transition-colors resize-none"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <div className="min-h-[20px]">
                        {profileFeedback ? (
                          <p
                            className={`text-[12.5px] font-semibold ${
                              profileFeedback.type === 'ok'
                                ? 'text-[#008C96] dark:text-[#29C8D3]'
                                : 'text-[#B91C1C] dark:text-[#F87171]'
                            }`}
                          >
                            {profileFeedback.text}
                          </p>
                        ) : hasUnsavedIdentityChanges ? (
                          <p className="text-[12.5px] text-[#8A6D2F] dark:text-[#E5C478] font-medium">
                            You have unsaved profile changes
                          </p>
                        ) : null}
                      </div>

                      <div className="flex items-center gap-2">
                        {hasUnsavedIdentityChanges && (
                          <button
                            type="button"
                            disabled={savingProfile}
                            onClick={handleDiscardIdentityChanges}
                            className="h-9 px-3.5 rounded-lg border border-[#D4CEC4] dark:border-[#322E29] text-[12.5px] font-semibold text-[#66605A] dark:text-[#9E978D] hover:text-[#141414] dark:hover:text-[#F5F3EE] transition-colors cursor-pointer"
                          >
                            Discard
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={savingProfile}
                          onClick={handleSaveProfileDetails}
                          className="inline-flex items-center gap-2 h-9 px-4 rounded-lg bg-[#141414] dark:bg-[#F5F3EE] text-[#F5F2EE] dark:text-[#141414] text-[12.5px] font-semibold hover:opacity-90 active:scale-[0.99] transition-all cursor-pointer disabled:opacity-50 whitespace-nowrap"
                        >
                          {savingProfile && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                          <span>Save Profile</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {!showProfileIdentity && profileFeedback && (
                  <p
                    className={`pt-4 text-[12.5px] font-semibold ${
                      profileFeedback.type === 'ok'
                        ? 'text-[#008C96] dark:text-[#29C8D3]'
                        : 'text-[#B91C1C] dark:text-[#F87171]'
                    }`}
                  >
                    {profileFeedback.text}
                  </p>
                )}
              </div>

              {showPlanInProfileTab && (
                <div className="pt-2">{planSummaryCard}</div>
              )}
            </section>
          )}

          {/* 2. Appearance */}
          {showAppearance && (
            <section className="space-y-5">
              <div className="pb-3 border-b border-[#141414]/12 dark:border-white/10 flex items-center gap-2.5">
                {isDarkDashboardTheme(dashTheme) ? (
                  <Moon className="w-4 h-4 text-[#008C96] dark:text-[#29C8D3]" />
                ) : (
                  <Sun className="w-4 h-4 text-[#008C96] dark:text-[#29C8D3]" />
                )}
                <h2 className="font-display text-[20px] font-bold tracking-[-0.02em] text-[#141414] dark:text-[#F5F3EE]">
                  Appearance
                </h2>
              </div>

              <div>
                <p className="text-[14.5px] font-bold text-[#141414] dark:text-[#F5F3EE]">
                  Interface &amp; Reader Theme
                </p>
                <p className="text-[12.5px] text-[#6E6860] dark:text-[#989288] mt-0.5">
                  Choose from 6 reading &amp; workspace themes. Updates your dashboard and default reader canvas.
                </p>

                <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {DASHBOARD_THEMES.map((theme) => {
                    const active = dashTheme === theme.id;
                    return (
                      <button
                        key={theme.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onChangeDashTheme(theme.id)}
                        className={`group rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
                          active
                            ? 'border-[#141414] dark:border-[#F5F3EE] bg-white dark:bg-[#191715] ring-1 ring-[#141414] dark:ring-[#F5F3EE]'
                            : 'border-[#DDD7CD] dark:border-[#2A2622] bg-white/60 dark:bg-[#151412] hover:border-[#8A847C]'
                        }`}
                      >
                        <div
                          className="h-[72px] rounded-lg border overflow-hidden flex"
                          style={{
                            backgroundColor: theme.preview.canvas,
                            borderColor: theme.preview.border,
                          }}
                        >
                          <div
                            className="w-[28%] h-full p-2 flex flex-col justify-between border-r"
                            style={{
                              backgroundColor: theme.preview.sidebar,
                              borderColor: theme.preview.border,
                            }}
                          >
                            <div className="space-y-1.5">
                              <span
                                className="block w-full h-1.5 rounded-full"
                                style={{ backgroundColor: theme.preview.ink }}
                              />
                              <span
                                className="block w-4/5 h-1 rounded-full"
                                style={{ backgroundColor: theme.preview.muted }}
                              />
                              <span
                                className="block w-3/4 h-1 rounded-full"
                                style={{ backgroundColor: theme.preview.muted }}
                              />
                            </div>
                            <span
                              className="block w-3/5 h-1 rounded-full opacity-75"
                              style={{ backgroundColor: theme.preview.accent }}
                            />
                          </div>

                          <div className="flex-1 p-2.5 flex flex-col justify-between">
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className="w-12 h-1.5 rounded-full"
                                style={{ backgroundColor: theme.preview.ink }}
                              />
                              <span
                                className="w-4 h-1.5 rounded-full"
                                style={{ backgroundColor: theme.preview.accent }}
                              />
                            </div>

                            <div
                              className="rounded-md border p-2 space-y-1.5"
                              style={{
                                backgroundColor: theme.preview.surface,
                                borderColor: theme.preview.border,
                              }}
                            >
                              <span
                                className="block w-full h-1.5 rounded-full opacity-80"
                                style={{ backgroundColor: theme.preview.muted }}
                              />
                              <span
                                className="block w-2/3 h-1.5 rounded-full opacity-65"
                                style={{ backgroundColor: theme.preview.muted }}
                              />
                            </div>
                          </div>
                        </div>

                        <div className="mt-3 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              {theme.isDark ? (
                                <Moon className="w-3.5 h-3.5 text-[#5E5952] dark:text-[#A49E94] shrink-0" />
                              ) : (
                                <Sun className="w-3.5 h-3.5 text-[#5E5952] dark:text-[#A49E94] shrink-0" />
                              )}
                              <span className="text-[13.5px] font-bold text-[#141414] dark:text-[#F5F3EE] truncate">
                                {theme.name}
                              </span>
                            </div>
                            <p className="text-[11.5px] text-[#7A746B] dark:text-[#928C82] mt-0.5 pl-5 truncate">
                              {theme.subtitle}
                            </p>
                          </div>

                          {active && (
                            <Check className="w-4 h-4 text-[#008C96] dark:text-[#29C8D3] shrink-0" />
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>
          )}

          {/* 3. Reading & Audio */}
          {showReadingSection && (
            <section className="space-y-6">
              <div className="pb-3 border-b border-[#141414]/12 dark:border-white/10 flex items-center gap-2.5">
                <Type className="w-4 h-4 text-[#008C96] dark:text-[#29C8D3]" />
                <h2 className="font-display text-[20px] font-bold tracking-[-0.02em] text-[#141414] dark:text-[#F5F3EE]">
                  Reading &amp; Audio
                </h2>
              </div>

              <div className="divide-y divide-[#141414]/10 dark:divide-white/8">
                {/* Default Reading Typeface + Live Typography Preview */}
                {showFont && (
                  <div className="pb-6 space-y-4">
                    <div>
                      <p className="text-[14.5px] font-bold text-[#141414] dark:text-[#F5F3EE]">
                        Default Reading Typeface
                      </p>
                      <p className="text-[12.5px] text-[#6E6860] dark:text-[#989288] mt-0.5">
                        Applied automatically whenever you open a book in the reader.
                      </p>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      {FONT_OPTIONS.map((opt) => {
                        const active = readerFont === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => onChangeReaderFont(opt.id)}
                            className={`px-3.5 py-3 rounded-xl border text-left transition-all cursor-pointer ${
                              active
                                ? 'border-[#141414] dark:border-[#F5F3EE] bg-[#141414] dark:bg-[#F5F3EE] text-[#F5F2EE] dark:text-[#141414]'
                                : 'border-[#DDD7CD] dark:border-[#2B2723] bg-white dark:bg-[#161513] text-[#141414] dark:text-[#F5F3EE] hover:border-[#8A847C]'
                            }`}
                          >
                            <span
                              className="block text-[20px] leading-none"
                              style={{ fontFamily: opt.cssFamily }}
                            >
                              Aa
                            </span>
                            <span className="block text-[12.5px] font-bold mt-2">
                              {opt.label}
                            </span>
                            <span
                              className={`block text-[11px] mt-0.5 ${
                                active
                                  ? 'opacity-70'
                                  : 'text-[#7A746B] dark:text-[#928C82]'
                              }`}
                            >
                              {opt.note}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Live Specimen Preview synced to both font & scale */}
                    <div className="rounded-xl border border-[#E2DDD5] dark:border-[#26231F] bg-white/80 dark:bg-[#161513] px-4 py-3.5">
                      <p
                        className="text-[#2D2A26] dark:text-[#DED9D1] leading-[1.65]"
                        style={{
                          fontFamily: activeFontMeta.cssFamily,
                          fontSize: `${previewFontSizePx}px`,
                        }}
                      >
                        &ldquo;A room without books is like a body without a soul.&rdquo;
                      </p>
                      <p className="mt-2 text-[11.5px] text-[#847E75] tabular-nums">
                        Live specimen · {activeFontMeta.label} · {fontScale} ({previewFontSizePx}px)
                      </p>
                    </div>
                  </div>
                )}

                {/* Default Text Size */}
                {showScale && (
                  <div className="py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <p className="text-[14.5px] font-bold text-[#141414] dark:text-[#F5F3EE]">
                        Default Text Size
                      </p>
                      <p className="text-[12.5px] text-[#6E6860] dark:text-[#989288] mt-0.5">
                        Sets initial reader scale (14px Standard, 16px Editorial, 18px Large).
                      </p>
                    </div>
                    <div className="inline-flex rounded-lg bg-[#EAE5DD] dark:bg-[#1C1A17] p-1 shrink-0 self-start sm:self-auto">
                      {(['Standard', 'Editorial', 'Large'] as FontScalePref[]).map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => onChangeFontScale(opt)}
                          className={`px-3 py-1.5 rounded-md text-[12.5px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                            fontScale === opt
                              ? 'bg-white dark:bg-[#2B2824] text-[#141414] dark:text-[#F5F3EE] shadow-xs'
                              : 'text-[#6E6860] dark:text-[#969086] hover:text-[#141414] dark:hover:text-[#F5F3EE]'
                          }`}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Audiobook Playback Speed */}
                {showSpeed && (
                  <div className="py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2">
                        <Headphones className="w-4 h-4 text-[#7D776F]" />
                        <p className="text-[14.5px] font-bold text-[#141414] dark:text-[#F5F3EE]">
                          Audiobook Playback Speed
                        </p>
                      </div>
                      <p className="text-[12.5px] text-[#6E6860] dark:text-[#989288] mt-0.5">
                        Applies immediately to active playback and future audiobooks.
                      </p>
                    </div>
                    <div className="inline-flex rounded-lg bg-[#EAE5DD] dark:bg-[#1C1A17] p-1 shrink-0 self-start sm:self-auto tabular-nums">
                      {(['1.0x', '1.25x', '1.5x'] as AudioSpeedPref[]).map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => onChangeAudioSpeed(opt)}
                          className={`px-3 py-1.5 rounded-md text-[12.5px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                            audioSpeed === opt
                              ? 'bg-white dark:bg-[#2B2824] text-[#141414] dark:text-[#F5F3EE] shadow-xs'
                              : 'text-[#6E6860] dark:text-[#969086] hover:text-[#141414] dark:hover:text-[#F5F3EE]'
                          }`}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Daily Reading Goal */}
                {showGoal && (
                  <div className="pt-6 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                      <div>
                        <p className="text-[14.5px] font-bold text-[#141414] dark:text-[#F5F3EE]">
                          Daily Reading Goal
                        </p>
                        <p className="text-[12.5px] text-[#6E6860] dark:text-[#989288] mt-0.5">
                          Tracks your daily reading pace on the Status dashboard.
                        </p>
                      </div>
                      <div className="flex items-baseline gap-1.5 tabular-nums">
                        <span className="font-display text-[26px] font-black tracking-[-0.03em] text-[#141414] dark:text-[#F5F3EE] leading-none">
                          {dailyPageGoal}
                        </span>
                        <span className="text-[12.5px] font-semibold text-[#756F67] dark:text-[#969086]">
                          pages / day
                        </span>
                      </div>
                    </div>

                    <input
                      type="range"
                      min={10}
                      max={80}
                      step={5}
                      value={dailyPageGoal}
                      onChange={(e) => onChangeDailyPageGoal(Number(e.target.value))}
                      aria-label="Daily reading goal pages"
                      className="w-full accent-[#00A9B5] cursor-pointer"
                    />

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11.5px] text-[#8A847C] tabular-nums">
                        Quick presets
                      </span>
                      <div className="inline-flex items-center gap-1.5 tabular-nums">
                        {GOAL_PRESETS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => onChangeDailyPageGoal(preset)}
                            className={`h-7 px-2.5 rounded-md text-[12px] font-semibold transition-colors cursor-pointer ${
                              dailyPageGoal === preset
                                ? 'bg-[#141414] dark:bg-[#F5F3EE] text-[#F5F2EE] dark:text-[#141414]'
                                : 'bg-[#EAE5DD] dark:bg-[#1C1A17] text-[#66605A] dark:text-[#9E978D] hover:text-[#141414] dark:hover:text-[#F5F3EE]'
                            }`}
                          >
                            {preset}p
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </section>
          )}

          {/* 4. Email Reminders */}
          {showReminders && (
            <section className="space-y-5">
              <div className="pb-3 border-b border-[#141414]/12 dark:border-white/10 flex items-center gap-2.5">
                <Mail className="w-4 h-4 text-[#008C96] dark:text-[#29C8D3]" />
                <h2 className="font-display text-[20px] font-bold tracking-[-0.02em] text-[#141414] dark:text-[#F5F3EE]">
                  Email Reminders
                </h2>
              </div>

              <div className="space-y-5">
                <div className="flex items-center justify-between gap-6">
                  <div className="min-w-0">
                    <p className="text-[14.5px] font-bold text-[#141414] dark:text-[#F5F3EE]">
                      Unfinished Book Alerts (Every 2 Days)
                    </p>
                    <p className="text-[12.5px] text-[#6E6860] dark:text-[#989288] mt-1 max-w-xl">
                      Sends an email to{' '}
                      <span className="font-semibold text-[#141414] dark:text-[#F5F3EE]">
                        {user.email}
                      </span>{' '}
                      with a direct button to your Reading History whenever a book stays unfinished for 2 days.
                    </p>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={readingRemindersEnabled}
                    aria-label="Toggle unfinished book email reminders"
                    onClick={() => onChangeReadingRemindersEnabled(!readingRemindersEnabled)}
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                      readingRemindersEnabled
                        ? 'bg-[#00A9B5]'
                        : 'bg-[#CFC8BE] dark:bg-[#3A352F]'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
                        readingRemindersEnabled ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                <div className="pt-4 border-t border-[#141414]/10 dark:border-white/8 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-h-[20px]">
                    {reminderFeedback ? (
                      <p
                        className={`text-[12.5px] font-semibold ${
                          reminderFeedback.type === 'ok'
                            ? 'text-[#008C96] dark:text-[#29C8D3]'
                            : 'text-[#B91C1C] dark:text-[#F87171]'
                        }`}
                      >
                        {reminderFeedback.text}
                      </p>
                    ) : (
                      <p className="text-[12.5px] text-[#7A746B] dark:text-[#928C82]">
                        Test email delivery right now for your unfinished books.
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={sendingReminderNow}
                    onClick={onSendReminderNow}
                    className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-[#D4CEC4] dark:border-[#322E29] bg-white dark:bg-[#161513] text-[12.5px] font-semibold text-[#141414] dark:text-[#F5F3EE] hover:border-[#141414] dark:hover:border-[#F5F3EE] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                  >
                    {sendingReminderNow ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    <span>Send Reminder Now</span>
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* 5. Plan, Support & Account */}
          {showSupportAccount && (
            <section className="space-y-6">
              <div className="pb-3 border-b border-[#141414]/12 dark:border-white/10">
                <h2 className="font-display text-[20px] font-bold tracking-[-0.02em] text-[#141414] dark:text-[#F5F3EE]">
                  Plan, Support &amp; Account
                </h2>
              </div>

              {/* OpenPages Plan & Subscription Panel */}
              {planSummaryCard}

              <SupportContactPanel userName={user.name} userEmail={user.email} />

              <div className="pt-6 border-t border-[#141414]/10 dark:border-white/8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-[14.5px] font-bold text-[#141414] dark:text-[#F5F3EE]">
                    Account Session
                  </p>
                  <p className="text-[12.5px] text-[#6E6860] dark:text-[#989288] truncate mt-0.5">
                    Signed in as {user.email} · {user.provider}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex items-center justify-center gap-2 h-9 px-4 rounded-lg border border-[#DFC7C7] dark:border-[#3E2424] bg-white/70 dark:bg-[#1D1414] text-[12.5px] font-semibold text-[#B91C1C] dark:text-[#F87171] hover:bg-[#FEF2F2] dark:hover:bg-[#2B1717] transition-colors whitespace-nowrap cursor-pointer shrink-0 self-start sm:self-auto"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
