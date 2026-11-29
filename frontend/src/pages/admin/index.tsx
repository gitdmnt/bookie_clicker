import { useEffect, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { BookCover } from "@/components/ui/BookCover";
import { useHistoryOverlay } from "@/hooks/useHistoryState";
import { invalidateCache } from "@/utils/cache";

const base = import.meta.env.VITE_API_BASE_URL ?? "";
const size = 30;
async function request(path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  const token = localStorage.getItem("bookie_session_token");
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const response = await fetch(`${base}${path}`, { ...init, headers });
  if (!response.ok) throw new Error(`処理に失敗しました (${response.status})`);
  return response.json();
}

export function AdminBooks({ onSaved }: { onSaved: (book: Book) => void }) {
  const [q, setQ] = useState("");
  const [offset, setOffset] = useState(0);
  const [books, setBooks] = useState<Book[]>([]);
  const [selected, setSelected] = useState<Book | null>(null);
  const [lastSelected, setLastSelected] = useState<Book | null>(null);
  const [authors, setAuthors] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useHistoryOverlay("admin-book", !!selected, () => setSelected(lastSelected), () => setSelected(null));
  useEffect(() => {
    let active = true;
    request(`/api/admin/books?${new URLSearchParams({ q, offset: String(offset), limit: String(size) })}`)
      .then((data: Book[]) => { if (active) { setBooks(data); setError(""); } })
      .catch(() => { if (active) setError("一覧を取得できませんでした"); });
    return () => { active = false; };
  }, [q, offset]);
  const open = (book: Book) => { setSelected(book); setLastSelected(book); setAuthors(book.authors.join("\n")); setFile(null); setError(""); };
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selected) return;
    setBusy(true); setError("");
    try {
      let imageUrl = selected.imageUrl;
      if (file) {
        const result = await request(`/api/admin/books/${selected.isbn}/cover`, { method: "PUT", body: file });
        imageUrl = result.image_url;
        invalidateCache("books", "stats", "selectedBook");
      }
      const book: Book = await request(`/api/admin/books/${selected.isbn}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: selected.title, series_title: selected.seriesTitle ?? "", authors: authors ? authors.split("\n") : [], publisher: selected.publisher, year: selected.year ?? 0, page_count: selected.pageCount, image_url: imageUrl }),
      });
      invalidateCache("books", "stats", "selectedBook");
      setBooks((old) => old.map((b) => b.isbn === book.isbn ? book : b));
      onSaved(book); setSelected(null);
    } catch (e) { setError(e instanceof Error ? e.message : "保存できませんでした"); }
    finally { setBusy(false); }
  };
  const input = "w-full rounded-lg border-2 border-black p-2";
  return <main className="p-4 max-w-4xl mx-auto w-full">
    <h1 className="text-2xl font-bold mb-4">書誌情報管理</h1>
    <label className="block mb-4">検索<input className={input} value={q} onChange={(e) => { setQ(e.target.value); setOffset(0); }} placeholder="タイトル、著者、ISBN" /></label>
    {error && <p role="alert">{error}</p>}
    <div className="space-y-2">{books.map((book) => <button key={book.isbn} onClick={() => open(book)} className="w-full text-left flex gap-3 items-center bg-white border-2 border-black rounded-xl p-2">
      <BookCover src={book.imageUrl} title={book.title} className="w-10 h-14 object-cover" />
      <span><strong>{book.title}</strong><br />{book.authors.join("、")}<br />{book.isbn}　{book.pageCount} ページ</span>
    </button>)}</div>
    {!books.length && <p>データなし</p>}
    <div className="flex gap-2 mt-4"><button disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - size))}>前へ</button><button disabled={books.length < size} onClick={() => setOffset(offset + size)}>次へ</button></div>
    <Modal isOpen={!!selected} onClose={() => setSelected(null)}>{selected && <form className="p-4 space-y-3" onSubmit={save}>
      <h2 className="text-xl font-bold">書誌情報を編集</h2>
      <label className="block">タイトル<input required className={input} value={selected.title} onChange={e => setSelected({ ...selected, title: e.target.value })} /></label>
      <label className="block">シリーズ<input className={input} value={selected.seriesTitle ?? ""} onChange={e => setSelected({ ...selected, seriesTitle: e.target.value })} /></label>
      <label className="block">著者（1行に1人）<textarea className={input} value={authors} onChange={e => setAuthors(e.target.value)} /></label>
      <label className="block">出版社<input className={input} value={selected.publisher} onChange={e => setSelected({ ...selected, publisher: e.target.value })} /></label>
      <label className="block">出版年<input type="number" min="0" className={input} value={selected.year ?? 0} onChange={e => setSelected({ ...selected, year: Number(e.target.value) })} /></label>
      <label className="block">ページ数<input type="number" min="0" className={input} value={selected.pageCount} onChange={e => setSelected({ ...selected, pageCount: Number(e.target.value) })} /></label>
      <label className="block">表紙 URL<input className={input} value={selected.imageUrl} onChange={e => setSelected({ ...selected, imageUrl: e.target.value })} /></label>
      <label className="block">表紙画像<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => setFile(e.target.files?.[0] ?? null)} /></label>
      {error && <p role="alert">{error}</p>}
      <div className="flex gap-3"><button type="submit" disabled={busy} className="rounded-lg border-2 border-black bg-sky-100 px-4 py-2">保存</button><button type="button" onClick={() => setSelected(null)}>閉じる</button></div>
    </form>}</Modal>
  </main>;
}
