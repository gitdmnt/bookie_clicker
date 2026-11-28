interface MenuBarProps {
  page: number;
  setPage: (page: number) => void;
  icons: string[];
}

const MenuBar: React.FC<MenuBarProps> = ({ page, setPage, icons }) => {
  return (
    <nav className="fixed bottom-0 left-0 w-full z-50 h-20 md:top-0 md:h-full md:w-20">
      <div className="flex justify-between card m-2 md:flex-col md:justify-start md:gap-2 md:h-[calc(100%-1rem)] md:p-2">
        {icons.map((icon, index) => (
          <button
            key={index}
            className={`flex flex-1 items-center justify-center text-2xl rounded-xl border md:flex-none md:h-12 ${
              index === page
                ? "border-sky-300 bg-sky-100 text-sky-700"
                : "border-transparent text-gray-500 hover:text-gray-800"
            }`}
            onClick={() => setPage(index)}
          >
            <i className={`fi ${icon} leading-none`} />
          </button>
        ))}
      </div>
    </nav>
  );
};

export default MenuBar;
