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
        // 書架の配色。名前は Material Design 3 の役割で、値は白の地に彩度の高い緑を効かせるように決めた。
        //   地: surface（白）。面: surface-container（ナビゲーションの帯）。紙: surface-container-lowest（カード）。
        //   文字: on-surface（白の上で 18:1）、on-surface-variant（同 8:1）。線: outline、outline-variant。
        //   印: primary-container（いまのページ、選んだ本のしおり紐、フォーカスの輪）。文字を載せないので明るさを優先し、上の黒い字とは 8:1。
        //   押せるもの: primary（読むなど主な操作。白い字と 4.6:1）と secondary-container（ほかの操作。上の字と 9:1）。
        m3: {
          primary: "#00873A",
          "on-primary": "#FFFFFF",
          "primary-edge": "#005C27",
          "primary-container": "#00C853",
          "on-primary-container": "#0E140F",
          "secondary-container": "#DDF7E6",
          "on-secondary-container": "#00521F",
          "secondary-edge": "#9FD9B2",
          surface: "#FFFFFF",
          "surface-container-lowest": "#FFFFFF",
          "surface-container": "#F1F4F0",
          "on-surface": "#0E140F",
          "on-surface-variant": "#4A5249",
          outline: "#6F786D",
          "outline-variant": "#A9B1A6",
        },
        // 木。棚板と上のバーの縁の線と、木の上の字
        wood: {
          edge: "#5B3B1F",
          ink: "#2B1A0C",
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
        // 押せるボタンは、下の縁を 2px 濃くして盛り上がったキーに見せ、押すと縁の分だけ沈める
        ".key": {
          boxShadow: "0 2px 0 var(--key-edge), 0 3px 6px -2px rgba(0,40,15,0.35)",
          transition: "transform 80ms ease-out, box-shadow 80ms ease-out",
          "&:active:not(:disabled)": {
            transform: "translateY(2px)",
            boxShadow: "0 0 0 var(--key-edge), 0 0 0 rgba(0,40,15,0)",
          },
          "&:focus-visible": { outline: `2px solid ${theme("colors.m3.primary-container")}`, outlineOffset: "2px" },
        },
        ".key-primary": {
          "--key-edge": theme("colors.m3.primary-edge"),
          backgroundColor: theme("colors.m3.primary"),
          color: theme("colors.m3.on-primary"),
        },
        ".key-secondary": {
          "--key-edge": theme("colors.m3.secondary-edge"),
          backgroundColor: theme("colors.m3.secondary-container"),
          color: theme("colors.m3.on-secondary-container"),
        },
      }),
    ),
  ],
};
