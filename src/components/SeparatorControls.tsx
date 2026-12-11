// 구분자 컨트롤 — 칩 6개 + maxLength=1 직접 입력 (설계 문서 §1, §4.12)
// 칩은 ToggleGroup 대신 버튼 사용: Radix ToggleGroup은 value=''(∅ 칩)를 비선택과 구분하지 못함
import { useI18n } from '@/hooks/useI18n';
import { Input } from './ui/input';
import { cn } from '@/lib/utils';

const SEP_CHIPS = ['', ' ', '·', '-', '.', '/'] as const;

function displaySep(c: string): string {
  if (c === '') return '∅';
  if (c === ' ') return '␣';
  return c;
}

interface SeparatorControlsProps {
  sepChar: string;
  onSepChange(v: string): void;
}

export default function SeparatorControls({ sepChar, onSepChange }: SeparatorControlsProps) {
  const { t } = useI18n();
  const effective = (sepChar || '').slice(0, 1);

  return (
    <div className="flex items-center gap-2">
      {/* 세그먼트(ui/toggle-group)와 같은 문법 — 이웃과 1px 선을 겹치고(-ml-px), 선택 칩은 잉크 선을 위로 올린다(z-10) */}
      <div className="flex" role="group" aria-label={t('labelSep')}>
        {SEP_CHIPS.map((c) => (
          <button
            key={displaySep(c)}
            type="button"
            onClick={() => onSepChange(c)}
            className={cn(
              'inline-flex h-8 min-w-8 items-center justify-center border border-input px-2 font-mono text-md transition-colors -ml-px first:ml-0 first:rounded-l-md last:rounded-r-md focus-visible:z-20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
              c === effective
                ? 'z-10 border-primary bg-secondary text-foreground'
                : 'text-muted-foreground hover:bg-accent hover:text-foreground',
            )}
            aria-pressed={c === effective}
          >
            {displaySep(c)}
          </button>
        ))}
      </div>
      {/* 칩에 없는 글자는 직접 입력 — 지금 값은 선택된 칩이나 이 칸이 보여 준다 */}
      <Input
        value={sepChar}
        maxLength={1}
        placeholder={t('sepPlaceholder')}
        onChange={(e) => onSepChange(e.target.value)}
        aria-label={t('labelSep')}
        className="h-8 w-12 text-center font-mono"
      />
    </div>
  );
}
