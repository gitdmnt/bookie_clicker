import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useHistoryPage } from "@/hooks/useHistoryState";
import { setCacheUser, writeCache, readCache } from "@/utils/cache";
import { AdminBooks } from ".";

const book = { isbn: 123, title: "古い題名", seriesTitle: "", authors: ["著者"], publisher: "出版社", year: 2020, pageCount: 5042, imageUrl: "", createdAt: null };
function Wrapper() { useHistoryPage(); return <AdminBooks onSaved={() => {}} />; }
afterEach(() => { cleanup(); vi.unstubAllGlobals(); localStorage.clear(); setCacheUser(null); history.replaceState(null, "", "/"); });
it("一覧と検索、保存、キャッシュ無効化", async () => {
  const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => new Response(JSON.stringify(init?.method === "PATCH" ? { ...book, title: "修正後", pageCount: 504 } : [book]), { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
  setCacheUser("admin"); writeCache("books", [book]); writeCache("stats", { value: 1 });
  render(<Wrapper />);
  expect(await screen.findByText("古い題名")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("検索"), { target: { value: "著者" } });
  await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => url.includes("q=%E8%91%97%E8%80%85"))).toBe(true));
  fireEvent.click(screen.getByText("古い題名"));
  fireEvent.change(screen.getByLabelText("タイトル"), { target: { value: "修正後" } });
  fireEvent.change(screen.getByLabelText("ページ数"), { target: { value: "504" } });
  fireEvent.click(screen.getByText("保存"));
  expect(await screen.findByText("修正後")).toBeTruthy();
  expect(readCache("books")).toBeNull(); expect(readCache("stats")).toBeNull();
  const patch = fetchMock.mock.calls.find(([, init]) => init?.method === "PATCH");
  expect(JSON.parse(String(patch?.[1]?.body)).page_count).toBe(504);
});
it("戻ると編集フォームだけ閉じる", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify([book]))));
  render(<Wrapper />);
  fireEvent.click(await screen.findByText("古い題名"));
  expect(screen.getByText("書誌情報を編集")).toBeTruthy();
  await act(async () => { history.back(); await new Promise(resolve => setTimeout(resolve, 30)); });
  expect(screen.queryByText("書誌情報を編集")).toBeNull();
  expect(screen.getByText("古い題名")).toBeTruthy();
});
