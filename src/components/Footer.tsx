// 푸터 — 두 언어 모두 영어로 적는다. 라이선스 표기: 코드 MIT / 빈도 데이터 CC BY-SA 4.0(위키백과·FrequencyWords) / 서드파티 고지
import { version } from '../../package.json';

const linkClass =
  'rounded-sm underline-offset-2 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

export default function Footer() {
  return (
    <footer className="border-t border-border">
      {/* 왼쪽 정렬 — 본문 열(max-w-5xl)의 왼쪽 끝 = 작업대 테두리와 같은 세로선 */}
      <div className="mx-auto w-full max-w-5xl space-y-1 px-4 py-6 text-xs text-muted-foreground">
        <p>
          © 2025–2026{' '}
          <a href="https://researchmap.jp/jp-kr" target="_blank" rel="noopener" className={linkClass}>
            Seo Mincheol
          </a>
          {' · '}
          <a
            href="https://github.com/kr-jp/hangul_to_yale_romanizer/blob/main/LICENSE"
            target="_blank"
            rel="noopener"
            className={linkClass}
          >
            MIT License
          </a>
          {` · Version ${version} · `}
          <a
            href="https://github.com/kr-jp/hangul_to_yale_romanizer#引用"
            target="_blank"
            rel="noopener"
            className={linkClass}
          >
            How to cite
          </a>
        </p>
        <p>
          <a
            href="https://github.com/kr-jp/hangul_to_yale_romanizer/blob/main/data/README.md"
            target="_blank"
            rel="noopener"
            className={linkClass}
          >
            Frequency data
          </a>
          :{' '}
          <a href="https://ko.wikipedia.org/" target="_blank" rel="noopener" className={linkClass}>
            Korean Wikipedia
          </a>{' '}
          contributors via{' '}
          <a href="https://github.com/lovit/kowikitext" target="_blank" rel="noopener" className={linkClass}>
            kowikitext
          </a>
          {' & '}
          <a href="https://github.com/hermitdave/FrequencyWords" target="_blank" rel="noopener" className={linkClass}>
            FrequencyWords
          </a>{' '}
          (
          <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener" className={linkClass}>
            CC BY-SA 4.0
          </a>
          ){' · '}
          <a href="/third-party-licenses.txt" target="_blank" rel="noopener" className={linkClass}>
            Third-party licenses
          </a>
        </p>
      </div>
    </footer>
  );
}
