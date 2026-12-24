// 내보내기 바의 스위치 하나 — 지금 고른 형식에서 쓰이지 않으면 흐리게 하고 까닭을 풍선 도움말로 알린다. 값은 기억해 두고 바꾸지 않는다.
// disabled로 끄면 키보드가 닿지 않아 까닭을 읽을 수 없으므로 aria-disabled를 쓴다.
// Radix의 Tooltip은 누르면 닫히는데, 눌러 봤을 때야말로 까닭이 필요하므로 여닫기를 직접 한다
import { useId, useRef, useState } from 'react';
import { Label } from './ui/label';
import { Switch } from './ui/switch';
import { Tooltip, TooltipContent, TooltipTrigger } from './ui/tooltip';

interface OutputSwitchProps {
  id: string;
  label: string;
  checked: boolean;
  onChange(checked: boolean): void;
  unused: string | null; // 쓰이지 않는 까닭. 쓰이면 null
}

export default function OutputSwitch({ id, label, checked, onChange, unused }: OutputSwitchProps) {
  const reasonId = useId();
  const root = useRef<HTMLDivElement>(null);
  const [showReason, setShowReason] = useState(false);
  const isInside = (node: EventTarget | null) => !!root.current?.contains(node as Node | null);

  return (
    <Tooltip open={showReason && !!unused}>
      <TooltipTrigger asChild>
        <div
          ref={root}
          className="flex items-center gap-2"
          onPointerEnter={() => setShowReason(true)}
          onPointerLeave={() => setShowReason(isInside(document.activeElement))}
          onFocus={() => setShowReason(true)}
          onBlur={() => setShowReason(false)}
        >
          <Switch
            id={id}
            checked={checked}
            onCheckedChange={(v) => {
              if (unused) setShowReason(true);
              else onChange(v);
            }}
            aria-disabled={!!unused || undefined}
            aria-describedby={unused ? reasonId : undefined}
          />
          <Label htmlFor={id} className="cursor-pointer whitespace-nowrap">
            {label}
          </Label>
          {unused && (
            <span id={reasonId} hidden>
              {unused}
            </span>
          )}
        </div>
      </TooltipTrigger>
      <TooltipContent
        collisionPadding={8}
        className="pointer-events-none" // 좁은 화면에서는 형식 버튼을 덮는다 — 덮인 버튼도 한 번에 눌리게
        onEscapeKeyDown={() => setShowReason(false)}
        onPointerDownOutside={(e) => {
          if (!isInside(e.target)) setShowReason(false);
        }}
      >
        {unused}
      </TooltipContent>
    </Tooltip>
  );
}
