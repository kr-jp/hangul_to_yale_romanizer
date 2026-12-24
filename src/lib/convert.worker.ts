// 대량 입력 변환 전용 Web Worker — 파일 드롭 등으로 수십만 자를 변환해도 화면이 멈추지 않게 한다.
// 메인 스레드와 같은 엔진·같은 빈도 데이터를 쓰므로 결과는 동기 경로와 동일하다
import { setFrequencyData } from '../converter/y2h.js';
import { buildFormattedOutput } from './convert-pipeline.ts';
import type { FrequencyTables } from './frequency-data.ts';
import type { ConvertOpts, Direction, OutputFormat, UserDict } from './types';

export interface ConvertRequest {
  id: number;
  text: string;
  opts: ConvertOpts;
  format: OutputFormat;
  numbered: number;
  direction: Direction;
  overrides: [string, string][];
  gloss: { enabled: boolean; entries: [string, string[]][]; translations: [string, string][] };
  // 메인 스레드가 내려받은 빈도 데이터. 이 Worker의 첫 Yale→한글 요청에만 싣는다 — 따로 내려받으면 실패도 따로 다뤄야 한다
  freq: FrequencyTables | null;
}

export interface ConvertResponse {
  id: number;
  output: string;
}

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<ConvertRequest>) => void) | null;
  postMessage(msg: ConvertResponse): void;
};

// 사용자 사전은 메시지마다 복제되어 새 객체로 온다. 내용이 같으면 이전 객체를 계속 써서
// 엔진의 사전별 run 캐시를 살린다 (입력 중 재변환이 매번 처음부터 계산되지 않게)
let lastDict: UserDict | null = null;
let lastDictKey = '';
function stableDict(dict: UserDict | null | undefined): UserDict | null {
  if (!dict) return null;
  const key = JSON.stringify([[...dict.segment], [...dict.whole]]);
  if (key !== lastDictKey) {
    lastDictKey = key;
    lastDict = dict;
  }
  return lastDict;
}

scope.onmessage = (e) => {
  const r = e.data;
  if (r.freq) setFrequencyData(r.freq);
  const opts = { ...r.opts, dict: stableDict(r.opts.dict) };
  const output = buildFormattedOutput(r.text, opts, r.format, r.numbered, r.direction, new Map(r.overrides), {
    enabled: r.gloss.enabled,
    map: new Map(r.gloss.entries),
    translations: new Map(r.gloss.translations),
  });
  scope.postMessage({ id: r.id, output });
};
