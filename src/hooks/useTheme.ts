import { useCallback, useEffect, useState } from 'react';

export type ThemePreference = 'dark' | 'light' | 'system';
export type ColorPalette = 'classic' | 'pdf';

const THEME_STORAGE_KEY = 'dropp_theme_v1';
const PALETTE_STORAGE_KEY = 'dropp_palette_v1';

function getInitialTheme(): ThemePreference {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light' || saved === 'system') {
      return saved;
    }
  } catch {
    // Ignore storage read errors in restricted frames
  }
  return 'dark';
}

function getInitialPalette(): ColorPalette {
  try {
    const saved = localStorage.getItem(PALETTE_STORAGE_KEY);
    if (saved === 'pdf' || saved === 'classic') {
      return saved;
    }
  } catch {
    // Ignore storage read errors
  }
  return 'classic';
}

export function useTheme() {
  const [themePref, setThemePref] = useState<ThemePreference>(getInitialTheme);
  const [palette, setPalette] = useState<ColorPalette>(getInitialPalette);
  const [systemDark, setSystemDark] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return true;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, []);

  const resolvedTheme: 'dark' | 'light' =
    themePref === 'system' ? (systemDark ? 'dark' : 'light') : themePref;

  useEffect(() => {
    const root = document.documentElement;
    if (resolvedTheme === 'dark') {
      root.classList.add('dark');
      root.style.colorScheme = 'dark';
    } else {
      root.classList.remove('dark');
      root.style.colorScheme = 'light';
    }
    root.setAttribute('data-palette', palette);

    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      const darkHex = palette === 'pdf' ? '#040B1B' : '#000000';
      themeMeta.setAttribute('content', resolvedTheme === 'dark' ? darkHex : '#FFFFFF');
    }

    try {
      localStorage.setItem(THEME_STORAGE_KEY, themePref);
      localStorage.setItem(PALETTE_STORAGE_KEY, palette);
    } catch {
      // Ignore storage write errors
    }

    window.dispatchEvent(new CustomEvent('dropp:palette-change', { detail: palette }));
  }, [themePref, resolvedTheme, palette]);

  const togglePalette = useCallback(() => {
    setPalette((prev) => (prev === 'pdf' ? 'classic' : 'pdf'));
  }, []);

  return {
    themePref,
    resolvedTheme,
    setThemePref,
    palette,
    setPalette,
    togglePalette,
  };
}
