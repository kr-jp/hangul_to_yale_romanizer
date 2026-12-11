import { Toaster as Sonner, type ToasterProps } from 'sonner';

function Toaster(props: ToasterProps) {
  const isDark =
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
  return (
    <Sonner
      theme={isDark ? 'dark' : 'light'}
      position="bottom-center"
      toastOptions={{
        // 알림 문장도 안내문과 같은 줄바꿈 규칙으로 — 한국어 어절(사용자가 넣은 한글 표기 포함)이 중간에서 끊기지 않게
        classNames: { title: 'wrap-prose', description: 'wrap-prose' },
        style: {
          background: 'var(--card)',
          color: 'var(--card-foreground)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--radius)',
          boxShadow: 'var(--elevation-float)',
          fontSize: '0.8125rem',
        },
      }}
      {...props}
    />
  );
}

export { Toaster };
