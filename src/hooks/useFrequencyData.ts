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
    setStatus('loading');
    loadFrequencyData().then(
      () => {
        if (!cancelled) setStatus('ready');
      },
      (err: unknown) => {
        console.warn('[Yale] 빈도 데이터를 내려받지 못했습니다:', err);
        if (!cancelled) setStatus('failed');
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
