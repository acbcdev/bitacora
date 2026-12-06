import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import type { NodeViewProps } from "@tiptap/react"
import { ImageView } from "@/core/components/image-view"

vi.mock("@tiptap/react", () => ({
  NodeViewWrapper: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))

const props = (src: string) =>
  ({
    node: { attrs: { src, alt: "x", width: null, height: null } },
    selected: false,
    updateAttributes: vi.fn(),
  }) as unknown as NodeViewProps

describe("ImageView", () => {
  it("vuelve al skeleton al cambiar src tras haber cargado", () => {
    const { rerender } = render(<ImageView {...props("a.png")} />)
    fireEvent.load(screen.getByRole("img", { hidden: true }))
    expect(screen.queryByTestId("image-skeleton")).toBeNull()

    rerender(<ImageView {...props("b.png")} />)
    expect(screen.getByTestId("image-skeleton")).toBeTruthy()
  })

  it("limpia el error al cambiar src", () => {
    const { rerender } = render(<ImageView {...props("a.png")} />)
    fireEvent.error(screen.getByRole("img", { hidden: true }))
    expect(screen.queryByTestId("image-skeleton")).toBeNull()

    rerender(<ImageView {...props("b.png")} />)
    expect(screen.getByTestId("image-skeleton")).toBeTruthy()
  })
})
