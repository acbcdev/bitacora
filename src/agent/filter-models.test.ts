import { describe, expect, it } from "vitest"
import type { ModelEntry } from "@/core/agent/provider"
import { filterModels, NO_FILTERS, RECENT_MS } from "@/agent/filter-models"

const NOW = 2_000_000_000_000
const sec = (msAgo: number) => (NOW - msAgo) / 1000

const models: ModelEntry[] = [
  {
    id: "Alpha-Pro",
    visible: true,
    caps: { tools: true, vision: true },
    info: { created: sec(1000) },
  },
  { id: "beta", visible: false, caps: { tools: true }, info: { created: sec(RECENT_MS + 1000) } },
  { id: "gamma", visible: true },
]

const ids = (f: Partial<typeof NO_FILTERS>) =>
  filterModels(models, { ...NO_FILTERS, ...f }, NOW).map((m) => m.id)

describe("filterModels", () => {
  it("sin filtros devuelve todo", () => {
    expect(ids({})).toEqual(["Alpha-Pro", "beta", "gamma"])
  })
  it("q: case-insensitive, trim", () => {
    expect(ids({ q: "  ALPHA " })).toEqual(["Alpha-Pro"])
  })
  it("onlyActive", () => {
    expect(ids({ onlyActive: true })).toEqual(["Alpha-Pro", "gamma"])
  })
  it("tools / vision: solo lo reportado como cierto", () => {
    expect(ids({ tools: true })).toEqual(["Alpha-Pro", "beta"])
    expect(ids({ vision: true })).toEqual(["Alpha-Pro"])
  })
  it("recent: usa now inyectado; sin fecha queda fuera", () => {
    expect(ids({ recent: true })).toEqual(["Alpha-Pro"])
  })
  it("filtros se combinan (AND)", () => {
    expect(ids({ tools: true, onlyActive: true })).toEqual(["Alpha-Pro"])
  })
})
