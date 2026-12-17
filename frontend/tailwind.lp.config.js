import base from "./tailwind.config.js";

// LP、利用規約、プライバシーポリシー、問い合わせの静的ページ用。色と押せる部品はアプリと同じものを使い、
// 読む範囲をこれらの HTML に絞って、アプリの CSS を初めての人に落とさせない
export default {
  ...base,
  content: ["./index.html", "./terms.html", "./privacy.html", "./contact.html"],
};
