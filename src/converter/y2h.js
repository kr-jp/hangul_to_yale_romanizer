// Yale 로마자 → 한글 역변환
// 그래프 기반 음절 분할 + 빔서치 DP. 빈도 데이터가 없으면 탐욕 파서로 폴백
import mappings from '../data/mappings.json' with { type: 'json' };
import following from '../data/following.json' with { type: 'json' };
import { convert } from './h2y.js';
import {
  CHOSEONG, JUNGSEONG, JONGSEONG,
  SBase, NCount, TCount,
  J2Y, BILABIALS, DOUBLE_CODA_SPLIT,
  isHangulSyllable, composeHangul,
} from './hangul.js';

// Yale → 자모 역매핑
const Y2J = {};
for (const [jamo, yale] of Object.entries(J2Y)) Y2J[yale] = jamo;

// 두 자모 → 겹받침 자모 결합 (DOUBLE_CODA_SPLIT 역방향)
const DOUBLE_CODA_JOIN = {};
for (const [compound, parts] of Object.entries(DOUBLE_CODA_SPLIT)) {
  DOUBLE_CODA_JOIN[parts] = compound;
}

const YALE_CONSONANTS = new Set(mappings.yaleConsonants);
const YALE_VOWELS = new Set(mappings.yaleVowels);
const YALE_CODAS = new Set(mappings.yaleCodas);
const YALE_ONSETS = new Set(mappings.yaleOnsets);
const Y2J_CODA = mappings.yaleToJamoCoda;
const YALE_DOUBLE_CODA = mappings.yaleDoubleCoda;
const ALL_CODAS = new Set([...YALE_CODAS, ...Object.keys(YALE_DOUBLE_CODA)]);

// 빈도 데이터(외부 주입). 없으면 탐욕 파서가 사용됨
let syllableFreq = null;
let bigramFreq = null;
let wordFreq = null;
let pieceMasks = null; // 하이픈 옆에서 먼저 읽을 조각 → 자리의 비트 (Map, 아래 "먼저 읽을 목록")
let wholeMasks = null; // 나누지 않은 어절 가운데 먼저 읽을 것 → 1 또는 2 (Map, 위와 같은 곳)

// run 단위 후보 캐시 — 같은 어절의 반복·타이핑 중 재계산을 피한다 (대량 입력 성능).
// 결과가 빈도 데이터·옵션에 따라 달라지므로 키에 옵션을 넣고, 데이터 주입 시 비운다.
// 사용자 사전(opts.dict)이 있으면 사전 객체마다 별도 캐시 — 사전을 고치면 새 객체가 되어 자연히 새 캐시
const runCache = new Map();
let dictCaches = new WeakMap();
const RUN_CACHE_MAX = 50000;

function cacheFor(dict) {
  if (!dict) return runCache;
  let cache = dictCaches.get(dict);
  if (!cache) {
    cache = new Map();
    dictCaches.set(dict, cache);
  }
  return cache;
}

// '비트: 읽기 읽기 …'로 묶인 목록 → 읽기마다의 비트
const masksOf = (list) => list && new Map(Object.entries(list).flatMap(
  ([mask, readings]) => readings.split(' ').map((r) => [r, Number(mask)]),
));

// UI 레이어가 fetch 후 호출. {syllable, bigram, word, piece, whole} 형태로 주입
export function setFrequencyData({ syllable = null, bigram = null, word = null, piece = null, whole = null } = {}) {
  syllableFreq = syllable;
  bigramFreq = bigram;
  wordFreq = word;
  pieceMasks = masksOf(piece);
  wholeMasks = masksOf(whole);
  runCache.clear();
  dictCaches = new WeakMap();
}

// 빔서치/단어 보너스 가중치
const PENALTY_UNI = -8.0;
const W_BI = 0.7;
const BI_MISS_BASE = -13.0;
const BEAM_K = 5;
const W_WORD_2 = 1.5;
const W_WORD_3 = 3.5;
// 1·2위 후보의 점수 차가 이보다 작으면 틀리기 쉬운 어절로 본다 (isUncertain). 위의 가중치나 빈도 데이터를 바꾸면 다시 잰다
export const UNCERTAIN_GAP = 4;

// 최장 일치로 토큰 추출
function matchYaleToken(str, pos, tokenSet) {
  for (let len = 3; len >= 1; len--) {
    const sub = str.slice(pos, pos + len);
    if (tokenSet.has(sub)) return sub;
  }
  return null;
}

// 지정 위치의 가능한 모든 토큰(최장→최단)
function allTokensAt(str, pos, tokenSet) {
  const results = [];
  for (let len = 3; len >= 1; len--) {
    if (pos + len > str.length) continue;
    const sub = str.slice(pos, pos + len);
    if (tokenSet.has(sub)) results.push(sub);
  }
  return results;
}

// Yale run: Yale 로마자와 경계 기호(. - =)의 연속. 그 밖의 문자(공백·숫자·괄호 등)는 변환하지 않고 보존.
// '='(접어 경계)는 글자 사이에 있고 앞말에 모음이나 '-'가 있는 것만이다 (haksayng=i-pnita, na=n, -n=ke=ya). 등호(n=12, m=n)와,
// 대화 전사에서 말이 바로 이어짐을 나타내는 어절 앞뒤의 '='(=ung, kulayse=)는 run에 넣지 않으므로 그대로 남는다
// (실제 논문에서 확인, 2026-12). 앞말은 한 음절이 들어가고 남을 만큼만 본다 (긴 글에서 run마다 처음부터 훑지 않게)
const YALE_RUN = /[a-z.\-]+(?:(?<=[aeiou\-][a-z.\-=]{0,20})(?<=[a-z])=(?=[a-z])[a-z.\-]+)*/gi;

// 형태소 경계는 '-'와 '='다 ('.'은 음절 경계일 뿐이다). 아래에서 '하이픈'이라고 적은 규칙은 '='에도 똑같이 쓴다
const isMorphemeBoundary = (sep) => sep === '-' || sep === '=';
const HAS_MORPHEME_BOUNDARY = /-|[a-z]=[a-z]/i;

// Yale에 쓰이지 않는 로마자(b d f j q r v x z, ng 밖의 g)가 든 구간은 영어 이름 등 다른 표기로 보고
// 원문 그대로 둔다 (John-un → John-은). 대문자로만 된 2글자 이상(IP, NOM 등 약어·범주 기호)도 같다
const NON_YALE = /[bdfjqrvxz]|(?<!n)g/;
const ALL_CAPS = /^[A-Z]{2,}$/;
function isForeignSegment(raw) {
  return NON_YALE.test(raw.toLowerCase()) || ALL_CAPS.test(raw);
}

// text[from]부터 step 방향으로 pattern에 맞는 글자가 끝나는 자리
function scanWhile(text, from, step, pattern) {
  let i = from;
  while (pattern.test(text[i] ?? '')) i += step;
  return i;
}

// text[at]이 낱말에 붙은 괄호인가 — -(u)n, (n)un, kap(s)-i, ka-*(n). 형태소 표기의 괄호는 이 모양이고,
// 떨어져 있는 괄호 속 자음은 쪽수 (p. 12)·통계 (p < .05)·예문 번호 (c) 등이다 (실제 논문에서 확인, 2026-12)
// - 괄호 안은 로마자와 형태소 기호뿐이다. 띄어쓰기·숫자·마침표가 있으면 아니다 — t(24), Kim(n.d.)
// - 괄호 앞이나 뒤에 '-'(앞은 '*'도) 또는 Yale 낱말이 바로 이어진다. 영어 낱말이면 아니다 — subject(s)
const PAREN_INNER = /[a-zA-Z\-/~*?]/;
const LETTER = /[a-zA-Z]/;
function isAttachedParen(text, at) {
  const opens = text[at] === '(';
  if (!opens && text[at] !== ')') return false;
  const step = opens ? 1 : -1;
  const mate = scanWhile(text, at + step, step, PAREN_INNER);
  if (text[mate] !== (opens ? ')' : '(')) return false;
  const open = Math.min(at, mate);
  const close = Math.max(at, mate);
  const inner = text.slice(open + 1, close);
  if (isForeignSegment(inner)) return false;
  if (/[-*]/.test(text[open - 1] ?? '') || text[close + 1] === '-') return true;
  // 괄호 안과 합쳐 모음이 있어야 낱말이다 — n(un)은 맞고 p(w)는 아니다
  const isYaleWord = (word) => word !== '' && !isForeignSegment(word) && /[aeiou]/i.test(word + inner);
  return isYaleWord(text.slice(scanWhile(text, open - 1, -1, LETTER) + 1, open))
    || isYaleWord(text.slice(close + 1, scanWhile(text, close + 1, 1, LETTER)));
}

// run(text[start, end))이 숫자에 붙은 번호의 글자인가 — (1a), (5)a, 2001a와 범위·나열 (3a-c), (7a–e), (4b,e).
// run 전체가 한 글자씩일 때만이다 (3a-ka, 3e.cel은 한국어). i가 있으면 번호로 보지 않는다 — 숫자에 바로 붙는
// 한 글자 가운데 i만은 한국어로도 흔하다 (3i → 3이)
const LABEL_LETTERS = /^[a-hj-z](?:[.\-=][a-hj-z])*[.\-]*$/i;
const LABEL_START = /(?:[0-9０-９]|[(（[][0-9０-９]+[)）\]])(?:[a-hj-z][-\u2012\u2013\u2212~〜～,，、/・])*$/i; // 대시는 input-text.ts와 같은 셋
function isNumberLabel(text, start, end) {
  // 앞쪽은 번호 하나가 들어갈 만큼만 본다 (긴 글에서 run마다 처음부터 훑지 않게)
  return LABEL_LETTERS.test(text.slice(start, end)) && LABEL_START.test(text.slice(Math.max(0, start - 40), start));
}

// run이 줄머리의 번호로 본 표기(labels: 'a.', '(i)', 'A：' — lib/example-labels.ts)의 글자인가. text는 토큰 하나.
// 번호 뒤에 구두점이나 본문이 바로 이어지기도 한다 — (i), (ii). a．Chelswu-ka
function isListedLabel(text, start, end, labels) {
  const from = Math.max(0, start - 1); // 여는 괄호
  const close = scanWhile(text, end, 1, /['′’]/); // 닫는 괄호·쌍점·전각 마침표 (반각 '.'은 run에 들어 있다)
  return labels.has(text.slice(from, end)) || labels.has(text.slice(from, close + 1));
}

// run(text[start, end))의 앞뒤 맥락 — 바로 닿은 문자, 그것이 낱말에 붙은 괄호인지, 번호의 글자인지.
// 낱말에 붙은 괄호의 글자는 번호가 아니다 — -(i)na → -(이)나
function contextAt(text, start, end, labels) {
  const attachedBefore = isAttachedParen(text, start - 1);
  return {
    before: text[start - 1],
    after: text[end],
    attachedBefore,
    attachedAfter: isAttachedParen(text, end),
    label: isNumberLabel(text, start, end) || (!!labels && !attachedBefore && isListedLabel(text, start, end, labels)),
  };
}

// run → 선두 기호(lead) + 본체(core) + 말미 기호(tail)
function splitRun(run) {
  const lead = run.match(/^[.\-]+/)?.[0] ?? '';
  const rest = run.slice(lead.length);
  const tail = rest.match(/[.\-]+$/)?.[0] ?? '';
  return { lead, core: rest.slice(0, rest.length - tail.length), tail };
}

// 본체 → 구간과 경계 기호가 번갈아 나오는 배열 (짝수 인덱스 = 구간).
// 형태소 경계는 음절 가운데 놓이기도 한다 — ha-yss-ta(했다), pw-ass-ta(봤다), mwunec-ye(무너져). 하이픈을 빼면 표준
// 표기(hayssta)와 같지만 구간마다 읽으면 읽히지 않으므로, 그런 경계의 앞뒤는 한 구간으로 잇는다 (실제 논문에서 확인, 2026-12)
// lead = 본체 앞의 기호. 앞에 다른 구간이나 '-'가 있으면 받침 자음으로 시작하는 어미일 수 있다 (ha-nta-yyo 한대요)
const SEPARATORS = /([.\-]+|=)/;
function splitCore(core, lead) {
  const pieces = core.split(SEPARATORS);
  // 순서대로 본다 — ke-y-eyyo는 key-eyyo(게에요)가 아니라 ke-yeyyo(거예요)
  for (const cutsSyllable of [cutsGlide, cutsVowel, cutsContraction]) {
    for (let i = 1; i < pieces.length;) {
      const [left, sep, right] = pieces.slice(i - 1, i + 2);
      const joined = (left + right).toLowerCase();
      if (cutsSyllable(left.toLowerCase(), right.toLowerCase(), sep) && sep.length === 1
        && !isForeignSegment(left) && !isForeignSegment(right) && isReadable(joined, i > 1 || lead.includes('-'))) {
        pieces.splice(i - 1, 3, left + right);
      } else {
        i += 2;
      }
    }
  }
  return pieces;
}

// 반모음 | 모음 — pw-ass(봤), masy-ess(마셨), cikyew-un(지겨운). ay·ey·oy·uy의 y는 모음 하나의 끝이므로 아니다 (hay-ess).
// 줄어든 어간 뒤에 조사 에·에게·에서나 '이'가 오는 일은 없다 — 영어 이름이나 변항이다 (Sally-eykey, Y-ey, W-i-ta)
function cutsGlide(left, right) {
  return /(?:^|[^aeou])y$|w$/.test(left) && /^[aeou]/.test(right) && !/^ey(?![aeoy])/.test(right);
}

// 모음 | y — ha-yss(했), ke-y(게), ha-yya(해야). y 뒤에 모음이 오면 다음 음절의 시작이다 (ka-ye)
function cutsVowel(left, right) {
  return /[aeou]$/.test(left) && /^y(?![aeiou])/.test(right);
}

// ㅅ·ㅈ·ㅊ | 여…·요 — mas-yess(마셨), mwunec-ye(무너져), kec-yo(거죠). 시·지·치가 어미와 줄어든 꼴이다. 받침 ㅅ·ㅈ·ㅊ 뒤에
// '여'로 시작하는 어미가 따로 오는 일은 없지만, 낱말이나 조사 '요'는 온다 (nuc-yelum 늦여름, kes-yo 것요)
function cutsContraction(left, right, sep) {
  if (!isMorphemeBoundary(sep) || !/[aeiou]/.test(left)) return false;
  return (/c$/.test(left) && right === 'yo')
    || (/(?:c|ch|(?<!s)s)$/.test(left) && /^ye(?:ss.*|se|ya|to|la|yo)?$/.test(right));
}

// 구간 전체가 Yale 음절로 나뉘는가. attached면 앞 음절의 받침으로 시작해도 된다
function isReadable(seg, attached) {
  const ends = new Set([0]); // 음절이 끝날 수 있는 자리. 아래에서 더한 자리도 이어서 순회한다
  if (attached) for (const coda of allTokensAt(seg, 0, ALL_CODAS)) ends.add(coda.length);
  for (const start of ends) {
    for (const onset of ['', ...allTokensAt(seg, start, YALE_ONSETS)]) {
      for (const vowel of allTokensAt(seg, start + onset.length, YALE_VOWELS)) {
        const end = start + onset.length + vowel.length;
        ends.add(end);
        for (const coda of allTokensAt(seg, end, ALL_CODAS)) ends.add(end + coda.length);
      }
    }
  }
  return ends.has(seg.length);
}

// run의 본체 구성 — key = 사전 키(소문자 본체), segments = 구간(소문자, splitCore),
// vowel = 구간에 모음 글자가 있는지 (없으면 자음만의 형태소). 본체가 없으면 null
function runInfo(run) {
  const { lead, core, tail } = splitRun(run);
  if (!core) return null;
  const segments = splitCore(core, lead).filter((_, i) => i % 2 === 0).map((s) => s.toLowerCase());
  return { lead, tail, key: core.toLowerCase(), segments, vowel: segments.map((s) => /[aeiou]/.test(s)) };
}

// 후보 창(사용자 사전 학습)용 토큰 구성. Yale run이 정확히 1개이고 본체가 있을 때만, 아니면 null.
// prefix/suffix = run 앞뒤의 비-Yale 문자(구두점 등), lead/tail = run 앞뒤의 '.'/'-'
export function analyzeToken(word) {
  if (!word) return null;
  const runs = [...word.matchAll(YALE_RUN)];
  if (runs.length !== 1) return null;
  const info = runInfo(runs[0][0]);
  if (!info) return null;
  const m = runs[0];
  return { ...info, prefix: word.slice(0, m.index), suffix: word.slice(m.index + m[0].length) };
}

// 텍스트 안의 모든 Yale run 구성 (사용자 사전 항목이 실제로 쓰이는지 판정용)
export function yaleRunsIn(text) {
  const out = [];
  for (const m of (text || '').matchAll(YALE_RUN)) {
    const info = runInfo(m[0]);
    if (info) out.push(info);
  }
  return out;
}

// Yale → 한글 메인 진입점. 줄/공백/구두점은 그대로 보존.
// opts: { labial = true, keepHyphens = false, dict = null, labels = null } — keepHyphens면 어절 내부의 '-'·'='(형태소
// 경계)를 출력에 남긴다. dict는 사용자 사전 { segment: Map, whole: Map } (src/lib/user-dict.ts).
// labels는 줄머리의 번호로 본 표기의 집합 (src/lib/example-labels.ts) — 토큰별로 변환할 때만 쓴다
export function reverseConvert(text, opts = {}) {
  if (!text || !text.trim()) return '';
  return text.replace(YALE_RUN, (run, offset) =>
    parseYaleWord(run, opts, contextAt(text, offset, offset + run.length, opts.labels)));
}

// Yale run 1개 → 최선의 한글 1개 (rankRun의 1위). ctx = run 앞뒤의 맥락 (contextAt)
export function parseYaleWord(word, opts = {}, ctx = {}) {
  return rankRun(word, opts, ctx)[0]?.hangul ?? '';
}

// 한 토큰(공백 단위)의 top-K 한글 후보. 모호성 없는 단어는 후보 1개, 빈도 데이터가 없으면 best 1개만.
// 토큰에 비-Yale 문자(?, ,, ! 등)가 섞여 있으면 Yale run만 변환하고 앞뒤 문자는 보존.
// '.'·'-'·'='가 든 어절도 후보를 낸다 — 경계는 음절 분할을 고정할 뿐, 각 구간 안은 여전히 확률 변환이므로
export function parseYaleWordCandidates(word, opts = {}, k = 5) {
  if (!word) return [];
  const runs = [...word.matchAll(YALE_RUN)];
  // Yale run이 없는 토큰(숫자·기호 등)은 원형 그대로 후보 1개 — 토큰 소실 방지 (2026-06-12)
  if (!runs.length) return [{ hangul: word, score: 0 }];
  // run이 2개 이상(내부 구두점 혼합, 예: 'ka,na', '-(u)n')이면 각 run을 결정론 변환해 제자리 치환.
  // 후보 분기는 단일 run일 때만 — 혼합 토큰은 best 1개로 변환 누락만 방지 (2026-06-12)
  if (runs.length > 1) return [{ hangul: reverseConvert(word, opts), score: 0 }];
  const m = runs[0];
  const prefix = word.slice(0, m.index);
  const suffix = word.slice(m.index + m[0].length);
  const all = rankRun(m[0], opts, contextAt(word, m.index, m.index + m[0].length, opts.labels));
  const candidates = syllableFreq && bigramFreq ? all.slice(0, k) : all.slice(0, 1);
  if (!prefix && !suffix) return candidates;
  return candidates.map((c) => ({ ...c, hangul: prefix + c.hangul + suffix }));
}

// 틀리기 쉬운 어절인가 — 나란히 보기의 점선 밑줄. 1·2위 후보의 점수 차가 작으면 그렇다고 본다. 후보가 둘 이상인 어절은
// 전체의 절반이 넘어(하이픈이 없으면 72~77%) 그것만으로는 표시가 뜻을 잃는다. 얼마나 붙고 얼마나 잡는지는 data/README.md
// - 하이픈이 없으면, 1위만 단어 목록에 있는 어절(드라마 / 들아마)은 뺀다
// - 하이픈이 있으면, 근거가 뚜렷한 조각은 점수 차를 미리 벌려 두었으므로(preferListed) 단어 목록은 보지 않는다.
//   단어 목록으로 빼면 둘 다 쓰이는 표기(noli-nun 노리는 / 놀이는)의 오류를 놓친다
export function isUncertain(word, opts = {}) {
  const [first, second] = parseYaleWordCandidates(word, opts, 2);
  if (!second || first.score - second.score >= UNCERTAIN_GAP) return false;
  return HAS_MORPHEME_BOUNDARY.test(word) || !isListedWord(first.hangul) || isListedWord(second.hangul);
}

function isListedWord(text) {
  return wordFreq?.[text.replace(/[^가-힣]/g, '')] !== undefined;
}

// Yale run 1개 → 점수 내림차순 한글 후보 (최소 1개, 최대 BEAM_K개).
// - 선두·말미의 '.'/'-' run은 그대로 보존: 문장부호(hankwuk.)와 인용형 하이픈(-ko → -고, mek- → 먹-)
// - 내부의 '.'/'-'/'='는 음절 경계를 고정하는 위치. 출력에서 '.'은 지우고, '-'와 '='는 keepHyphens일 때만 남긴다.
//   단 '..' 이상(말줄임표)이나 변환되지 않은 구간(CD-ROM의 CD 등) 옆의 기호는 원문 그대로 둔다.
//   음절 가운데 놓인 경계(ha-yss-ta)는 한글로 나눌 수 없으므로 없는 것으로 본다 (했-다, splitCore)
// - 구간별 후보를 빔으로 결합(점수 = 구간 점수의 합)하므로 하이픈이 든 어절도 후보를 고를 수 있다.
//   1위는 구간별 최선의 연결과 같다 — 경계 바이그램을 더해도 정확도가 오르지 않아 넣지 않음 (실측)
// - 자음만의 구간은 앞 음절의 종성으로 결합(ka-ss-ta → 갔다). 결합할 수 없거나 keepHyphens에서 '-' 뒤에
//   오면, 형태소 표기 맥락(하이픈이나 낱말에 붙은 괄호에 인접, 하이픈 없는 숫자 인접 제외)의 소문자에 한해
//   자모로 쓴다 (-(u)n → -(으)ㄴ, ka-ss-ta → 가-ㅆ-다, ku]-n1 → 그]-ㄴ1). 그 밖에는 원문 그대로
//   (NP, pp., (p. 12), 214m)
// - ㅈ·ㅊ·ㅅ만의 구간 뒤에 여…·요가 오면 앞 음절의 받침이 아니라 뒤 음절의 초성이다 — 지·치·시의 ㅣ가 줄어든 꼴
//   (toy-c-yo → 되죠, po-s-yess-ta → 보셨다). keepHyphens에서는 다른 자음과 같이 자모로 쓴다 (되-ㅈ-요)
// - Yale에 없는 글자가 든 구간(John)·대문자 약어(IP)는 원문 그대로. 숫자가 바로 붙은 단독 e는
//   공범주 표기(e1)로 보고 그대로 둔다. 번호의 글자(1a, 줄머리의 a.)도 그대로
// - opts.dict(사용자 사전)가 있으면 사전 항목이 엔진 결과보다 우선 (사전 형식은 user-dict.ts)
// 후보: { hangul, score, parts, dict } — parts는 구간별 출력(자음 구간은 자모·원문), 사전 문자열을 그대로
//   쓴 경우 null. dict는 사전 항목이 쓰였는지
// ctx: contextAt의 값 (run은 최장 일치이므로 before/after에 로마자·'.'·'-'는 오지 않는다)
function rankRun(run, { labial = true, keepHyphens = false, dict = null } = {}, ctx = {}) {
  const pb = /[()]/.test(ctx.before || '');
  const attB = !!ctx.attachedBefore;
  const attA = !!ctx.attachedAfter;
  const db = /\d/.test(ctx.before || '');
  const da = /\d/.test(ctx.after || '');
  const cache = cacheFor(dict);
  const label = !!ctx.label;
  const key = [labial, keepHyphens, pb, attB, attA, db, da, label].map(Number).join('') + '|' + run;
  const cached = cache.get(key);
  if (cached) return cached;

  const { lead, core, tail } = splitRun(run);
  let result = [{ hangul: run, score: 0 }]; // 기호만으로 된 run('-', '...')과 공범주 e, 번호의 글자는 그대로
  if (core) {
    // 사전의 전체 일치 항목: '-'('='도 된다)로 나눈 값이 구간 수와 맞으면 구간별 강제값, 아니면 값 문자열 그대로
    const wordValue = dict?.whole?.get(core.toLowerCase());
    const forced = wordValue === undefined ? null : wordValue.split(/[-=]/);
    // 원문의 경계대로 나눈 사전 값(ha-yss-ta → 하-였-다)과 번호의 범위(3a-y)는 음절 가운데의 경계도 잇지 않는다
    const written = core.split(SEPARATORS);
    const pieces = label || forced?.length === (written.length + 1) / 2 ? written : splitCore(core, lead);
    const lastIdx = pieces.length - 1; // 짝수 인덱스 = 구간, 홀수 인덱스 = 경계 기호
    const hyphenated = HAS_MORPHEME_BOUNDARY.test(run);
    // 하이픈이 음절 가운데에만 있으면(cikyew-un) 이은 뒤에는 하이픈 없는 어절과 같다
    const whole = lastIdx === 0 && !lead.includes('-') && !tail.includes('-');
    if (forced && forced.length !== lastIdx / 2 + 1) {
      result = [{ hangul: lead + wordValue + tail, score: 0, parts: null, dict: true }];
    } else if (!forced && !lead && !tail && da && core === 'e') {
      // 공범주 e₁ — PDF에서 복사하면 아래첨자가 일반 숫자가 된다 (어1이 되지 않게)
    } else if (!forced && label && !pieces.some((p) => dict?.segment?.has(p.toLowerCase()))) {
      // 번호의 글자 (1a) — 사전에 있는 글자이면 아래에서 사전대로
      result = [{ hangul: run, score: 0, parts: pieces.filter((_, i) => i % 2 === 0) }];
    } else {
      // raw: 직전 구간이 변환되지 않고 원문 그대로 남았는지 (경계 기호 출력 판정용)
      // onset: 다음 구간의 초성으로 넘긴 자모 (toy-c-yo의 ㅈ)
      let beam = [{ hangul: '', score: 0, raw: false, parts: [], dict: false, onset: '' }];
      for (let i = 0; i <= lastIdx; i += 2) {
        const raw = pieces[i];
        const seg = raw.toLowerCase();
        const sep = i > 0 ? pieces[i - 1] : '';
        const ellipsis = sep.includes('..');
        const sepOut = (prevRaw, curRaw) =>
          ellipsis || prevRaw || curRaw ? sep : keepHyphens ? sep.replace(/\./g, '') : '';
        if (/[aeiou]/.test(seg)) {
          let forcedPart = forced ? forced[i / 2] : dict?.segment?.get(seg);
          const foreign = forcedPart === undefined && isForeignSegment(raw);
          // 받침 자음으로 시작하는 어미 표기(sa-nta → 사-ㄴ다·산다, ka-lkka → 가-ㄹ까·갈까): 그 자음은
          // 자음만의 구간과 같은 규칙(앞 음절 받침에 결합, keepHyphens에서 '-' 뒤면 자모)으로, 나머지만 음절 변환
          let pre = foreign ? null : leadingCoda(seg);
          if (pre && forcedPart !== undefined) {
            // 사전 값도 그 자모로 시작할 때만 나눈다 (ㄴ다 → ㄴ + 다). 아니면 값 그대로
            const j = consonantJamo(pre);
            if (forcedPart.startsWith(j)) forcedPart = forcedPart.slice(j.length);
            else pre = null;
          }
          const body = pre ? seg.slice(pre.length) : seg;
          const cands =
            forcedPart !== undefined
              ? [{ hangul: forcedPart, score: 0, dict: true }]
              : foreign
                ? [{ hangul: raw, score: 0 }]
                : segmentCandidates(body, labial, pre ? null : whole ? WHOLE : hyphenated ? placeAt(pieces, i, tail) : null);
          const hyphenBefore = /[-=]/.test(sep);
          const preRaw = pre ? raw.slice(0, pre.length) : '';
          const preJamo = pre && preRaw === pre && !(i === 0 && db)
            && (hyphenBefore || (i === 0 && (lead.includes('-') || pb)))
            ? consonantJamo(pre)
            : null;
          const next = [];
          for (const b of beam) {
            // 앞 받침 자음까지 붙인 머리 (pre가 없으면 구간 사이 기호는 후보별로 정한다)
            let head = null;
            if (pre) {
              const attached = (keepHyphens && hyphenBefore) || ellipsis ? null : attachCoda(b.hangul, pre);
              head = attached ?? b.hangul + sepOut(b.raw, !preJamo) + (preJamo || preRaw);
            }
            for (const c of cands) {
              const curRaw = !c.dict && c.hangul.toLowerCase() === body;
              next.push({
                hangul: (head ?? b.hangul + sepOut(b.raw, curRaw)) + (b.onset ? attachOnset(b.onset, c.hangul) : c.hangul),
                score: b.score + c.score,
                raw: curRaw,
                parts: [...b.parts, (pre ? preJamo || preRaw : '') + c.hangul],
                dict: b.dict || !!c.dict,
                onset: '',
              });
            }
          }
          beam = topCandidates(next);
        } else {
          const hyphenBefore = /[-=]/.test(sep);
          const hyphenCtx = hyphenBefore || (i === 0 && lead.includes('-'));
          // 숫자에 붙은 자음은 단위·기호(214m)로 본다. 단 하이픈 뒤의 형태소에 붙은 숫자는 지표(-n1)
          const edgeDigit = (i === 0 && db) || (i === lastIdx && da && !hyphenCtx);
          const morph = !edgeDigit && (hyphenBefore || /[-=]/.test(pieces[i + 1] ?? '')
            || (i === 0 && (lead.includes('-') || attB))
            || (i === lastIdx && (tail.includes('-') || attA)));
          const forcedPart = forced ? forced[i / 2] : undefined;
          const ownJamo = consonantJamo(seg);
          // 사전 값이 이 자음의 자모이면 맥락과 관계없이 자모로 쓴다 ((n)을 ㄴ으로 고친 경우)
          const jamo = (morph && raw === seg) || (forcedPart !== undefined && forcedPart === ownJamo) ? ownJamo : null;
          const natural = jamo || raw;
          // 사전 값이 이 자음의 자모·원문과 다르면 그 문자열을 그대로 쓴다
          const literal = forcedPart !== undefined && forcedPart !== natural ? forcedPart : null;
          const toNext = !keepHyphens && jamo && literal === null && leadsNextSyllable(seg, pieces[i + 1], pieces[i + 2]);
          beam = topCandidates(beam.map((b) => {
            const parts = [...b.parts, literal ?? natural];
            if (toNext) return { ...b, parts, onset: jamo };
            if (literal !== null) {
              return { ...b, hangul: b.hangul + sepOut(b.raw, false) + literal, raw: false, parts, dict: true };
            }
            const attached = (keepHyphens && hyphenBefore) || ellipsis ? null : attachCoda(b.hangul, seg);
            if (attached) return { ...b, hangul: attached, raw: false, parts };
            return { ...b, hangul: b.hangul + sepOut(b.raw, !jamo) + natural, raw: !jamo, parts };
          }));
        }
      }
      result = beam.map((b) => ({ hangul: lead + b.hangul + tail, score: b.score, parts: b.parts, dict: b.dict || !!forced }));
    }
  }
  result.forEach(Object.freeze);
  if (cache.size >= RUN_CACHE_MAX) cache.clear();
  cache.set(key, result);
  return result;
}

// 모음을 포함한 구간의 후보 (빈도 데이터가 있으면 빔서치 top-K, 없으면 탐욕 파서 1개). place = 먼저 읽을 목록을 고르는 자리 (없으면 null)
function segmentCandidates(seg, labial, place) {
  if (!syllableFreq || !bigramFreq) return [{ hangul: parseYaleWordGreedy(seg, { labial }), score: 0 }];
  const cands = disambiguateSegment(seg, labial, true);
  return place === null ? cands : preferListed(cands, place);
}

// ===== 먼저 읽을 목록 =====
// 음절과 짧은 단어의 빈도를 이어 붙인 점수로는 밀리지만, 실제로는 다른 읽기보다 훨씬 흔한 것을 맨 앞에 놓는다 (data/README.md)
// - 나누지 않은 어절(빈도 데이터의 a): 안쪽의 짧은 단어 때문에 드문 읽기가 앞서는 일이 있다 (anipnita 안+입니다 / 아닙니다)
// - 하이픈 옆 조각(빈도 데이터의 h): 빈도는 어절에서 센 것이라, 혼자 쓰이지 않는 어간(아프-, 무너지-)이나 어절 끝에 오지 않는 꼴이
//   밀린다. 같은 철자라도 바로 뒤에 무엇이 오느냐로 읽기가 갈리므로 자리마다 따로다 — cwuki-ka 주기가 / cwuki-ko 죽이고
const WHOLE = -1; // 어절 전체. 아래의 PLACES는 하이픈 옆 조각의 자리
export const PLACES = ['other', 'end', 'coda', 'past', ...Object.keys(following)]; // 목록의 비트 순서
const [OTHER, END, CODA, PAST] = PLACES.keys();
// 뒤따르는 구간 → 자리. 'ka-'처럼 적은 것은 그 뒤에 더 이어질 때만 해당한다 (sala-ka-ss-ta 살아갔다 / sala-ka 사라가)
const PLACE_OF = new Map(Object.entries(following).flatMap(([name, words]) => words.split(' ').flatMap(
  (word) => [true, false].map((labial) => [convert(word, { labial }), PLACES.indexOf(name)]),
)));

// 구간 pieces[i]의 자리. 양쪽이 하이픈이나 어절의 끝이 아니면 조각이 아니므로 null ('.'은 음절 경계 — han.kwuk-e)
function placeAt(pieces, i, tail) {
  const isEdge = (sep) => sep === undefined || isMorphemeBoundary(sep);
  if (!isEdge(pieces[i - 1]) || !isEdge(pieces[i + 1])) return null;
  const next = pieces[i + 2]?.toLowerCase();
  const more = i + 3 < pieces.length || tail.includes('-');
  if (next === undefined) return more ? OTHER : END; // 인용형 mek-은 뒤에 올 것을 알 수 없다
  if (!/[aeiou]/.test(next) || leadingCoda(next)) return next.startsWith('ss') ? PAST : CODA;
  return (more ? PLACE_OF.get(`${next}-`) : undefined) ?? PLACE_OF.get(next) ?? OTHER;
}

// 목록에 있는 후보를 맨 앞으로 옮긴다. 위쪽 비트까지 있으면(다른 읽기가 거의 쓰이지 않는 것) 점선 밑줄(isUncertain)이
// 붙지 않을 만큼 점수를 벌린다
function preferListed(cands, place) {
  const [masks, first, sure] = place === WHOLE ? [wholeMasks, 1, 2] : [pieceMasks, 1 << place, (1 << place) << PLACES.length];
  const i = masks ? cands.findIndex((c) => masks.get(c.hangul) & (first | sure)) : -1;
  if (i < 0 || cands.length < 2) return cands;
  const rest = cands.filter((_, j) => j !== i);
  const gap = masks.get(cands[i].hangul) & sure ? UNCERTAIN_GAP + 1 : 0.01;
  return [{ ...cands[i], score: Math.max(cands[i].score, rest[0].score + gap) }, ...rest];
}

// 점수 내림차순(안정 정렬) + 같은 문자열 중복 제거 + 상위 BEAM_K
function topCandidates(list) {
  const seen = new Set();
  const out = [];
  for (const c of [...list].sort((a, b) => b.score - a.score)) {
    if (seen.has(c.hangul)) continue;
    seen.add(c.hangul);
    out.push(c);
    if (out.length >= BEAM_K) break;
  }
  return out;
}

// str 끝 음절의 종성으로 자음 구간을 결합 (가 + ss → 갔, 갈 + k → 갉). 불가하면 null
function attachCoda(str, seg) {
  const lastChar = str.slice(-1);
  if (!isHangulSyllable(lastChar)) return null;
  const codaJamo = YALE_DOUBLE_CODA[seg] || Y2J_CODA[seg];
  if (!codaJamo) return null;
  const SIndex = lastChar.codePointAt(0) - SBase;
  const TIndex = SIndex % TCount;
  const newCoda = TIndex === 0 ? codaJamo : DOUBLE_CODA_JOIN[JONGSEONG[TIndex] + codaJamo];
  if (!newCoda) return null;
  const onset = CHOSEONG[Math.floor(SIndex / NCount)];
  const vowel = JUNGSEONG[Math.floor((SIndex % NCount) / TCount)];
  const newChar = composeHangul(onset, vowel, newCoda);
  return newChar ? str.slice(0, -1) + newChar : null;
}

// 자음만의 구간이 다음 구간의 초성인가 (toy-c-yo, po-s-yess-ta)
function leadsNextSyllable(seg, sep, next) {
  return /^(?:c|ch|s)$/.test(seg) && isMorphemeBoundary(sep) && /^y[eo]/i.test(next) && !isForeignSegment(next);
}

// 자모를 str 첫 음절의 초성으로 결합 (ㅈ + 요 → 죠). ㅇ으로 시작하지 않으면 앞에 그대로 붙인다
function attachOnset(jamo, str) {
  const SIndex = isHangulSyllable(str[0] ?? '') ? str.codePointAt(0) - SBase : -1;
  if (CHOSEONG[Math.floor(SIndex / NCount)] !== 'ㅇ') return jamo + str;
  const vowel = JUNGSEONG[Math.floor((SIndex % NCount) / TCount)];
  return composeHangul(jamo, vowel, JONGSEONG[SIndex % TCount] || null) + str.slice(1);
}

// Yale 음절(자음 1개 + 모음, 또는 모음)로 시작하는가
function startsSyllable(s) {
  if (matchYaleToken(s, 0, YALE_VOWELS)) return true;
  const onset = matchYaleToken(s, 0, YALE_ONSETS);
  return !!onset && !!matchYaleToken(s, onset.length, YALE_VOWELS);
}

// 구간이 받침 자음으로 시작하면(nta, lkka, pnita) 나머지가 음절로 시작하게 되는 가장 짧은 받침, 아니면 null
function leadingCoda(seg) {
  if (startsSyllable(seg)) return null;
  for (let len = 1; len < seg.length; len++) {
    const pre = seg.slice(0, len);
    if ((YALE_DOUBLE_CODA[pre] || Y2J_CODA[pre]) && startsSyllable(seg.slice(len))) return pre;
  }
  return null;
}

// 자음만의 구간 → 호환 자모 (n → ㄴ, ss → ㅆ, lk → ㄺ, pp → ㅃ). Yale 자음이 아니면 null
const ONSET_ONLY_JAMO = { pp: 'ㅃ', tt: 'ㄸ', cc: 'ㅉ' };
function consonantJamo(seg) {
  return YALE_DOUBLE_CODA[seg] || Y2J_CODA[seg] || ONSET_ONLY_JAMO[seg] || null;
}

// ===== 스마트 파서: 그래프 + 빔서치 DP =====
// returnAll=true면 dp[n]의 top-K 후보를 모두 backtrack해 [{hangul, score}, ...] 반환
function disambiguateSegment(seg, labial, returnAll = false) {
  const n = seg.length;
  if (n === 0) return returnAll ? [] : '';

  const edges = Array.from({ length: n }, () => []);

  for (let i = 0; i < n; i++) {
    if (!/[a-z]/.test(seg[i])) continue;

    // A) 모음 단독 시작 (ㅇ 자동 삽입)
    const vowelsAtI = allTokensAt(seg, i, YALE_VOWELS);
    for (const v of vowelsAtI) {
      const vJamo = Y2J[v];
      const afterV = i + v.length;
      const h0 = composeHangul('ㅇ', vJamo, null);
      if (h0) edges[i].push({ end: afterV, hangul: h0 });
      addCodaEdgesGraph(seg, afterV, 'ㅇ', vJamo, edges[i]);
      addDoubleCodaEdgesGraph(seg, afterV, 'ㅇ', vJamo, edges[i]);
    }

    // B) 초성 자음 + 모음
    const onsetsAtI = allTokensAt(seg, i, YALE_ONSETS);
    for (const c of onsetsAtI) {
      const cJamo = Y2J[c] || 'ㅇ';
      const afterC = i + c.length;
      const vowelsAfterC = allTokensAt(seg, afterC, YALE_VOWELS);
      for (const v of vowelsAfterC) {
        const vJamo = Y2J[v];
        const afterV = afterC + v.length;

        // 양순음+u: 기본 해석 ㅜ, 대안 ㅡ에 패널티
        const isLabialU = labial && v === 'u' && BILABIALS.has(cJamo);
        if (isLabialU) {
          const vWu = 'ㅜ';
          const hWu0 = composeHangul(cJamo, vWu, null);
          if (hWu0) edges[i].push({ end: afterV, hangul: hWu0 });
          addCodaEdgesGraph(seg, afterV, cJamo, vWu, edges[i]);
          addDoubleCodaEdgesGraph(seg, afterV, cJamo, vWu, edges[i]);
        }

        const labialAltPenalty = isLabialU ? -1.5 : 0;
        const h0 = composeHangul(cJamo, vJamo, null);
        if (h0) edges[i].push({ end: afterV, hangul: h0, bonus: labialAltPenalty });
        addCodaEdgesGraph(seg, afterV, cJamo, vJamo, edges[i], labialAltPenalty);
        addDoubleCodaEdgesGraph(seg, afterV, cJamo, vJamo, edges[i], labialAltPenalty);
      }
    }
  }

  // dp[i] = [{score, prevPos, prevIdx, hangul, lastSyl, prevSyl}, ...]
  const dp = Array.from({ length: n + 1 }, () => []);
  dp[0].push({ score: 0, prevPos: -1, prevIdx: -1, hangul: '', lastSyl: '', prevSyl: '' });

  for (let i = 0; i <= n; i++) {
    if (dp[i].length > BEAM_K) {
      dp[i].sort((a, b) => b.score - a.score);
      dp[i].length = BEAM_K;
    }
    if (i >= n || !edges[i] || !edges[i].length) continue;

    for (let ci = 0; ci < dp[i].length; ci++) {
      const cand = dp[i][ci];
      for (const edge of edges[i]) {
        const uniScore = syllableFreq[edge.hangul] ?? PENALTY_UNI;
        let biScore = 0;
        if (cand.lastSyl) {
          const bigram = cand.lastSyl + edge.hangul;
          const bFreq = bigramFreq[bigram];
          biScore = (bFreq !== undefined) ? (W_BI * bFreq) : (W_BI * BI_MISS_BASE);
        }
        let wordBonus = 0;
        if (wordFreq) {
          if (cand.lastSyl && wordFreq[cand.lastSyl + edge.hangul] !== undefined) {
            wordBonus = W_WORD_2;
          }
          if (cand.prevSyl && cand.lastSyl) {
            const w3 = cand.prevSyl + cand.lastSyl + edge.hangul;
            if (wordFreq[w3] !== undefined) wordBonus = Math.max(wordBonus, W_WORD_3);
          }
        }
        const total = cand.score + uniScore + biScore + (edge.bonus || 0) + wordBonus;
        dp[edge.end].push({
          score: total,
          prevPos: i,
          prevIdx: ci,
          hangul: edge.hangul,
          lastSyl: edge.hangul,
          prevSyl: cand.lastSyl,
        });
      }
    }
  }

  if (!dp[n].length) {
    const fallback = parseYaleWordGreedy(seg, { labial });
    return returnAll ? (fallback ? [{ hangul: fallback, score: 0 }] : []) : fallback;
  }

  // dp[n]을 점수 내림차순 인덱스로 정렬
  const sortedIdx = dp[n].map((_, i) => i)
    .sort((a, b) => dp[n][b].score - dp[n][a].score);

  if (!returnAll) {
    return backtrackFrom(dp, n, sortedIdx[0]);
  }

  // top-K 후보를 모두 backtrack, 동일 결과는 한 번만
  const seen = new Set();
  const candidates = [];
  for (const idx of sortedIdx) {
    const hangul = backtrackFrom(dp, n, idx);
    if (!seen.has(hangul)) {
      seen.add(hangul);
      candidates.push({ hangul, score: dp[n][idx].score });
    }
  }
  return candidates;
}

function backtrackFrom(dp, n, startIdx) {
  const result = [];
  let pos = n, idx = startIdx;
  while (pos > 0 && dp[pos][idx]) {
    result.unshift(dp[pos][idx].hangul);
    const c = dp[pos][idx];
    pos = c.prevPos;
    idx = c.prevIdx;
  }
  return result.join('');
}

function addCodaEdgesGraph(word, afterV, onset, vowel, edgeList, bonus = 0) {
  const codas = allTokensAt(word, afterV, YALE_CODAS);
  for (const cd of codas) {
    const cdJamo = Y2J_CODA[cd];
    if (!cdJamo) continue;
    const afterCd = afterV + cd.length;
    const h = composeHangul(onset, vowel, cdJamo);
    if (h) edgeList.push({ end: afterCd, hangul: h, bonus });
  }
}

function addDoubleCodaEdgesGraph(word, afterV, onset, vowel, edgeList, bonus = 0) {
  for (const [dcYale, dcJamo] of Object.entries(YALE_DOUBLE_CODA)) {
    if (afterV + dcYale.length > word.length) continue;
    if (word.slice(afterV, afterV + dcYale.length) === dcYale) {
      const afterDC = afterV + dcYale.length;
      const h = composeHangul(onset, vowel, dcJamo);
      if (h) edgeList.push({ end: afterDC, hangul: h, bonus });
    }
  }
}

// ===== 탐욕 파서 (폴백) =====
export function parseYaleWordGreedy(word, { labial = true } = {}) {
  const syllables = [];
  let pos = 0;

  while (pos < word.length) {
    if (word[pos] === '.' || word[pos] === '-') { pos++; continue; }

    if (!/[a-z]/.test(word[pos])) {
      syllables.push(word[pos]);
      pos++;
      continue;
    }

    const start = pos; // 합성 실패 시 이 음절에서 소비한 문자를 그대로 되돌리기 위함
    let onset = 'ㅇ';
    let vowel = null;
    let coda = null;

    const consonant = matchYaleToken(word, pos, YALE_CONSONANTS);
    if (consonant) {
      const afterC = pos + consonant.length;
      const nextVowel = matchYaleToken(word, afterC, YALE_VOWELS);
      if (nextVowel) {
        onset = Y2J[consonant] || 'ㅇ';
        pos = afterC;
      } else {
        const directVowel = matchYaleToken(word, pos, YALE_VOWELS);
        if (directVowel) {
          onset = 'ㅇ';
        } else {
          syllables.push(word[pos]);
          pos++;
          continue;
        }
      }
    }

    vowel = matchYaleToken(word, pos, YALE_VOWELS);
    if (!vowel) {
      syllables.push(word[pos]);
      pos++;
      continue;
    }
    const vowelJamo = Y2J[vowel];
    pos += vowel.length;

    let finalVowel = vowelJamo;
    if (labial && vowel === 'u' && BILABIALS.has(onset)) {
      finalVowel = 'ㅜ';
    }

    coda = null;

    // 겹받침 우선 시도
    for (let dcLen = 3; dcLen >= 2; dcLen--) {
      const dcCandidate = word.slice(pos, pos + dcLen);
      if (YALE_DOUBLE_CODA[dcCandidate]) {
        const afterDC = pos + dcLen;
        const nextAfterDC = matchYaleToken(word, afterDC, YALE_VOWELS);
        if (!nextAfterDC && (afterDC >= word.length || word[afterDC] === '.' || !/[a-z]/.test(word[afterDC]) || matchYaleToken(word, afterDC, YALE_CONSONANTS))) {
          coda = YALE_DOUBLE_CODA[dcCandidate];
          pos += dcLen;
          break;
        }
      }
    }

    // 단일 종성
    if (!coda) {
      const codaCandidate = matchYaleToken(word, pos, YALE_CODAS);
      if (codaCandidate) {
        const afterCoda = pos + codaCandidate.length;

        const nextVowelAfterCoda = matchYaleToken(word, afterCoda, YALE_VOWELS);
        if (nextVowelAfterCoda) {
          // 동일 문자 반복(kk, ss)만 분할
          const isSameCharDoubled = codaCandidate.length === 2 && codaCandidate[0] === codaCandidate[1];
          if (isSameCharDoubled) {
            const shorter = codaCandidate[0];
            if (YALE_CODAS.has(shorter) && Y2J_CODA[shorter]) {
              const afterShorter = pos + 1;
              const remainderConsonant = matchYaleToken(word, afterShorter, YALE_CONSONANTS);
              if (remainderConsonant) {
                const afterRemainder = afterShorter + remainderConsonant.length;
                const vowelAfterRemainder = matchYaleToken(word, afterRemainder, YALE_VOWELS);
                if (vowelAfterRemainder) {
                  coda = Y2J_CODA[shorter];
                  pos += 1;
                }
              }
            }
          }
          if (!coda) coda = null;
        } else if (afterCoda < word.length && word[afterCoda] !== '.' && /[a-z]/.test(word[afterCoda])) {
          coda = Y2J_CODA[codaCandidate] || null;
          if (coda) pos += codaCandidate.length;
        } else {
          coda = Y2J_CODA[codaCandidate] || null;
          if (coda) pos += codaCandidate.length;
        }
      }
    }

    const hangul = composeHangul(onset, finalVowel, coda);
    // 합성할 수 없으면 소비한 문자열을 원형 그대로 — 모음만 남기면 초성·종성이 소리 없이 사라진다
    syllables.push(hangul || word.slice(start, pos));
  }

  return syllables.join('');
}
