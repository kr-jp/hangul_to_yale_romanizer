// 인터리니어 블록 — 윗줄 원문 토큰, 아랫줄 변환 (설계 문서 §4.4)
// 행 클릭 = formatSingleGlossedExample 결과 복사(Plain + タブ区切り ON이면 표(TSV) — lib/clipboard exampleClipboardText).
// y2h 아랫줄 어절은 WordPopover로 후보 선택·직접 입력(사용자 사전) — 클릭이 행 복사로 버블되지 않게 차단.
// 글로스 모드(Stage 5 §2.1): 어절-컬럼 레이아웃 + 어절별 글로스 input, 그 아래에 번역 input. off면 현행 2행 그대로.
import { Fragment, useRef, type MouseEvent } from 'react';
import { CopyIcon } from 'lucide-react';
import { toast } from 'sonner';
import WordPopover from './WordPopover';
import { Button } from './ui/button';
import { useI18n } from '@/hooks/useI18n';
import { copyText, exampleClipboardText } from '@/lib/clipboard';
import { cn } from '@/lib/utils';
import { isEditableToken } from '@/lib/user-dict';
import type { OutputFormat, WordEditor, YaleCandidate } from '@/lib/types';

export interface InterlinearBlockProps {
  index: number;
  tokens: string[];
  romas: string[];
  candidatesByWord: YaleCandidate[][] | null; // h2y는 null
  uncertain: boolean[] | null; // 어절별로 틀리기 쉬운지 (y2h.js isUncertain). h2y는 null
  wordOverrides: ReadonlyMap<string, string>;
  format: OutputFormat;
  numbered: number; // 첫 예문의 번호, 0이면 번호 없음. 이 예문의 번호는 여기에 index를 더한 것
  glossEnabled: boolean;
  gloss: string[]; // 토큰 수로 패딩 완료본 (Panel이 부착·패딩 — gloss-format은 길이 방어 안 함)
  translation: string;
  tabCopy: boolean; // タブ区切り — Plain 복사 시 칸을 탭으로 (메인 복사 버튼과 통일)
  onCopied?(): void; // 행 복사 시 호출 (히스토리 확정용)
  editor: WordEditor | null; // y2h 어절 편집 (h2y는 null)
  // Panel이 lineKey 커링
  onGlossChange(tokenIndex: number, value: string): void;
  onTranslationChange(value: string): void;
}

// 글로스·번역 칸 — 밑줄 필드. 포커스 시 밑줄을 잉크색 2px로(안쪽 그림자 1px를 더해 높이는 그대로).
// 모바일은 16px (iOS Safari의 포커스 확대 방지 — ui/input과 같은 이유)
const FIELD =
  'rounded-none border-0 border-b border-input bg-transparent px-0 py-0.5 text-base text-foreground placeholder:font-sans placeholder:text-muted-foreground focus-visible:border-primary focus-visible:shadow-[inset_0_-1px_0_0_var(--color-primary)] focus-visible:outline-hidden md:text-md';

// 2행 레이아웃의 어절 1개 — 어절 안(Yale의 '-' 뒤 등)에서 줄이 바뀌지 않게 통째로 묶는다
// ('…mal-hayss-' / 'ta'처럼 꼬리만 다음 줄로 넘어가던 문제). 줄보다 긴 어절만 안에서 끊는다
const WORD = 'inline-block max-w-full wrap-anywhere';

export default function InterlinearBlock({
  index,
  tokens,
  romas,
  candidatesByWord,
  uncertain,
  wordOverrides,
  format,
  numbered,
  glossEnabled,
  gloss,
  translation,
  tabCopy,
  onCopied,
  editor,
  onGlossChange,
  onTranslationChange,
}: InterlinearBlockProps) {
  const { t } = useI18n();

  // 예문 하나를 현재 형식으로 복사.
  // タブ区切り ON이면 Plain에서 칸을 탭으로 — 메인 복사 버튼과 동일 규칙 (2026-06-12 통일, lib/clipboard)
  const handleCopy = () => {
    const text = exampleClipboardText(tokens, romas, glossEnabled ? gloss : undefined, format, {
      numbered,
      exampleIndex: index,
      tabCopy,
      translation: glossEnabled ? translation : undefined,
    });
    onCopied?.();
    void copyText(text).then((ok) => toast(t(ok ? 'copied' : 'copyFailed'), { duration: 2000 }));
  };

  // 행 클릭 = 예문 복사. 누르면서 글자를 골랐으면(드래그, 두 번 누르기, Shift+클릭) 그 글자를 쓰려는 것이므로 덮어쓰지 않는다.
  // 이미 고른 글자를 한 번 누른 것은 보통의 클릭이다 — 그 선택은 클릭 이벤트가 끝난 뒤에 풀린다
  const pressedAt = useRef([0, 0]);
  const handleRowPress = (e: MouseEvent) => {
    pressedAt.current = [e.clientX, e.clientY];
  };
  const handleRowClick = (e: MouseEvent) => {
    const [x, y] = pressedAt.current;
    const isSelecting = e.detail > 1 || e.shiftKey || Math.hypot(e.clientX - x, e.clientY - y) > 3;
    if (isSelecting && window.getSelection()?.toString()) return;
    handleCopy();
  };

  // 키보드로도 예문을 복사할 수 있게 하는 버튼 — 행 클릭은 마우스 전용이라 Tab으로는 닿지 않았다.
  // 행 오른쪽 끝에 항상 보인다(흐린 글자색, hover·포커스에서 진하게) (2행·컬럼 레이아웃 공용)
  const copyButton = (
    <Button
      type="button"
      variant="ghost"
      size="icon-xs"
      onClick={(e) => {
        e.stopPropagation();
        handleCopy();
      }}
      aria-label={t('copyExample')}
      title={t('copyExample')}
      className="shrink-0 text-muted-foreground hover:text-foreground focus-visible:text-foreground"
    >
      <CopyIcon className="size-3.5" />
    </Button>
  );

  // 행 루트 — 카드가 아니라 괘선 목록(Panel의 divide-y) 안의 한 행. 테두리·배경·반경 없음.
  // y2h 어절(WordPopover, data-word) 위에서는 행의 hover 면을 끈다 — 클릭하면 행 복사가 아니라 어절 편집이므로
  const rowClass =
    'flex cursor-pointer gap-x-3 px-3 py-2.5 transition-colors hover:bg-accent has-[[data-word]:hover]:bg-transparent';

  // y2h 아랫줄 1어절 — 고칠 수 있는 어절(Yale run 1개)·모호어는 WordPopover, 아니면 텍스트 (2행·컬럼 레이아웃 공용)
  const renderRoma = (i: number) => {
    const candidates = candidatesByWord?.[i] || [];
    const editable = isEditableToken(tokens[i]);
    if (candidatesByWord && editor && (editable || candidates.length > 1)) {
      return (
        <WordPopover
          token={tokens[i]}
          roma={romas[i]}
          candidates={candidates}
          uncertain={!!uncertain?.[i]}
          selected={wordOverrides.get(tokens[i]) || candidates[0]?.hangul}
          edited={wordOverrides.has(tokens[i])}
          editable={editable}
          editor={editor}
        />
      );
    }
    return <span className={WORD}>{romas[i]}</span>;
  };

  if (glossEnabled) {
    // 어절-컬럼 레이아웃 — flex-wrap으로 어절 컬럼이 통째로 줄바꿈 (§2.1)
    return (
      <div onMouseDown={handleRowPress} onClick={handleRowClick} className={rowClass}>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {tokens.map((tk, i) => {
              const value = gloss[i] ?? '';
              return (
                <div key={i} className="inline-flex flex-col items-start gap-1">
                  {/* H1 폰트 분리는 2행 레이아웃과 동일 — 윗줄: h2y=sans / y2h=mono */}
                  <span className={cn('text-md text-foreground', candidatesByWord ? 'font-mono' : 'font-sans')}>
                    {tk}
                  </span>
                  <span className={cn('text-md text-foreground', candidatesByWord ? 'font-sans' : 'font-mono')}>
                    {renderRoma(i)}
                  </span>
                  <input
                    value={value}
                    onChange={(e) => onGlossChange(i, e.target.value)}
                    // 입력 클릭이 행 복사로 버블되면 안 됨 (CandidateWord와 동일 규칙)
                    onClick={(e) => e.stopPropagation()}
                    placeholder={t('glossPlaceholder')}
                    aria-label={`${t('glossPlaceholder')}: ${tk}`}
                    spellCheck={false}
                    // 너비: min-w-full로 컬럼 자연 폭(max-content = max(토큰, 로마자)) 채움 +
                    // field-sizing:content로 입력 내용이 더 길면 컬럼과 함께 늘어남.
                    // (구 ch 계산은 CJK가 1ch보다 넓어 과소 측정 → 글로스 잘림이라 제거)
                    // size=4: field-sizing 미지원 브라우저에서 input 기본 고유폭(~20ch)이
                    // 컬럼을 부풀리지 않게 — 그 경우 min-w-full(컬럼 폭)만으로 동작
                    size={4}
                    className={cn(FIELD, 'min-w-full font-mono [field-sizing:content]')}
                  />
                </div>
              );
            })}
          </div>
          <input
            value={translation}
            onChange={(e) => onTranslationChange(e.target.value)}
            onClick={(e) => e.stopPropagation()}
            placeholder={t('translationPlaceholder')}
            aria-label={`${t('translationPlaceholder')}: ${tokens.join(' ')}`}
            // 너비는 글로스 칸처럼 내용만큼 — 줄 끝까지 그으면 밑줄이 행의 괘선과 겹선으로 보인다.
            // size=80은 field-sizing 미지원 브라우저의 너비
            size={80}
            className={cn(FIELD, 'mt-2 block min-w-64 max-w-full font-sans [field-sizing:content]')}
          />
        </div>
        {copyButton}
      </div>
    );
  }

  return (
    <div onMouseDown={handleRowPress} onClick={handleRowClick} className={rowClass}>
      {/* H1: 줄별 언어에 맞춰 폰트 분리 — 윗줄(원문): h2y=한글 sans / y2h=Yale mono, 아랫줄은 반대.
          두 줄 모두 자료라 같은 크기·같은 글자색 — 구분은 글꼴과 줄 위치로 */}
      <div className="min-w-0 flex-1">
        <div className={cn('whitespace-pre-wrap text-md text-foreground', candidatesByWord ? 'font-mono' : 'font-sans')}>
          {tokens.map((tk, i) => (
            <Fragment key={i}>
              <span className={WORD}>{tk}</span>
              {i < tokens.length - 1 ? ' ' : null}
            </Fragment>
          ))}
        </div>
        <div className={cn('mt-1 whitespace-pre-wrap text-md text-foreground', candidatesByWord ? 'font-sans' : 'font-mono')}>
          {candidatesByWord ? (
            romas.map((_, i) => (
              <Fragment key={i}>
                {renderRoma(i)}
                {i < romas.length - 1 ? ' ' : null}
              </Fragment>
            ))
          ) : (
            romas.map((r, i) => (
              <Fragment key={i}>
                <span className={WORD}>{r}</span>
                {i < romas.length - 1 ? ' ' : null}
              </Fragment>
            ))
          )}
        </div>
      </div>
      {copyButton}
    </div>
  );
}
