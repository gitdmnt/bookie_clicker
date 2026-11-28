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
        <div className="rounded-lg border-3 border-black bg-white p-6 text-sm font-semibold text-gray-600">
          {this.props.message ?? "この部分を表示できませんでした"}
        </div>
      );
    }
    return this.props.children;
  }
}
