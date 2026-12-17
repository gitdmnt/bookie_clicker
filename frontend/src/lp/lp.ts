import { startGoogleLogin } from "@/utils/googleLogin";

// 「Google ではじめる」と「ログイン」は、アプリのログイン画面を挟まず Google へ進む。
// JavaScript が動かないときは href の /login（アプリのログイン画面）が開く
for (const link of document.querySelectorAll<HTMLAnchorElement>("a[data-login]")) {
  link.addEventListener("click", (event) => {
    event.preventDefault();
    void startGoogleLogin();
  });
}
