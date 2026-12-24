// data/syllable-freq.json に h（ハイフンの隣で最初に読む単位の一覧）を加える。
//
// 使い方:
//   python3 scripts/gen_syllable_freq.py     # u・b・w（a と h は消える）
//   python3 scripts/gen_piece_counts.py      # ~/.cache/hangul-yale-freq/pieces.tsv
//   node scripts/gen_hyphen_pieces.mjs [pieces.tsv]
//
// h に入れるのは、変換器（src/converter/y2h.js）の順位と形態素の頻度が食い違う単位だけなので、
// u・b・w や変換器の重み、src/data/following.json を変えたときは作り直す。
import { readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { gzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { convert } from '../src/converter/h2y.js';
import { parseYaleWordCandidates, PLACES, setFrequencyData, UNCERTAIN_GAP } from '../src/converter/y2h.js';

const DATA = new URL('../data/syllable-freq.json', import.meta.url);
const FIRST = 4; // 다른 어느 읽기보다 이만큼 흔하면 맨 앞에 놓는다 (지금 1위가 아닐 때)
const SURE = 20; // 이만큼 흔하면 점선 밑줄도 붙이지 않는다 (지금 점수 차가 작을 때)
const TRACE = 2.5e-8; // 밑줄을 없앨 때만 더 얹어 견주는 양 (자막에 0.5번 나온 만큼). 몇 번 나오지 않은 조각은 밑줄을 남긴다
const N_FIRST = 10_000; // 맨 앞으로 옮길 조각의 수
const N_SURE = 1_500; // 이미 1위여서 밑줄만 없앨 조각의 수
const ENOUGH = 3e-7; // 무엇이 이어지는지 모르는 자리의 근거로 충분한 양
const RARE = 1e-8; // 이보다 드문 조각은 견줄 필요도 없다

const OTHER = PLACES.indexOf('other');
const POOLED = PLACES.map((_, i) => i).filter((i) => !['end', 'coda', 'past'].includes(PLACES[i]));

// 조각 → { own: 자리별 비율, pooled: 끝과 자음 앞을 뺀 모든 자리의 합 }. 두 코퍼스를 같은 비중으로 섞는다
export function readCounts(path) {
  const [header, ...lines] = readFileSync(path, 'utf8').trimEnd().split('\n').map((l) => l.split('\t'));
  const expected = ['piece', ...['subs', 'wiki'].flatMap((c) => PLACES.map((p) => `${c}:${p}`))];
  if (header.join() !== expected.join()) throw new Error('자리의 종류가 변환기와 다릅니다. gen_piece_counts.py를 다시 돌리세요');
  const k = PLACES.length;
  const totals = [0, 0];
  for (const l of lines) for (let i = 0; i < 2 * k; i++) totals[i < k ? 0 : 1] += Number(l[i + 1]);
  return new Map(lines.map((l) => {
    const own = PLACES.map((_, i) => (0.5 * l[1 + i]) / totals[0] + (0.5 * l[1 + k + i]) / totals[1]);
    return [l[0], { own, pooled: POOLED.reduce((sum, i) => sum + own[i], 0) }];
  }));
}

// 조각이 후보로 나오는 표기마다 후보를 모은다 — 양순음 뒤의 ㅜ를 u로 쓴 것과 wu로 쓴 것, 설정도 둘이다
export function allReadings(counts) {
  const readings = new Map();
  for (const [piece, { own, pooled }] of counts) {
    if (Math.max(...own, pooled) < RARE) continue;
    for (const [written, labial] of [[true, true], [false, true], [false, false]]) {
      const yale = convert(piece, { labial: written });
      const key = `${yale} ${labial}`;
      if (!readings.has(key)) readings.set(key, parseYaleWordCandidates(yale, { labial }));
    }
  }
  return [...readings.values()].filter((cands) => cands.length > 1);
}

// 후보 rows 가운데 place에서 가장 흔한 것(top)과, 그것이 맨 앞에 놓거나(first) 밑줄까지 없앨(sure) 만큼 흔한지
function strongest(rows, place, { first, sure, trace, enough }) {
  const own = rows.map((r) => r.own[place]);
  // 무엇이 이어지는지 모르는 자리는 스스로의 근거가 모자라면 다른 자리의 근거를 합해서 본다
  const p = place === OTHER && Math.max(...own) < enough ? rows.map((r) => r.pooled) : own;
  const top = p.indexOf(Math.max(...p));
  const beats = (times, extra) => p.every((x, i) => i === top || p[top] >= times * (x + extra));
  return { top, first: beats(first, 0), sure: beats(sure, trace), used: p.map((x) => x > 0) };
}

// 목록 → { 자리의 비트: '조각 조각 …' }. 아래쪽 비트 = 맨 앞에 놓을 자리, 위쪽 비트 = 밑줄도 붙이지 않을 자리
export function selectPieces(counts, readings, options = {}) {
  const o = { first: FIRST, sure: SURE, trace: TRACE, enough: ENOUGH, nFirst: N_FIRST, nSure: N_SURE, ...options };
  // `조각 자리` → first·sure: 모든 표기에서 그만큼 흔한지. move·calm: 맨 앞으로 옮기거나 밑줄만 없애서 얻는 것(비율), 필요 없으면 -1
  const entries = new Map();
  const none = { own: PLACES.map(() => 0), pooled: 0 };
  for (const cands of readings) {
    const rows = cands.map((c) => counts.get(c.hangul) ?? none);
    const close = cands[0].score - cands[1].score < UNCERTAIN_GAP;
    for (let place = 0; place < PLACES.length; place++) {
      const best = strongest(rows, place, o);
      rows.forEach((r, i) => {
        if (!best.used[i]) return;
        const key = `${cands[i].hangul} ${place}`;
        const e = entries.get(key) ?? { first: true, sure: true, move: -1, calm: -1 };
        entries.set(key, e);
        const isTop = i === best.top;
        // 표기가 여럿이면 가장 불리한 쪽을 따른다 (풀이는 phwuli로도 phuli로도 쓰는데, phuli에는 프리도 있다)
        e.first &&= isTop && best.first;
        e.sure &&= isTop && best.sure;
        if (isTop && i > 0) e.move = Math.max(e.move, r.own[place] - rows[0].own[place], 0);
        if (isTop && i === 0 && close) e.calm = Math.max(e.calm, r.own[place]);
      });
    }
  }
  const masks = new Map();
  for (const [use, level, limit] of [['move', 'first', o.nFirst], ['calm', 'sure', o.nSure]]) {
    const effects = new Map(); // 조각 → 모든 자리에서 얻는 것
    for (const [key, e] of entries) {
      if (!e[level] || e[use] <= 0) continue;
      const [piece] = key.split(' ');
      effects.set(piece, (effects.get(piece) ?? 0) + e[use]);
    }
    for (const [piece] of [...effects].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, limit)) {
      PLACES.forEach((_, place) => {
        const e = entries.get(`${piece} ${place}`);
        if (!e || !e[level] || e[use] < 0) return;
        const bits = (use === 'move' ? 1 : 0) | (e.sure ? 1 << PLACES.length : 0);
        masks.set(piece, (masks.get(piece) ?? 0) | (bits << place));
      });
    }
  }
  const groups = {};
  for (const [piece, mask] of [...masks].sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1))) (groups[mask] ??= []).push(piece);
  return Object.fromEntries(Object.entries(groups).map(([mask, pieces]) => [mask, pieces.join(' ')]));
}

function main() {
  const path = process.argv[2] ?? `${homedir()}/.cache/hangul-yale-freq/pieces.tsv`;
  const { u, b, w, a } = JSON.parse(readFileSync(DATA, 'utf8'));
  setFrequencyData({ syllable: u, bigram: b, word: w });
  const counts = readCounts(path);
  const h = selectPieces(counts, allReadings(counts));
  const json = JSON.stringify({ u, b, w, a, h });
  writeFileSync(DATA, json);
  const size = (s) => `${Math.round(Buffer.byteLength(s) / 1024)} KB (gzip ${Math.round(gzipSync(s).length / 1024)} KB)`;
  const n = Object.values(h).reduce((sum, list) => sum + list.split(' ').length, 0);
  console.error(`출력: data/syllable-freq.json  ${size(json)}, 그 가운데 h ${n.toLocaleString()}개 ${size(JSON.stringify(h))}`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main();
