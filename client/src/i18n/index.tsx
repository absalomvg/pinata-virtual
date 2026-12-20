import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { PinataPresetMeta } from '../host/pinataPresets';
import {
  PINATA_PRESETS_EN,
  SERVER_ERROR_EN,
  TRANSLATIONS,
  type Locale,
  type TranslationKey,
} from './translations';

export type { Locale, TranslationKey };

const STORAGE_KEY = 'pinata_virtual_locale';

function isLocale(value: string | null | undefined): value is Locale {
  return value === 'es' || value === 'en';
}

export function getStoredLocale(): Locale {
  if (typeof window === 'undefined') return 'es';
  try {
    const queryLang = new URLSearchParams(window.location.search).get('lang')?.toLowerCase();
    if (isLocale(queryLang)) {
      window.localStorage.setItem(STORAGE_KEY, queryLang);
      return queryLang;
    }
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (isLocale(stored)) return stored;
  } catch {
    // Ignore storage errors (private browsing, etc.)
  }
  return 'es';
}

function formatMessage(template: string, vars?: Record<string, string | number>): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (_match, key: string) =>
    key in vars ? String(vars[key]) : `{${key}}`,
  );
}

interface I18nContextValue {
  locale: Locale;
  setLocale: (next: Locale) => void;
  toggleLocale: () => void;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
  translateServerError: (raw?: string | null) => string;
  getPresetText: (preset: PinataPresetMeta) => { name: string; subtitle: string };
}

const I18nContext = createContext<I18nContextValue | null>(null);

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [locale, setLocaleState] = useState<Locale>(() => getStoredLocale());

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const toggleLocale = useCallback(() => {
    setLocaleState((prev) => {
      const next: Locale = prev === 'es' ? 'en' : 'es';
      try {
        window.localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.title = TRANSLATIONS[locale]['app.title'];
  }, [locale]);

  const t = useCallback(
    (key: TranslationKey, vars?: Record<string, string | number>) =>
      formatMessage(TRANSLATIONS[locale][key], vars),
    [locale],
  );

  const translateServerError = useCallback(
    (raw?: string | null) => {
      if (!raw) return '';
      if (locale === 'en') {
        return SERVER_ERROR_EN[raw] ?? raw;
      }
      return raw;
    },
    [locale],
  );

  const getPresetText = useCallback(
    (preset: PinataPresetMeta) => {
      if (locale === 'en') {
        const en = PINATA_PRESETS_EN[preset.id];
        if (en) return en;
      }
      return { name: preset.name, subtitle: preset.subtitle };
    },
    [locale],
  );

  const value = useMemo(
    () => ({ locale, setLocale, toggleLocale, t, translateServerError, getPresetText }),
    [locale, setLocale, toggleLocale, t, translateServerError, getPresetText],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error('useI18n must be used within a LanguageProvider');
  }
  return ctx;
}
