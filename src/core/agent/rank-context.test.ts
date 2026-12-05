import { rankContext, type Open } from "@/core/agent/rank-context"
import type { Snapshot } from "@/core/store/types"

const now = Date.parse("2026-12-04T12:00:00Z")
const ago = (h: number) => new Date(now - h * 3_600_000).toISOString()
const note = (id: string, nb: string | null, position: number, h: number, title = id) =>
  ({
    id,
    title,
    notebook_id: nb,
    position,
    kind: "note",
    created_at: ago(h),
    updated_at: ago(h),
  }) as Snapshot["notes"][number]
const nb = (id: string, status: "active" | "paused" | "done", h: number) =>
  ({ id, name: id, status, created_at: ago(h), icon: null }) as Snapshot["notebooks"][number]

const snap = {
  notebooks: [nb("ds", "active", 900), nb("ts", "active", 900), nb("old", "paused", 900)],
  notes: [
    note("ds-0", "ds", 0, 300),
    note("ds-1", "ds", 1, 2),
    note("ds-2", "ds", 2, 30),
    note("ds-3", "ds", 3, 52),
    note("ts-0", "ts", 0, 6),
    note("free", null, 0, 1),
    note("joins", "old", 0, 2500, "JOINs en SQL"),
  ],
  habits: [
    { id: "h1", name: "Ejercicio", icon: null, days: [5], tracks: null },
    { id: "h2", name: "Read", icon: null, days: null, tracks: "reads" },
  ],
} as Snapshot
const ids = (open: Open, q = "", kind?: "nota" | "notebook" | "habito") =>
  rankContext(snap, open, q, kind, now, 5)
    .map((i) => i.id)
    .filter((id) => id !== open?.id) // el chip ya lo adjunta: lo filtra quien llama

test("en una nota: siguiente y anterior primero, luego hermanas", () => {
  expect(ids({ kind: "nota", id: "ds-1" }, "", "nota").slice(0, 3)).toEqual([
    "ds-2",
    "ds-0",
    "ds-3",
  ])
})

test("en un notebook: sus notas antes que las recientes de otros", () => {
  expect(ids({ kind: "notebook", id: "ds" }, "", "nota").slice(0, 4)).toEqual([
    "ds-1",
    "ds-2",
    "ds-3",
    "ds-0",
  ])
})

test("nota de otro notebook (dialog de Repaso): sus hermanas, no las del sidebar", () => {
  expect(ids({ kind: "nota", id: "ts-0" }, "", "nota")[0]).not.toMatch(/^ds/)
})

test("sin contexto: recientes por updated_at", () => {
  expect(ids(null, "", "nota").slice(0, 2)).toEqual(["free", "ds-1"])
})

test("con query manda el match, no el contexto", () => {
  expect(ids({ kind: "nota", id: "ds-1" }, "joins")[0]).toBe("joins")
})

test("hábitos: los de hoy y, con nota abierta, los que cuentan lecturas, primero", () => {
  expect(ids({ kind: "nota", id: "ds-1" }, "", "habito")).toEqual(["h2", "h1", "*"])
  expect(ids(null, "", "habito")).toEqual(["h1", "*", "h2"])
})
