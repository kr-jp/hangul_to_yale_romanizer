import { formatSingleGlossedExample, hasAnnotations } from './gloss-format.js';
import type { OutputFormat } from './types';

// 클립보드 복사 — navigator.clipboard 실패 시 임시 textarea + execCommand 폴백 (원본 dom.js copy())
// 복사됐으면 true, 폴백까지 실패하면 false — 호출 측이 실패를 알린다 (예전에는 실패해도 '복사 완료'가 떴다)
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

// 복사할 텍스트 — Plain + タブ区切り ON이면 Word 표·Excel에 붙일 수 있게 칸을 탭으로 나눈다(공백 run → 탭, 개행은 그대로).
// 그 밖의 형식이나 タブ区切り OFF면 그대로. 복사 버튼·예문 행 복사·출력 선택 자동복사가 모두 이 규칙을 쓴다.
// table: 같은 내용의 표(TSV)를 만드는 함수 — 글로스·번역 블록은 공백을 탭으로 바꾸면 빈 칸이 사라지고, 여러 낱말 글로스와
// 번역이 쪼개지고, 번호가 첫 행에만 칸을 더해 열이 어긋나므로 표를 직접 만든다. null을 돌려주면(둘 다 없음) 공백 치환
export function toClipboardText(
  text: string,
  format: OutputFormat,
  tabCopy: boolean,
  table?: () => string | null,
): string {
  if (format !== 'plain' || !tabCopy) return text;
  return table?.() ?? spacesToTabs(text);
}

const spacesToTabs = (text: string) => text.replace(/[^\S\r\n]+/g, '\t');

// 출력의 일부(start–end)만 골랐을 때의 table. 표의 구조는 알 수 없어 공백을 탭으로 바꾸되, 번역 줄은 나누지 않는다.
// 번역 줄의 일부만 골랐어도 번역이므로 줄 전체로 판단한다
export function tabbedSelection(
  output: string,
  start: number,
  end: number,
  translationRows: ReadonlySet<string>,
): string {
  const rows: string[] = [];
  let at = start === 0 ? 0 : output.lastIndexOf('\n', start - 1) + 1;
  for (const row of output.slice(at).split('\n')) {
    if (at > end) break;
    const picked = row.slice(Math.max(0, start - at), end - at);
    rows.push(translationRows.has(row) ? picked : spacesToTabs(picked));
    at += row.length + 1;
  }
  return rows.join('\n');
}

// 나란히 보기의 예문 하나(행 복사) — 현재 형식으로. 글로스나 번역이 있으면 표는 TSV 형식으로 직접 만든다
// (번호는 첫 행, 나머지 행은 빈 칸). 둘 다 없으면 공백 치환 그대로 — 번호 위치(둘째 줄 앞)를 바꾸지 않는다
export function exampleClipboardText(
  tokens: string[],
  romas: string[],
  gloss: string[] | undefined,
  format: OutputFormat,
  {
    numbered,
    exampleIndex,
    tabCopy,
    translation,
  }: { numbered: boolean; exampleIndex: number; tabCopy: boolean; translation?: string },
): string {
  const o = { numbered, exampleIndex, translation };
  const glossed = hasAnnotations([{ tokens, romas, gloss, translation }]);
  return toClipboardText(formatSingleGlossedExample(tokens, romas, gloss, format, o), format, tabCopy, () =>
    glossed ? formatSingleGlossedExample(tokens, romas, gloss, 'gloss', o) : null,
  );
}
