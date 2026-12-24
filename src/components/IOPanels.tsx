// 입출력 패널 — 높이 동기화 구조 (설계 문서 §5) + 출력 선택 자동복사 (§4.2) + 입력 파일 DnD (§4.7)
// 리사이즈 핸들은 래퍼 1곳뿐 → 두 패널 높이가 정의상 항상 동일.
// 입력 측 선택 자동복사는 사용자 결정(2026-06-12)으로 제거 — 출력 측만 유지.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Button } from './ui/button';
import { Label } from './ui/label';
import { Textarea } from './ui/textarea';
import { useI18n } from '@/hooks/useI18n';
import { copyText, tabbedSelection, toClipboardText } from '@/lib/clipboard';
import { cn } from '@/lib/utils';
import { readTextFile, type LoadedText } from '@/lib/text-file';
import type { Direction, OutputFormat } from '@/lib/types';

// 파일 DnD 업로드 상한 (원본 dom.js MAX_UPLOAD_BYTES)
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

interface IOPanelsProps {
  direction: Direction;
  input: string;
  onInputChange(value: string, caret: number): void; // caret = 고친 직후의 커서 위치
  onFileLoad(file: LoadedText): void;
  onUndoFile(): boolean; // Ctrl+Z — 불러온 파일을 되돌렸으면 true
  output: string;
  pending?: boolean; // 변환 중 — 대량 입력을 Worker가 변환하거나(출력은 직전 결과) 빈도 데이터를 받는 중(출력 없음)
  dataFailed: boolean; // 빈도 데이터를 받지 못해 변환하지 않음
  onRetryData(): void;
  format: OutputFormat;
  tabCopy: boolean; // タブ区切り — 출력 선택 자동복사의 탭 치환 여부
  // 글로스·번역 블록의 표(TSV) — 출력 전체를 골랐을 때 공백 치환 대신 쓴다 (복사 버튼과 같은 결과)
  glossTable(): string | null;
  translationRows(): ReadonlySet<string>; // 출력에서 번역인 줄 — 일부만 골랐을 때 탭으로 나누지 않는다
  onCopied?(): void; // 자동복사 시 호출 (히스토리 확정용)
  inputAction?: ReactNode; // 입력 라벨 줄 오른쪽 끝의 도움말 버튼 (y2h의 입력 규칙)
  outputAction?: ReactNode; // 출력 라벨 줄 오른쪽 끝 (예문의 시작 번호)
}

// keyup 자동복사 트리거: Shift 동반 / Arrow* (원본 dom.js와 동일)
function isSelectionKeyUp(e: React.KeyboardEvent): boolean {
  return e.shiftKey || (e.key || '').startsWith('Arrow');
}

// Ctrl(Mac은 Cmd)과 함께 누른 글자인가. 한글 자판에서는 key가 자모로 올 수 있어, 그때는 글쇠의 자리로 본다
function isShortcut(e: React.KeyboardEvent, letter: 'a' | 'z'): boolean {
  if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return false;
  return /^[a-z]$/i.test(e.key) ? e.key.toLowerCase() === letter : e.code === `Key${letter.toUpperCase()}`;
}

export default function IOPanels({
  direction,
  input,
  onInputChange,
  onFileLoad,
  onUndoFile,
  output,
  pending = false,
  dataFailed,
  onRetryData,
  format,
  tabCopy,
  glossTable,
  translationRows,
  onCopied,
  inputAction,
  outputAction,
}: IOPanelsProps) {
  const { t } = useI18n();
  // 원본과 동일하게 입력/출력 공용 타이머 1개 (10ms 디바운스)
  const autoCopyTimer = useRef<number | undefined>(undefined);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const outputRef = useRef<HTMLTextAreaElement>(null);
  // 파일 드래그오버 시각 피드백 (원본 .dragover 클래스 상당)
  const [dragOver, setDragOver] = useState(false);
  // 파일을 읽는 동안 입력이 바뀌었을 수 있으므로 다 읽은 때의 것을 부른다
  const latestFileLoad = useRef(onFileLoad);
  useEffect(() => {
    latestFileLoad.current = onFileLoad;
  });

  // 입력 칸 밖에 파일을 떨어뜨리면 브라우저가 그 파일을 열어 앱(입력 중인 내용)이 사라진다 — 창 전체에서 막는다.
  // 입력 칸의 핸들러가 먼저 받은 이벤트(defaultPrevented)는 건드리지 않는다
  useEffect(() => {
    const block = (e: DragEvent) => {
      if (e.defaultPrevented || !e.dataTransfer?.types?.includes('Files')) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'none';
    };
    window.addEventListener('dragover', block);
    window.addEventListener('drop', block);
    return () => {
      window.removeEventListener('dragover', block);
      window.removeEventListener('drop', block);
    };
  }, []);

  // dragenter/dragover: 파일 드래그일 때만 preventDefault + 스타일 (원본 dom.js와 동일)
  function handleDragOver(e: React.DragEvent<HTMLElement>) {
    if (!e.dataTransfer?.types?.includes('Files')) return;
    e.preventDefault();
    setDragOver(true);
  }

  function handleDragLeave(e: React.DragEvent<HTMLElement>) {
    // 칸 안에서 라벨 줄 ↔ 입력란을 오갈 때는 나간 것이 아니다
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    e.preventDefault();
    setDragOver(false);
  }

  // drop: 첫 파일만. 5MB 초과 → fileTooLarge, 텍스트가 아니면 fileNotText, 인코딩을 모르면 fileEncoding.
  // 파일이 아닌 드롭(다른 곳에서 끌어온 글자)은 브라우저 기본 동작(입력란에 삽입)에 맡긴다 — handleDragOver·창 전체 차단과
  // 같은 조건. 예전에는 무조건 막아 글자를 끌어다 놓아도 아무 일도 없었다
  async function handleDrop(e: React.DragEvent<HTMLElement>) {
    if (!e.dataTransfer?.types?.includes('Files')) return;
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    if (file.size > MAX_UPLOAD_BYTES) {
      toast(t('fileTooLarge'), { duration: 2000 });
      return;
    }
    // 폴더를 놓았거나 그 사이에 지워진 파일이면 읽다가 실패한다
    const loaded = await readTextFile(file).catch(() => 'fileReadError' as const);
    if (typeof loaded === 'string') {
      toast(t(loaded), { duration: loaded === 'fileEncoding' ? 6000 : 3000 });
      return;
    }
    latestFileLoad.current(loaded);
    inputRef.current?.focus({ preventScroll: true }); // 바로 Ctrl+Z로 되돌릴 수 있게
  }

  // 출력에서 고른 부분을 복사할 텍스트 — Plain + タブ区切り ON일 때만 칸을 탭으로 (lib/clipboard toClipboardText).
  // 전체를 골랐으면 복사 버튼과 같게 글로스·번역 블록은 표로 만든다. 일부만 골랐으면 구조를 알 수 없어 공백 치환 (번역 줄은 빼고)
  // (변환 중이면 보이는 것은 직전 결과라 지금 입력으로 만든 표와 다를 수 있어 공백 치환)
  function selectedText(el: HTMLTextAreaElement): string {
    const { value, selectionStart: s, selectionEnd: e } = el;
    const sel = value.slice(s, e);
    if (!sel) return '';
    const table = sel === value && !pending ? glossTable : () => tabbedSelection(value, s, e, translationRows());
    return toClipboardText(sel, format, tabCopy, table);
  }

  function autoCopySelected(el: HTMLTextAreaElement) {
    window.clearTimeout(autoCopyTimer.current);
    autoCopyTimer.current = window.setTimeout(() => {
      const text = selectedText(el);
      if (!text) return;
      onCopied?.();
      void copyText(text).then((ok) => toast(t(ok ? 'copied' : 'copyFailed'), { duration: 2000 }));
    }, 10);
  }

  const isY2H = direction === 'y2h';

  return (
    // 리사이즈 핸들은 이 래퍼 1개에만 — 두 칸 높이 동기화의 구조적 보장.
    // overflow-hidden이라 이 안의 것은 1px도 밖으로 나가면 잘린다: 래퍼 반경 0, 라벨은 칸 안쪽, 포커스·드래그 표시는 안쪽 링
    // Safari는 핸들을 안의 것보다 먼저 그린다 — 출력 칸의 면(bg-muted)은 래퍼에 칠하고 출력 칸은 비워 두어야 핸들이 보인다
    <div className="h-[360px] max-h-[70vh] min-h-[180px] resize-y overflow-hidden bg-muted md:h-[256px]">
      <div className="grid h-full grid-cols-1 grid-rows-2 divide-y divide-border md:grid-cols-2 md:grid-rows-1 md:divide-x md:divide-y-0">
        {/* 드래그오버는 2px(잠깐 나타나는 '여기에 놓으세요' 신호) — 입력란에 포커스가 있어도 1px 포커스 선이 덮지 않게 둘 중 하나만.
            파일은 칸 어디에 놓아도 받는다 (라벨 줄 포함 — 링이 그려지는 범위와 같게).
            열려 있는 '입력 규칙' 팝오버 위에 놓아도 받는다 — 팝오버가 입력 칸을 거의 다 덮고, 그 이벤트도 이 칸으로 올라온다 */}
        <div
          className={cn('flex min-h-0 flex-col bg-background', dragOver ? 'ring-2 ring-inset ring-ring' : PANE_FOCUS)}
          onDragEnter={handleDragOver}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={(e) => void handleDrop(e)}
        >
          {/* 출력 칸 라벨 줄과 같은 구조 — 오른쪽 끝의 버튼(24px)은 -my-0.5로 줄 높이 20px 안에 들어가고,
              -mr-2로 버튼 글자의 오른쪽 끝이 칸 안쪽 12px 선에 온다. 감싸는 div가 flex라야 글줄 여백 없이 버튼 높이 그대로다.
              relative: 줄 전체를 덮는 라벨의 누르는 영역(PANE_LABEL) 위에 놓이게 */}
          <div className="relative flex shrink-0 items-center px-3 pb-1 pt-2.5">
            <Label htmlFor="input" className={PANE_LABEL}>
              {t(isY2H ? 'labelInputY2H' : 'labelInput')}
            </Label>
            {inputAction && <div className="relative -my-0.5 -mr-2 ml-auto flex">{inputAction}</div>}
          </div>
          <Textarea
            id="input"
            ref={inputRef}
            rows={5}
            value={input}
            onChange={(e) => onInputChange(e.target.value, e.target.selectionEnd)}
            onKeyDown={(e) => {
              if (isShortcut(e, 'z') && onUndoFile()) e.preventDefault();
            }}
            placeholder={t(isY2H ? 'placeholderY2H' : 'placeholderH2Y')}
            spellCheck={false}
            className={cn(
              PANE_TEXTAREA,
              // 안내 문구의 줄바꿈 — 글이 들어오면 풀리므로 자료의 줄바꿈은 그대로다
              'placeholder-shown:wrap-prose',
              // H1: 한글 텍스트에 mono를 쓰면 공백 폭이 비정상 — 방향별 폰트 분리 (h2y 입력=한글=sans)
              isY2H ? 'font-mono' : 'font-sans',
            )}
          />
        </div>
        {/* 출력 칸은 읽기 전용 면(래퍼의 bg-muted) */}
        <div className={cn('flex min-h-0 flex-col', PANE_FOCUS)}>
          <div className="relative flex shrink-0 items-center px-3 pb-1 pt-2.5">
            <Label htmlFor="output" className={PANE_LABEL}>
              {t(isY2H ? 'labelOutputY2H' : 'labelOutput')}
            </Label>
            <div className="relative -my-0.5 ml-auto flex items-center gap-3">
              {/* 라벨 밖 — 줄 높이(20px)보다 작은 글자라 나타나도 아래 칸이 밀리지 않는다. 출력 칸의 설명으로 이어 둔다 */}
              {pending && (
                <span id="output-status" className="text-xs text-muted-foreground">
                  {t('converting')}
                </span>
              )}
              {outputAction}
            </div>
          </div>
          {dataFailed && (
            <div role="alert" className="flex min-h-0 flex-col items-start gap-2 overflow-y-auto px-3 pb-3 pt-1">
              <p className="wrap-prose text-sm text-destructive">{t('freqFailed')}</p>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  onRetryData();
                  outputRef.current?.focus(); // 버튼은 다시 받는 동안 사라진다 — 결과가 나올 칸으로 옮긴다
                }}
              >
                {t('retry')}
              </Button>
            </div>
          )}
          <Textarea
            ref={outputRef}
            id="output"
            rows={5}
            value={output}
            readOnly
            spellCheck={false}
            aria-describedby={pending ? 'output-status' : undefined}
            className={cn(
              PANE_TEXTAREA,
              // H1: h2y 출력=Yale=mono(탭 정렬 가치), y2h 출력=한글=sans
              isY2H ? 'font-sans' : 'font-mono',
            )}
            // Ctrl+C·복사 메뉴도 자동 복사와 같은 내용으로 — 맡겨 두면 방금 복사한 탭 구분을 공백 구분으로 덮어쓴다
            onCopy={(e) => {
              const text = selectedText(e.currentTarget);
              if (!text) return;
              e.preventDefault();
              e.clipboardData.setData('text/plain', text);
              onCopied?.();
            }}
            onMouseUp={(e) => autoCopySelected(e.currentTarget)}
            onTouchEnd={(e) => autoCopySelected(e.currentTarget)}
            // 모두 고르기(Ctrl+A, Cmd+A)는 누를 때 복사한다 — 뗄 때는 알 수 없는 경우가 있다. Safari는 Cmd를 누르고 있는 동안
            // A를 떼도 알리지 않고, Ctrl을 먼저 떼면 A를 뗄 때 Ctrl이 눌려 있지 않다.
            // 브라우저는 누른 것을 알린 다음에야 고르므로 기다리지 않고 여기서 고른다
            onKeyDown={(e) => {
              if (!isShortcut(e, 'a') || e.repeat) return;
              e.currentTarget.select();
              autoCopySelected(e.currentTarget);
            }}
            onKeyUp={(e) => {
              if (isSelectionKeyUp(e)) autoCopySelected(e.currentTarget);
            }}
          />
        </div>
      </div>
    </div>
  );
}

// 칸 안의 textarea는 테두리·배경이 없고, 포커스 표시는 칸이 대신 그린다 (안쪽 링 1px — 타이핑 내내 보이는 선이라 가볍게).
// -outline-offset-2: 강제 색상 모드에서만 나타나는 윤곽(링은 그 모드에서 그려지지 않는다)을 칸 안쪽에 — 바깥이면 래퍼의 overflow-hidden에 잘린다
const PANE_TEXTAREA =
  'min-h-0 flex-1 resize-none rounded-none border-0 px-3 pb-3 pt-0 focus-visible:ring-0 focus-visible:-outline-offset-2';
const PANE_FOCUS =
  'has-[textarea:focus-visible]:ring-1 has-[textarea:focus-visible]:ring-inset has-[textarea:focus-visible]:ring-ring';
// 라벨 줄은 칸의 일부로 보인다 — 라벨의 ::after가 줄 전체(여백 포함)를 덮어, 줄 어디를 눌러도 그 칸의 입력란에 포커스가 간다.
// 줄 오른쪽 끝의 버튼은 relative로 그 위에 놓인다
const PANE_LABEL = "text-muted-foreground after:absolute after:inset-0 after:content-['']";
