// 히스토리 드로어 — dom.js renderHistory/renderTagFilter의 1:1 이식 (설계 문서 §4.8)
// 검색어·활성태그는 컴포넌트 로컬 state. Sheet(modal)로 내부 클릭 시 닫힘 버그를 구조적으로 차단
// '모두 삭제'는 2단계 확인 (한 번 누르면 확인 문구로 바뀌고, 4초 안에 다시 눌러야 삭제)
import { useEffect, useRef, useState } from 'react';
import { useI18n } from '@/hooks/useI18n';
import { useHistory } from '@/hooks/useHistory';
import HistoryItemCard from './HistoryItemCard';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetCloseButton } from './ui/sheet';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { cn } from '@/lib/utils';
import type { HistoryItem } from '@/lib/types';

export interface HistoryDrawerProps {
  open: boolean;
  onOpenChange(o: boolean): void;
  onRestore(item: HistoryItem): void;
}

export default function HistoryDrawer({ open, onOpenChange, onRestore }: HistoryDrawerProps) {
  const { t } = useI18n();
  const { items, allTags, refresh, togglePin, remove, clear, addTag, removeTag } = useHistory();
  const [query, setQuery] = useState('');
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const confirmTimer = useRef<number | undefined>(undefined);

  // 열 때마다 localStorage에서 다시 읽기 (디바운스 자동 기록분 반영 — 원본 openHist 시 renderHistory와 동일)
  useEffect(() => {
    if (open) refresh();
    setConfirmClear(false);
  }, [open, refresh]);

  useEffect(() => () => window.clearTimeout(confirmTimer.current), []);

  // 검색 부분일치 + 태그 단일 필터 AND 결합 (§4.8)
  const q = query.trim().toLowerCase();
  const filtered = items.filter((h) => {
    if (activeTag && !(h.tags || []).includes(activeTag)) return false;
    if (q && !h.text.toLowerCase().includes(q)) return false;
    return true;
  });

  // 모두 삭제: 첫 클릭은 확인 요청, 확인 상태에서 다시 누르면 히스토리 비우기 + 검색어·활성태그 리셋 (§4.8)
  const handleClear = () => {
    window.clearTimeout(confirmTimer.current);
    if (!confirmClear) {
      setConfirmClear(true);
      confirmTimer.current = window.setTimeout(() => setConfirmClear(false), 4000);
      return;
    }
    setConfirmClear(false);
    clear();
    setQuery('');
    setActiveTag(null);
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        aria-describedby={undefined}
        // 태그를 적다가 누른 Esc는 그 칸만 닫는다
        onEscapeKeyDown={(e) => {
          if (e.target instanceof HTMLInputElement && e.target.name === 'tag') e.preventDefault();
        }}
      >
        <SheetHeader>
          <SheetTitle>{t('ttlHist')}</SheetTitle>
          <SheetCloseButton aria-label={t('closeHist')} />
        </SheetHeader>
        <div className="space-y-3 border-b border-border px-4 py-3">
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('histSearchPlaceholder')}
            aria-label={t('histSearchPlaceholder')}
          />
          {allTags.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {allTags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveTag((prev) => (prev === tag ? null : tag));
                  }}
                  aria-pressed={tag === activeTag}
                  className={cn(
                    // 구분자 칩과 같은 문법: 선택 = 잉크 선 + 옅은 틴트 (채우지 않는다)
                    'h-8 max-w-full truncate rounded-md border px-3 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                    tag === activeTag
                      ? 'border-primary bg-secondary text-foreground'
                      : 'border-input text-muted-foreground hover:bg-accent hover:text-foreground',
                  )}
                >
                  {tag}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="flex-1 divide-y divide-border overflow-y-auto px-4">
          {items.length === 0 ? (
            <p className="py-3 text-sm text-muted-foreground">{t('emptyHist')}</p>
          ) : filtered.length === 0 ? (
            <p className="py-3 text-sm text-muted-foreground">{t('noMatch')}</p>
          ) : (
            filtered.map((item) => (
              <HistoryItemCard
                key={item.id}
                item={item}
                onRestore={() => onRestore(item)}
                onTogglePin={() => togglePin(item.id)}
                onDelete={() => remove(item.id)}
                onAddTag={(tag) => addTag(item.id, tag)}
                onRemoveTag={(tag) => removeTag(item.id, tag)}
              />
            ))
          )}
        </div>
        {items.length > 0 && (
          <div className="flex items-center border-t border-border px-4 py-3">
            {/* ghost일 때만 버튼 안쪽 여백만큼 당겨 글자를 본문 글줄에 맞춘다(확인 상태는 채운 상자가 글줄에) */}
            <Button
              variant={confirmClear ? 'destructive' : 'ghost'}
              onClick={handleClear}
              className={confirmClear ? undefined : '-ml-3'}
            >
              {confirmClear ? t('confirmClearHist') : t('clearHist')}
            </Button>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
