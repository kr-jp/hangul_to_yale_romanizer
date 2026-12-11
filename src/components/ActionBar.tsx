// 내보내기 바 — 무엇을 내보낼지: 형식 세그먼트 + 출력 스위치(예문 번호·탭 구분) / 동작(URL 공유·백업 | 다운로드·복사)
// Stage 3에서는 복사·형식 칩만 동작. 다운로드/백업/공유 핸들러는 Stage 4C에서 구현 (설계 문서 §1, §7)
import { CopyIcon } from 'lucide-react';
import { Button } from './ui/button';
import { Label } from './ui/label';
import { Switch } from './ui/switch';
import { ToggleGroup, ToggleGroupItem } from './ui/toggle-group';
import { Tooltip, TooltipContent, TooltipTrigger } from './ui/tooltip';
import { useI18n } from '@/hooks/useI18n';
import type { OutputFormat } from '@/lib/types';

// 형식 칩 라벨 하드코딩 유지 (설계 문서 §6)
// Gloss(TSV) 칩은 사용자 결정(2026-06-12)으로 제거 — グロス編集 ON이면 Plain 등에 글로스 행이
// 자동 포함되고, 복사 시 탭 치환이 TSV를 대체하므로 중복 기능. 내부 'gloss' 형식은 lib에 유지
const FORMAT_ITEMS: ReadonlyArray<{ value: OutputFormat; label: string }> = [
  { value: 'plain', label: 'Plain' },
  { value: 'latex', label: 'LaTeX' },
  { value: 'markdown', label: 'Markdown' },
];

interface ActionBarProps {
  format: OutputFormat;
  numbered: boolean;
  tabCopy: boolean;
  onFormatChange(f: OutputFormat): void;
  onOptionChange(patch: Partial<{ numbered: boolean; tabCopy: boolean }>): void;
  onCopy(): void;
  onDownload(): void;
  onBackup(): void;
  onShare(): void;
}

export default function ActionBar({
  format,
  numbered,
  tabCopy,
  onFormatChange,
  onOptionChange,
  onCopy,
  onDownload,
  onBackup,
  onShare,
}: ActionBarProps) {
  const { t } = useI18n();

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border px-3 py-2">
      {/* md 미만: 캡션 + 형식 세그먼트가 한 줄을 다 쓴다 (세그먼트가 남는 폭을 채움) */}
      <div className="flex items-center gap-2 max-md:w-full">
        <span className="whitespace-nowrap text-sm text-muted-foreground">{t('labelFormat')}</span>
        <ToggleGroup
          className="max-md:flex-1"
          type="single"
          value={format}
          onValueChange={(v) => {
            // 활성 칩 재클릭(빈 value)·동일 형식은 무시 (원본 dom.js와 동일)
            if (FORMAT_ITEMS.some((f) => f.value === v) && v !== format) {
              onFormatChange(v as OutputFormat);
            }
          }}
          aria-label={t('labelFormat')}
        >
          {FORMAT_ITEMS.map((f) => (
            <ToggleGroupItem key={f.value} value={f.value} className="max-md:flex-1">
              {f.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      <div className="flex items-center gap-2">
        <Switch id="optNumbered" checked={numbered} onCheckedChange={(v) => onOptionChange({ numbered: v })} />
        <Label htmlFor="optNumbered" className="cursor-pointer whitespace-nowrap">
          {t('labelExampleNum')}
        </Label>
      </div>
      {/* タブ区切り — 복사 시 공백→탭 치환 (기본 ON). OFF면 공백 유지. 영속화 (2026-06-12) */}
      <div className="flex items-center gap-2">
        <Switch id="optTabCopy" checked={tabCopy} onCheckedChange={(v) => onOptionChange({ tabCopy: v })} />
        <Label htmlFor="optTabCopy" className="cursor-pointer whitespace-nowrap">
          {t('labelTabCopy')}
        </Label>
      </div>
      {/* 동작 — 약한 것에서 강한 것 순으로 놓아 주 버튼이 작업대의 맨 끝(데스크톱은 오른쪽 끝, 모바일은 맨 아래)에 온다.
          보이는 순서 = DOM 순서 = Tab 순서. 구분선이 이 무리 안에 있어 줄이 바뀌어도 함께 움직인다.
          아이콘은 주 버튼에만 — 나머지 셋은 글자만이라야 ja 라벨로도 한 줄(1024px 이상)·모바일 3칸에 들어간다.
          md 미만: URL 공유·백업·다운로드가 3칸(셋 다 같은 외곽선), 그 아래 복사가 풀폭 한 줄 */}
      <div className="ml-auto flex items-center gap-2 max-md:ml-0 max-md:grid max-md:w-full max-md:grid-cols-3">
        <Button variant="ghost" className="px-2 max-md:border max-md:border-input" onClick={onShare}>
          {t('labelShare')}
        </Button>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" className="px-2 max-md:border max-md:border-input" onClick={onBackup}>
              {t('labelBackup')}
            </Button>
          </TooltipTrigger>
          <TooltipContent>{t('backupTooltip')}</TooltipContent>
        </Tooltip>
        <div aria-hidden className="h-4 w-px bg-border max-md:hidden" />
        <Button variant="outline" className="max-md:px-2" onClick={onDownload}>
          {t('labelDownload')}
        </Button>
        <Button className="max-md:col-span-3 max-md:h-10" onClick={onCopy}>
          <CopyIcon />
          {t('copyBtn')}
        </Button>
      </div>
    </div>
  );
}
