// 글로스 칸 하나 — 경계 기호('-', '=')가 원문과 다르면 붉은 밑줄과 ≠로 조용히 알린다. 까닭은 마우스를 올리거나 칸에 들어가면 보인다.
// 표시는 모두 칸 위에 겹쳐 놓는다(부모가 relative) — 칸을 떠날 때 나타나므로, 자리를 차지하면 누르려던 것이 밀려난다
import { useId, useState } from 'react';
import { Tooltip, TooltipContent, TooltipTrigger } from './ui/tooltip';
import { useI18n } from '@/hooks/useI18n';
import { boundaryMismatch, type BoundaryMismatch } from '@/lib/gloss-check';
import { cn, isImeKey } from '@/lib/utils';

interface GlossFieldProps {
  token: string; // 원문 단어
  value: string;
  onChange(value: string): void;
  className: string;
}

export default function GlossField({ token, value, onChange, className }: GlossFieldProps) {
  const { t } = useI18n();
  const noteId = useId();
  const [showNote, setShowNote] = useState(false);
  // 적는 도중에는 경계가 모자라기 마련이므로, 맞았던 칸은 떠날 때까지 알리지 않는다. 이미 표시된 칸은 맞을 때까지 그대로 둔다
  const [quiet, setQuiet] = useState(false);
  const mismatch = quiet ? null : boundaryMismatch(token, value);
  const note = mismatch && describe(mismatch, t('glossBoundaryCount'), t('glossBoundaryKind'));

  return (
    <>
      <input
        value={value}
        onChange={(e) => {
          if (!boundaryMismatch(token, e.target.value)) setQuiet(true);
          onChange(e.target.value);
        }}
        onFocus={() => {
          setQuiet(!mismatch);
          setShowNote(true);
        }}
        onBlur={() => {
          setQuiet(false);
          setShowNote(false);
        }}
        onPointerEnter={() => setShowNote(true)}
        onPointerLeave={(e) => setShowNote(e.currentTarget === document.activeElement)}
        // 입력 클릭이 행 복사로 버블되면 안 됨 (WordPopover와 동일 규칙)
        onClick={(e) => e.stopPropagation()}
        placeholder={t('glossPlaceholder')}
        aria-label={`${t('glossPlaceholder')}: ${token}`}
        aria-describedby={note ? noteId : undefined}
        spellCheck={false}
        // 너비: min-w-full로 컬럼 자연 폭(max-content = max(토큰, 로마자)) 채움 +
        // field-sizing:content로 입력 내용이 더 길면 컬럼과 함께 늘어남.
        // (구 ch 계산은 CJK가 1ch보다 넓어 과소 측정 → 글로스 잘림이라 제거)
        // size=4: field-sizing 미지원 브라우저에서 input 기본 고유폭(~20ch)이
        // 컬럼을 부풀리지 않게 — 그 경우 min-w-full(컬럼 폭)만으로 동작
        size={4}
        className={cn(className, 'min-w-full font-mono [field-sizing:content]', note && 'border-destructive')}
      />
      {note && (
        <>
          <span id={noteId} hidden>
            {note}
          </span>
          {/* 풍선 도움말의 자리 — 칸과 같은 크기. 칸 자체를 감싸면 표시가 생기고 사라질 때 칸이 새로 만들어져 포커스를 잃는다 */}
          <Tooltip open={showNote}>
            <TooltipTrigger asChild>
              <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-7">
                <span className="absolute -bottom-2 left-full ml-0.5 font-sans text-xs text-destructive select-none">≠</span>
              </span>
            </TooltipTrigger>
            <TooltipContent
              side="bottom"
              align="start"
              collisionPadding={8}
              // 번역 칸을 가리므로 누르면 그 칸에 닿게 한다 (index.css)
              className="pointer-events-none wrap-prose"
              onEscapeKeyDown={(e) => {
                if (!isImeKey(e)) setShowNote(false);
              }}
            >
              {note}
            </TooltipContent>
          </Tooltip>
        </>
      )}
    </>
  );
}

// 수가 다르면 수를, 수는 같고 기호가 다르면(Mina=ka / Mina-NOM) 기호를 차례로 보여 준다
function describe({ source, gloss }: BoundaryMismatch, count: string, kind: string): string {
  const [text, show] =
    source.length === gloss.length ? [kind, (marks: string) => [...marks].join(' ')] : [count, (marks: string) => String(marks.length)];
  return text.replace('{source}', show(source)).replace('{gloss}', show(gloss));
}
