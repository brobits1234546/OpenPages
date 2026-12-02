import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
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
} from '../services/userApi';

type ReaderFontPref = 'literata' | 'merriweather' | 'lora' | 'georgia';
type FontScalePref = 'Standard' | 'Editorial' | 'Large';
type AudioSpeedPref = '1.0x' | '1.25x' | '1.5x';

interface SettingsViewProps {
  user: SignedInUser;
  myProfile: ReaderProfileView | null;
  onProfileUpdated: (profile: ReaderProfileView) => void;
  onOpenProfile: () => void;
  dashTheme: 'light' | 'dark';
  onChangeDashTheme: (next: 'light' | 'dark') => void;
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
  cssFamily: string;
}> = [
  { id: 'literata', label: 'Literata', cssFamily: "'Literata', Georgia, serif" },
  { id: 'merriweather', label: 'Merriweather', cssFamily: "'Merriweather', Georgia, serif" },
  { id: 'lora', label: 'Lora', cssFamily: "'Lora', Georgia, serif" },
  { id: 'georgia', label: 'Georgia', cssFamily: 'Georgia, serif' },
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

  useEffect(() => {
    if (!myProfile) return;
    setNameInput(myProfile.name);
    setUsernameInput(myProfile.username);
    setBioInput(myProfile.bio);
    setAvatarInput(myProfile.avatarUrl);
    setIsPublicInput(myProfile.isPublic);
  }, [myProfile]);

  const q = searchTerm.trim().toLowerCase();
  const matches = (...keywords: string[]) => {
    if (!q) return true;
    return keywords.some((kw) => kw.toLowerCase().includes(q));
  };

  const showProfilePhoto = matches('profile', 'photo', 'avatar', 'image', 'picture', 'upload');
  const showProfileIdentity = matches('profile', 'name', 'username', 'handle', 'bio', 'about');
  const showProfilePrivacy = matches('profile', 'public', 'private', 'privacy', 'global', 'leaderboard', 'visibility', 'search');
  const showProfileSection = showProfilePhoto || showProfileIdentity || showProfilePrivacy;

  const showAppearance = matches('appearance', 'theme', 'dark', 'light', 'mode', 'color', 'display');

  const showFont = matches('reading', 'font', 'typeface', 'serif', 'literata', 'merriweather', 'lora', 'georgia');
  const showScale = matches('reading', 'size', 'scale', 'typography', 'text', 'standard', 'editorial', 'large');
  const showSpeed = matches('audio', 'audiobook', 'speed', 'playback', 'voice', 'narrator', '1.0x', '1.25x', '1.5x');
  const showGoal = matches('daily', 'goal', 'pages', 'reading', 'target', 'streak');
  const showReadingSection = showFont || showScale || showSpeed || showGoal;

  const showReminders = matches('email', 'reminder', 'unfinished', 'notification', 'alert', '2 days', 'two days', 'send');
  const showSupportAccount = matches('support', 'help', 'contact', 'account', 'email', 'sign out', 'logout', 'session');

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
      // Save photo immediately so user sees instant persistence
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

  return (
    <div className="max-w-3xl space-y-6 pb-10">
      {/* Header + Live Saved Indicator */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#7D776F] dark:text-[#969086]">
            Workspace Preferences
          </p>
          <h1 className="font-display text-[26px] sm:text-[32px] font-black tracking-[-0.03em] text-[#141414] dark:text-[#F2EFE9] leading-tight">
            Settings
          </h1>
        </div>
        {prefsSavedToast && (
          <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#008C96] dark:text-[#29C8D3]">
            <Check className="w-3.5 h-3.5" />
            Preferences saved
          </span>
        )}
      </div>

      {/* Settings Search Input */}
      <div className="relative">
        <Search className="w-4 h-4 text-[#7D776F] dark:text-[#969086] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder="Search settings (profile, photo, public, theme, font, audio speed, reminders...)"
          aria-label="Search settings"
          className="w-full h-11 pl-10 pr-10 rounded-xl border border-[#D8D3CA] dark:border-[#2E2A25] bg-white dark:bg-[#161513] text-[13.5px] text-[#141414] dark:text-[#F2EFE9] placeholder:text-[#8E887E] focus:outline-none focus:border-[#141414] dark:focus:border-[#F2EFE9] transition-colors"
        />
        {searchTerm && (
          <button
            type="button"
            onClick={() => setSearchTerm('')}
            aria-label="Clear settings search"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg flex items-center justify-center text-[#7D776F] hover:text-[#141414] dark:hover:text-[#F2EFE9] hover:bg-[#F2EFE9] dark:hover:bg-[#23201D] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {!hasAnyMatch && (
        <div className="rounded-xl border border-[#E2DDD6] dark:border-[#2A2622] bg-white dark:bg-[#161513] p-8 text-center">
          <p className="text-[14px] font-semibold text-[#141414] dark:text-[#F2EFE9]">
            No settings match &ldquo;{searchTerm.trim()}&rdquo;
          </p>
          <button
            type="button"
            onClick={() => setSearchTerm('')}
            className="mt-3 text-[12.5px] font-semibold text-[#008C96] dark:text-[#29C8D3] hover:underline cursor-pointer"
          >
            Reset search
          </button>
        </div>
      )}

      {/* 1. Profile & Privacy */}
      {showProfileSection && (
        <section className="rounded-2xl border border-[#E2DDD6] dark:border-[#2A2622] bg-white dark:bg-[#161513] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#EFEBE4] dark:border-[#24211E] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <User className="w-4 h-4 text-[#00A9B5]" />
              <h2 className="font-display text-[17px] font-bold text-[#141414] dark:text-[#F2EFE9]">
                Profile &amp; Visibility
              </h2>
            </div>
            <button
              type="button"
              onClick={onOpenProfile}
              className="text-[12px] font-semibold text-[#5E5952] dark:text-[#A8A298] hover:text-[#141414] dark:hover:text-[#F2EFE9] underline underline-offset-4 cursor-pointer"
            >
              View Profile
            </button>
          </div>

          <div className="p-5 space-y-5">
            {/* Profile Photo */}
            {showProfilePhoto && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#EFEBE4] dark:border-[#24211E]">
                <div className="flex items-center gap-4">
                  <div className="w-16 h-16 rounded-full overflow-hidden shrink-0 border border-[#D8D3CA] dark:border-[#34302A] bg-[#141414] dark:bg-[#F2EFE9] flex items-center justify-center">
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
                  </div>
                  <div>
                    <p className="text-[14px] font-bold text-[#141414] dark:text-[#F2EFE9]">
                      Profile Photo
                    </p>
                    <p className="text-[12px] text-[#756F67] dark:text-[#969086]">
                      JPG, PNG, or WebP. Automatically cropped to a square.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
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
                    className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-[#D8D3CA] dark:border-[#34302A] bg-[#FAF8F5] dark:bg-[#1E1C19] text-[12.5px] font-semibold text-[#141414] dark:text-[#F2EFE9] hover:border-[#141414] dark:hover:border-[#F2EFE9] transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    {avatarInput ? 'Change Photo' : 'Upload Photo'}
                  </button>
                  {avatarInput && (
                    <button
                      type="button"
                      disabled={savingProfile}
                      onClick={handleRemoveAvatar}
                      aria-label="Remove profile photo"
                      className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-[#E2DDD6] dark:border-[#2E2A25] text-[#8A847C] hover:text-[#B91C1C] dark:hover:text-[#F87171] hover:border-[#B91C1C]/40 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Public Profile Switch */}
            {showProfilePrivacy && (
              <div className="flex items-center justify-between gap-4 pb-5 border-b border-[#EFEBE4] dark:border-[#24211E]">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    {isPublicInput ? (
                      <Globe className="w-4 h-4 text-[#00A9B5] shrink-0" />
                    ) : (
                      <Lock className="w-4 h-4 text-[#8A847C] shrink-0" />
                    )}
                    <p className="text-[14px] font-bold text-[#141414] dark:text-[#F2EFE9]">
                      Public Profile
                    </p>
                  </div>
                  <p className="mt-0.5 text-[12.5px] text-[#756F67] dark:text-[#969086]">
                    Allow other readers to find you on Global search, view your profile, and rank you in the Top 100.
                  </p>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={isPublicInput}
                  disabled={savingProfile}
                  onClick={handleTogglePublic}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-60 ${
                    isPublicInput
                      ? 'bg-[#00A9B5]'
                      : 'bg-[#D6D0C6] dark:bg-[#3A352F]'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
                      isPublicInput ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            )}

            {/* Name, Username & Bio */}
            {showProfileIdentity && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="settings-display-name"
                      className="block text-[12px] font-semibold text-[#4E4A44] dark:text-[#B8B2A8] mb-1.5"
                    >
                      Display Name
                    </label>
                    <input
                      id="settings-display-name"
                      type="text"
                      value={nameInput}
                      maxLength={60}
                      onChange={(e) => setNameInput(e.target.value)}
                      className="w-full h-10 px-3 rounded-lg border border-[#D8D3CA] dark:border-[#322E29] bg-[#FAF8F5] dark:bg-[#121110] text-[13.5px] text-[#141414] dark:text-[#F2EFE9] focus:outline-none focus:border-[#141414] dark:focus:border-[#F2EFE9]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="settings-username"
                      className="block text-[12px] font-semibold text-[#4E4A44] dark:text-[#B8B2A8] mb-1.5"
                    >
                      Username
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[13.5px] font-mono text-[#8A847C]">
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
                        className="w-full h-10 pl-7 pr-3 rounded-lg border border-[#D8D3CA] dark:border-[#322E29] bg-[#FAF8F5] dark:bg-[#121110] font-mono text-[13px] text-[#141414] dark:text-[#F2EFE9] focus:outline-none focus:border-[#141414] dark:focus:border-[#F2EFE9]"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="settings-bio"
                      className="text-[12px] font-semibold text-[#4E4A44] dark:text-[#B8B2A8]"
                    >
                      Bio
                    </label>
                    <span className="text-[11px] text-[#8A847C] tabular-nums">
                      {bioInput.length} / 280
                    </span>
                  </div>
                  <textarea
                    id="settings-bio"
                    rows={3}
                    maxLength={280}
                    value={bioInput}
                    onChange={(e) => setBioInput(e.target.value)}
                    placeholder="Share your favorite genres, authors, or current reading goal..."
                    className="w-full px-3 py-2.5 rounded-lg border border-[#D8D3CA] dark:border-[#322E29] bg-[#FAF8F5] dark:bg-[#121110] text-[13.5px] text-[#141414] dark:text-[#F2EFE9] placeholder:text-[#8E887E] focus:outline-none focus:border-[#141414] dark:focus:border-[#F2EFE9] resize-none"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="min-h-[20px]">
                    {profileFeedback && (
                      <p
                        className={`text-[12.5px] font-semibold ${
                          profileFeedback.type === 'ok'
                            ? 'text-[#008C96] dark:text-[#29C8D3]'
                            : 'text-[#B91C1C] dark:text-[#F87171]'
                        }`}
                      >
                        {profileFeedback.text}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={savingProfile}
                    onClick={handleSaveProfileDetails}
                    className="inline-flex items-center gap-2 h-9 px-4 rounded-lg bg-[#141414] dark:bg-[#F2EFE9] text-white dark:text-[#141414] text-[13px] font-semibold hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-50"
                  >
                    {savingProfile && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    Save Profile
                  </button>
                </div>
              </div>
            )}

            {!showProfileIdentity && profileFeedback && (
              <p
                className={`text-[12.5px] font-semibold ${
                  profileFeedback.type === 'ok'
                    ? 'text-[#008C96] dark:text-[#29C8D3]'
                    : 'text-[#B91C1C] dark:text-[#F87171]'
                }`}
              >
                {profileFeedback.text}
              </p>
            )}
          </div>
        </section>
      )}

      {/* 2. Appearance */}
      {showAppearance && (
        <section className="rounded-2xl border border-[#E2DDD6] dark:border-[#2A2622] bg-white dark:bg-[#161513] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#EFEBE4] dark:border-[#24211E] flex items-center gap-2.5">
            {dashTheme === 'dark' ? (
              <Moon className="w-4 h-4 text-[#00A9B5]" />
            ) : (
              <Sun className="w-4 h-4 text-[#00A9B5]" />
            )}
            <h2 className="font-display text-[17px] font-bold text-[#141414] dark:text-[#F2EFE9]">
              Appearance
            </h2>
          </div>

          <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-[14px] font-bold text-[#141414] dark:text-[#F2EFE9]">
                Interface &amp; Reader Theme
              </p>
              <p className="text-[12.5px] text-[#756F67] dark:text-[#969086]">
                Switches dashboard colors and sets the default reader theme.
              </p>
            </div>
            <div className="inline-flex rounded-lg border border-[#D8D3CA] dark:border-[#322E29] bg-[#F5F2EE] dark:bg-[#121110] p-1 shrink-0">
              <button
                type="button"
                onClick={() => onChangeDashTheme('light')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[12.5px] font-semibold transition-colors cursor-pointer ${
                  dashTheme === 'light'
                    ? 'bg-white text-[#141414] shadow-xs'
                    : 'text-[#6E6860] dark:text-[#969086] hover:text-[#141414] dark:hover:text-[#F2EFE9]'
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
                Light
              </button>
              <button
                type="button"
                onClick={() => onChangeDashTheme('dark')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[12.5px] font-semibold transition-colors cursor-pointer ${
                  dashTheme === 'dark'
                    ? 'bg-[#262320] text-[#F2EFE9] shadow-xs'
                    : 'text-[#6E6860] dark:text-[#969086] hover:text-[#141414] dark:hover:text-[#F2EFE9]'
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
                Dark
              </button>
            </div>
          </div>
        </section>
      )}

      {/* 3. Reading & Audio */}
      {showReadingSection && (
        <section className="rounded-2xl border border-[#E2DDD6] dark:border-[#2A2622] bg-white dark:bg-[#161513] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#EFEBE4] dark:border-[#24211E] flex items-center gap-2.5">
            <Type className="w-4 h-4 text-[#00A9B5]" />
            <h2 className="font-display text-[17px] font-bold text-[#141414] dark:text-[#F2EFE9]">
              Reading &amp; Audio
            </h2>
          </div>

          <div className="divide-y divide-[#EFEBE4] dark:divide-[#24211E]">
            {/* Default Reading Font */}
            {showFont && (
              <div className="p-5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <p className="text-[14px] font-bold text-[#141414] dark:text-[#F2EFE9]">
                      Default Reading Typeface
                    </p>
                    <p className="text-[12.5px] text-[#756F67] dark:text-[#969086]">
                      Applied automatically whenever you open a book in the reader.
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {FONT_OPTIONS.map((opt) => {
                    const active = readerFont === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onChangeReaderFont(opt.id)}
                        className={`px-3 py-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                          active
                            ? 'border-[#141414] dark:border-[#F2EFE9] bg-[#141414] dark:bg-[#F2EFE9] text-white dark:text-[#141414]'
                            : 'border-[#D8D3CA] dark:border-[#322E29] bg-[#FAF8F5] dark:bg-[#121110] text-[#141414] dark:text-[#F2EFE9] hover:border-[#8A847C]'
                        }`}
                      >
                        <span
                          className="block text-[15px] leading-snug"
                          style={{ fontFamily: opt.cssFamily }}
                        >
                          Aa
                        </span>
                        <span className="block text-[12px] font-semibold mt-0.5">
                          {opt.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <p
                  className="text-[13.5px] text-[#5E5952] dark:text-[#ABA59B] bg-[#FAF8F5] dark:bg-[#121110] border border-[#ECE7E0] dark:border-[#24211E] rounded-lg px-3.5 py-2.5"
                  style={{ fontFamily: activeFontMeta.cssFamily }}
                >
                  &ldquo;A room without books is like a body without a soul.&rdquo; — Preview in{' '}
                  {activeFontMeta.label}
                </p>
              </div>
            )}

            {/* Typography Scale */}
            {showScale && (
              <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <p className="text-[14px] font-bold text-[#141414] dark:text-[#F2EFE9]">
                    Default Text Size
                  </p>
                  <p className="text-[12.5px] text-[#756F67] dark:text-[#969086]">
                    Sets initial reader font scale (14px, 16px, or 18px).
                  </p>
                </div>
                <div className="inline-flex rounded-lg border border-[#D8D3CA] dark:border-[#322E29] bg-[#F5F2EE] dark:bg-[#121110] p-1 shrink-0">
                  {(['Standard', 'Editorial', 'Large'] as FontScalePref[]).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => onChangeFontScale(opt)}
                      className={`px-3 py-1.5 rounded-md text-[12.5px] font-semibold transition-colors cursor-pointer ${
                        fontScale === opt
                          ? 'bg-white dark:bg-[#262320] text-[#141414] dark:text-[#F2EFE9] shadow-xs'
                          : 'text-[#6E6860] dark:text-[#969086] hover:text-[#141414] dark:hover:text-[#F2EFE9]'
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
              <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-1.5">
                    <Headphones className="w-3.5 h-3.5 text-[#7D776F]" />
                    <p className="text-[14px] font-bold text-[#141414] dark:text-[#F2EFE9]">
                      Audiobook Playback Speed
                    </p>
                  </div>
                  <p className="text-[12.5px] text-[#756F67] dark:text-[#969086]">
                    Applies immediately to active playback and future audiobooks.
                  </p>
                </div>
                <div className="inline-flex rounded-lg border border-[#D8D3CA] dark:border-[#322E29] bg-[#F5F2EE] dark:bg-[#121110] p-1 shrink-0 tabular-nums">
                  {(['1.0x', '1.25x', '1.5x'] as AudioSpeedPref[]).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => onChangeAudioSpeed(opt)}
                      className={`px-3 py-1.5 rounded-md text-[12.5px] font-semibold transition-colors cursor-pointer ${
                        audioSpeed === opt
                          ? 'bg-white dark:bg-[#262320] text-[#141414] dark:text-[#F2EFE9] shadow-xs'
                          : 'text-[#6E6860] dark:text-[#969086] hover:text-[#141414] dark:hover:text-[#F2EFE9]'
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
              <div className="p-5 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[14px] font-bold text-[#141414] dark:text-[#F2EFE9]">
                      Daily Reading Goal
                    </p>
                    <p className="text-[12.5px] text-[#756F67] dark:text-[#969086]">
                      Tracks your daily pace on the Status dashboard.
                    </p>
                  </div>
                  <span className="font-display text-[20px] font-black text-[#141414] dark:text-[#F2EFE9] tabular-nums">
                    {dailyPageGoal} <span className="text-[12px] font-semibold text-[#756F67] dark:text-[#969086]">pages/day</span>
                  </span>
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
                <div className="flex justify-between text-[11px] text-[#8A847C] tabular-nums">
                  <span>10 pages</span>
                  <span>45 pages</span>
                  <span>80 pages</span>
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* 4. Email Reminders */}
      {showReminders && (
        <section className="rounded-2xl border border-[#E2DDD6] dark:border-[#2A2622] bg-white dark:bg-[#161513] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#EFEBE4] dark:border-[#24211E] flex items-center gap-2.5">
            <Mail className="w-4 h-4 text-[#00A9B5]" />
            <h2 className="font-display text-[17px] font-bold text-[#141414] dark:text-[#F2EFE9]">
              Email Reminders
            </h2>
          </div>

          <div className="p-5 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-[14px] font-bold text-[#141414] dark:text-[#F2EFE9]">
                  Unfinished Book Alerts (Every 2 Days)
                </p>
                <p className="text-[12.5px] text-[#756F67] dark:text-[#969086]">
                  Emails <span className="font-medium text-[#141414] dark:text-[#E5E1DA]">{user.email}</span> with a direct link to your Reading History when a book is unfinished for 2 days.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={readingRemindersEnabled}
                onClick={() => onChangeReadingRemindersEnabled(!readingRemindersEnabled)}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                  readingRemindersEnabled
                    ? 'bg-[#00A9B5]'
                    : 'bg-[#D6D0C6] dark:bg-[#3A352F]'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
                    readingRemindersEnabled ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#EFEBE4] dark:border-[#24211E]">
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
                  <p className="text-[12px] text-[#8A847C]">
                    Test delivery right now for your unfinished books.
                  </p>
                )}
              </div>
              <button
                type="button"
                disabled={sendingReminderNow}
                onClick={onSendReminderNow}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-[#D8D3CA] dark:border-[#34302A] bg-[#FAF8F5] dark:bg-[#1E1C19] text-[12.5px] font-semibold text-[#141414] dark:text-[#F2EFE9] hover:border-[#141414] dark:hover:border-[#F2EFE9] transition-colors cursor-pointer disabled:opacity-50"
              >
                {sendingReminderNow ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                Send Reminder Now
              </button>
            </div>
          </div>
        </section>
      )}

      {/* 5. Support & Account */}
      {showSupportAccount && (
        <section className="space-y-4">
          <SupportContactPanel userName={user.name} userEmail={user.email} />

          <div className="rounded-2xl border border-[#E2DDD6] dark:border-[#2A2622] bg-white dark:bg-[#161513] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[14px] font-bold text-[#141414] dark:text-[#F2EFE9]">
                Account Session
              </p>
              <p className="text-[12.5px] text-[#756F67] dark:text-[#969086] truncate">
                Signed in as {user.email} via {user.provider}
              </p>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center justify-center gap-2 h-9 px-4 rounded-lg border border-[#E2DDD6] dark:border-[#34302A] text-[13px] font-semibold text-[#B91C1C] dark:text-[#F87171] hover:bg-[#FEF2F2] dark:hover:bg-[#2B1717] transition-colors cursor-pointer shrink-0"
            >
              <LogOut className="w-4 h-4" />
              Sign Out
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
