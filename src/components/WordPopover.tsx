// y2h 인터리니어 아랫줄의 어절 1개 — 클릭하면 후보 선택·직접 입력, 기억할 규칙의 미리보기와 범위 선택,
// 사용자 사전 항목 삭제 (2026-10)
// 표시: 틀리기 쉬운 어절은 점선 밑줄, 사전 항목이 쓰인 어절·예전 공유 URL의 선택은 실선 밑줄,
// 그 밖의 어절은 마우스를 올렸을 때만 밑줄 — 밑줄이 없어도 눌러서 고칠 수 있다. 클릭이 행 복사로 버블되지 않게 막는다 (§4.4)
import { useId, useMemo, useRef, useState, type FormEvent, type RefObject } from 'react';
import { ArrowRightIcon, CheckIcon, XIcon } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { ToggleGroup, ToggleGroupItem } from './ui/toggle-group';
import ScopeDescription from './ScopeDescription';
import { useI18n } from '@/hooks/useI18n';
import { cn } from '@/lib/utils';
import { readDictRemember, writeDictRemember } from '@/lib/storage';
import { candidateText, isValidValue, normalizeValue } from '@/lib/user-dict';
import type { CorrectionPlan, DictChange, DictEntry, DictScope, WordEditor, YaleCandidate } from '@/lib/types';

interface WordPopoverProps {
  token: string; // 원문(Yale) 토큰
  roma: string; // 표시 중인 변환 결과
  candidates: YaleCandidate[];
  uncertain: boolean; // 틀리기 쉬운 어절 (y2h.js isUncertain)
  selected: string | undefined; // 현재 선택값 — 예전 공유 URL의 선택(override) 우선, 아니면 best
  edited: boolean; // 예전 공유 URL의 선택이 적용됨
  editable: boolean; // 직접 입력 가능 (Yale run이 1개인 토큰)
  editor: WordEditor;
}

export default function WordPopover({
  token,
  roma,
  candidates,
  uncertain,
  selected,
  edited,
  editable,
  editor,
}: WordPopoverProps) {
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const hasChoices = candidates.length > 1;
  const fromDict = !!candidates[0]?.dict;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          onClick={(e) => e.stopPropagation()}
          // 행(InterlinearBlock)이 어절 위 hover를 알아보는 표지 — 그때 행의 hover 면을 끈다
          data-word=""
          className={cn(
            // 밑줄은 text-decoration — border-b와 달리 줄 높이를 바꾸지 않는다. 글자색은 결과 그대로(foreground)
            // -mx-px px-px: hover 면은 1px 내밀되 글자는 윗줄 어절과 같은 세로선에 둔다.
            // 포커스 윤곽은 옆 어절에 닿지 않게 간격 없이(outline-offset-0 — 문장 속 어절 버튼에 한한 예외).
            // 팝오버가 열린 어절은 선택 틴트로 — 지금 고치는 어절이 보이게
            '-mx-px cursor-pointer rounded-sm px-px text-left text-foreground underline-offset-4 transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-ring data-[state=open]:bg-secondary',
            // 확정(사전·수정)이면 실선 고정 — hover의 점선이 실선을 덮지 않게 hover 밑줄은 미확정 어절에만
            fromDict || edited
              ? 'font-medium underline decoration-primary decoration-solid'
              : uncertain
                ? 'underline decoration-primary decoration-dotted'
                : 'hover:underline hover:decoration-dotted',
          )}
        >
          {roma}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        // 화면 끝에 붙지 않게 — 입력 규칙 팝오버와 같은 16px 여백
        collisionPadding={16}
        // 후보를 누르면 규칙 미리보기가 생겨 키가 커진다 — 그때 화면을 넘는다고 반대쪽으로 뒤집히면 포인터가 팝오버 밖에
        // 놓여, 더블클릭의 두 번째 클릭이 바깥의 다른 예문에 떨어진다. 열린 쪽에 남는 높이까지만 자라고 넘치면 안에서 스크롤.
        // -1px: 높이가 한계와 딱 같으면 소수점 반올림으로 '넘침'이 되어 뒤집힐 수 있다.
        // scroll-py-2: 스크롤로 드러난 컨트롤의 포커스 표시가 가장자리에 잘리지 않게
        className="max-h-[calc(var(--radix-popover-content-available-height)_-_1px)] w-80 max-w-[calc(100vw-2rem)] scroll-py-2 overflow-y-auto p-0"
        // 안에서 스크롤될 때 Tab이 끝에서 처음으로(Shift+Tab은 반대로) 돌아가면 Radix는 스크롤 없이 포커스만 옮긴다 —
        // 포커스된 것이 보이게 맞춘다. 그 밖의 Tab은 브라우저가 이미 보이게 해 두어 아무 일도 없다
        onKeyUp={(e) => {
          if (e.key === 'Tab') (e.target as Element).scrollIntoView({ block: 'nearest' });
        }}
        // Portal 내부 클릭도 React 트리상 행으로 버블되므로 차단
        onClick={(e) => e.stopPropagation()}
        // 후보 목록이 없으면 바로 고칠 수 있게 입력 칸에 포커스 (있으면 기본대로 첫 후보)
        onOpenAutoFocus={(e) => {
          if (hasChoices || !editable) return;
          e.preventDefault();
          inputRef.current?.focus();
          inputRef.current?.select();
        }}
      >
        <WordPopoverBody
          token={token}
          candidates={hasChoices ? candidates : []}
          selected={selected}
          editable={editable}
          editor={editor}
          inputRef={inputRef}
          onDone={() => setOpen(false)}
        />
      </PopoverContent>
    </Popover>
  );
}

// 열릴 때마다 새로 마운트 — 입력 칸 초기값·적용 중인 사전 항목을 그 시점의 상태로 계산.
// 후보를 누르면 입력 칸에 들어가고(바로 적용하지 않음), 아래에 기억할 규칙과 범위가 표시된다.
// 적용(Enter)으로 저장. 후보를 더블클릭하면 그 후보를 바로 적용
function WordPopoverBody({
  token,
  candidates,
  selected,
  editable,
  editor,
  inputRef,
  onDone,
}: {
  token: string;
  candidates: YaleCandidate[];
  selected: string | undefined;
  editable: boolean;
  editor: WordEditor;
  inputRef: RefObject<HTMLInputElement | null>;
  onDone(): void;
}) {
  const { t } = useI18n();
  const inputId = useId();
  const info = useMemo(() => (editable ? editor.describe(token) : null), [editable, editor, token]);
  const [text, setText] = useState(info?.prefill ?? '');
  const [remember, setRemember] = useState(readDictRemember);
  const [scopeChoice, setScopeChoice] = useState<DictScope | null>(null);
  const [invalid, setInvalid] = useState(false);
  const plan = useMemo(() => (info ? editor.plan(token, text) : null), [info, editor, token, text]);
  const scope = scopeOf(plan, scopeChoice);
  const change = changeOf(plan, scope);
  // 방금 한 번 눌러 고른 후보 — 더블클릭의 두 번째 클릭이 이것을 적용한다
  const picked = useRef<YaleCandidate | null>(null);

  const commit = (c: DictChange | null) => {
    if (c) editor.apply(c, remember);
    onDone();
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isValidValue(normalizeValue(text))) {
      setInvalid(true);
      return;
    }
    commit(change);
  };

  return (
    <div
      className="text-sm"
      // 후보를 한 번 누르면 미리보기가 생기고 입력 칸 쪽으로 스크롤되어 후보가 포인터 밑에서 움직인다. 그래서 더블클릭의
      // 두 번째 클릭은 다른 후보·입력 칸·버튼에 떨어질 수 있다 — 본문 안 어디에 떨어지든 여기서 받아 첫 클릭으로 고른 후보를 적용한다.
      // 본문 밖에 떨어지면 받지 못한다: 팝오버의 스크롤바 위, 그리고 위로 열린 팝오버가 줄어들 때(미리보기가 떠 있는데 지금 쓰이는 후보를 누름)
      onClickCapture={(e) => {
        if (e.detail < 2) {
          picked.current = null; // 새 클릭의 시작 — 후보를 누른 것이면 그 후보의 onClick이 다시 채운다
          return;
        }
        const c = picked.current;
        if (!c) return; // 후보에서 시작하지 않은 더블클릭(입력 칸의 낱말 선택 등)은 그대로
        picked.current = null;
        e.preventDefault();
        e.stopPropagation();
        const p = editor.plan(token, candidateText(c));
        commit(changeOf(p, scopeOf(p, scopeChoice)));
      }}
    >
      {info && (
        <div className="border-b border-border px-3 py-2 font-mono text-md wrap-anywhere text-foreground">{info.yale}</div>
      )}
      {candidates.length > 0 && (
        <div className="max-h-56 overflow-auto p-1">
          {candidates.map((c, i) => {
            const current = c.hangul === selected; // 지금 출력에 쓰인 후보
            const inInput = !!info && (candidateText(c) === text || c.hangul === text); // 입력 칸에 들어 있는 후보
            return (
              <button
                key={`${i}-${c.hangul}`}
                type="button"
                title={t('editPickHint')}
                onClick={(e) => {
                  e.stopPropagation();
                  picked.current = c;
                  setText(candidateText(c));
                  setInvalid(false);
                  inputRef.current?.focus();
                }}
                className={cn(
                  // H1 동일 원칙: 후보는 한글이므로 sans. 목록이 스크롤 영역이라 포커스는 안쪽 링
                  // (강제 색상 모드의 윤곽도 포커스된 후보에만, 안쪽으로)
                  'flex h-8 w-full items-center gap-2 rounded-md px-2 text-left font-sans text-md text-foreground transition-colors hover:bg-accent focus-visible:outline-hidden focus-visible:-outline-offset-2 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                  inInput && 'bg-secondary',
                )}
              >
                {/* 왼쪽 고정 칸 — 지금 출력에 쓰인 후보에 체크. 상태는 오른쪽 태그 글자로도 전달 */}
                <span className="flex w-4 shrink-0 justify-center">
                  {current && <CheckIcon aria-hidden className="size-3.5 text-primary" />}
                </span>
                <span>{c.hangul}</span>
                {/* 첫 번째(best) 표시 — 지금 출력과 겹치면 '사용 중'만 */}
                {current ? (
                  <span className="ml-auto text-xs text-muted-foreground">{t('candCurrent')}</span>
                ) : (
                  i === 0 && <span className="ml-auto text-xs text-muted-foreground">{t('candTop')}</span>
                )}
              </button>
            );
          })}
        </div>
      )}
      {info && (
        <form onSubmit={submit} className={cn('space-y-2 p-3', candidates.length > 0 && 'border-t border-border')}>
          <label htmlFor={inputId} className="block text-sm font-medium text-muted-foreground">
            {t('editLabel')}
          </label>
          <div className="flex gap-2">
            <Input
              ref={inputRef}
              id={inputId}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setInvalid(false);
              }}
              placeholder={t('editPlaceholder')}
              aria-invalid={invalid || undefined}
              spellCheck={false}
              autoComplete="off"
              className="font-sans"
            />
            <Button type="submit">
              {t('editApply')}
            </Button>
          </div>
          {invalid && <p className="wrap-prose text-sm text-destructive">{t('editInvalid')}</p>}
          <RulePreview plan={plan} scope={scope} hits={info.hits} onScope={setScopeChoice} />
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={remember}
              onChange={(e) => {
                setRemember(e.target.checked);
                writeDictRemember(e.target.checked);
              }}
              className="size-4 accent-primary"
            />
            {t('editRemember')}
          </label>
        </form>
      )}
      {info && info.hits.length > 0 && (
        <div className="space-y-1 border-t border-border p-3">
          <p className="text-xs text-muted-foreground">{t('editFromDict')}</p>
          {info.hits.map((h) => (
            <div key={`${h.scope}:${h.key}`} className="flex items-center gap-2 text-md text-foreground">
              <span className="min-w-0 wrap-anywhere font-mono">{h.key}</span>
              <ArrowRightIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="font-sans">{h.value}</span>
              <Badge variant="outline" className="ml-auto">
                {t(h.scope === 'whole' ? 'dictScopeWhole' : 'dictScopeSegment')}
              </Badge>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                onClick={(e) => {
                  e.stopPropagation();
                  editor.remove(h);
                  onDone();
                }}
                aria-label={`${t('editRemoveEntry')}: ${h.key}`}
                title={t('editRemoveEntry')}
                className="text-muted-foreground hover:text-foreground"
              >
                <XIcon className="size-3.5" />
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// 고른 범위가 이 수정에서 가능하면 그것, 아니면 기본 범위
function scopeOf(plan: CorrectionPlan | null, choice: DictScope | null): DictScope {
  if (plan?.kind === 'rule' && choice && plan[choice]) return choice;
  return plan?.defaultScope ?? 'whole';
}

function changeOf(plan: CorrectionPlan | null, scope: DictScope): DictChange | null {
  if (!plan) return null;
  if (plan.kind === 'revert') return plan.revert;
  if (plan.kind === 'rule') return plan[scope] ?? plan.whole;
  return null;
}

// 기억할 규칙 미리보기 — 범위(구간 일치/전체 일치)를 고르고, 그 범위로 저장될 규칙과 뜻을 보여 준다
function RulePreview({
  plan,
  scope,
  hits,
  onScope,
}: {
  plan: CorrectionPlan | null;
  scope: DictScope;
  hits: DictEntry[];
  onScope(scope: DictScope): void;
}) {
  const { t } = useI18n();
  if (!plan || plan.kind === 'none') {
    return <p className="wrap-prose text-sm text-muted-foreground">{t('editRuleNone')}</p>;
  }
  if (plan.kind === 'revert') {
    return (
      <div className="space-y-1 rounded-md bg-muted p-3 text-sm">
        <p className="font-medium">{t('editRuleRevert')}</p>
        <RuleLines entries={hits} />
      </div>
    );
  }
  const change = plan[scope] ?? plan.whole;
  if (!change) return null;
  const note =
    scope === 'whole' && plan.segmentBlocked
      ? t(plan.segmentBlocked === 'unaligned' ? 'editSegmentUnaligned' : 'editSegmentMixed')
      : scope === 'whole' && plan.shortSegment
        ? t('editShortSegment')
        : null;
  return (
    <div className="space-y-2 rounded-md bg-muted p-3 text-sm" data-testid="rule-preview">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium">{t('editRuleTitle')}</span>
        <ToggleGroup
          type="single"
          value={scope}
          onValueChange={(v) => v && onScope(v as DictScope)}
          aria-label={t('dictScopeLabel')}
        >
          <ToggleGroupItem value="segment" disabled={!plan.segment} className="h-6 px-2 text-xs">
            {t('dictScopeSegment')}
          </ToggleGroupItem>
          <ToggleGroupItem value="whole" className="h-6 px-2 text-xs">
            {t('dictScopeWhole')}
          </ToggleGroupItem>
        </ToggleGroup>
      </div>
      <RuleLines entries={change.add} />
      <ScopeDescription scope={scope} keys={change.add.map((e) => e.key)} />
      {change.remove.length > 0 && (
        <p className="text-sm text-muted-foreground">
          {t('editRuleRemoves')} <span className="font-mono">{change.remove.map((r) => r.key).join(', ')}</span>
        </p>
      )}
      {note && <p className="wrap-prose text-sm text-muted-foreground">{note}</p>}
    </div>
  );
}

function RuleLines({ entries }: { entries: { key: string; value: string }[] }) {
  return (
    <ul className="space-y-1">
      {entries.map((e) => (
        <li key={e.key} className="flex items-center gap-2 text-md text-foreground">
          <span className="min-w-0 wrap-anywhere font-mono">{e.key}</span>
          <ArrowRightIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="font-sans">{e.value}</span>
        </li>
      ))}
    </ul>
  );
}
