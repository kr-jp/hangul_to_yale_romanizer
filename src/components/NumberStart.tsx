// 시작 번호 — 논문의 예문 번호를 이어서 붙일 때. 예문 번호를 켜면 출력 칸 라벨 줄의 오른쪽 끝, 결과의 첫 번호 위에 나타난다
// (내보내기 바의 스위치 옆에 두면 ja 라벨에서 바가 두 줄이 되어 복사 버튼이 밀린다)
import { useState } from 'react';
import { Input } from './ui/input';
import { useI18n } from '@/hooks/useI18n';

interface NumberStartProps {
  value: number;
  onChange(n: number): void;
}

export default function NumberStart({ value, onChange }: NumberStartProps) {
  const { t } = useI18n();
  // 치는 동안은 친 글자를 그대로 보인다 — 일본어 IME는 숫자를 전각으로 조합하므로 그때마다 고치면 조합이 깨진다.
  // 결과에는 치는 대로 반영하고, 비어 있거나 번호가 아니면 직전 번호를 쓴다. 칸을 벗어나면 쓰이고 있는 번호를 보인다
  const [typed, setTyped] = useState<string | null>(null);

  return (
    <label className="flex items-center gap-1.5 whitespace-nowrap text-xs text-muted-foreground">
      {t('labelNumberStart')}
      <Input
        value={typed ?? value}
        onChange={(e) => {
          setTyped(e.target.value);
          const n = Number(e.target.value.normalize('NFKC'));
          if (Number.isInteger(n) && n > 0) onChange(n);
        }}
        onFocus={(e) => e.target.select()}
        onBlur={() => setTyped(null)}
        inputMode="numeric"
        maxLength={4}
        autoComplete="off"
        className="h-6 w-12 bg-background px-1 text-center text-foreground md:text-sm"
      />
    </label>
  );
}
