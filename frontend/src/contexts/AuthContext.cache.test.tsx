import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, act } from "@testing-library/react";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { readCache, setCacheUser, writeCache } from "@/utils/cache";

let auth!: ReturnType<typeof useAuth>;
const Probe = () => {
  auth = useAuth();
  return <div>{auth.isLoading ? "loading" : auth.user ? "in" : "out"}</div>;
};

const mockFetch = (meOk: boolean) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) =>
      url.includes("/me")
        ? new Response(JSON.stringify({ id: "u1" }), { status: meOk ? 200 : 401 })
        : new Response("{}"),
    ),
  );

describe("AuthProvider とキャッシュ", () => {
  beforeEach(() => {
    localStorage.clear();
    setCacheUser("u1");
    writeCache("books", [1]);
    localStorage.setItem("bookie_session_token", "t");
  });

  it("ログアウトでキャッシュを消す", async () => {
    mockFetch(true);
    render(<AuthProvider><Probe /></AuthProvider>);
    await screen.findByText("in");
    writeCache("books", [1]);
    await act(() => auth.logout());
    setCacheUser("u1");
    expect(readCache("books")).toBeNull();
  });

  it("セッション無効ならキャッシュを消す", async () => {
    mockFetch(false);
    render(<AuthProvider><Probe /></AuthProvider>);
    await waitFor(() => screen.getByText("out"));
    expect(readCache("books")).toBeNull();
  });
});
