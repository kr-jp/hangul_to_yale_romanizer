import { formatSingleGlossedExample } from './gloss-format.js';
import type { OutputFormat } from './types';

// 클립보드 복사 — navigator.clipboard 실패 시 임시 textarea + execCommand 폴백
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

// 'タブ区切り'가 쓰이는 형식인가 — LaTeX과 Markdown은 칸을 &나 |로 나눈다
export const usesTabs = (format: OutputFormat) => format === 'plain';

// 복사할 텍스트 — Plain + タブ区切り ON이면 Word 표·Excel에 붙일 수 있게 칸을 탭으로 나눈다(공백 run → 탭, 개행은 그대로).
// 그 밖의 형식이나 タブ区切り OFF면 그대로. 복사 버튼·예문 행 복사·출력 선택(자동 복사와 Ctrl+C)이 모두 이 규칙을 쓴다.
// table: 같은 내용의 표(TSV)를 만드는 함수 — 글로스·번역 블록은 공백을 탭으로 바꾸면 빈 칸이 사라지고, 여러 낱말 글로스와
// 번역이 쪼개지고, 번호가 첫 행에만 칸을 더해 열이 어긋나므로 표를 직접 만든다. null을 돌려주면(둘 다 없음) 공백 치환
export function toClipboardText(
  text: string,
  format: OutputFormat,
  tabCopy: boolean,
  table?: () => string | null,
): string {
  if (!usesTabs(format) || !tabCopy) return text;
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

// 나란히 보기의 예문 하나(행 복사) — 현재 형식으로. 표는 TSV 형식으로 직접 만든다. 번호를 켜면 첫 행에만 붙으므로
// 나머지 행의 첫 칸을 비워 열을 맞춘다 (예전에는 글로스가 없으면 공백 치환이라 한 칸씩 밀렸다)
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
  }: { numbered: number; exampleIndex: number; tabCopy: boolean; translation?: string },
): string {
  const o = { numbered, exampleIndex, translation };
  return toClipboardText(formatSingleGlossedExample(tokens, romas, gloss, format, o), format, tabCopy, () =>
    formatSingleGlossedExample(tokens, romas, gloss, 'gloss', o),
  );
}
