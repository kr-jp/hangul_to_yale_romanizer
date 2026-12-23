// 히스토리 항목 — dom.js renderHistory의 항목 렌더 이식 (설계 문서 §4.8). 카드가 아니라 괘선으로 나뉜 행
// 본문 → 메타 한 줄(방향 · 시각 · sep: · labial: · 글로스·번역 유무) → 태그 + 동작. sep:·labial:는 기술 표기라 하드코딩 유지 (§6)
import { useMemo } from 'react';
import { ArrowRight, Pin, Trash2, X } from 'lucide-react';
import { useI18n } from '@/hooks/useI18n';
import { historyDirection } from '@/lib/storage';
import { Button } from './ui/button';
import { cn } from '@/lib/utils';
import type { HistoryItem } from '@/lib/types';

interface HistoryItemCardProps {
  item: HistoryItem;
  onRestore(): void;
  onTogglePin(): void;
  onDelete(): void;
  onAddTag(tag: string): void;
  onRemoveTag(tag: string): void;
}

// 메타 줄의 한 항목 — 앞 여백 가운데에 구분점(·)을 그린다. 점은 장식이라 읽히지 않게 대체 텍스트를 비운다(/ '')
const META_ITEM = "relative pl-3 before:absolute before:left-1 before:font-sans before:content-['·'_/_'']";

export default function HistoryItemCard({
  item,
  onRestore,
  onTogglePin,
  onDelete,
  onAddTag,
  onRemoveTag,
}: HistoryItemCardProps) {
  const { t, lang } = useI18n();
  // 기록 시각은 UI 언어의 로캘로 (브라우저 로캘이 아니라). 연도는 네 자리(medium)
  const dateFormat = useMemo(
    () => new Intl.DateTimeFormat(lang === 'ja' ? 'ja-JP' : 'ko-KR', { dateStyle: 'medium', timeStyle: 'short' }),
    [lang],
  );
  // id(기록 시각)가 시각으로 읽히지 않는 항목(손으로 고친 저장 데이터 등)은 시각을 비운다 — Intl의 format은 그런 값에 예외를 던진다
  const date = new Date(item.id);
  const direction = historyDirection(item);
  // 첫 줄 80자까지 보여 주고, 그 뒤에 내용이 더 있으면 말줄임표
  // (예전에는 전체가 80자를 넘을 때만 붙여, 짧은 여러 줄 항목은 첫 줄이 전부인 것처럼 보였다)
  const firstLine = (item.text.split(/\r?\n/)[0] || '').slice(0, 80);
  const body = firstLine + (item.text.length > firstLine.length ? '…' : '');

  // window.prompt 그대로 유지 (1:1 보존). 빈 입력·취소는 무시 (§4.8)
  const handleAddTag = () => {
    const tag = window.prompt(t('addTagPrompt'));
    if (tag) onAddTag(tag);
  };

  return (
    <div className="py-3">
      <div className={cn('line-clamp-2 break-all text-md text-foreground', direction === 'y2h' ? 'font-mono' : 'font-sans')}>
        {body}
      </div>
      {/* 구분점은 각 항목의 앞 여백(12px)에 그린다 — 좁은 폭에서 줄이 접혀도 점이 줄 끝에 홀로 남지 않는다
          (줄 머리 항목의 점은 -ml-3으로 바깥에 놓여 overflow-hidden에 잘린다) */}
      <div className="mt-1 overflow-hidden text-xs tabular-nums text-muted-foreground">
        <div className="-ml-3 flex flex-wrap items-center">
          <span className={META_ITEM}>
            <span aria-hidden className="inline-flex items-center gap-1">
              {direction === 'y2h' ? 'Yale' : '한글'}
              <ArrowRight className="size-3" />
              {direction === 'y2h' ? '한글' : 'Yale'}
            </span>
            <span className="sr-only">{direction === 'y2h' ? 'Yale → 한글' : '한글 → Yale'}</span>
          </span>
          {!Number.isNaN(date.getTime()) && <span className={META_ITEM}>{dateFormat.format(date)}</span>}
          <span className={cn(META_ITEM, 'font-mono')}>{'sep:' + (item.opts.sep || '∅')}</span>
          <span className={cn(META_ITEM, 'font-mono')}>{item.opts.labial ? 'labial:on' : 'labial:off'}</span>
          {item.glosses && <span className={META_ITEM}>{t('histGloss')}</span>}
          {item.translations && <span className={META_ITEM}>{t('histTranslation')}</span>}
        </div>
      </div>
      {/* 태그(왼쪽)와 동작(오른쪽)이 한 줄을 나눠 쓴다 — 메타 줄이 동작 버튼에 밀려 접히지 않게 */}
      <div className="mt-2 flex items-start gap-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
          {(item.tags || []).map((tag) => (
            <span
              key={tag}
              className="inline-flex items-center gap-0.5 rounded-sm bg-secondary py-0.5 pl-1.5 pr-0.5 text-xs text-foreground"
            >
              {tag}
              <button
                type="button"
                aria-label={`${t('histRemoveTag')}: ${tag}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onRemoveTag(tag);
                }}
                // 보이는 크기는 16px, 누르는 영역은 사방 4px 넓힌 24px(::after)
                className="relative inline-flex size-4 items-center justify-center rounded-sm text-muted-foreground transition-colors after:absolute after:-inset-1 after:content-[''] hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <X className="size-3" />
              </button>
            </span>
          ))}
          {/* 태그가 없으면 글자를 본문과 같은 세로선에 맞춘다 (버튼 안쪽 여백만큼 당김) */}
          <Button
            variant="ghost"
            size="xs"
            onClick={(e) => {
              e.stopPropagation();
              handleAddTag();
            }}
            className={cn('text-muted-foreground hover:text-foreground', !(item.tags || []).length && '-ml-2')}
          >
            {t('histAddTag')}
          </Button>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Button variant="outline" size="xs" onClick={onRestore}>
            {t('histRestore')}
          </Button>
          <Button
            variant="ghost"
            size="icon-xs"
            onClick={onTogglePin}
            // 이름은 '고정' 그대로 두고 상태는 aria-pressed로 — 이름까지 바뀌면 '고정 해제, 눌림'처럼 거꾸로 읽힌다
            aria-pressed={!!item.pinned}
            aria-label={t('histPin')}
            title={item.pinned ? t('histUnpin') : t('histPin')}
            className={item.pinned ? 'text-primary' : 'text-muted-foreground hover:text-foreground'}
          >
            <Pin className={cn('size-3.5', item.pinned && 'fill-current')} />
          </Button>
          <Button
            variant="ghost"
            size="icon-xs"
            onClick={onDelete}
            aria-label={t('histDelete')}
            title={t('histDelete')}
            className="text-muted-foreground hover:text-foreground"
          >
            <Trash2 className="size-3.5" />
          </Button>
        </div>
      </div>
    </div>
  );
}
