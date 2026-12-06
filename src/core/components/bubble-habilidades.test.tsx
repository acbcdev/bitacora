import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { TextSelection } from "@tiptap/pm/state"
import { undo } from "@tiptap/pm/history"
import { StreamedMock } from "@/agent/streamed-mock"
import type { EditorView } from "@tiptap/pm/view"
import { Editor } from "@/core/components/editor"
import type { TiptapDoc } from "@/core/types/database"

// Ticket 08 (editar-con-ia): Habilidades sobre texto seleccionado, desde la burbuja de formato.
vi.mock("@/core/agent/provider", async (orig) => ({
  ...(await orig<object>()),
  createModel: async () =>
    new StreamedMock({
      doGenerate: async () => ({
        content: [{ type: "text", text: "mundo corto" }],
        finishReason: { unified: "stop", raw: "stop" },
        usage: {
          inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
          outputTokens: { total: 1, text: 1, reasoning: 0 },
        },
        warnings: [],
      }),
    }),
}))

beforeEach(() =>
  localStorage.setItem(
    "bita-agent-provider",
    JSON.stringify({
      providers: [
        {
          id: "p",
          kind: "anthropic",
          name: "A",
          apiKey: "k",
          models: [{ id: "m", visible: true }],
        },
      ],
      active: { providerId: "p", modelId: "m" },
    }),
  ),
)
afterEach(() => localStorage.clear())

const doc = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text: "hola " },
        { type: "text", text: "mundo", marks: [{ type: "bold" }] },
        { type: "text", text: " cruel" },
      ],
    },
    { type: "paragraph", content: [{ type: "text", text: "otro" }] },
  ],
} as TiptapDoc

async function setup(from: number, to: number) {
  const { container } = render(<Editor content={doc} />)
  const pm = await waitFor(() => container.querySelector<HTMLElement>(".ProseMirror")!)
  pm.focus()
  const view = (pm as HTMLElement & { editor: { view: EditorView } }).editor.view
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, from, to)))
  return view
}

const press = (el: Element) => {
  fireEvent.mouseDown(el)
  fireEvent.click(el)
}

test("seleccionar → Habilidad → Aceptar reescribe solo el rango; ⌘Z lo restaura", async () => {
  const view = await setup(6, 11) // "mundo"
  press(await screen.findByRole("button", { name: "Habilidades" }))
  press(await screen.findByRole("button", { name: "Mejora la redacción" }))

  // Burbuja y popover se cierran; resalte en línea del rango, no bloque teñido.
  await screen.findByText(/Trabajando/)
  await waitFor(() => expect(screen.queryByTestId("bubble-menu")).toBeNull())
  expect(view.dom.querySelector(".ai-edit-sel")).not.toBeNull()
  expect(view.dom.querySelector(".ProseMirror-selectednoderange")).toBeNull()

  fireEvent.click(await screen.findByRole("button", { name: /Aceptar/ }))
  await waitFor(() => expect(view.state.doc.child(0).textContent).toBe("hola mundo corto cruel"))
  expect(view.state.doc.child(1).textContent).toBe("otro")

  undo(view.state, view.dispatch)
  expect(view.state.doc.child(0).textContent).toBe("hola mundo cruel")
  expect(view.state.doc.child(0).child(1).marks[0].type.name).toBe("bold")
})

test("selección que cruza bloques: Habilidades deshabilitado", async () => {
  await setup(3, 21)
  expect(await screen.findByRole("button", { name: "Habilidades" })).toBeDisabled()
})

test("reasoning en vivo: frases completas, sin markdown, una cada 1.2 s", async () => {
  vi.useFakeTimers()
  const { live } = await import("@/core/components/ai-edit")
  const l = live()
  l.push("**Analizar** el texto. Despu")
  expect(l.shown).toBe("Analizar el texto.") // la frase a medias no se muestra
  l.push("és reviso. Listo")
  expect(l.shown).toBe("Analizar el texto.") // throttle: aún no pasó 1.2 s
  vi.advanceTimersByTime(1200)
  l.push(".")
  expect(l.shown).toBe("Después reviso.")
  vi.useRealTimers()
})

// Pantalla Nota en mobile: bloques touch, sin BlockControls. La Acción AI la monta el Editor.
test("mobile (390px, bloques touch): Habilidad desde la burbuja muestra la barra y el preview", async () => {
  const w = window.innerWidth
  window.innerWidth = 390
  try {
    const { container } = render(<Editor content={doc} touchBlocks />)
    const pm = await waitFor(() => container.querySelector<HTMLElement>(".ProseMirror")!)
    expect(screen.queryByTestId("block-handle")).toBeNull() // sin gutter de hover
    pm.focus()
    const view = (pm as HTMLElement & { editor: { view: EditorView } }).editor.view
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 6, 11)))
    press(await screen.findByRole("button", { name: "Habilidades" }))
    press(await screen.findByRole("button", { name: "Mejora la redacción" }))
    await screen.findByText(/Trabajando/)
    fireEvent.click(await screen.findByRole("button", { name: /Aceptar/ }))
    await waitFor(() => expect(view.state.doc.child(0).textContent).toBe("hola mundo corto cruel"))
  } finally {
    window.innerWidth = w
  }
})
