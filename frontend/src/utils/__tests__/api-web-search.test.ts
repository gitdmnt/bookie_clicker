import { describe, it, expect, vi, beforeEach } from "vitest";
import { searchBooksByISBN } from "@/utils/api-web";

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
});
