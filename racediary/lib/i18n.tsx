'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export type Lang = 'en' | 'pl';
export type Theme = 'dark' | 'light';

/** Pick the string for a language. Strings live next to the UI that uses them: tr(lang, 'Days on snow', 'Dni na śniegu'). */
export const tr = (lang: Lang, en: string, pl: string) => (lang === 'pl' ? pl : en);

interface Prefs {
  lang: Lang;
  theme: Theme;
  setLang: (l: Lang) => void;
  setTheme: (t: Theme) => void;
  t: (en: string, pl: string) => string;
  locale: string;
}
const Ctx = createContext<Prefs | null>(null);

function initialLang(): Lang {
  if (typeof window === 'undefined') return 'en';
  const s = localStorage.getItem('rd.lang');
  if (s === 'en' || s === 'pl') return s;
  return (navigator.language || '').toLowerCase().startsWith('pl') ? 'pl' : 'en';
}
function initialTheme(): Theme {
  if (typeof window === 'undefined') return 'dark';
  const s = localStorage.getItem('rd.theme');
  return s === 'light' ? 'light' : 'dark';
}

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>('en');
  const [theme, setThemeState] = useState<Theme>('dark');
  useEffect(() => { setLangState(initialLang()); setThemeState(initialTheme()); }, []);
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    document.documentElement.style.colorScheme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#050506' : '#f5f5f7');
  }, [theme]);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  const setLang = useCallback((l: Lang) => { localStorage.setItem('rd.lang', l); setLangState(l); }, []);
  const setTheme = useCallback((t: Theme) => { localStorage.setItem('rd.theme', t); setThemeState(t); }, []);
  const value = useMemo<Prefs>(() => ({
    lang, theme, setLang, setTheme,
    t: (en: string, pl: string) => (lang === 'pl' ? pl : en),
    locale: lang === 'pl' ? 'pl-PL' : 'en-GB',
  }), [lang, theme, setLang, setTheme]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePrefs(): Prefs {
  const c = useContext(Ctx);
  if (!c) throw new Error('PrefsProvider missing');
  return c;
}
export const useT = () => usePrefs().t;
