// 렌더링 중 예외로 화면 전체가 비는 것을 막는 최상위 경계.
// i18n Provider 바깥에서도 동작해야 하므로 문구는 일·한 병기로 하드코딩
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button } from './ui/button';
import { clearDraft } from '@/lib/storage';

interface ErrorBoundaryState {
  error: Error | null;
}

export default class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[Yale] 렌더링 오류:', error, info.componentStack);
  }

  // 공유 URL이나 되살린 초안이 원인일 수 있으므로 둘 다 떼고 다시 연다 (입력은 변환 기록에 남아 있다)
  // (프래그먼트만 다른 주소로 가는 것은 다시 로드되지 않으므로, 주소를 바꾼 뒤 직접 다시 로드)
  private reset = () => {
    clearDraft();
    window.history.replaceState(null, '', window.location.pathname);
    window.location.reload();
  };

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
        <p className="text-md font-semibold">エラーが発生しました / 오류가 발생했습니다</p>
        {/* 안내문 줄바꿈은 wrap-prose 하나로 (index.css) — 언어별 규칙이 걸리도록 덩이마다 lang을 단다 */}
        <p className="text-sm text-muted-foreground">
          <span lang="ja" className="wrap-prose block">
            ページを再読み込みしてください。共有URLから開いた場合は、URLが壊れている可能性があります。
          </span>
          <span lang="ko" className="wrap-prose block">
            페이지를 다시 불러와 주세요. 공유 URL로 열었다면 URL이 손상되었을 수 있습니다.
          </span>
        </p>
        <Button type="button" onClick={this.reset}>
          再読み込み / 다시 불러오기
        </Button>
      </div>
    );
  }
}
