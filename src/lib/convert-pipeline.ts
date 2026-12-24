// 출력 생성 파이프라인 — 입력과 설정으로 출력 텍스트를 만드는 순수 함수들
import { convert } from '../converter/h2y.js';
import { parseYaleWordCandidates } from '../converter/y2h.js';
import { formatPlain, formatLeipzigTSV, formatLatex, formatMarkdown } from '../converter/format.js';
import { attachGlosses, formatGlossedOutput, hasAnnotations, type GlossedExample } from './gloss-format.js';
import { normalizeInput, splitLines } from './input-text.ts';
import type { ConvertOpts, Direction, Example, OutputFormat, YaleCandidate } from './types';

// 유효 sep = sepEnabled ? sepChar.slice(0,1) : ''. keepHyphens는 y2h 전용 (h2y 변환은 무시)
export function getOpts(state: {
  sepEnabled: boolean;
  sepChar: string;
  labial: boolean;
  keepHyphens?: boolean;
}): ConvertOpts {
  const sep = state.sepEnabled ? (state.sepChar || '').slice(0, 1) : '';
  const labial = !!state.labial;
  return { sep, labial, keepHyphens: !!state.keepHyphens };
}

export { splitLines };

// 후보 목록과 사용자 override를 비교해 표시할 hangul 결정
// override가 후보 목록에 '여전히 존재'할 때만 적용, 아니면 best 후보
export function pickPreferred(
  yaleWord: string,
  candidates: YaleCandidate[],
  overrides: ReadonlyMap<string, string>,
): string {
  const override = overrides.get(yaleWord);
  if (override && candidates.some((c) => c.hangul === override)) return override;
  return candidates[0]?.hangul || '';
}

// 토큰 단위 변환 결과를 [{tokens, romas}, ...]로 직조
// y2h: word별 후보 + override 적용. h2y: 결정론적
export function buildExamples(
  text: string,
  opts: ConvertOpts,
  direction: Direction,
  overrides: ReadonlyMap<string, string>,
): Example[] {
  const out: Example[] = [];
  for (const line of splitLines(text, direction)) {
    const tokens = line.split(/\s+/).filter(Boolean);
    if (!tokens.length) continue;
    let romas: string[];
    if (direction === 'y2h') {
      romas = tokens.map((tk) => pickPreferred(tk, parseYaleWordCandidates(tk, opts, 5), overrides));
    } else {
      romas = tokens.map((tk) => convert(tk, opts));
    }
    out.push({ tokens, romas });
  }
  return out;
}

// Plain 본문: 원문의 줄바꿈·공백은 그대로 두고 토큰만 변환. y2h는 토큰별 후보 + override 적용.
// override 유무와 관계없이 같은 경로 — 후보를 고르는 순간 빈 줄·연속 공백이 사라지던 문제 수정
function convertPlainText(
  text: string,
  opts: ConvertOpts,
  direction: Direction,
  overrides: ReadonlyMap<string, string>,
): string {
  if (direction !== 'y2h') return convert(text, opts);
  return text
    .split(/(\s+)/)
    .map((part) => (!part || /^\s/.test(part) ? part : pickPreferred(part, parseYaleWordCandidates(part, opts, 5), overrides)))
    .join('');
}

// 예문 번호: 내용이 있는 줄에만 (n)을 붙이고 빈 줄은 그대로 둔다
function numberLines(text: string, first: number): string {
  let n = first;
  return text
    .split(/\r?\n/)
    .map((line) => (line.trim() ? `(${n++}) ${line.trim()}` : ''))
    .join('\n');
}

// 공유·백업용 글로스 캡처 필터 — 현재 입력 줄에 존재하고 내용이 있는 항목만
export function collectShareGlosses(
  lines: string[],
  glosses: ReadonlyMap<string, string[]>,
): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const line of lines) {
    // 동일 텍스트 줄 중복은 1회만 ('in'은 'toString' 같은 프로토타입 키와 오탐하므로 hasOwnProperty)
    if (Object.prototype.hasOwnProperty.call(out, line)) continue;
    const g = glosses.get(line);
    if (g && g.some((cell) => (cell || '').trim() !== '')) out[line] = g;
  }
  return out;
}

// 공유·백업용 번역 — collectShareGlosses와 같은 조건
export function collectShareTranslations(
  lines: string[],
  translations: ReadonlyMap<string, string>,
): Record<string, string> {
  return Object.fromEntries(
    lines.flatMap((line) => {
      const text = translations.get(line);
      return text?.trim() ? [[line, text]] : [];
    }),
  );
}

// 출력에 더하는 글로스와 번역. enabled = 출력 게이트, 두 Map의 키는 줄 텍스트(trim)
export interface GlossLayer {
  enabled: boolean;
  map: ReadonlyMap<string, string[]>;
  translations?: ReadonlyMap<string, string>;
}

// 글로스나 번역이 붙은 예문들. 하나도 없으면 null
function buildGlossedExamples(
  text: string,
  opts: ConvertOpts,
  direction: Direction,
  overrides: ReadonlyMap<string, string>,
  { enabled, map, translations }: GlossLayer,
): GlossedExample[] | null {
  if (!enabled || (map.size === 0 && !translations?.size)) return null;
  const examples = buildExamples(text, opts, direction, overrides);
  const glossed = attachGlosses(examples, splitLines(text, direction), map, translations);
  return hasAnnotations(glossed) ? glossed : null;
}

// 글로스·번역 블록의 표(TSV) — Plain + タブ区切り 복사용 (lib/clipboard toClipboardText의 table).
// buildFormattedOutput의 글로스 분기와 같은 예문을 TSV 형식으로. 글로스나 번역이 붙은 예문이 없으면 null
export function buildGlossTable(
  text: string,
  opts: ConvertOpts,
  numbered: number,
  direction: Direction,
  overrides: ReadonlyMap<string, string>,
  gloss: GlossLayer,
): string | null {
  if (!text || !text.trim()) return null;
  const glossed = buildGlossedExamples(text, opts, direction, overrides, gloss);
  return glossed && formatGlossedOutput(glossed, 'gloss', { numbered });
}

// 예문 번호를 출력에 넣는 형식인가 — LaTeX은 문서에서 gb4e가 붙인다
export const usesNumbers = (format: OutputFormat) => format !== 'latex';

// 형식별 출력 텍스트 생성. numbered = 첫 예문의 번호, 0이면 번호 없음
export function buildFormattedOutput(
  text: string,
  opts: ConvertOpts,
  format: OutputFormat,
  numbered: number,
  direction: Direction,
  overrides: ReadonlyMap<string, string>,
  gloss: GlossLayer,
): string {
  if (!text || !text.trim()) return '';
  const src = normalizeInput(text, direction);
  // 글로스 분기 — off·빈 글로스와 번역이면 아래 경로가 그대로 실행됨 (바이트 동일)
  const glossed = buildGlossedExamples(src, opts, direction, overrides, gloss);
  if (glossed) return formatGlossedOutput(glossed, format, { numbered });
  if (format === 'plain' || !format) {
    const body = convertPlainText(src, opts, direction, overrides);
    return numbered ? numberLines(body, numbered) : body;
  }
  const examples = buildExamples(src, opts, direction, overrides);
  switch (format) {
    case 'gloss':
      return formatLeipzigTSV(examples, { numbered });
    case 'latex':
      return formatLatex(examples);
    case 'markdown':
      return formatMarkdown(examples, { numbered });
    default:
      return formatPlain(examples, { numbered });
  }
}
