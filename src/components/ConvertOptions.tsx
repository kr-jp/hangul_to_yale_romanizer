// 변환 스위치 — 작업대 툴바에서 방향 세그먼트 뒤에 놓인다 (어떻게 변환할지)
// 툴바(flex-wrap)의 항목으로 하나씩 놓이도록 Fragment로 반환한다 — 좁은 폭에서 스위치 단위로 줄이 바뀐다.
// sepEnabled 스위치는 y2h에서 숨김. SeparatorControls는 h2y && sepEnabled일 때만 표시 (§4.10, §4.12)
// keepHyphens(형태소 경계 '-' 표시) 스위치는 y2h에서만 표시 (2026-10-10)
// 출력 스위치(예문 번호·탭 구분)는 ActionBar, 보기 스위치(나란히 보기·글로스·번역 편집)는 InterlinearPanel,
// y2h의 입력 규칙 버튼은 입력 칸 라벨 줄(IOPanels의 inputAction)에 있다
import { Switch } from './ui/switch';
import { Label } from './ui/label';
import SeparatorControls from './SeparatorControls';
import { useI18n } from '@/hooks/useI18n';
import type { Direction } from '@/lib/types';

type ConvertOptionPatch = Partial<{
  labial: boolean;
  sepEnabled: boolean;
  sepChar: string;
  keepHyphens: boolean;
}>;

interface ConvertOptionsProps {
  direction: Direction;
  labial: boolean;
  sepEnabled: boolean;
  sepChar: string;
  keepHyphens: boolean;
  onChange(patch: ConvertOptionPatch): void;
}

export default function ConvertOptions({
  direction,
  labial,
  sepEnabled,
  sepChar,
  keepHyphens,
  onChange,
}: ConvertOptionsProps) {
  const { t } = useI18n();

  const showSep = direction === 'h2y';

  return (
    <>
      <div className="flex items-center gap-2">
        <Switch id="optLabial" checked={labial} onCheckedChange={(v) => onChange({ labial: v })} />
        <Label htmlFor="optLabial" className="cursor-pointer whitespace-nowrap">
          {t('labelLabial')}
        </Label>
      </div>
      {showSep ? (
        <>
          <div className="flex items-center gap-2">
            <Switch
              id="optSepEnable"
              checked={sepEnabled}
              onCheckedChange={(v) => onChange({ sepEnabled: v })}
            />
            <Label htmlFor="optSepEnable" className="cursor-pointer whitespace-nowrap">
              {t('labelSep')}
            </Label>
          </div>
          {/* 켜면 같은 줄에 이어서 — 스위치와 따로 놓인 항목이라, 자리가 모자라면 스위치는 그대로 있고 칩만 다음 줄로 간다 */}
          {sepEnabled && <SeparatorControls sepChar={sepChar} onSepChange={(v) => onChange({ sepChar: v })} />}
        </>
      ) : (
        <div className="flex items-center gap-2">
          <Switch
            id="optKeepHyphens"
            checked={keepHyphens}
            onCheckedChange={(v) => onChange({ keepHyphens: v })}
          />
          <Label htmlFor="optKeepHyphens" className="cursor-pointer whitespace-nowrap">
            {t('labelKeepHyphens')}
          </Label>
        </div>
      )}
    </>
  );
}
