// Yale→한글 변환에 쓰는 빈도 데이터의 준비 상태. 방향이 Yale→한글이 되면 내려받기 시작한다
import { useCallback, useEffect, useState } from 'react';
import { frequencyTables, loadFrequencyData } from '@/lib/frequency-data';
import type { Direction } from '@/lib/types';

export type DataStatus = 'loading' | 'ready' | 'failed';

export function useFrequencyData(direction: Direction): { status: DataStatus; retry(): void } {
  const [status, setStatus] = useState<DataStatus>('loading');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (direction !== 'y2h' || frequencyTables()) return;
    let cancelled = false;
    // 상태는 지금 하던 일이 끝난 뒤에 바꾼다. Safari의 엔진에서는 내려받기의 끝이 다른 사건을 알리는 도중에 끼어들기도 하는데,
    // 그것이 input이면 React가 새 글을 알기 전에 입력란을 다시 그려 그 글이 사라진다. 치거나 붙여 넣은 글은 먼저 오는
    // 사건(keydown, paste 등)에서 처리되어 괜찮았지만, input만으로 들어온 글은 드물게 사라졌다
    const settle = (next: DataStatus) =>
      window.setTimeout(() => {
        if (!cancelled) setStatus(next);
      });
    setStatus('loading');
    loadFrequencyData().then(
      () => settle('ready'),
      (err: unknown) => {
        console.warn('[Yale] 빈도 데이터를 내려받지 못했습니다:', err);
        settle('failed');
      },
    );
    return () => {
      cancelled = true;
    };
  }, [direction, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  // 한글→Yale에는 데이터가 필요 없다. 한글→Yale을 보는 동안 내려받기가 끝났을 수 있으므로 데이터가 있는지 직접 본다
  const ready = direction !== 'y2h' || frequencyTables() !== null;
  return { status: ready ? 'ready' : status, retry };
}
