import { Icon } from "@/components/ui/Icon";
// TODO: AuthCallbackで例外が発生した場合の処理を追加する
import { useAuth } from "../contexts/AuthContext";

export const Login = () => {
  const { login } = useAuth();

  return (
    // 方眼の紙の上に、書架のカードと同じ白い 32px 角丸の箱を墨の 1px の線で囲んで置く
    <div className="grid-paper min-h-screen flex items-center justify-center p-4">
      <div className="bg-paper p-8 rounded-[32px] border border-ink max-w-md w-full">
        <h1 className="text-3xl font-bold text-ink mb-6 text-center">
          <Icon name="books" /> Bookie Clicker
        </h1>

        <p className="text-center mb-6 text-ink-soft">読書の記録と可視化</p>

        <button
          onClick={login}
          className="state-layer key-primary w-full h-14 rounded-full px-6 font-bold flex items-center justify-center gap-3"
        >
          <svg className="w-6 h-6" viewBox="0 0 24 24">
            <path
              fill="#4285F4"
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
            />
            <path
              fill="#34A853"
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
            />
            <path
              fill="#FBBC05"
              d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
            />
            <path
              fill="#EA4335"
              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
            />
          </svg>
          Googleでログイン
        </button>
        <p className="text-xs text-ink-soft text-center mt-4 [line-break:strict]">
          ログインすることで、
          <a href="/terms" className="text-green underline">利用規約</a>と
          <a href="/privacy" className="text-green underline">プライバシーポリシー</a>
          に同意したものとみなされます
        </p>
      </div>
    </div>
  );
};
