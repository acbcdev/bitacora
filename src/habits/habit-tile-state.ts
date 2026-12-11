import { meets } from "@/habits/habits"
import { formatClock } from "@/habits/habit-timer"
import type { Habit } from "@/core/types/database"

// Los tres estados vivos de un `time`. "Pausado" NO es un dato nuevo: pausar ya escribe los
// minutos en habit_log y borra el cronómetro (habit-timer.ts), así que sale de lo que ya hay —
// algo hecho, nada corriendo, y todavía falta. Sin campo nuevo y sin migración.
export type Run = { running: boolean; clock: string | null; paused: boolean }

// Estado visual del tile (spec "Hábito"). Una sola señal: verde = cumplido/vivo, rojo = te
// pasaste — solo en texto e ícono, nunca relleno (ADR 0023).
export type Tone = "over" | "done" | "clean" | "off" | "idle"

export const tileTone = (h: Habit, total: number, met: boolean): Tone => {
  if (h.kind === "bad") {
    if (!met) return "over"
    return total === 0 ? "clean" : "idle"
  }
  if (met) return "done"
  return total === 0 ? "off" : "idle"
}

// Shared presentation for the tile, list and their zoom view.
export function habitTileState(h: Habit, total: number, running: boolean, clock: string | null) {
  const met = meets(h.kind, total, h.target)
  const tone = tileTone(h, total, met)
  const pct = Math.min(100, (total / Math.max(h.target, 1)) * 100)
  const block = tone === "over" ? 0 : tone === "done" ? 100 : pct
  const paused = h.metric === "time" && !running && total > 0 && !met
  const run: Run = { running, clock: clock ?? (paused ? formatClock(total) : null), paused }
  return { tone, block, run }
}

// Tres gestos, tres verbos. "Cortar" mentía: el click sobre un cronómetro corriendo GUARDA los
// minutos y pausa, no descarta nada.
export const quickLabel = (h: Habit, r: Run) =>
  r.running
    ? `Pausar ${h.name}`
    : r.paused
      ? `Reanudar ${h.name}`
      : h.kind === "bad"
        ? `Registrar recaída de ${h.name}`
        : `Registrar ${h.name}`
