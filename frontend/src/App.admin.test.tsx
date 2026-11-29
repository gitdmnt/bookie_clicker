import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { MainApp } from "./App";

const auth = vi.hoisted(() => ({ isAdmin: false }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { isAdmin: auth.isAdmin } }) }));
vi.mock("@/hooks/useHistoryState", () => ({ useHistoryPage: () => [1, vi.fn()], useHistoryOverlay: vi.fn() }));
vi.mock("@/hooks/usePersistedBook", () => ({ usePersistedBook: () => [null, vi.fn()] }));
vi.mock("./pages/bookshelf", () => ({ Bookshelf: () => <div>本棚</div> }));
vi.mock("./pages/lapnote", () => ({ Lapnote: () => null }));
vi.mock("./pages/stats", () => ({ Stats: () => null }));
vi.mock("./pages/settings", () => ({ Settings: () => null }));
vi.mock("./pages/logbook", () => ({ Logbook: () => null }));
afterEach(cleanup);
it("管理者だけに管理項目を表示する", () => {
  auth.isAdmin = false;
  const view = render(<MainApp />);
  expect(view.container.querySelector(".fi-rr-settings-sliders")).toBeNull();
  auth.isAdmin = true;
  view.rerender(<MainApp />);
  expect(view.container.querySelector(".fi-rr-settings-sliders")).not.toBeNull();
});
