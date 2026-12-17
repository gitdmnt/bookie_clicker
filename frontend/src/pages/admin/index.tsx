import { useEffect, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { BookCover } from "@/components/ui/BookCover";
import { useHistoryOverlay } from "@/hooks/useHistoryState";
import { invalidateCache } from "@/utils/cache";
import { AdminContacts } from "./Contacts";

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

const tabs = [{ value: "books", label: "書誌情報" }, { value: "contacts", label: "問い合わせ" }] as const;

export function AdminBooks({ onSaved }: { onSaved: (book: Book) => void }) {
  const [tab, setTab] = useState<(typeof tabs)[number]["value"]>("books");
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
  // 書架の手入力の欄と同じ。白い地を薄い墨の 1px の線で囲み、入力中は線を緑にする。1 行の欄は丸い端、複数行の欄は 24px の角丸
  const field = "mt-1 w-full border border-ink-soft bg-paper px-4 text-sm text-ink placeholder:text-ink-soft focus:outline-none focus:border-green focus:ring-1 focus:ring-inset focus:ring-green";
  const input = `${field} h-12 rounded-full text-ellipsis`;
  const label = "block text-xs font-medium text-ink-soft";
  const key = "state-layer h-10 rounded-full px-6 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-40";
  return <main className="p-4 max-w-4xl mx-auto w-full">
    {/* 見出しの右に、書誌情報と問い合わせを切り替えるタブ。書架の並べ方のタブと同じく、選んだタブだけ緑の薄い地と緑の字にする */}
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
      <h1 className="text-2xl font-bold text-ink">{tab === "books" ? "書誌情報管理" : "問い合わせ"}</h1>
      <div role="tablist" aria-label="管理する対象" className="flex text-xs font-bold">{tabs.map(({ value, label }) => <button key={value} type="button" role="tab" aria-selected={tab === value} onClick={() => setTab(value)} className={`state-layer h-7 rounded-full px-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-green ${tab === value ? "bg-green-tint text-green" : "text-ink-soft"}`}>{label}</button>)}</div>
    </div>
    {tab === "contacts" ? <AdminContacts request={request} /> : <>
    <label className={`${label} mb-4`}>検索<input className={input} value={q} onChange={(e) => { setQ(e.target.value); setOffset(0); }} placeholder="タイトル、著者、ISBN" /></label>
    {error && <p role="alert" className="mb-2 text-sm font-bold text-ink">{error}</p>}
    <div className="space-y-2">{books.map((book) => <button key={book.isbn} onClick={() => open(book)} className="state-layer w-full text-left flex gap-3 items-center bg-paper text-ink border border-ink rounded-3xl p-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-green">
      <BookCover src={book.imageUrl} title={book.title} className="w-10 h-14 shrink-0 rounded-md border border-ink object-cover text-sm" />
      <span className="min-w-0 text-sm text-ink-soft"><strong className="text-base text-ink">{book.title}</strong><br />{book.authors.join("、")}<br />{book.isbn}　{book.pageCount} ページ</span>
    </button>)}</div>
    {!books.length && <p className="w-fit rounded-full border border-ink bg-paper px-4 py-2 text-sm font-medium text-ink">データなし</p>}
    <div className="flex gap-2 mt-4"><button className={`${key} key-secondary`} disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - size))}>前へ</button><button className={`${key} key-secondary`} disabled={books.length < size} onClick={() => setOffset(offset + size)}>次へ</button></div>
    </>}
    <Modal isOpen={!!selected} onClose={() => setSelected(null)}>{selected && <form className="p-6 md:p-7 space-y-3" onSubmit={save}>
      <h2 className="text-xl font-bold text-ink">書誌情報を編集</h2>
      <label className={label}>タイトル<input required className={input} value={selected.title} onChange={e => setSelected({ ...selected, title: e.target.value })} /></label>
      <label className={label}>シリーズ<input className={input} value={selected.seriesTitle ?? ""} onChange={e => setSelected({ ...selected, seriesTitle: e.target.value })} /></label>
      <label className={label}>著者（1行に1人）<textarea className={`${field} rounded-3xl py-3`} value={authors} onChange={e => setAuthors(e.target.value)} /></label>
      <label className={label}>出版社<input className={input} value={selected.publisher} onChange={e => setSelected({ ...selected, publisher: e.target.value })} /></label>
      <label className={label}>出版年<input type="number" min="0" className={input} value={selected.year ?? 0} onChange={e => setSelected({ ...selected, year: Number(e.target.value) })} /></label>
      <label className={label}>ページ数<input type="number" min="0" className={input} value={selected.pageCount} onChange={e => setSelected({ ...selected, pageCount: Number(e.target.value) })} /></label>
      <label className={label}>表紙 URL<input className={input} value={selected.imageUrl} onChange={e => setSelected({ ...selected, imageUrl: e.target.value })} /></label>
      <label className={label}>表紙画像<input type="file" className="mt-1 block w-full text-sm text-ink file:mr-3 file:h-10 file:cursor-pointer file:rounded-full file:border file:border-solid file:border-green file:bg-paper file:px-4 file:text-sm file:font-bold file:text-green" accept="image/jpeg,image/png,image/webp" onChange={e => setFile(e.target.files?.[0] ?? null)} /></label>
      {error && <p role="alert" className="text-sm font-bold text-ink">{error}</p>}
      <div className="flex gap-3"><button type="submit" disabled={busy} className={`${key} key-primary`}>保存</button><button type="button" className={`${key} key-secondary`} onClick={() => setSelected(null)}>閉じる</button></div>
    </form>}</Modal>
  </main>;
}
