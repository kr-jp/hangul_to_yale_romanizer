// 입력 텍스트를 변환하기 전에 정리하고 줄로 나눈다. 입력란에 보이는 글자는 바꾸지 않는다.
// 변환 엔진은 하이픈으로 '-'만, 낱자모로 호환 자모(ㅂ)만 알아본다. PDF 등에서 복사하면 모양이 같은 다른 글자가 들어온다
// (XeLaTeX + Noto Sans CJK로 만든 PDF에서 '-'는 U+2011, 'ㅂ'은 반각 U+FFB2로 나온다)
import { CHOSEONG, JONGSEONG, JUNGSEONG, LBase, TBase, VBase } from '../converter/hangul.js';
import type { Direction } from './types';

// 하이픈, 줄바꿈 없는 하이픈, 작은 하이픈, 전각 하이픈 — '-'와 뜻이 같다
const HYPHENS = /[\u2010\u2011\uFE63\uFF0D]/g;
// 숫자 대시, en 대시, 마이너스, 소프트 하이픈 — Yale 글자에 붙어 있을 때만 형태소 경계로 본다 (–ko, –(u)n, 214m–nun).
// 숫자 범위(1–3)와 띄어 쓴 대시(a – b), 번호 범위(7a–d)는 그대로 둔다. 번호 범위 = 숫자에 붙은 한 글자와 다른 한 글자
// 사이 (맨 앞의 (?!…)). 엔진과 같이 i는 번호로 보지 않는다 (y2h.js isNumberLabel)
const DASHES_AT_LETTER =
  /(?!(?<=[0-9０-９][)）\]]?[a-hj-z])[\u2012\u2013\u2212][a-hj-z](?![a-z]))(?:(?<=[a-z])[\u2012\u2013\u2212\u00AD]|[\u2012\u2013\u2212\u00AD](?=\(?[a-z]))/gi;
const SOFT_HYPHEN = /\u00AD/g; // 눈에 보이지 않는 글자

const HALFWIDTH_JAMO = /[\uFFA1-\uFFBE\uFFC2-\uFFC7\uFFCA-\uFFCF\uFFD2-\uFFD7\uFFDA-\uFFDC]/g;
// [반각 구간의 첫 글자, 그에 해당하는 호환 자모] — 구간 안에서는 두 블록의 순서가 같다 (뒤 구간부터)
const HALFWIDTH_RANGES = [[0xffda, 0x3161], [0xffd2, 0x315b], [0xffca, 0x3155], [0xffc2, 0x314f], [0xffa1, 0x3131]];

function fromHalfwidth(ch: string): string {
  const code = ch.charCodeAt(0);
  const [start, compat] = HALFWIDTH_RANGES.find(([first]) => code >= first)!;
  return String.fromCharCode(compat + code - start);
}

// 홀로 있는 조합용 자모 — 세종 말뭉치의 'ᆫ다' 같은 표기. 둘 이상 이어지면 옛한글 음절일 수 있어 건드리지 않는다
const LONE_CONJOINING_JAMO =
  /(?<![\u1100-\u11FF\uA960-\uA97F\uD7B0-\uD7FF])[\u1100-\u1112\u1161-\u1175\u11A8-\u11C2](?![\u1100-\u11FF\uA960-\uA97F\uD7B0-\uD7FF])/g;

function fromConjoining(ch: string): string {
  const code = ch.charCodeAt(0);
  if (code > TBase) return JONGSEONG[code - TBase];
  return code >= VBase ? JUNGSEONG[code - VBase] : CHOSEONG[code - LBase];
}

// 완성형으로 합치고(NFD 입력) 위의 글자들을 엔진이 아는 글자로 바꾼다. 두 번 적용해도 결과가 같다
export function normalizeInput(text: string, direction: Direction): string {
  let s = text.normalize('NFC').replace(HYPHENS, '-');
  if (direction === 'y2h') s = s.replace(DASHES_AT_LETTER, '-');
  return s
    .replace(SOFT_HYPHEN, '')
    .replace(HALFWIDTH_JAMO, fromHalfwidth)
    .replace(LONE_CONJOINING_JAMO, fromConjoining);
}

// 내용이 있는 줄만, 앞뒤 공백 없이. 줄 텍스트는 글로스의 키이자 나란히 보기의 원문이다
export function splitLines(text: string, direction: Direction): string[] {
  return normalizeInput(text || '', direction)
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}
