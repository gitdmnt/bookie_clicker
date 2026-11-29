import { useState } from "react";
import { act, fireEvent, render, screen, waitFor, cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useHistoryOverlay, useHistoryPage } from "./useHistoryState";

function App() {
  const [page, setPage] = useHistoryPage();
  const [open, setOpen] = useState(false);
  useHistoryOverlay("test", open, () => setOpen(true), () => setOpen(false));
  return <>
    <div>page {page}</div>
    <button onClick={() => setPage(0)}>page zero</button>
    <button onClick={() => setPage(1)}>page one</button>
    <button onClick={() => setOpen(true)}>open</button>
    {open && <button onClick={() => setOpen(false)}>close</button>}
  </>;
}

async function back() {
  await act(async () => { history.back(); await new Promise(resolve => setTimeout(resolve, 30)); });
}
async function forward() {
  await act(async () => { history.forward(); await new Promise(resolve => setTimeout(resolve, 30)); });
}

afterEach(() => { cleanup(); history.replaceState(null, "", "/"); });

describe("browser history", () => {
  it("replaces the initial entry and restores its page on remount", () => {
    history.replaceState({ bookie: { page: 4, overlays: ["test"] } }, "", "/");
    const length = history.length;
    const view = render(<App />);
    expect(screen.getByText("page 4")).toBeTruthy();
    expect(history.length).toBe(length);
    expect(history.state.bookie).toEqual({ page: 4, overlays: [] });
    view.unmount();
    render(<App />);
    expect(screen.getByText("page 4")).toBeTruthy();
    expect(history.length).toBe(length);
  });

  it("does not create an extra entry on the initial page", async () => {
    history.replaceState({ beforeApp: true }, "", "/");
    history.pushState(null, "", "/");
    render(<App />);
    fireEvent.click(screen.getByText("page one"));
    await back();
    expect(history.state).toEqual({ beforeApp: true });
  });

  it("restores pages without adding entries for the current page", async () => {
    render(<App />);
    fireEvent.click(screen.getByText("page zero"));
    const length = history.length;
    fireEvent.click(screen.getByText("page zero"));
    expect(history.length).toBe(length);
    await back();
    expect(screen.getByText("page 1")).toBeTruthy();
    await forward();
    expect(screen.getByText("page 0")).toBeTruthy();
    expect(location.pathname + location.search + location.hash).toBe("/");
  });

  it("closes and restores an overlay before changing pages", async () => {
    render(<App />);
    fireEvent.click(screen.getByText("page zero"));
    fireEvent.click(screen.getByText("open"));
    await back();
    expect(screen.queryByText("close")).toBeNull();
    expect(screen.getByText("page 0")).toBeTruthy();
    await forward();
    expect(screen.getByText("close")).toBeTruthy();
    await back();
    await back();
    expect(screen.getByText("page 1")).toBeTruthy();
  });

  it("does not leave a dead entry after closing", async () => {
    render(<App />);
    fireEvent.click(screen.getByText("page zero"));
    fireEvent.click(screen.getByText("open"));
    fireEvent.click(screen.getByText("close"));
    await waitFor(() => expect(history.state.bookie.overlays).toEqual([]));
    await back();
    expect(screen.getByText("page 1")).toBeTruthy();
  });
});
