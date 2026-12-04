interface MenuBarProps {
  page: number;
  setPage: (page: number) => void;
  icons: string[];
}

// スマホでは M3 のナビゲーションバー（画面下の帯）、パソコンではナビゲーションレール（左の縦の列）。どちらも本棚の枠の一部として、
// 上のバーや棚板と同じ木目と縁の線で作り、内側（中身の側）に縁の線と影を付ける。
// 押せるアイコンはどれも同じ大きさの円で、今のページはその円を緑で塗る。乗せたときと押したときの状態レイヤーもこの円に重ねる
const MenuBar: React.FC<MenuBarProps> = ({ page, setPage, icons }) => {
  return (
    <nav className="wood md:wood-v [--wood-at:-600px_-560px] md:[--wood-at:0_0] fixed bottom-0 left-0 z-50 flex h-16 w-full border-t border-wood-edge shadow-[0_-3px_3px_-1px_rgba(60,35,10,0.28)] md:top-0 md:h-full md:w-20 md:flex-col md:items-center md:gap-5 md:border-r md:border-t-0 md:pt-6 md:shadow-[3px_0_3px_-1px_rgba(60,35,10,0.28)]">
      {icons.map((icon, index) => (
        <button
          key={index}
          aria-current={index === page ? "page" : undefined}
          className="group flex flex-1 items-center justify-center focus-visible:outline-none md:h-12 md:w-12 md:flex-none"
          onClick={() => setPage(index)}
        >
          <span
            className={`relative flex h-12 w-12 items-center justify-center rounded-full text-[22px] before:absolute before:inset-0 before:rounded-full before:bg-current before:opacity-0 before:transition-opacity group-hover:before:opacity-[0.08] group-focus-visible:outline group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-green group-focus-visible:before:opacity-10 group-active:before:opacity-10 ${
              index === page ? "bg-green text-paper" : "text-ink"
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
