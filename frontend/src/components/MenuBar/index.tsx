interface MenuBarProps {
  page: number;
  setPage: (page: number) => void;
  icons: string[];
}

// スマホでは M3 のナビゲーションバー（画面下の帯）、パソコンではナビゲーションレール（左の縦の列）。
// 今のページはアイコンの後ろに錠剤形の印を敷き、乗せたときと押したときの状態レイヤーもこの印の形に重ねる
const MenuBar: React.FC<MenuBarProps> = ({ page, setPage, icons }) => {
  return (
    <nav className="fixed bottom-0 left-0 z-50 flex h-16 w-full bg-m3-surface-container md:top-0 md:h-full md:w-20 md:flex-col md:items-center md:gap-3 md:bg-m3-surface md:pt-6">
      {icons.map((icon, index) => (
        <button
          key={index}
          aria-current={index === page ? "page" : undefined}
          className="group flex flex-1 items-center justify-center md:h-14 md:w-14 md:flex-none"
          onClick={() => setPage(index)}
        >
          <span
            className={`relative flex h-8 w-16 items-center justify-center rounded-full text-2xl before:absolute before:inset-0 before:rounded-full before:bg-current before:opacity-0 before:transition-opacity group-hover:before:opacity-[0.08] group-focus-visible:before:opacity-10 group-active:before:opacity-10 md:w-14 ${
              index === page
                ? "bg-m3-secondary-container text-m3-on-secondary-container"
                : "text-m3-on-surface-variant"
            }`}
          >
            <i className={`fi ${icon} relative leading-none`} />
          </span>
        </button>
      ))}
    </nav>
  );
};

export default MenuBar;
