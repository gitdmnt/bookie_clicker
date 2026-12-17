import { useEffect, useState } from "react";

type Contact = { id: string; email: string; body: string; userEmail: string | null; createdAt: string };

// 問い合わせフォーム（/contact）から届いた問い合わせを新しい順に並べる。1 件は書誌の行と同じ白い角丸のカード
export function AdminContacts({ request }: { request: (path: string) => Promise<Contact[]> }) {
  const [contacts, setContacts] = useState<Contact[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    request("/api/admin/contacts")
      .then((data) => { if (active) setContacts(data); })
      .catch(() => { if (active) setError("一覧を取得できませんでした"); });
    return () => { active = false; };
  }, [request]);
  if (error) return <p role="alert" className="mb-2 text-sm font-bold text-ink">{error}</p>;
  if (!contacts) return null;
  if (!contacts.length) return <p className="w-fit rounded-full border border-ink bg-paper px-4 py-2 text-sm font-medium text-ink">データなし</p>;
  return <div className="space-y-2">{contacts.map((c) => <article key={c.id} className="bg-paper text-ink border border-ink rounded-3xl p-4 text-sm">
    <p className="flex flex-wrap gap-x-4 text-ink-soft">
      <time dateTime={c.createdAt} className="tabular-nums">{new Date(c.createdAt).toLocaleString("ja-JP")}</time>
      <span className="break-all">返信先 <strong className="text-ink">{c.email}</strong></span>
      <span className="break-all">送り主 {c.userEmail ?? "未ログイン"}</span>
    </p>
    <p className="mt-2 whitespace-pre-wrap break-words">{c.body}</p>
  </article>)}</div>;
}
