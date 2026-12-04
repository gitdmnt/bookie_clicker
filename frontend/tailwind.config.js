import plugin from "tailwindcss/plugin";

/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        // Neubrutalism Pink-based color scheme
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
        // 書架の配色。画面全体を一つの木の本棚として作り、色の役割を 4 つに限る。地（背板）はどの役割も持たない。
        //   木: 家具の枠（上のバー、メニュー、棚板、カードの外枠）だけ。木目は App.css の .wood、.wood-v、.wood-frame、縁の線は wood.edge。
        //   背板: 枠の奥の地。模様のない 1 色 back。紙の白より一段暗く（白との明るさの比 1.27）、白い紙が紙として浮く。
        //   木より明るく彩度がほとんどないので、色と模様を持つ木の枠が手前の物として立ち、表紙の色も邪魔しない。色相は墨と同じ暖かい灰にして、新しい役割の色に見せない。
        //   白: 紙（検索欄の溝、カードの中の紙、本の小口）だけ。paper。
        //   緑: 押せるものと今のページの印だけ。green。キーの側面は同じ緑を暗くした green.edge（木の縁と同じく、物の縁は同じ色の濃い線）。
        //   墨: 文字と罫。ink（本文。紙の上で 17:1）、ink.soft（添え書き。同 7.5:1）、ink.faint（罫）。
        green: {
          DEFAULT: "#00873A",
          edge: "#005C27",
        },
        paper: "#FFFFFF",
        back: "#E6E4E0",
        ink: {
          DEFAULT: "#221A12",
          soft: "#5E544A",
          faint: "#ADA59C",
        },
        wood: {
          edge: "#5B3B1F",
        },
      },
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
        // 主な操作のボタンは緑のキー。下の縁を 2px 暗い緑にして盛り上がって見せ、押すと縁の分だけ沈める。字は緑を抜いた紙の白
        ".key": {
          boxShadow: "0 2px 0 var(--key-edge), 0 3px 6px -2px rgba(60,35,10,0.35)",
          transition: "transform 80ms ease-out, box-shadow 80ms ease-out",
          "&:active:not(:disabled)": {
            transform: "translateY(2px)",
            boxShadow: "0 0 0 var(--key-edge), 0 0 0 rgba(60,35,10,0)",
          },
          "&:focus-visible": { outline: `2px solid ${theme("colors.green.DEFAULT")}`, outlineOffset: "2px" },
        },
        ".key-primary": {
          "--key-edge": theme("colors.green.edge"),
          backgroundColor: theme("colors.green.DEFAULT"),
          color: theme("colors.paper"),
        },
        // 紙の上のほかの操作は、同じ緑の 1px の線と字だけで描き、キーより一段弱く見せる
        ".key-secondary": {
          boxShadow: `inset 0 0 0 1px ${theme("colors.green.DEFAULT")}`,
          color: theme("colors.green.DEFAULT"),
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
