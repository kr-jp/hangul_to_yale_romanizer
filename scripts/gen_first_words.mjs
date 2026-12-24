// data/syllable-freq.json に a（ハイフンなしで書いた語のうち、最初に読むものの一覧）を加える。
//
// 使い方:
//   python3 scripts/gen_syllable_freq.py     # u・b・w と、語ごとの回数 ~/.cache/hangul-yale-freq/words.tsv
//   node scripts/gen_first_words.mjs [words.tsv]
//
// 変換器（src/converter/y2h.js）の点数は音節と 2〜3 音節の単語の頻度をつないだものなので、語全体ではまれな読みが
// 先になることがある（anipnita → 안입니다、正しくは 아닙니다）。a にはそのような語だけを入れるので、
// u・b・w や変換器の重みを変えたときは作り直す。
import { readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { gzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { convert } from '../src/converter/h2y.js';
import { parseYaleWordCandidates, setFrequencyData } from '../src/converter/y2h.js';

const DATA = new URL('../data/syllable-freq.json', import.meta.url);
const FIRST = 2; // 다른 어느 읽기보다 이만큼 흔하면 맨 앞에 놓는다 (지금 1위가 아닐 때)
const SURE = 20; // 이만큼 흔하면 점선 밑줄도 붙이지 않는다
const TRACE = 2e-8; // 다른 읽기의 비율에 얹어 견주는 양. 몇 번 나오지 않은 어절을 우연히 고르지 않게 한다
const N_WORD = 20_000;
const RARE = 1e-7; // 이보다 드문 어절은 얻는 비율도 이보다 작아 N_WORD 안에 들지 못하므로 건너뛴다 (main에서 확인한다)
// 양순음 뒤의 ㅜ를 u로 쓴 것과 wu로 쓴 것 × 읽을 때의 설정
const SPELLINGS = [[true, true], [false, true], [false, false]];

// 어절 → 비율. 두 코퍼스를 같은 비중으로 섞는다
export function readWords(path) {
  const [header, ...lines] = readFileSync(path, 'utf8').trimEnd().split('\n');
  if (header !== 'word\tsubs\twiki') throw new Error('어절 목록의 형식이 다릅니다. gen_syllable_freq.py를 다시 돌리세요');
  const rows = lines.map((l) => l.split('\t')).map(([word, subs, wiki]) => [word, Number(subs), Number(wiki)]);
  let [subsTotal, wikiTotal] = [0, 0];
  for (const [, subs, wiki] of rows) {
    subsTotal += subs;
    wikiTotal += wiki;
  }
  return new Map(rows.map(([word, subs, wiki]) => [word, (0.5 * subs) / subsTotal + (0.5 * wiki) / wikiTotal]));
}

// [어절, 맨 앞에 놓아 얻는 비율, 다른 읽기보다 몇 배 흔한지]를 얻는 것이 큰 순서로. 철자가 여럿이면 가장 불리한 쪽을 따른다
export function wordsToMove(rates) {
  const out = [];
  for (const [word, rate] of rates) {
    if (rate < RARE) continue;
    let gain = 0;
    let times = Infinity;
    for (const [written, labial] of SPELLINGS) {
      const readings = parseYaleWordCandidates(convert(word, { labial: written }), { labial }).map((c) => c.hangul);
      const at = readings.indexOf(word);
      if (at < 0) continue; // 이 철자로는 나오지 않는 읽기 (wu를 끈 설정의 u)
      const others = readings.filter((_, i) => i !== at).map((r) => rates.get(r) ?? 0);
      times = Math.min(times, rate / (Math.max(0, ...others) + TRACE));
      if (at > 0) gain = Math.max(gain, rate - others[0]);
    }
    if (gain > 0 && times >= FIRST) out.push([word, gain, times]);
  }
  return out.sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1));
}

function main() {
  const path = process.argv[2] ?? `${homedir()}/.cache/hangul-yale-freq/words.tsv`;
  const { u, b, w, h } = JSON.parse(readFileSync(DATA, 'utf8'));
  setFrequencyData({ syllable: u, bigram: b, word: w });
  const words = wordsToMove(readWords(path)).slice(0, N_WORD);
  if (words.length < N_WORD || words.at(-1)[1] < RARE) throw new Error('RARE를 낮추세요. 건너뛴 어절이 들어갈 수 있습니다');
  // 변환기가 읽는 형식: 1 = 맨 앞에 놓기만 한다, 2 = 점선 밑줄도 붙이지 않는다
  const list = (sure) => words.filter(([, , times]) => (times >= SURE) === sure).map(([word]) => word).sort().join(' ');
  const a = { 1: list(false), 2: list(true) };
  const json = JSON.stringify({ u, b, w, a, h });
  writeFileSync(DATA, json);
  const size = (s) => `${Math.round(Buffer.byteLength(s) / 1024)} KB (gzip ${Math.round(gzipSync(s).length / 1024)} KB)`;
  console.error(`출력: data/syllable-freq.json  ${size(json)}, 그 가운데 a ${words.length.toLocaleString()}개 ${size(JSON.stringify(a))}`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main();
