// 변환 방향 세그먼트 — 라벨 하드코딩 유지 (설계 문서 §6), 활성 버튼 재클릭(빈 value)은 무시
import { ArrowRightIcon } from 'lucide-react';
import { ToggleGroup, ToggleGroupItem } from './ui/toggle-group';
import { useI18n } from '@/hooks/useI18n';
import type { Direction } from '@/lib/types';

interface DirectionToggleProps {
  value: Direction;
  onChange(d: Direction): void;
}

export default function DirectionToggle({ value, onChange }: DirectionToggleProps) {
  const { t } = useI18n();
  return (
    // md 미만에서는 툴바의 풀폭 단독 행
    <ToggleGroup
      className="max-md:w-full"
      type="single"
      value={value}
      onValueChange={(v) => {
        if (v === 'h2y' || v === 'y2h') onChange(v);
      }}
      aria-label={t('directionLabel')}
    >
      {/* 화살표는 아이콘 — 읽히는 이름은 원래 문자열 그대로 */}
      <ToggleGroupItem value="h2y" aria-label="한글 → Yale" className="max-md:flex-1">
        한글
        <ArrowRightIcon className="size-3.5" aria-hidden />
        Yale
      </ToggleGroupItem>
      <ToggleGroupItem value="y2h" aria-label="Yale → 한글" className="max-md:flex-1">
        Yale
        <ArrowRightIcon className="size-3.5" aria-hidden />
        한글
      </ToggleGroupItem>
    </ToggleGroup>
  );
}
