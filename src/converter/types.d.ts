// 변환 엔진(JS 모듈)의 타입. 지금은 타입 검사에 쓰이지 않는다 — allowJs를 켜 두어 tsc가 .js를 직접 읽는다

declare module '*/converter/h2y.js' {
  export function convert(text: string, opts?: { labial?: boolean; sep?: string }): string;
}

declare module '*/converter/y2h.js' {
  import type { UserDict, YaleCandidate } from '../lib/types';
  // keepHyphens: 어절 내부 '-'(형태소 경계)를 한글 출력에 남김 (기본 false). dict: 사용자 사전. labels: 줄머리의 번호로 본 표기
  type Y2HOpts = { labial?: boolean; keepHyphens?: boolean; dict?: UserDict | null; labels?: ReadonlySet<string> | null };
  // run 본체 구성 — key = 소문자 본체, segments = '.'/'-'로 나뉜 구간(소문자, 음절 가운데 놓인 경계는 이음), vowel = 구간에 모음이 있는지
  type RunInfo = { lead: string; tail: string; key: string; segments: string[]; vowel: boolean[] };
  export function reverseConvert(text: string, opts?: Y2HOpts): string;
  export function parseYaleWordCandidates(word: string, opts?: Y2HOpts, k?: number): YaleCandidate[];
  export function isUncertain(word: string, opts?: Y2HOpts): boolean;
  export function analyzeToken(word: string): (RunInfo & { prefix: string; suffix: string }) | null;
  export function yaleRunsIn(text: string): RunInfo[];
  export function setFrequencyData(d: {
    syllable?: object | null;
    bigram?: object | null;
    word?: object | null;
    piece?: object | null;
  }): void;
}

declare module '*/converter/format.js' {
  import type { Example, OutputFormat } from '../lib/types';
  // numbered = 첫 예문의 번호, 0이면 번호 없음
  export function formatPlain(examples: Example[], o?: { numbered?: number }): string;
  export function formatLeipzigTSV(examples: Example[], o?: { numbered?: number }): string;
  export function formatLatex(examples: Example[]): string;
  export function formatMarkdown(examples: Example[], o?: { numbered?: number }): string;
  export function formatSingleExample(
    tokens: string[],
    romas: string[],
    format: OutputFormat,
    o?: { numbered?: number; exampleIndex?: number },
  ): string;
}

declare module '*/converter/hangul.js' {
  export const LBase: number; // 조합용 초성·중성·종성의 첫 코드 (종성은 빈 종성 자리부터)
  export const VBase: number;
  export const TBase: number;
  export const CHOSEONG: string[];
  export const JUNGSEONG: string[];
  export const JONGSEONG: string[]; // [0]은 '' (빈 종성) — 참조표에서 filter(Boolean)
  export const J2Y: Record<string, string>;
  export const DOUBLE_CODA_SPLIT: Record<string, string>; // 'ㄳ' → 'ㄱㅅ' 식
}
