/// ProtectedRouteコンポーネントは、認証されたユーザーのみがアクセスできるルートを保護するために使用される。
/// 認証されていない場合、ユーザーはログインページにリダイレクトされる。
import { Navigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";

export const ProtectedRoute = ({ children }: { children: React.ReactNode }) => {
  const { isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return (
      // 方眼の上の知らせなので、書架の知らせと同じ白い角丸の札に書く
      <div className="grid-paper flex items-center justify-center min-h-screen p-4">
        <div className="text-center rounded-full border border-ink bg-paper px-6 py-2">
          <h2 className="text-xl font-bold text-ink">読み込み中...</h2>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
};
