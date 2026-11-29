import { describe, it, expect, vi, beforeEach } from "vitest";
import { addBook, searchBooksByISBN } from "@/utils/api-web";

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(new Response("[]", { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
});

const sentBody = () => JSON.parse(fetchMock.mock.calls[0][1].body);

describe("searchBooksByISBN", () => {
  it("ISDN 接頭辞付きは isbn 検索に回す", async () => {
    await searchBooksByISBN("ISDN278-4-702901-97-8");
    expect(sentBody()).toEqual({ isbn: "2784702901978" });
  });

  it("タイトルは q 検索に回す", async () => {
    await searchBooksByISBN("ISDN の本");
    expect(sentBody()).toEqual({ q: "ISDN の本" });
  });

  it("出版年不明の検索結果を追加するときは必須の年を 0 で送る", async () => {
    const book = {
      isbn: 9784001234567,
      title: "出版年不明の本",
      authors: [],
      publisher: "",
      year: 0,
      pageCount: 0,
      imageUrl: "",
      createdAt: null,
    };
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify([book])));
    const [result] = await searchBooksByISBN("出版年不明の本");
    expect(result.year).toBeUndefined();
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(book)));
    await addBook(result);
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual(book);
  });
});
