// 헤더 — h1/sub 하드코딩 유지 (설계 문서 §6), 테마·언어는 내부 훅 사용 (§1)
// 한 줄 48px, 모든 폭에서 상단 고정. 변환 방향 세그먼트는 작업대 툴바에 있다
import { ArrowLeftRightIcon, MoonIcon, SunIcon } from 'lucide-react';
import { Button } from './ui/button';
import { useI18n } from '@/hooks/useI18n';
import { useTheme } from '@/hooks/useTheme';
import type { Direction } from '@/lib/types';

interface HeaderProps {
  direction: Direction; // 사전 버튼 표시 여부에만 쓴다
  onOpenHistory(): void;
  onOpenRef(): void;
  dictCount: number; // 저장된 사용자 사전 항목 수 (버튼에 표시)
  onOpenDict(): void;
}

export default function Header({ direction, onOpenHistory, onOpenRef, dictCount, onOpenDict }: HeaderProps) {
  const { t, toggleLang } = useI18n();
  const { theme, toggle } = useTheme();

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background">
      {/* 본문 열(max-w-5xl)과 좌우 끝을 맞춘다. -mb-px: 아래 괘선 1px까지 합쳐 48px (버튼은 위 8px·아래 괘선 포함 8px).
          360px까지 한 줄이고, 그보다 좁으면 두 줄로 접힌다 */}
      <div className="mx-auto -mb-px flex min-h-12 max-w-5xl flex-wrap items-center gap-x-2 gap-y-1 px-4 py-2 sm:gap-x-4">
        <div className="flex items-baseline gap-3">
          {/* 양방향 화살표는 아이콘 — 읽히는 이름은 원래 문자열 그대로 */}
          <h1 className="flex items-center gap-1 whitespace-nowrap text-md font-semibold" aria-label="한글 ↔ Yale">
            한글
            <ArrowLeftRightIcon className="size-3.5" aria-hidden />
            Yale
          </h1>
          <p className="hidden whitespace-nowrap text-sm text-muted-foreground lg:block">
            Yale romanization for Korean linguistics
          </p>
        </div>
        {/* 좁은 화면: 버튼 여백·간격을 줄이고 짧은 라벨을 써서 한 줄에 들어가게 — 읽히는 이름(aria-label)은 긴 이름 그대로.
            -mr-2: 마지막 아이콘(16px, 32px 버튼의 가운데)의 오른쪽 끝을 본문 열의 오른쪽 끝에 맞춘다 */}
        <div className="-mr-2 ml-auto flex items-center sm:gap-1">
          {/* 사용자 사전은 Yale→한글 전용 (2026-10). 오른쪽 정렬 무리의 맨 앞이라 생기고 사라져도 다른 버튼이 움직이지 않는다 */}
          {direction === 'y2h' && (
            <Button
              variant="ghost"
              className="gap-1 px-2 sm:px-3"
              onClick={onOpenDict}
              aria-haspopup="dialog"
              aria-label={t('openDict')}
              title={t('openDict')}
            >
              {t('openDictShort')}
              {dictCount > 0 && (
                <span className="hidden text-xs tabular-nums text-muted-foreground sm:inline">{dictCount}</span>
              )}
            </Button>
          )}
          <Button
            variant="ghost"
            className="px-2 sm:px-3"
            onClick={onOpenHistory}
            aria-haspopup="dialog"
            aria-label={t('openHist')}
          >
            <span className="sm:hidden">{t('openHistShort')}</span>
            <span className="max-sm:hidden">{t('openHist')}</span>
          </Button>
          <Button
            variant="ghost"
            className="px-2 sm:px-3"
            onClick={onOpenRef}
            aria-haspopup="dialog"
            aria-label={t('openRef')}
          >
            <span className="sm:hidden">{t('openRefShort')}</span>
            <span className="max-sm:hidden">{t('openRef')}</span>
          </Button>
          <div aria-hidden className="mx-1 h-4 w-px bg-border max-sm:hidden" />
          <Button
            variant="ghost"
            size="icon"
            onClick={toggle}
            aria-pressed={theme === 'dark'}
            aria-label={t('toggleTheme')}
            title={t('toggleTheme')}
          >
            {theme === 'light' ? <SunIcon /> : <MoonIcon />}
          </Button>
          <Button variant="ghost" className="px-2 sm:px-3" onClick={toggleLang}>
            {t('langToggle')}
          </Button>
          <a
            className="inline-flex size-8 items-center justify-center rounded-md transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            href="https://github.com/kr-jp/hangul_to_yale_romanizer"
            target="_blank"
            rel="noopener"
            aria-label="GitHub repository"
            title="GitHub"
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
              <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.55 0-.27-.01-1.18-.02-2.14-3.2.7-3.87-1.36-3.87-1.36-.52-1.32-1.27-1.67-1.27-1.67-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.18 1.76 1.18 1.02 1.75 2.68 1.24 3.34.95.1-.74.4-1.24.72-1.53-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.29 1.18-3.1-.12-.29-.51-1.46.11-3.05 0 0 .96-.31 3.15 1.18.91-.25 1.89-.38 2.86-.39.97.01 1.95.14 2.86.39 2.18-1.49 3.14-1.18 3.14-1.18.62 1.59.23 2.76.11 3.05.74.81 1.18 1.84 1.18 3.1 0 4.42-2.69 5.39-5.26 5.68.41.36.78 1.05.78 2.12 0 1.53-.01 2.77-.01 3.14 0 .31.21.67.8.55C20.71 21.39 24 17.07 24 12 24 5.65 18.85.5 12 .5z" />
            </svg>
          </a>
        </div>
      </div>
    </header>
  );
}
