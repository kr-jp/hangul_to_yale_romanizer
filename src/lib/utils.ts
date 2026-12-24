import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// 구분자를 눈에 보이는 글자로 — 없으면 ∅, 공백은 ␣
export function displaySep(sep: string): string {
  if (sep === '') return '∅';
  return sep === ' ' ? '␣' : sep;
}
