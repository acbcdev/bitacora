import { render, screen, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { ContextRing } from "@/agent/context-ring"
import { TooltipProvider } from "@/core/ui/tooltip"
import type { Meter } from "@/core/agent/chats"
import type { ProviderConfig } from "@/core/agent/provider"

const ollama: ProviderConfig = {
  id: "o",
  kind: "openai-compatible",
  name: "Ollama",
  apiKey: "",
  preset: "ollama",
  baseUrl: "http://localhost:11434/v1",
  models: [{ id: "nemo:4b", visible: true }],
}
const meter = (context: number): Meter => ({
  context,
  parts: { system: 0, tools: 0, skills: 0, attachments: 0, messages: context, toolResults: 0 },
  last: { input: 0, output: 0 },
  session: { input: 0, output: 0 },
})
const ps = (contextLength: number) =>
  Promise.resolve(
    new Response(JSON.stringify({ models: [{ model: "nemo:4b", context_length: contextLength }] })),
  )

let client: QueryClient
const fetchMock = vi.fn()
const ui = (m: Meter) => (
  <QueryClientProvider client={client}>
    <TooltipProvider>
      <ContextRing provider={ollama} modelId="nemo:4b" meter={m} />
    </TooltipProvider>
  </QueryClientProvider>
)

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  fetchMock.mockReset()
  vi.stubGlobal("fetch", fetchMock)
})
afterEach(() => vi.unstubAllGlobals())

test("la ventana de Ollama define el porcentaje y se relee tras cada turno (meter nuevo)", async () => {
  fetchMock.mockImplementation(() => ps(1000))
  const { rerender } = render(ui(meter(250)))
  await waitFor(() => screen.getByLabelText("Contexto 25% usado"))
  expect(fetchMock).toHaveBeenCalledTimes(1)

  fetchMock.mockImplementation(() => ps(500))
  rerender(ui(meter(251)))
  await waitFor(() => screen.getByLabelText("Contexto 50% usado"))
  expect(fetchMock).toHaveBeenCalledTimes(2)
})
