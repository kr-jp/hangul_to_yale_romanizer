// 자동 저장 — deps가 바뀐 뒤 500ms 동안 더 바뀌지 않으면 저장한다.
// 페이지를 떠날 때(새로고침·닫기)는 기다리던 저장을 바로 한다. 반환값은 기다리던 저장을 취소하는 함수
import { useCallback, useEffect, useRef, type DependencyList } from 'react';

const DELAY_MS = 500;

export function useAutosave(save: () => void, deps: DependencyList): () => void {
  const timer = useRef<number | undefined>(undefined);
  const latest = useRef(save);
  useEffect(() => {
    latest.current = save;
  });

  const cancel = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
  }, []);

  useEffect(() => {
    timer.current = window.setTimeout(() => {
      timer.current = undefined;
      latest.current();
    }, DELAY_MS);
    return cancel;
    // 언제 저장할지는 호출 측이 deps로 정한다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useEffect(() => {
    const flush = () => {
      if (timer.current === undefined) return;
      cancel();
      latest.current();
    };
    window.addEventListener('pagehide', flush);
    return () => window.removeEventListener('pagehide', flush);
  }, [cancel]);

  return cancel;
}
