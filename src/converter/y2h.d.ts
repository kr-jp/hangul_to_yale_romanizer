// y2h.js의 타입
import type { UserDict, YaleCandidate } from '../lib/types';

// keepHyphens: 어절 내부의 '-'·'='(형태소 경계)를 한글 출력에 남김 (기본 false). dict: 사용자 사전. labels: 줄머리의 번호로 본 표기
type Y2HOpts = { labial?: boolean; keepHyphens?: boolean; dict?: UserDict | null; labels?: ReadonlySet<string> | null };
// run 본체 구성 — key = 소문자 본체, segments = '.'/'-'/'='로 나뉜 구간(소문자, 음절 가운데 놓인 경계는 이음), vowel = 구간에 모음이 있는지
type RunInfo = { lead: string; tail: string; key: string; segments: string[]; vowel: boolean[] };

export function reverseConvert(text: string, opts?: Y2HOpts): string;
export function parseYaleWordCandidates(word: string, opts?: Y2HOpts, k?: number): YaleCandidate[];
export function isUncertain(word: string, opts?: Y2HOpts): boolean;
export function analyzeToken(word: string): (RunInfo & { prefix: string; suffix: string }) | null;
export function yaleRunsIn(text: string): RunInfo[];
export function setFrequencyData(tables?: {
  syllable?: Record<string, number> | null;
  bigram?: Record<string, number> | null;
  word?: Record<string, number> | null;
  piece?: Record<string, string> | null;
  whole?: Record<string, string> | null;
}): void;
