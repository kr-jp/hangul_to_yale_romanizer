// 앱 루트 — 상태(lib/app-state)를 화면에 잇고, 변환 결과를 내보내고, 입력을 자동 저장한다
import { useCallback, useDeferredValue, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { toast } from 'sonner';
import Header from './components/Header';
import DirectionToggle from './components/DirectionToggle';
import IOPanels from './components/IOPanels';
import ConvertOptions from './components/ConvertOptions';
import InputRulesPopover from './components/InputRulesPopover';
import NumberStart from './components/NumberStart';
import ActionBar from './components/ActionBar';
import Footer from './components/Footer';
import InterlinearPanel from './components/InterlinearPanel';
import HistoryDrawer from './components/HistoryDrawer';
import RefDrawer from './components/RefDrawer';
import DictionaryDrawer from './components/DictionaryDrawer';
import { Button } from './components/ui/button';
import { Toaster } from './components/ui/sonner';
import { useI18n } from './hooks/useI18n';
import { useAutosave } from './hooks/useAutosave';
import { useFrequencyData } from './hooks/useFrequencyData';
import { useConvertedOutput } from './hooks/useConvertedOutput';
import { appReducer, canUndoFile, initAppState, toDraft, toShareState, type OptionPatch } from './lib/app-state';
import {
  buildGlossTable,
  collectShareGlosses,
  collectShareTranslations,
  getOpts,
  splitLines,
} from './lib/convert-pipeline';
import { findLabels } from './lib/example-labels';
import { quoteTranslation } from './lib/gloss-format';
import {
  KEYS,
  readUserDictRaw,
  recordHistory,
  writeDirection,
  writeDraftRaw,
  writeFormat,
  writeKeepHyphens,
  writeLabial,
  writeTabCopy,
  writeUserDictRaw,
} from './lib/storage';
import { copyText, toClipboardText } from './lib/clipboard';
import { buildShareUrl, decodeShareState, isLinkApplied, markLinkApplied } from './lib/url-codec';
import { FORMAT_FILE_INFO, buildBackup, buildDictionaryExport, downloadText, timestamp } from './lib/download';
import {
  EMPTY_DICT,
  applyChange,
  describeToken,
  dictFromJSON,
  dictSize,
  dictToJSON,
  entriesUsedIn,
  mergeDicts,
  planCorrection,
  summarizeEntries,
} from './lib/user-dict';
import type { LoadedText } from './lib/text-file';
import type { DictChange, DictEntry, DictScope, Direction, HistoryItem, UserDict, WordEditor } from './lib/types';

// 사전의 모든 키 (세션 항목 지우기용)
function allKeys(d: UserDict): { scope: DictScope; key: string }[] {
  return [
    ...[...d.segment.keys()].map((key) => ({ scope: 'segment' as const, key })),
    ...[...d.whole.keys()].map((key) => ({ scope: 'whole' as const, key })),
  ];
}

// 데이터를 기다리는 동안 나란히 보기에 넘기는 빈 목록 (참조 고정)
const NO_LINES: string[] = [];

export default function App() {
  const { t } = useI18n();
  const [state, dispatch] = useReducer(appReducer, undefined, () =>
    initAppState({ search: window.location.search, hash: window.location.hash, linkApplied: isLinkApplied() }),
  );
  const [histOpen, setHistOpen] = useState(false);
  const [refOpen, setRefOpen] = useState(false);
  const [dictOpen, setDictOpen] = useState(false);
  // 사용자 사전 (저장분). 이번 세션 항목(state.sessionDict)과 합쳐 y2h 변환에 넘긴다
  const [userDict, setUserDict] = useState<UserDict>(() => dictFromJSON(readUserDictRaw()));

  // format은 변경 시마다 localStorage에 기록 (공유 URL 복원 포함 — 원본 setFormat 경유 동작, §8-5)
  useEffect(() => {
    writeFormat(state.format);
  }, [state.format]);

  // 변환 방향 영속화 — 다시 열어도 마지막에 쓰던 방향 (format과 같이 공유 URL로 열었을 때도 기록)
  useEffect(() => {
    writeDirection(state.direction);
  }, [state.direction]);

  // タブ区切り 설정 영속화
  useEffect(() => {
    writeTabCopy(state.tabCopy);
  }, [state.tabCopy]);

  // 형태소 경계 '-' 표시 설정 영속화
  useEffect(() => {
    writeKeepHyphens(state.keepHyphens);
  }, [state.keepHyphens]);

  // 사용자 사전 영속화 — 저장소에서 읽어 온 값 그대로면(첫 렌더, 다른 탭이 저장한 것) 다시 쓰지 않는다
  const storedDict = useRef(userDict);
  useEffect(() => {
    if (userDict === storedDict.current) return;
    storedDict.current = userDict;
    if (!writeUserDictRaw(dictToJSON(userDict))) toast(t('dictSaveFailed'), { duration: 4000 });
    // 사전이 바뀔 때만 저장 (t는 언어 전환으로만 바뀐다)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userDict]);

  // 다른 탭에서 사전을 고치면 그 내용을 받는다 — 받지 않으면 이 탭이 다음에 저장할 때 다른 탭의 항목을 지웠다
  // (storage 이벤트는 저장한 탭이 아니라 같은 출처의 다른 탭에 온다. key가 null이면 저장소 전체를 비운 것)
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== null && e.key !== KEYS.userDict) return;
      const next = dictFromJSON(readUserDictRaw());
      storedDict.current = next;
      setUserDict(next);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // Yale→한글에 쓰는 빈도 데이터 — 받기 전에는 변환하지 않는다 (틀린 결과를 보이지 않게)
  const freq = useFrequencyData(state.direction);
  const ready = freq.status === 'ready';

  const lines = useMemo(() => splitLines(state.input, state.direction), [state.input, state.direction]);
  // 줄머리의 번호로 본 표기들. 입력할 때마다 새로 찾지만, 목록이 그대로면 opts도 그대로다 (나란히 보기 전체를 다시 계산하지 않게)
  const labels = useMemo(() => (state.direction === 'y2h' ? findLabels(lines).join(' ') : ''), [lines, state.direction]);

  const dict = useMemo(() => mergeDicts(userDict, state.sessionDict), [userDict, state.sessionDict]);
  const labial = state.labial[state.direction];
  const opts = useMemo(
    () => ({
      ...getOpts({
        sepEnabled: state.sepEnabled,
        sepChar: state.sepChar,
        labial,
        keepHyphens: state.keepHyphens,
      }),
      dict: dictSize(dict) ? dict : null,
      labels: labels ? new Set(labels.split(' ')) : null,
    }),
    [state.sepEnabled, state.sepChar, labial, state.keepHyphens, dict, labels],
  );

  const numbered = state.numbered ? state.numberStart : 0; // 첫 예문의 번호, 0이면 번호 없음

  // 출력은 파생값. 대량 입력은 Worker에서 계산하고 그동안 pending (useConvertedOutput)
  const { output, pending: computing } = useConvertedOutput(
    {
      text: state.input,
      opts,
      format: state.format,
      numbered,
      direction: state.direction,
      overrides: state.wordOverrides,
      // 글로스·번역 — enabled가 출력 게이트. 꺼져 있거나 둘 다 비면 2행 출력과 바이트까지 같다
      glossEnabled: state.glossEnabled,
      glosses: state.glosses,
      translations: state.translations,
    },
    ready,
  );
  const pending = computing || (freq.status === 'loading' && state.input.trim() !== '');

  // 인터리니어는 지연 렌더 — 입력이 많아도 행 재렌더가 타이핑을 막지 않는다 (React가 중단·재개).
  // 입력을 고치면 글로스·번역도 새 줄로 옮겨져 함께 바뀌므로 같이 미룬다. 글로스나 번역만 고쳤으면 그 칸에 바로 보여야 하므로 미루지 않는다
  const annotated = useMemo(
    () => ({ lines, glosses: state.glosses, translations: state.translations }),
    [lines, state.glosses, state.translations],
  );
  const deferred = useDeferredValue(annotated);
  const shown = deferred.lines === lines ? annotated : deferred;

  // 작업 중인 상태를 탭에 저장한다 — 새로고침하거나 브라우저가 탭을 되살리면 이어서 쓴다 (initAppState)
  const warnedUnsaved = useRef(false);
  useAutosave(() => {
    const draft = toDraft(state);
    if (writeDraftRaw(draft)) {
      warnedUnsaved.current = false;
    } else if ((draft.state.g || draft.state.t) && !warnedUnsaved.current) {
      warnedUnsaved.current = true;
      toast(t('glossSaveFailed'), { duration: 8000 });
    }
  }, [state]);

  // 히스토리 자동 기록. 같은 편집 세션은 한 항목을 갱신한다 (storage.recordHistory)
  const historySession = useRef<number | null>(null);
  const recordInput = (commit = false) => {
    historySession.current = recordHistory(
      {
        text: state.input,
        opts: { sep: opts.sep, labial: opts.labial },
        direction: state.direction,
        glosses: collectShareGlosses(lines, state.glosses),
        translations: collectShareTranslations(lines, state.translations),
      },
      historySession.current,
      commit,
    );
  };
  const cancelRecord = useAutosave(recordInput, [
    state.input,
    opts.sep,
    opts.labial,
    state.direction,
    state.glosses,
    state.translations,
  ]);

  // 결과를 사용한 시점(복사·다운로드·공유·방향 전환·복원)에 지금 입력을 확정 기록하고 세션을 끊는다.
  // 이후의 편집은 새 항목이 되어, 사용한 버전이 히스토리에 그대로 남는다
  const commitHistory = () => {
    cancelRecord();
    recordInput(true);
    historySession.current = null;
  };

  // 변환이 끝나지 않았으면(대량 입력, 데이터 내려받는 중) 이전 결과를 내보내지 않도록 막는다
  const blockWhilePending = () => {
    if (pending) toast(t('convertingWait'), { duration: 2000 });
    return pending;
  };

  // 글로스·번역 블록의 표(TSV) — Plain + タブ区切り 복사에서 공백 치환 대신 쓴다 (복사 버튼·출력 전체 선택)
  const glossTable = () =>
    buildGlossTable(state.input, opts, numbered, state.direction, state.wordOverrides, {
      enabled: state.glossEnabled,
      map: state.glosses,
      translations: state.translations,
    });
  // 출력에서 번역인 줄 — 일부만 골라 복사할 때 단어마다 탭으로 나누지 않는다
  const translationRows = () =>
    new Set(
      state.glossEnabled ? Object.values(collectShareTranslations(lines, state.translations)).map(quoteTranslation) : [],
    );

  // 메인 복사 버튼: plain + タブ区切り ON일 때만 칸을 탭으로 (§4.2, lib/clipboard toClipboardText)
  const handleCopy = () => {
    if (blockWhilePending()) return;
    // 출력이 비면 복사하지 않는다 (다운로드와 같다 — 예전에는 빈 문자열을 복사하고 '복사 완료'를 띄웠다)
    if (!output) {
      toast(t('noCopyContent'), { duration: 2000 });
      return;
    }
    const text = toClipboardText(output, state.format, state.tabCopy, glossTable);
    commitHistory();
    void copyText(text).then((ok) => toast(t(ok ? 'copied' : 'copyFailed'), { duration: 2000 }));
  };

  // 현재 입력의 변환에 쓰인 사전 항목 (y2h만 — h2y 입력에는 해당 없음)
  const usedDict = () => (state.direction === 'y2h' ? entriesUsedIn(state.input, dict) : EMPTY_DICT);

  // 받는 사람에게는 사전이 없으므로 이 입력에 쓰인 항목만 함께 보낸다. 구분자는 실제로 쓰인 값 (getOpts)
  const captureShare = () =>
    toShareState(state, {
      sep: opts.sep,
      glosses: collectShareGlosses(lines, state.glosses),
      translations: collectShareTranslations(lines, state.translations),
      dict: usedDict(),
    });

  // 결과 다운로드 (§4.5): 출력이 비면 noContent 토스트 후 중단
  const handleDownload = () => {
    if (blockWhilePending()) return;
    if (!output) {
      toast(t('noContent'), { duration: 2000 });
      return;
    }
    const info = FORMAT_FILE_INFO[state.format] || FORMAT_FILE_INFO.plain;
    commitHistory();
    downloadText(output, `yale-${state.direction}-${timestamp()}.${info.ext}`, info.mime);
  };

  // 백업 JSON (§4.6): 입력이 공백뿐이면 noContent 토스트 후 중단. 복원 기능은 없음
  const handleBackup = () => {
    if (blockWhilePending()) return;
    if (!state.input.trim()) {
      toast(t('noContent'), { duration: 2000 });
      return;
    }
    const backup = buildBackup({
      direction: state.direction,
      opts,
      sepEnabled: state.sepEnabled,
      interlinear: state.interlinear,
      format: state.format,
      numbered: state.numbered,
      numberStart: state.numberStart,
      glossEnabled: state.glossEnabled,
      keepHyphens: state.keepHyphens,
      input: state.input,
      output: output || '',
      wordOverrides: state.wordOverrides,
      glosses: collectShareGlosses(lines, state.glosses),
      translations: collectShareTranslations(lines, state.translations),
      userDictionary: dictToJSON(usedDict()),
      shareUrl: buildShareUrl(captureShare()),
    });
    commitHistory();
    downloadText(JSON.stringify(backup, null, 2), `yale-backup-${timestamp()}.json`, 'application/json');
  };

  // URL 공유 (§3): 현재 상태로 URL 생성 → 클립보드 복사 → 토스트
  const handleShare = () => {
    commitHistory();
    void copyText(buildShareUrl(captureShare())).then((ok) =>
      toast(t(ok ? 'shareCopied' : 'copyFailed'), { duration: 2000 }),
    );
  };

  // 히스토리 복원: 기록된 방향·입력·구분자·양순음·글로스·번역을 적용 (format 등 표시 설정은 불변)
  const handleRestore = (item: HistoryItem) => {
    commitHistory();
    dispatch({ type: 'RESTORE_HISTORY', item });
    setHistOpen(false);
  };

  // 파일을 불러오면 쓰던 입력이 통째로 바뀐다 — 기록에 남기고, 알림의 버튼이나 Ctrl+Z로 되돌릴 수 있게 한다
  const undoToast = useRef<string | number>(0);
  const closeUndoToast = useCallback(() => {
    if (undoToast.current) toast.dismiss(undoToast.current);
  }, []);
  const handleFileLoad = ({ text, cp949, broken }: LoadedText) => {
    const replaced = state.input.trim() !== '';
    commitHistory();
    dispatch({ type: 'LOAD_FILE', text });
    closeUndoToast();
    const [title, ...notes] = [
      ...(replaced ? [t('fileReplaced')] : []),
      ...(cp949 ? [t('fileCp949')] : []),
      ...(broken ? [t('fileBroken').replace('{n}', String(broken))] : []),
    ];
    if (!title) return;
    const undo = (
      <Button variant="outline" size="xs" className="ml-auto shrink-0" onClick={() => undoFileRef.current()}>
        {t('undo')}
      </Button>
    );
    const id = toast(title, { description: notes.join(' '), duration: 8000, action: replaced ? undo : undefined });
    if (replaced) undoToast.current = id;
  };
  const undoFile = () => {
    commitHistory();
    dispatch({ type: 'UNDO_FILE' });
    closeUndoToast();
  };
  const undoFileRef = useRef(undoFile);
  useEffect(() => {
    undoFileRef.current = undoFile;
  });
  // 방향을 바꾸거나 기록·링크를 열면 되돌릴 것이 없다 — 버튼이 남아 있지 않게
  useEffect(() => {
    if (!state.fileUndo) closeUndoToast();
  }, [state.fileUndo, closeUndoToast]);

  // 인터리니어(메모화)에 넘기는 콜백은 참조를 고정 — 입력이 바뀔 때마다 행 전체가 다시 그려지지 않게
  const commitRef = useRef(commitHistory);
  useEffect(() => {
    commitRef.current = commitHistory;
  });
  const onCardCopied = useCallback(() => commitRef.current(), []);
  // 앱이 열린 탭의 주소창에 다른 공유 링크(#s=)를 넣으면 프래그먼트만 바뀌어 페이지가 다시 로드되지 않으므로 여기서 적용
  useEffect(() => {
    markLinkApplied(); // 여는 순간의 링크는 initAppState가 적용했다
    const onHashChange = () => {
      const share = decodeShareState('', window.location.hash);
      if (!share) return;
      commitRef.current();
      dispatch({ type: 'APPLY_SHARE', share });
      markLinkApplied();
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);
  const onGlossChange = useCallback(
    (lineKey: string, tokenIndex: number, value: string) =>
      dispatch({ type: 'SET_GLOSS', lineKey, tokenIndex, value }),
    [],
  );
  const onTranslationChange = useCallback(
    (lineKey: string, value: string) => dispatch({ type: 'SET_TRANSLATION', lineKey, value }),
    [],
  );
  // ===== 사용자 사전 =====
  // remember: 저장된 사전에 기록 (아니면 이번 세션에만). 삭제는 어느 쪽에 있든 지운다
  const tRef = useRef(t);
  const optsRef = useRef(opts);
  useEffect(() => {
    tRef.current = t;
    optsRef.current = opts;
  });
  const applyDictChange = useCallback((change: DictChange, remember: boolean) => {
    if (remember) {
      setUserDict((d) => applyChange(d, change));
      // 같은 키의 세션 항목이 남아 있으면 저장한 항목을 가리므로 함께 지운다
      const added = change.add.map(({ scope, key }) => ({ scope, key }));
      dispatch({ type: 'CHANGE_SESSION_DICT', change: { remove: [...change.remove, ...added] } });
    } else {
      setUserDict((d) => applyChange(d, { remove: change.remove }));
      dispatch({ type: 'CHANGE_SESSION_DICT', change });
    }
    const tr = tRef.current;
    // 범위가 하나뿐이면 알림에 표시 (구간 일치 / 전체 일치)
    const scopes = [...new Set(change.add.map((e) => e.scope))];
    const scopeNote =
      scopes.length === 1
        ? tr('dictScopeParen').replace('{s}', tr(scopes[0] === 'segment' ? 'dictScopeSegment' : 'dictScopeWhole'))
        : '';
    const message = change.add.length
      ? tr(remember ? 'dictSaved' : 'dictSessionOnly').replace('{s}', scopeNote).replace('{e}', summarizeEntries(change.add))
      : tr('dictRemoved').replace('{e}', summarizeEntries(change.remove));
    toast(message, { duration: 3000 });
  }, []);
  const wordEditor = useMemo<WordEditor>(
    () => ({
      describe: (token) => describeToken(token, optsRef.current),
      plan: (token, text) => planCorrection(token, text, optsRef.current),
      apply: applyDictChange,
      remove: (entry) => applyDictChange({ add: [], remove: [entry] }, true),
    }),
    [applyDictChange],
  );
  const handleDictImport = (imported: UserDict) => {
    setUserDict((d) => mergeDicts(d, imported));
    dispatch({ type: 'CHANGE_SESSION_DICT', change: { remove: allKeys(imported) } });
    toast(t('dictImported').replace('{n}', String(dictSize(imported))), { duration: 3000 });
  };
  const handleDictExport = () => {
    downloadText(
      JSON.stringify(buildDictionaryExport(dictToJSON(userDict)), null, 2),
      `yale-dictionary-${timestamp()}.json`,
      'application/json',
    );
  };
  const handleDictClear = () => {
    setUserDict(EMPTY_DICT);
    dispatch({ type: 'CHANGE_SESSION_DICT', change: { remove: allKeys(state.sessionDict) } });
  };

  const handleDirectionChange = (d: Direction) => {
    if (d === state.direction) return;
    commitHistory();
    dispatch({ type: 'SET_DIRECTION', value: d });
  };

  // 스위치 변경 — 툴바(변환)·내보내기 바(출력)·나란히 보기 머리 줄(보기) 세 곳에서 쓴다.
  // 나란히 보기(메모화)에도 넘기므로 참조를 고정
  const setOption = useCallback(
    (patch: OptionPatch) => dispatch({ type: 'SET_OPTION', patch }),
    [],
  );

  // 양순음 뒤의 ㅜ를 u로 적을지 wu로 적을지는 직접 고른 것만 기억한다 —
  // 남의 공유 링크나 예전 기록을 열었다고 다음 탭의 표기가 바뀌지 않게
  const handleConvertOption = (patch: OptionPatch) => {
    setOption(patch);
    if (state.direction === 'h2y' && patch.labial !== undefined) writeLabial(patch.labial);
  };

  return (
    <div className="flex min-h-screen flex-col">
      <Header
        direction={state.direction}
        onOpenHistory={() => setHistOpen(true)}
        onOpenRef={() => setRefOpen(true)}
        dictCount={dictSize(userDict)}
        onOpenDict={() => setDictOpen(true)}
      />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 md:py-8">
        {/* 작업대 — 페이지에서 테두리로 감싼 유일한 물체: 툴바(어떻게 변환할지) / 입출력 / 내보내기 바(무엇을 내보낼지) */}
        <section className="rounded-lg border border-input">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border px-3 py-2">
            <DirectionToggle value={state.direction} onChange={handleDirectionChange} />
            <div aria-hidden className="hidden h-5 w-px bg-border md:block" />
            <ConvertOptions
              direction={state.direction}
              labial={labial}
              sepEnabled={state.sepEnabled}
              sepChar={state.sepChar}
              keepHyphens={state.keepHyphens}
              onChange={handleConvertOption}
            />
          </div>
          <IOPanels
            direction={state.direction}
            input={state.input}
            onInputChange={(value, caret) => dispatch({ type: 'SET_INPUT', value, caret })}
            onFileLoad={handleFileLoad}
            onUndoFile={() => {
              if (!canUndoFile(state)) return false;
              undoFile();
              return true;
            }}
            output={output}
            pending={pending}
            dataFailed={freq.status === 'failed'}
            onRetryData={freq.retry}
            format={state.format}
            tabCopy={state.tabCopy}
            glossTable={glossTable}
            translationRows={translationRows}
            onCopied={commitHistory}
            inputAction={state.direction === 'y2h' ? <InputRulesPopover /> : null}
            // LaTeX은 gb4e가 문서 안에서 번호를 매기므로 쓰이지 않는다
            outputAction={
              state.numbered && state.format !== 'latex' ? (
                <NumberStart value={state.numberStart} onChange={(n) => setOption({ numberStart: n })} />
              ) : null
            }
          />
          <ActionBar
            format={state.format}
            numbered={state.numbered}
            tabCopy={state.tabCopy}
            onFormatChange={(f) => dispatch({ type: 'SET_FORMAT', value: f })}
            onOptionChange={setOption}
            onCopy={handleCopy}
            onDownload={handleDownload}
            onBackup={handleBackup}
            onShare={handleShare}
          />
        </section>
        <InterlinearPanel
          visible={state.interlinear}
          direction={state.direction}
          lines={ready ? shown.lines : NO_LINES}
          opts={opts}
          format={state.format}
          numbered={numbered}
          wordOverrides={state.wordOverrides}
          glossEnabled={state.glossEnabled}
          glosses={shown.glosses}
          translations={shown.translations}
          tabCopy={state.tabCopy}
          onCopied={onCardCopied}
          onGlossChange={onGlossChange}
          onTranslationChange={onTranslationChange}
          onOptionChange={setOption}
          editor={state.direction === 'y2h' ? wordEditor : null}
        />
      </main>
      <HistoryDrawer open={histOpen} onOpenChange={setHistOpen} onRestore={handleRestore} />
      <RefDrawer open={refOpen} onOpenChange={setRefOpen} />
      <DictionaryDrawer
        open={dictOpen}
        onOpenChange={setDictOpen}
        userDict={userDict}
        sessionDict={state.sessionDict}
        onAdd={(entry: DictEntry) => applyDictChange({ add: [entry], remove: [] }, true)}
        onRemove={(entry: { scope: DictScope; key: string }) => applyDictChange({ add: [], remove: [entry] }, true)}
        onSaveSession={(entries: DictEntry[]) => applyDictChange({ add: entries, remove: [] }, true)}
        onClear={handleDictClear}
        onImport={handleDictImport}
        onExport={handleDictExport}
      />
      <Footer />
      <Toaster />
    </div>
  );
}
