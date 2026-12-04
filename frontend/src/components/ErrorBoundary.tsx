import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
  /** 落ちたときに出す説明 */
  message?: string;
}

/** 子の描画中の例外を捕まえ、画面全体が真っ白になるのを防ぐ */
export class ErrorBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("ErrorBoundary caught", error, info.componentStack);
  }

  render() {
    if (this.state.failed) {
      return (
        <div className="rounded-[32px] border border-ink bg-paper p-6 text-sm font-bold text-ink">
          {this.props.message ?? "この部分を表示できませんでした"}
        </div>
      );
    }
    return this.props.children;
  }
}
