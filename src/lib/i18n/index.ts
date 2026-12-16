import { dictionaries, type Locale, type TranslationKey, uz } from './messages';

export type { Locale, TranslationKey };
export { uz };

export const DEFAULT_LOCALE: Locale = 'uz';

/**
 * Translates a key and interpolates `{placeholder}` variables.
 * Missing keys are returned verbatim so gaps are visible during development
 * without crashing a production page.
 */
export function translate(
  key: TranslationKey | string,
  vars?: Record<string, string | number>,
  locale: Locale = DEFAULT_LOCALE,
): string {
  const dictionary = dictionaries[locale] ?? dictionaries.uz;
  const template = dictionary[key] ?? dictionaries.uz[key] ?? key;
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = vars[name];
    return value === undefined ? match : String(value);
  });
}

/** Server-side helper bound to a locale. */
export function createTranslator(locale: Locale = DEFAULT_LOCALE) {
  return (key: TranslationKey | string, vars?: Record<string, string | number>) =>
    translate(key, vars, locale);
}

export type Translator = ReturnType<typeof createTranslator>;
