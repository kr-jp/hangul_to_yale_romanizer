// format.js의 타입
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
