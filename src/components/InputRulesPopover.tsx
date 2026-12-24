// 입력 규칙 팝오버 — Yale → 한글 입력란에 쓸 수 있는 표기 (예전에는 입출력 아래에 늘 떠 있던 힌트 문단)
// 예시는 언어와 무관한 상수이고, 실제 변환 결과와 같아야 한다 (빈도 데이터 유무 모두 — 바꾸면 엔진으로 다시 확인)
import { Fragment, useRef } from 'react';
import { ArrowRightIcon, InfoIcon } from 'lucide-react';
import { Button } from './ui/button';
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover';
import { useI18n, type MessageKey } from '@/hooks/useI18n';

const RULES: ReadonlyArray<{ inputs: readonly string[]; outputs: readonly string[]; desc: MessageKey }> = [
  { inputs: ['al-keyss-ta', 'al.keyss.ta'], outputs: ['알겠다'], desc: 'ruleY2HBoundary' },
  { inputs: ['chayk=ul', 'na=n'], outputs: ['책을', '난'], desc: 'ruleY2HClitic' },
  { inputs: ['-ko', 'mek-'], outputs: ['-고', '먹-'], desc: 'ruleY2HEdge' },
  { inputs: ['John-un'], outputs: ['John-은'], desc: 'ruleY2HForeign' },
];

// 예시 여러 개는 가운뎃점으로 나눈다 (Yale 입력 = mono, 한글 결과 = sans)
function Examples({ items, className }: { items: readonly string[]; className?: string }) {
  return items.map((item, i) => (
    <Fragment key={item}>
      {i > 0 && <span className="text-muted-foreground">·</span>}
      <span className={className}>{item}</span>
    </Fragment>
  ));
}

export default function InputRulesPopover() {
  const { t } = useI18n();
  const triggerRef = useRef<HTMLButtonElement>(null);

  return (
    <Popover>
      <PopoverTrigger asChild>
        {/* 입력 칸 라벨 줄의 오른쪽 끝에 놓이는 보조 버튼(24px) — 라벨과 같은 흐린 글자, 열려 있는 동안은 hover 면 유지.
            포커스 윤곽은 간격 없이(outline-offset-0) — 칸의 오른쪽 선에 닿지 않게 */}
        <Button
          ref={triggerRef}
          variant="ghost"
          size="xs"
          className="text-muted-foreground hover:text-foreground focus-visible:outline-offset-0 data-[state=open]:bg-accent data-[state=open]:text-foreground"
        >
          <InfoIcon className="size-3.5" />
          {t('btnInputRules')}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        collisionPadding={16}
        aria-label={t('btnInputRules')}
        className="w-[min(30rem,calc(100vw-2rem))] p-4"
        // 읽기만 하는 팝오버라 안에 Tab으로 갈 곳이 없고, 그러면 Radix가 Tab을 삼킨다(Esc로만 나감).
        // 포커스를 버튼으로 돌려 두면 Tab이 평소처럼 앞뒤 컨트롤로 가고, 팝오버는 포커스가 떠나면서 닫힌다
        onKeyDown={(e) => {
          if (e.key === 'Tab') triggerRef.current?.focus();
        }}
      >
        <ul className="divide-y divide-border">
          {RULES.map((rule) => (
            <li key={rule.desc} className="py-3 first:pt-0 last:pb-0">
              <p className="flex flex-wrap items-center gap-x-2 text-md">
                <Examples items={rule.inputs} className="font-mono" />
                <ArrowRightIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                <span className="sr-only">→</span>
                <Examples items={rule.outputs} />
              </p>
              {/* 안내문 줄바꿈은 wrap-prose 하나로 (index.css) */}
              <p className="wrap-prose mt-1 text-sm text-muted-foreground">
                {t(rule.desc)}
              </p>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
