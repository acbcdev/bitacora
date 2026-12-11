import { act, render, screen } from "@testing-library/react"
import { ChatMarkdown } from "@/agent/chat-markdown"

test("insertar una línea en el fence no reemplaza las que siguen, aunque se repitan", async () => {
  const fence = (code: string) => `\`\`\`plain\n${code}\n\`\`\``
  const { rerender } = render(<ChatMarkdown>{fence("a\nb\na")}</ChatMarkdown>)
  const repeated = screen.getAllByText("a", { exact: true })
  const middle = screen.getByText("b", { exact: true })

  await act(async () => {
    rerender(<ChatMarkdown>{fence("nueva\na\nb\na")}</ChatMarkdown>)
  })

  const after = screen.getAllByText("a", { exact: true })
  expect(after).toHaveLength(2)
  expect(after[0]).toBe(repeated[0])
  expect(after[1]).toBe(repeated[1])
  expect(screen.getByText("b", { exact: true })).toBe(middle)
})
