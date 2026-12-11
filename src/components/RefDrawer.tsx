// 자모 참조 드로어 — dom.js buildRefTable의 1:1 이식 (설계 문서 §4.9)
// 섹션 타이틀은 하드코딩 유지 (§6). 표 내용은 useMemo 1회 생성
import { useMemo } from 'react';
import { CHOSEONG, JUNGSEONG, JONGSEONG, J2Y, DOUBLE_CODA_SPLIT } from '@/converter/hangul.js';
import { useI18n } from '@/hooks/useI18n';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetCloseButton } from './ui/sheet';

export interface RefDrawerProps {
  open: boolean;
  onOpenChange(o: boolean): void;
}

// JSON 리터럴 타입에는 인덱스 시그니처가 없으므로 경계에서 Record 뷰로 감싼다 (원본 수정 금지)
const j2y: Record<string, string> = J2Y;
const doubleCodaSplit: Record<string, string> = DOUBLE_CODA_SPLIT;

type Entry = [string, string];

interface Section {
  title: string;
  entries: Entry[];
}

export default function RefDrawer({ open, onOpenChange }: RefDrawerProps) {
  const { t } = useI18n();

  const sections = useMemo<Section[]>(() => {
    // 초성: ㅇ은 Yale 표기상 묵음 → ∅
    const onsetEntries: Entry[] = CHOSEONG.map((j) => [j, j === 'ㅇ' ? '∅' : j2y[j] || '—']);
    const nucleusEntries: Entry[] = JUNGSEONG.map((j) => [j, j2y[j] || '—']);
    // 종성: [0]은 빈 종성 → filter(Boolean). 겹받침은 분해 자모의 Yale을 이어붙임 ('ㄳ'→'ks')
    const codaEntries: Entry[] = JONGSEONG.filter(Boolean).map((j) => {
      const split = doubleCodaSplit[j];
      if (split) return [j, Array.from(split).map((c) => j2y[c] || '?').join('')];
      return [j, j2y[j] || '—'];
    });
    return [
      { title: '초성 (onset)', entries: onsetEntries },
      { title: '중성 (nucleus)', entries: nucleusEntries },
      { title: '종성 (coda)', entries: codaEntries },
    ];
  }, []);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" aria-describedby={undefined}>
        <SheetHeader>
          <SheetTitle>{t('ttlRef')}</SheetTitle>
          <SheetCloseButton aria-label={t('closeRef')} />
        </SheetHeader>
        <div className="flex-1 space-y-6 overflow-y-auto px-4 py-4">
          {sections.map((section, i) => (
            <div key={section.title}>
              {/* refNote(ㅇ 생략)는 초성 소제목 옆 주석 */}
              <div className="mb-2 flex items-baseline gap-2">
                <div className="text-sm font-semibold">{section.title}</div>
                {i === 0 && <p className="text-xs text-muted-foreground">{t('refNote')}</p>}
              </div>
              {/* 괘선 표: 바깥 왼쪽·위 선 + 칸마다 오른쪽·아래 선.
                  마지막 행의 남는 자리는 빈 칸으로 채워 표의 바깥선을 사각형으로 닫는다(장식이라 aria-hidden) */}
              <div className="grid grid-cols-5 border-l border-t border-border">
                {section.entries.map(([j, y]) => (
                  <div
                    key={j}
                    title={`${j} → ${y}`}
                    className="flex items-baseline justify-between border-b border-r border-border px-2 py-1"
                  >
                    <span className="text-md">{j}</span>
                    <span className="font-mono text-md text-foreground">{y}</span>
                  </div>
                ))}
                {Array.from({ length: (5 - (section.entries.length % 5)) % 5 }, (_, k) => (
                  <div key={`empty-${k}`} aria-hidden className="border-b border-r border-border" />
                ))}
              </div>
            </div>
          ))}
        </div>
      </SheetContent>
    </Sheet>
  );
}
