// Yale→한글 변환에 쓰는 빈도 데이터(약 1.5MB)를 내려받아 엔진에 넣는다. Yale→한글을 처음 쓸 때만 받는다.
// 데이터가 없으면 엔진은 음절을 앞에서부터 나누기만 해서 하이픈 없는 단어의 약 3분의 1이 틀린다.
// 그래서 앱은 데이터를 받기 전에는 결과를 만들지 않는다 (hooks/useFrequencyData)
import { setFrequencyData } from '../converter/y2h.js';

export interface FrequencyTables {
  syllable: Record<string, number>;
  bigram: Record<string, number>;
  word: Record<string, number>;
  piece: Record<string, string>;
  whole: Record<string, string>;
}

let tables: FrequencyTables | null = null;
let loading: Promise<void> | null = null;

// 엔진에 넣은 데이터 (아직 없으면 null) — Worker에는 메인 스레드가 이 값을 넘긴다
export const frequencyTables = (): FrequencyTables | null => tables;

// 실패하면 거절되고, 다시 부르면 새로 받는다. import()는 실패를 기억해 다시 시도하지 않는 브라우저가 있어 fetch로 받는다
export function loadFrequencyData(): Promise<void> {
  loading ??= download().then(
    (data) => {
      tables = data;
      setFrequencyData(data);
    },
    (err: unknown) => {
      loading = null;
      throw err;
    },
  );
  return loading;
}

async function download(): Promise<FrequencyTables> {
  const res = await fetch(new URL('../../data/syllable-freq.json', import.meta.url));
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const { u, b, w, a, h } = (await res.json()) as Record<string, unknown>;
  // 응답이 200이어도 데이터가 아닐 수 있다 (공용 와이파이의 로그인 화면은 위의 json()에서 걸린다)
  if (!isTable<number>(u) || !isTable<number>(b) || !isTable<number>(w) || !isTable<string>(a) || !isTable<string>(h)) {
    throw new Error('빈도 데이터의 형식이 다릅니다');
  }
  return { syllable: u, bigram: b, word: w, piece: h, whole: a };
}

const isTable = <T>(v: unknown): v is Record<string, T> => !!v && typeof v === 'object' && Object.keys(v).length > 0;
