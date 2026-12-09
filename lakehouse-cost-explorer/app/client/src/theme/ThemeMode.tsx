import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

const KEY = 'ce-theme-mode';
const Ctx = createContext<{ isDark: boolean; toggle: () => void }>({ isDark: false, toggle: () => {} });

export function ThemeModeProvider({ children }: { children: (isDark: boolean) => ReactNode }) {
  const [isDark, setDark] = useState(() => {
    const saved = localStorage.getItem(KEY);
    return saved ? saved === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
  });
  useEffect(() => {
    localStorage.setItem(KEY, isDark ? 'dark' : 'light');
    document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
    document.documentElement.classList.toggle('dark', isDark);
  }, [isDark]);
  const toggle = useCallback(() => setDark((d) => !d), []);
  return <Ctx.Provider value={{ isDark, toggle }}>{children(isDark)}</Ctx.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export const useThemeMode = () => useContext(Ctx);
