import plugin from "tailwindcss/plugin";

/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        // 前の配色（ネオブルータリズムの桃色）。記録、日誌、統計、設定、管理の各ページがまだ使う。各ページを書架の配色に揃えたら消す
        "nb-pink": {
          50: "#fdf2f8",
          100: "#fce7f3",
          200: "#fbcfe8",
          300: "#f9a8d4",
          400: "#f472b6",
          500: "#ec4899",
          600: "#db2777",
          700: "#be185d",
          800: "#9d174d",
          900: "#831843",
        },
        "nb-yellow": "#ffd93d",
        "nb-blue": "#6BCF7F",
        "nb-purple": "#c084fc",
        "nb-orange": "#fb923c",
        // 書架の配色。学生ノート（コクヨの Campus ノート）の 5mm 方眼の紙に、角丸の部品を置く。色は 4 つの役割に限る。
        //   紙: 黄みのない白 paper。地も部品の中も同じ白。
        //   罫: rule（方眼の細い線。字の邪魔をしない薄い灰）と rule.strong（本が立つ行の線、メニューの境の線）。どちらも黄みのない灰。
        //   墨: 文字と部品の輪郭。ink（本文と、表紙、カード、検索欄を囲む 1px の線）、ink.soft（添え書き）。
        //   緑: テーマの 1 色。選んだもの、押せるものの印、強調だけに使う。green と、白に薄めた green.tint。
        green: {
          DEFAULT: "#00873A",
          tint: "#E3F2E9",
        },
        paper: "#FFFFFF",
        ink: {
          DEFAULT: "#1B1F24",
          soft: "#59616B",
        },
        rule: {
          DEFAULT: "#E4E7EB",
          strong: "#C5CBD3",
        },
      },
      // 前の作りの盛り上げる影と 3px の線。上の前の配色と一緒に消す
      boxShadow: {
        "brutal-sm": "2px 2px 0px 0px rgba(0,0,0,1)",
        brutal: "4px 4px 0px 0px rgba(0,0,0,1)",
        "brutal-md": "6px 6px 0px 0px rgba(0,0,0,1)",
        "brutal-lg": "8px 8px 0px 0px rgba(0,0,0,1)",
        "brutal-pink": "4px 4px 0px 0px rgba(219,39,119,1)",
        "brutal-pink-lg": "8px 8px 0px 0px rgba(219,39,119,1)",
      },
      borderWidth: {
        3: "3px",
      },
    },
  },
  plugins: [
    // 押せる部品。状態レイヤー (M3) は文字色を薄く重ね、乗せたときは 8%、押したときとフォーカスは 10% にする
    plugin(({ addComponents, theme }) =>
      addComponents({
        ".state-layer": {
          position: "relative",
          isolation: "isolate",
          "&::before": {
            content: '""',
            position: "absolute",
            inset: "0",
            borderRadius: "inherit",
            backgroundColor: "currentColor",
            opacity: "0",
            transition: "opacity 150ms",
            pointerEvents: "none",
            zIndex: "-1",
          },
          "&:hover::before": { opacity: "0.08" },
          "&:focus-visible::before, &:active::before": { opacity: "0.1" },
        },
        // 押すべき操作のボタンは緑の薄い色の地に、緑の 1px の線と緑の字。影や縁で盛り上げず、線と色だけでくっきり見せる
        ".key-primary": {
          backgroundColor: theme("colors.green.tint"),
          boxShadow: `inset 0 0 0 1px ${theme("colors.green.DEFAULT")}`,
          color: theme("colors.green.DEFAULT"),
          "&:focus-visible": { outline: `2px solid ${theme("colors.green.DEFAULT")}`, outlineOffset: "2px" },
        },
        // ほかの操作は白の地に同じ緑の線と字だけで描き、押すべき操作より一段弱く見せる
        ".key-secondary": {
          backgroundColor: theme("colors.paper"),
          boxShadow: `inset 0 0 0 1px ${theme("colors.green.DEFAULT")}`,
          color: theme("colors.green.DEFAULT"),
          "&:focus-visible": { outline: `2px solid ${theme("colors.green.DEFAULT")}`, outlineOffset: "2px" },
        },
        // 取り消せない操作（削除、失効など）は緑で誘わず、白の地に墨の線と字で描く
        ".key-danger": {
          backgroundColor: theme("colors.paper"),
          boxShadow: `inset 0 0 0 1px ${theme("colors.ink.DEFAULT")}`,
          color: theme("colors.ink.DEFAULT"),
          "&:focus-visible": { outline: `2px solid ${theme("colors.green.DEFAULT")}`, outlineOffset: "2px" },
        },
        // 検索欄の消去ボタン（×）。ブラウザ既定の青をやめ、墨の × にする
        ".search-clear::-webkit-search-cancel-button": {
          appearance: "none",
          width: "16px",
          height: "16px",
          cursor: "pointer",
          backgroundColor: theme("colors.ink.soft"),
          maskImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='M3 3l10 10M13 3L3 13' stroke='%23000' stroke-width='2' stroke-linecap='round'/%3E%3C/svg%3E")`,
          WebkitMaskImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='M3 3l10 10M13 3L3 13' stroke='%23000' stroke-width='2' stroke-linecap='round'/%3E%3C/svg%3E")`,
        },
      }),
    ),
  ],
};
