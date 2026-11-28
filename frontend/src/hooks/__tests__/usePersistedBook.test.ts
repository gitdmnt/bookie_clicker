import { describe, it, expect, beforeEach } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { usePersistedBook } from "@/hooks/usePersistedBook";
import { setCacheUser } from "@/utils/cache";
import { createBook } from "@/__tests__/helpers";

describe("usePersistedBook", () => {
  beforeEach(() => {
    localStorage.clear();
    setCacheUser("u1");
  });

  it("選択した本が再マウント後も復元され、解除すると消える", () => {
    const book = createBook(9784001234567);
    const first = renderHook(() => usePersistedBook());
    act(() => first.result.current[1](book));
    first.unmount();

    const second = renderHook(() => usePersistedBook());
    expect(second.result.current[0]).toEqual(book);
    act(() => second.result.current[1](null));
    second.unmount();

    expect(renderHook(() => usePersistedBook()).result.current[0]).toBeNull();
  });
});
