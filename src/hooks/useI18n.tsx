// i18n 훅 + Provider — UI 문자열은 messages.json에 둔다. 두 언어에서 같은 것(제목, 변환 방향, 형식 이름, 푸터 등)은 컴포넌트에 바로 적는다
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import messages from '@/i18n/messages.json';
import { readLang, writeLang } from '@/lib/storage';
import type { Lang } from '@/lib/types';

export type MessageKey = keyof (typeof messages)['ja'];

interface I18nContextValue {
  lang: Lang;
  t: (key: MessageKey) => string;
  toggleLang: () => void; // ja ⇄ ko, yaleLangV1 저장, document.documentElement.lang 갱신
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>(() => readLang());

  // 저장 + <html lang> 갱신 (처음 열 때 포함)
  useEffect(() => {
    writeLang(lang);
    document.documentElement.lang = lang;
  }, [lang]);

  const value = useMemo<I18nContextValue>(
    () => ({
      lang,
      t: (key) => messages[lang][key] ?? messages.ja[key],
      toggleLang: () => setLang((prev) => (prev === 'ja' ? 'ko' : 'ja')),
    }),
    [lang],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used within <I18nProvider>');
  return ctx;
}
