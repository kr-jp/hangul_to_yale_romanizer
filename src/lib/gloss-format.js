// 글로스 행과 번역 행을 더한 출력 포맷터 (순수 함수) — 설계 문서 §2.3
// 글로스도 번역도 없는 모든 경로는 format.js에 위임(delegation)해 바이트 동일을 구조적으로 보장한다.
// 2행 출력 로직을 재구현하지 않는다 — format.js는 import만 (불가침).
import { escapeLatex, escapeMarkdownCell, formatOutput, formatSingleExample } from '../converter/format.js';

// examples에 글로스·번역 부착: lines[i]가 glosses의 키면 examples[i]에 gloss 배열, translations의 키면 translation.
// 배열 길이는 토큰 수로 패딩/절단 (빈 셀 = ''). 키 미스매치 줄은 원본 그대로(무부착).
export function attachGlosses(examples, lines, glosses, translations = new Map()) {
  return examples.map((ex, i) => {
    const raw = glosses.get(lines[i]);
    const translation = translations.get(lines[i]);
    if (!raw && !translation) return ex;
    return {
      ...ex,
      ...(raw && { gloss: ex.tokens.map((_, j) => raw[j] ?? '') }),
      ...(translation && { translation }),
    };
  });
}

// 예문 단위 글로스 유무 판정 — 전부 공백이면 글로스 없음으로 취급
export function exampleHasGloss(ex) {
  return !!ex.gloss?.some((g) => g.trim() !== '');
}

export function exampleHasTranslation(ex) {
  return !!ex.translation?.trim();
}

// 글로스나 번역이 하나라도 있는가 — 없으면 2행 출력
export function hasAnnotations(examples) {
  return examples.some((ex) => exampleHasGloss(ex) || exampleHasTranslation(ex));
}

// ===== 번역의 따옴표 =====
// 따옴표 없이 적은 번역은 ‘ ’로 감싼다. 직접 따옴표를 단 번역은 그대로 둔다 — 머리말이나 덧붙인 말은 따옴표 밖에 쓴다
// (Intended: ‘…’, ‘…’ (lit. ‘…’), 「…」（作例）). '…'처럼 곧은 따옴표로 달았으면 ‘…’로 바꾼다
export function quoteTranslation(text) {
  const t = text.trim();
  const curly = curlySingleQuotes(t);
  return QUOTED.test(curly) ? curly : `‘${t}’`;
}

// 머리말은 쌍점·괄호 등으로 끝난다. 글자나 쉼표로 끝나면 문장 안의 따옴표다 (John’s ‘friend’ came, He said, ‘go’).
// ‘가 아닌 따옴표는 문장 안에서도 흔하므로, 번역 전체를 감싸고 뒤에 괄호로 덧붙인 말만 있을 때로 한정한다 (「行く」と言った)
const QUOTED =
  /^(?:[^‘“"「『]*[^\p{L}\p{N}\s,，、‘“"「『]\s*)?(?:‘|(?:“[^”]*”|"[^"]*"|「[^」]*」|『[^』]*』)[\s.,。．、]*(?:[([（［].*)?$)/u;

// 앞이 줄머리·빈칸·괄호·쌍점이면 여는 따옴표, 뒤가 줄 끝·빈칸·문장부호면 닫는 따옴표. 짝이 있을 때만 바꾼다 (don't, '90s)
function curlySingleQuotes(t) {
  const open = /(^|[\s([（［:：])'(?=\S)/g;
  const close = /(?<=\S)'(?=$|[\s.,;:!?)\]）］])/g;
  return t.search(open) >= 0 && t.search(close) >= 0 ? t.replace(open, '$1‘').replace(close, '’') : t;
}

// LaTeX의 따옴표로 — ‘ ’를 글자 그대로 두면 (u)pLaTeX이 전각으로 조판한다. 번역이 없으면 채워 넣을 빈 따옴표.
// ‘“는 {}로 떼어 놓는다 — 그대로 이으면(```) “‘로 조판된다
const LATEX_QUOTES = { '‘': '`', '’': "'", '“': '``', '”': "''" };
function latexTranslation(ex) {
  if (!exampleHasTranslation(ex)) return "`'";
  return escapeLatex(quoteTranslation(ex.translation))
    .replace(/[‘’](?=[“”])/g, '$&{}')
    .replace(/[‘’“”]/g, (q) => LATEX_QUOTES[q]);
}

// gloss (TSV): 기존 2행 + 글로스가 있는 예문에만 글로스 행(빈 셀은 '' — 탭 구분자가 자리를 보존) + 번역 행.
// 번역은 단어마다 나누지 않고 첫 칸에 통째로 둔다. 예문 사이 빈 줄 유지.
// first = 첫 예문의 번호, 0이면 번호 없음 (아래 Markdown·Plain도 같다)
function glossedTSV(examples, first) {
  const out = [];
  examples.forEach((ex, i) => {
    const num = first ? `(${first + i})\t` : '';
    const blank = first ? '\t' : '';
    out.push(num + ex.tokens.join('\t'));
    out.push(blank + ex.romas.join('\t'));
    if (exampleHasGloss(ex)) out.push(blank + ex.gloss.join('\t'));
    if (exampleHasTranslation(ex)) out.push(blank + quoteTranslation(ex.translation));
    if (i < examples.length - 1) out.push('');
  });
  return out.join('\n');
}

// LaTeX (gb4e): 글로스 예문은 \glll + 6칸 들여쓰기, 빈 셀은 {} (공백 구분 청크 수 정렬 보존).
// 글로스 없는 예문은 기존 \gll + 5칸 그대로. 번역은 \trans에. numbered 무시 (gb4e 자체 번호).
function glossedLatex(examples) {
  if (!examples.length) return '';
  const lines = ['\\begin{exe}'];
  for (const ex of examples) {
    lines.push('\\ex');
    if (exampleHasGloss(ex)) {
      lines.push(`\\glll ${ex.tokens.map(escapeLatex).join(' ')} \\\\`);
      lines.push(`      ${ex.romas.map(escapeLatex).join(' ')} \\\\`);
      // 빈 셀은 '{}', 공백 포함 셀(다단어 글로스)은 '{...}'로 감싸 \glll 청크 수를 보존
      lines.push(`      ${ex.gloss.map((g) => {
        const cell = escapeLatex(g.trim());
        if (cell === '') return '{}';
        return /\s/.test(cell) ? `{${cell}}` : cell;
      }).join(' ')} \\\\`);
    } else {
      lines.push(`\\gll ${ex.tokens.map(escapeLatex).join(' ')} \\\\`);
      lines.push(`     ${ex.romas.map(escapeLatex).join(' ')} \\\\`);
    }
    lines.push(`\\trans ${latexTranslation(ex)}`);
  }
  lines.push('\\end{exe}');
  return lines.join('\n');
}

// Markdown: 글로스 예문의 표에만 4행째 글로스 행 (빈 셀 '' → '|  |', 파이프가 자리 보존).
// 번역은 표 아래의 글로 — 빈 줄로 떼어 놓지 않으면 표의 행이 된다
function glossedMarkdown(examples, first) {
  const out = [];
  examples.forEach((ex, i) => {
    if (first) out.push(`(${first + i})`);
    out.push('| ' + ex.tokens.map(escapeMarkdownCell).join(' | ') + ' |');
    out.push('|' + ex.tokens.map(() => '---').join('|') + '|');
    out.push('| ' + ex.romas.map(escapeMarkdownCell).join(' | ') + ' |');
    if (exampleHasGloss(ex)) out.push('| ' + ex.gloss.map(escapeMarkdownCell).join(' | ') + ' |');
    if (exampleHasTranslation(ex)) out.push('', quoteTranslation(ex.translation));
    if (i < examples.length - 1) out.push('');
  });
  return out.join('\n');
}

// Plain: 예문마다 한 블록 ((num )원문 / 로마자 / 글로스 / 번역 — 글로스와 번역은 있는 것만), 블록 사이 빈 줄 1개.
// 번호는 블록 첫 행(원문 행) 선두 — 가운데 행에 붙으면 블록에서 어색하다.
// 글로스 없는 예문도 같은 블록 구조로 통일. plain은 비정렬 형식 — 빈 셀은 이중 공백.
function glossedPlain(examples, first) {
  const out = [];
  examples.forEach((ex, i) => {
    const num = first ? `(${first + i}) ` : '';
    out.push(num + ex.tokens.join(' '));
    out.push(ex.romas.join(' '));
    if (exampleHasGloss(ex)) out.push(ex.gloss.join(' '));
    if (exampleHasTranslation(ex)) out.push(quoteTranslation(ex.translation));
    if (i < examples.length - 1) out.push('');
  });
  return out.join('\n');
}

// 전체 출력. 글로스도 번역도 하나 없으면 formatOutput에 위임 ★바이트 동일
export function formatGlossedOutput(examples, format, { numbered = false } = {}) {
  if (!hasAnnotations(examples)) return formatOutput(examples, format, { numbered });
  const first = numbered ? 1 : 0;
  switch (format) {
    case 'gloss': return glossedTSV(examples, first);
    case 'latex': return glossedLatex(examples);
    case 'markdown': return glossedMarkdown(examples, first);
    default: return glossedPlain(examples, first);
  }
}

// 단일 예문(카드 복사). 글로스도 번역도 없으면(전부 공백이면) formatSingleExample에 위임 ★바이트 동일
export function formatSingleGlossedExample(
  tokens,
  romas,
  gloss,
  format,
  { numbered = false, exampleIndex = 0, translation = '' } = {},
) {
  const examples = [{ tokens, romas, gloss, translation }];
  if (!hasAnnotations(examples)) return formatSingleExample(tokens, romas, format, { numbered, exampleIndex });
  switch (format) {
    case 'latex': return glossedLatex(examples);
    case 'markdown': return glossedMarkdown(examples, numbered ? 1 : 0);
    case 'gloss': return glossedTSV(examples, numbered ? exampleIndex + 1 : 0);
    default: return glossedPlain(examples, numbered ? exampleIndex + 1 : 0);
  }
}
