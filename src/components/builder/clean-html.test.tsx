// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const cleanSpy = vi.hoisted(() => vi.fn());
vi.mock("@/lib/clean-html", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/clean-html")>();
  cleanSpy.mockImplementation(actual.cleanHtml);
  return { cleanHtml: cleanSpy };
});

import { CleanHtml } from "@/components/builder/clean-html";

beforeEach(() => cleanSpy.mockClear());

describe("CleanHtml", () => {
  // covers: AC-8
  it("renders the cleaned HTML, without handlers, scripts or Tiptap's link extras", () => {
    const { container } = render(
      <CleanHtml
        className="body"
        html={
          '<p onclick="x()">Hi <a href="https://example.com" target="_blank" rel="noopener" class="l">site</a></p><script>alert(1)</script>'
        }
      />,
    );

    const root = container.firstElementChild as HTMLElement;
    expect(root.innerHTML).toBe('<p>Hi <a href="https://example.com">site</a></p>');
    expect(root).toHaveClass("body");
    expect(root).toHaveAttribute("dir", "auto");
  });

  // covers: AC-8. Typing in one field must not clean the unchanged ones again.
  it("cleans again only when the HTML string changes", () => {
    const { rerender } = render(<CleanHtml html="<p>a</p>" />);
    rerender(<CleanHtml html="<p>a</p>" className="other" />);
    expect(cleanSpy).toHaveBeenCalledTimes(1);

    rerender(<CleanHtml html="<p>b</p>" />);
    expect(cleanSpy).toHaveBeenCalledTimes(2);
  });
});
