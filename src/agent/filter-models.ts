import type { ModelEntry } from "@/core/agent/provider"

export const RECENT_MS = 365 * 24 * 3600 * 1000

export type Filters = {
  q: string
  onlyActive: boolean
  tools: boolean
  vision: boolean
  recent: boolean
}

export const NO_FILTERS: Filters = {
  q: "",
  onlyActive: false,
  tools: false,
  vision: false,
  recent: false,
}

// `now` inyectado (ms): el predicado "último año" queda determinista.
export function filterModels(models: ModelEntry[], filters: Filters, now: number) {
  const needle = filters.q.trim().toLowerCase()
  return models.filter(
    (m) =>
      m.id.toLowerCase().includes(needle) &&
      (!filters.onlyActive || m.visible) &&
      (!filters.tools || m.caps?.tools) &&
      (!filters.vision || m.caps?.vision) &&
      (!filters.recent || (m.info?.created ?? 0) * 1000 >= now - RECENT_MS),
  )
}
