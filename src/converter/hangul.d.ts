// hangul.js의 타입
export const SBase: number; // 완성형 음절의 첫 코드
export const LBase: number; // 조합용 초성·중성·종성의 첫 코드 (종성은 빈 종성 자리부터)
export const VBase: number;
export const TBase: number;
export const TCount: number; // 종성의 수 (빈 종성 포함)
export const NCount: number; // 초성이 같은 음절의 수
export const CHOSEONG: string[];
export const JUNGSEONG: string[];
export const JONGSEONG: string[]; // [0]은 '' (빈 종성) — 참조표에서 filter(Boolean)
export const J2Y: Record<string, string>;
export const DOUBLE_CODA_SPLIT: Record<string, string>; // 'ㄳ' → 'ㄱㅅ' 식
export function isHangulSyllable(ch: string): boolean;
export function composeHangul(onset: string, vowel: string, coda?: string | null): string;
