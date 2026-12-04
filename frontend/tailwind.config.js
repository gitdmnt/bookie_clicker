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
        // Material Design 3 の配色。緑の種の色 (#4C8A3F) から作ったトーンのうち、明るいテーマで使う役割
        m3: {
          primary: "#3B6939",
          "on-primary": "#FFFFFF",
          "primary-container": "#BCF0B4",
          "on-primary-container": "#23501F",
          "secondary-container": "#D5E8CF",
          "on-secondary-container": "#3B4B39",
          surface: "#F7FBF1",
          "surface-container-lowest": "#FFFFFF",
          "surface-container-low": "#F1F5EC",
          "surface-container": "#EBEFE6",
          "surface-container-high": "#E6E9E0",
          "surface-container-highest": "#E0E4DB",
          "on-surface": "#181D17",
          "on-surface-variant": "#424940",
          outline: "#72796F",
          "outline-variant": "#C2C8BD",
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
    // M3 の状態レイヤー。押せる部品の上に文字色を薄く重ね、乗せたときは 8%、押したときとフォーカスは 10% にする
    plugin(({ addComponents }) =>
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
      }),
    ),
  ],
};
