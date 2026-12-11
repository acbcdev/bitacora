import type { ModelMessage } from "ai"

// Resultado de cada tool-call (viene en un mensaje `tool` aparte, por toolCallId).
export function toolResults(messages: ModelMessage[]) {
  const out = new Map<string, { text: string; isError: boolean }>()
  for (const m of messages)
    if (m.role === "tool")
      for (const p of m.content)
        if (p.type === "tool-result") {
          const o = p.output as { type?: string; value?: unknown }
          out.set(p.toolCallId, {
            text: typeof o.value === "string" ? o.value : JSON.stringify(o.value ?? o, null, 2),
            isError: o.type === "error-text" || o.type === "error-json",
          })
        }
  return out
}
