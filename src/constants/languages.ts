export interface BookTranslationLanguage {
  code: string;
  label: string;
  nativeLabel: string;
  proOnly: boolean;
}

export const TRANSLATION_LANGUAGES: readonly BookTranslationLanguage[] = [
  { code: 'eng', label: 'English', nativeLabel: 'Original', proOnly: false },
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
  { code: 'hin', label: 'Hindi', nativeLabel: 'हिन्दी', proOnly: true },
  { code: 'kor', label: 'Korean', nativeLabel: '한국어', proOnly: true },
  { code: 'swa', label: 'Swahili', nativeLabel: 'Kiswahili', proOnly: true },
];

export function getTranslationLanguageMeta(code: string): BookTranslationLanguage {
  return (
    TRANSLATION_LANGUAGES.find((item) => item.code === code) ??
    TRANSLATION_LANGUAGES[0]
  );
}
