import React from "react";

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  children: React.ReactNode;
}

// 画面を墨の薄い幕で覆い、その上に書架のカードと同じ白い 32px 角丸の箱を墨の 1px の線で囲んで置く
export const Modal: React.FC<ModalProps> = ({ isOpen, onClose, children }) => {
  if (!isOpen) return null;
  return (
    <>
      <div
        onClick={onClose}
        className="fixed inset-0 bg-ink/40 z-[60]"
      />
      <div
        className="fixed inset-0 flex items-center justify-center z-[60] p-4"
        onClick={onClose}
      >
        <div
          className="bg-paper text-ink rounded-[32px] border border-ink max-w-lg w-full max-h-[80vh] overflow-auto"
          onClick={(e) => e.stopPropagation()}
        >
          {children}
        </div>
      </div>
    </>
  );
};
