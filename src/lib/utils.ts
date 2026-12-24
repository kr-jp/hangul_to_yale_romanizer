import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// 입력기가 쓰는 글쇠인가 — 한글이나 일본어를 조합하다 누른 Esc(취소)와 Enter(확정)는 앱의 단축키가 아니다.
// Safari는 조합을 끝낸 뒤에 그 글쇠를 알려서 isComposing이 거짓이고, 번호 229로만 구별된다
export function isImeKey(e: KeyboardEvent): boolean {
  return e.isComposing || e.keyCode === 229;
}

// 구분자를 눈에 보이는 글자로 — 없으면 ∅, 공백은 ␣
export function displaySep(sep: string): string {
  if (sep === '') return '∅';
  return sep === ' ' ? '␣' : sep;
}
