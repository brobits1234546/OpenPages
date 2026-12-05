import { GoogleGenAI, Type } from '@google/genai';
import { readServerEnv } from './auth.ts';

export const TRANSLATION_TARGET_LANGUAGES: Record<
  string,
  { name: string; nativeName: string }
> = {
  spa: { name: 'Spanish', nativeName: 'Español' },
  fre: { name: 'French', nativeName: 'Français' },
  ger: { name: 'German', nativeName: 'Deutsch' },
  amh: { name: 'Amharic', nativeName: 'አማርኛ' },
  ara: { name: 'Arabic', nativeName: 'العربية' },
  por: { name: 'Portuguese', nativeName: 'Português' },
  ita: { name: 'Italian', nativeName: 'Italiano' },
  jpn: { name: 'Japanese', nativeName: '日本語' },
  rus: { name: 'Russian', nativeName: 'Русский' },
  chi: { name: 'Chinese', nativeName: '中文' },
  hin: { name: 'Hindi', nativeName: 'हिन्दी' },
  kor: { name: 'Korean', nativeName: '한국어' },
  swa: { name: 'Swahili', nativeName: 'Kiswahili' },
};

function getGeminiClient(): GoogleGenAI {
  const apiKey = readServerEnv('GEMINI_API_KEY');
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'Translation engine is not configured. Add GEMINI_API_KEY in Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function isSupportedTranslationLang(lang: string): boolean {
  return Object.prototype.hasOwnProperty.call(
    TRANSLATION_TARGET_LANGUAGES,
    lang.trim().toLowerCase()
  );
}

export async function translateBookDetailsWithGemini(input: {
  targetLang: string;
  title: string;
  subtitle: string;
  description: string;
  firstSentence: string;
  excerpts: Array<{ text: string; comment?: string }>;
}): Promise<{
  title: string;
  subtitle: string;
  description: string;
  firstSentence: string;
  excerpts: Array<{ text: string; comment?: string }>;
}> {
  const meta = TRANSLATION_TARGET_LANGUAGES[input.targetLang];
  if (!meta) {
    throw new Error('Unsupported target language.');
  }

  const ai = getGeminiClient();
  const excerptTexts = input.excerpts.slice(0, 4).map((ex) => ex.text);

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: JSON.stringify({
      title: input.title,
      subtitle: input.subtitle,
      description: input.description,
      firstSentence: input.firstSentence,
      excerpts: excerptTexts,
    }),
    config: {
      systemInstruction: `You are a literary translator. Translate the provided book metadata and passages accurately and naturally into ${meta.name} (${meta.nativeName}). Preserve literary tone, proper names where appropriate, and keep empty strings empty. Return valid JSON matching the schema.`,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          subtitle: { type: Type.STRING },
          description: { type: Type.STRING },
          firstSentence: { type: Type.STRING },
          excerpts: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
        required: ['title', 'subtitle', 'description', 'firstSentence', 'excerpts'],
      },
    },
  });

  const rawText = (response.text ?? '{}').trim();
  const parsed = JSON.parse(rawText) as {
    title?: string;
    subtitle?: string;
    description?: string;
    firstSentence?: string;
    excerpts?: string[];
  };

  const translatedExcerpts = input.excerpts.slice(0, 4).map((orig, idx) => ({
    text:
      typeof parsed.excerpts?.[idx] === 'string' && parsed.excerpts[idx].trim()
        ? parsed.excerpts[idx].trim()
        : orig.text,
    comment: orig.comment,
  }));

  return {
    title:
      typeof parsed.title === 'string' && parsed.title.trim()
        ? parsed.title.trim()
        : input.title,
    subtitle:
      typeof parsed.subtitle === 'string' ? parsed.subtitle.trim() : input.subtitle,
    description:
      typeof parsed.description === 'string' && parsed.description.trim()
        ? parsed.description.trim()
        : input.description,
    firstSentence:
      typeof parsed.firstSentence === 'string' && parsed.firstSentence.trim()
        ? parsed.firstSentence.trim()
        : input.firstSentence,
    excerpts: translatedExcerpts,
  };
}

export async function translatePassageBlocksWithGemini(input: {
  targetLang: string;
  blocks: string[];
}): Promise<string[]> {
  const meta = TRANSLATION_TARGET_LANGUAGES[input.targetLang];
  if (!meta) {
    throw new Error('Unsupported target language.');
  }

  const cleanBlocks = input.blocks.slice(0, 40);
  if (cleanBlocks.length === 0) return [];

  const ai = getGeminiClient();
  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: JSON.stringify({ blocks: cleanBlocks }),
    config: {
      systemInstruction: `You are a literary book translator. Translate each string in the "blocks" array into ${meta.name} (${meta.nativeName}) while preserving exact array length, order, and paragraph clarity. Return valid JSON matching the schema.`,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          blocks: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
        required: ['blocks'],
      },
    },
  });

  const rawText = (response.text ?? '{}').trim();
  const parsed = JSON.parse(rawText) as { blocks?: string[] };
  if (!Array.isArray(parsed.blocks)) {
    throw new Error('Translation response was incomplete.');
  }

  return cleanBlocks.map((orig, idx) => {
    const t = parsed.blocks?.[idx];
    return typeof t === 'string' && t.trim() ? t.trim() : orig;
  });
}
