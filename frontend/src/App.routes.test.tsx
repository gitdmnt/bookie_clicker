import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import App from "./App";

const auth = vi.hoisted(() => ({ isAuthenticated: true }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { isAdmin: false }, isAuthenticated: auth.isAuthenticated, isLoading: false, login: vi.fn() }),
}));
vi.mock("@/hooks/useHistoryState", () => ({ useHistoryPage: () => [1, vi.fn()], useHistoryOverlay: vi.fn() }));
vi.mock("@/hooks/usePersistedBook", () => ({ usePersistedBook: () => [null, vi.fn()] }));
vi.mock("./pages/bookshelf", () => ({ Bookshelf: () => <div>本棚</div> }));
vi.mock("./pages/lapnote", () => ({ Lapnote: () => null }));
vi.mock("./pages/stats", () => ({ Stats: () => null }));
vi.mock("./pages/settings", () => ({ Settings: () => null }));
vi.mock("./pages/logbook", () => ({ Logbook: () => null }));
afterEach(cleanup);

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );

it("アプリは /app で開き、/app より下の知らない道は /app へ戻す", () => {
  auth.isAuthenticated = true;
  renderAt("/app");
  expect(screen.getByText("本棚")).toBeTruthy();
  cleanup();
  renderAt("/app/unknown");
  expect(screen.getByText("本棚")).toBeTruthy();
});

it("未ログインで /app を開くとログイン画面になり、規約とポリシーへのリンクがある", () => {
  auth.isAuthenticated = false;
  renderAt("/app");
  expect(screen.getByText("Googleでログイン")).toBeTruthy();
  expect(screen.getByRole("link", { name: "利用規約" }).getAttribute("href")).toBe("/terms");
  expect(screen.getByRole("link", { name: "プライバシーポリシー" }).getAttribute("href")).toBe("/privacy");
});
