/**
 * api-web.ts の API トークン管理のユニットテスト
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

import {
  apiErrorMessage,
  createApiToken,
  listApiTokens,
  revokeApiToken,
} from "@/utils/api-web";

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

describe("API トークン管理", () => {
  beforeEach(() => {
    mockFetch.mockReset();
    localStorage.clear();
    localStorage.setItem("bookie_session_token", "sess-1");
  });

  it("listApiTokens は items を返し、セッションを Bearer で送る", async () => {
    mockFetch.mockResolvedValue(jsonResponse({ items: [{ id: "t1" }] }));
    const tokens = await listApiTokens();
    expect(tokens).toEqual([{ id: "t1" }]);
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toMatch(/\/api\/tokens$/);
    expect(new Headers(init.headers).get("Authorization")).toBe(
      "Bearer sess-1",
    );
  });

  it("createApiToken は JSON を POST して平文入りの結果を返す", async () => {
    mockFetch.mockResolvedValue(
      jsonResponse({ id: "t1", token: "bkc_abc" }, 201),
    );
    const result = await createApiToken({
      name: "cli",
      scopes: ["read"],
      expiresInDays: 30,
    });
    expect(result.token).toBe("bkc_abc");
    const [, init] = mockFetch.mock.calls[0];
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({
      name: "cli",
      scopes: ["read"],
      expiresInDays: 30,
    });
  });

  it("revokeApiToken は ID を URL エンコードして DELETE する", async () => {
    mockFetch.mockResolvedValue(new Response(null, { status: 204 }));
    await revokeApiToken("a/b");
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toMatch(/\/api\/tokens\/a%2Fb$/);
    expect(init.method).toBe("DELETE");
  });

  it("エラー本文から message を取り出す", async () => {
    mockFetch.mockResolvedValue(
      jsonResponse({ error: { code: "conflict", message: "Too many" } }, 409),
    );
    const error = await createApiToken({ name: "x", scopes: ["read"] }).catch(
      (e) => e,
    );
    expect(apiErrorMessage(error)).toBe("Too many");
    expect(apiErrorMessage(new Error("plain text"))).toBe("plain text");
  });
});
