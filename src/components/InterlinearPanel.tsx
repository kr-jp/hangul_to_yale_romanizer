// 인터리니어 패널 (설계 문서 §4.4)
// 머리 줄(섹션 제목 = 표시 스위치의 라벨, 글로스·번역 편집 스위치)은 늘 그린다 — 꺼도 다시 켤 스위치가 여기 있다.
// 켜져 있으면 입력이 비어도 머리 줄 + 힌트를 표시한다.
// 줄(splitLines)당 InterlinearBlock 1개 — y2h는 토큰별 후보 5개(사용자 사전 반영) + 예전 공유 URL의 override.
// 대량 입력(파일 드롭 등)은 앞쪽 일부만 그린다 — 수천 개의 행이 타이핑마다 다시 그려져 입력이 멈추던 문제
import { memo, useState } from 'react';
import InterlinearBlock from './InterlinearBlock';
import { Button } from './ui/button';
import { Label } from './ui/label';
import { Switch } from './ui/switch';
import { useI18n } from '@/hooks/useI18n';
import { pickPreferred } from '@/lib/convert-pipeline';
import { convert } from '../converter/h2y.js';
import { isUncertain, parseYaleWordCandidates } from '../converter/y2h.js';
import type { ConvertOpts, Direction, OutputFormat, WordEditor, YaleCandidate } from '@/lib/types';

export interface InterlinearPanelProps {
  visible: boolean;
  direction: Direction;
  lines: string[];
  opts: ConvertOpts;
  format: OutputFormat;
  numbered: number; // 첫 예문의 번호, 0이면 번호 없음
  wordOverrides: ReadonlyMap<string, string>;
  // 글로스 (Stage 5 §2.4). glosses key = 줄 텍스트(trim) — Block에는 패딩 완료본·커링 콜백 전달
  glossEnabled: boolean;
  glosses: ReadonlyMap<string, string[]>;
  translations: ReadonlyMap<string, string>; // 키는 글로스와 같다
  tabCopy: boolean; // タブ区切り — 행 복사의 탭 치환 여부 (Block에 전달)
  onCopied?(): void; // 행 복사 시 호출 (히스토리 확정용)
  onGlossChange(lineKey: string, tokenIndex: number, value: string): void;
  onTranslationChange(lineKey: string, value: string): void;
  // 머리 줄의 스위치 (참조 고정 — memo가 깨지지 않게)
  onOptionChange(patch: Partial<{ interlinear: boolean; glossEnabled: boolean }>): void;
  editor: WordEditor | null; // y2h 어절의 후보 선택·직접 입력 (참조 고정 — h2y는 null)
}

// 처음에 그리는 최대 줄 수 (변환 결과 textarea에는 항상 전문이 있다)
const INITIAL_BLOCKS = 100;

function InterlinearPanel({
  visible,
  direction,
  lines,
  opts,
  format,
  numbered,
  wordOverrides,
  glossEnabled,
  glosses,
  translations,
  tabCopy,
  onCopied,
  onGlossChange,
  onTranslationChange,
  onOptionChange,
  editor,
}: InterlinearPanelProps) {
  const { t } = useI18n();
  // '모두 표시'로 펼친 줄 수 — 그보다 INITIAL_BLOCKS줄 많은 데까지 그린다. 펼친 문서에 이어 쓰는 줄은 계속 보이고,
  // 훨씬 큰 입력(다른 파일)이 들어오면 다시 앞쪽만 그린다 (예전에는 한 번 펼치면 이후의 모든 입력을 전부 그려 몇 초씩 멈췄다)
  const [expanded, setExpanded] = useState(0);

  const hidden = Math.max(0, lines.length - (expanded + INITIAL_BLOCKS));
  // useMemo 없이 매 렌더 계산한다 (컴포넌트가 memo이고, 후보는 엔진이 캐시한다). 꺼져 있으면 계산하지 않는다
  const blocks = !visible
    ? []
    : lines.slice(0, lines.length - hidden).map((line) => {
        const tokens = line.split(/\s+/).filter(Boolean);
        let romas: string[];
        let candidatesByWord: YaleCandidate[][] | null = null;
        let uncertain: boolean[] | null = null;
        if (direction === 'y2h') {
          candidatesByWord = tokens.map((tk) => parseYaleWordCandidates(tk, opts, 5));
          uncertain = tokens.map((tk) => isUncertain(tk, opts));
          romas = candidatesByWord.map((cs, i) => pickPreferred(tokens[i], cs, wordOverrides));
        } else {
          romas = tokens.map((tk) => convert(tk, opts));
        }
        // 글로스 부착 + 토큰 수에 맞춰 채우거나 자름
        const raw = glosses.get(line) || [];
        const gloss = tokens.map((_, i) => raw[i] ?? '');
        return { line, tokens, romas, candidatesByWord, uncertain, gloss };
      });

  return (
    // 상자 없는 구획 — 글줄은 작업대 안쪽과 같은 px-3, 행 구분 괘선은 작업대 테두리의 안쪽 가장자리까지.
    // px-px: 작업대 글줄은 테두리 1px 안쪽에서 px-3이 시작하므로, 여기도 1px 들여 같은 세로선에 맞춘다
    <section aria-label={t('ttlInterlinear')} className="mt-8 px-px">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 px-3">
        {/* 문서 순서는 제목 → 스위치(제목으로 찾아와서 바로 다음에 스위치를 만난다), 보이는 순서는 다른 스위치들처럼 스위치 → 글자 */}
        <div className="flex flex-row-reverse items-center gap-2">
          <h2 className="text-sm font-semibold">
            <Label htmlFor="optInterlinear" className="cursor-pointer font-semibold">
              {t('ttlInterlinear')}
            </Label>
          </h2>
          <Switch
            id="optInterlinear"
            checked={visible}
            onCheckedChange={(v) => onOptionChange({ interlinear: v })}
          />
        </div>
        {/* 글로스·번역 편집 스위치 — 양방향 표시, interlinear와 독립 (Stage 5 §2.1) */}
        <div className="ml-auto flex items-center gap-2">
          <Switch
            id="optGloss"
            checked={glossEnabled}
            onCheckedChange={(v) => onOptionChange({ glossEnabled: v })}
          />
          <Label htmlFor="optGloss" className="cursor-pointer whitespace-nowrap">
            {t('labelGloss')}
          </Label>
        </div>
      </div>
      {/* 안내문 줄바꿈은 wrap-prose 하나로 (index.css) */}
      {visible && (
        <p className="wrap-prose mt-1 px-3 text-sm text-muted-foreground">
          {t(direction === 'y2h' ? 'hintInterlinearY2H' : 'hintInterlinear')}
        </p>
      )}
      {/* 글로스 모드 안내 — hintInterlinear 대체 아님 (행 복사 안내는 여전히 유효, §3) */}
      {visible && glossEnabled && (
        <p className="wrap-prose px-3 text-sm text-muted-foreground">{t('hintGloss')}</p>
      )}
      {blocks.length > 0 && (
        <div className="mt-3 divide-y divide-border border-y border-border">
          {blocks.map((b, idx) => (
            <InterlinearBlock
              key={idx}
              index={idx}
              tokens={b.tokens}
              romas={b.romas}
              candidatesByWord={b.candidatesByWord}
              uncertain={b.uncertain}
              wordOverrides={wordOverrides}
              format={format}
              numbered={numbered}
              glossEnabled={glossEnabled}
              gloss={b.gloss}
              translation={translations.get(b.line) ?? ''}
              tabCopy={tabCopy}
              onCopied={onCopied}
              onGlossChange={(tokenIndex, value) => onGlossChange(b.line, tokenIndex, value)}
              onTranslationChange={(value) => onTranslationChange(b.line, value)}
              editor={editor}
            />
          ))}
        </div>
      )}
      {visible && hidden > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2 px-3 text-sm text-muted-foreground">
          <span>{t('interlinearTruncated').replace('{n}', String(hidden))}</span>
          <Button variant="outline" onClick={() => setExpanded(lines.length)}>
            {t('showAll')}
          </Button>
        </div>
      )}
    </section>
  );
}

// props가 그대로면 다시 그리지 않는다 (App은 lines를 useDeferredValue로 넘기고 콜백 참조를 고정)
export default memo(InterlinearPanel);
