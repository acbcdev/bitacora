import { useEffect, useRef, useState } from "react"
import { flushSync } from "react-dom"
import type { Habit } from "@/core/types/database"

// Cumplir un hábito lo mandaba al fondo de la tira en el mismo frame — y con >6, adentro del
// plegado: desaparecía sin decir a dónde. Ahora se QUEDA en su lugar LINGER ms (barrido verde +
// barra que se vacía), sale con fade y recién ahí se reordena; el fold avisa "✓ X cumplido".
// La ventana es también un deshacer gratis: ↺ antes de que termine y el tile nunca se movió.
//
// Se detecta la transición pendiente→cumplido en el dato, no en el click: así cubre igual el
// tap, el chord h>N, la pausa de un `time` que llega a la meta y la corrección del panel.
export const LINGER = 1800
const LEAVE = 200
const ARRIVED = 2600

// FLIP a mano (WAAPI): cada tile se desliza de su rect viejo al nuevo. NO View Transitions: sus
// snapshots se pintan en una capa por encima de TODO — tapaban dialogs abiertos y escapaban el
// overflow del plegado. El transform vive en el árbol normal: respeta z-index y clipping.
// El que sale ya hizo su fade: aparece seco en su lugar nuevo.
function transition(leaving: string, fn: () => void) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return fn()
  const tiles = () => document.querySelectorAll<HTMLElement>("[data-habit]")
  const before = new Map([...tiles()].map((el) => [el.dataset.habit, el.getBoundingClientRect()]))
  flushSync(fn)
  for (const el of tiles()) {
    const a = before.get(el.dataset.habit)
    if (!a || el.dataset.habit === leaving) continue
    const b = el.getBoundingClientRect()
    const [dx, dy] = [a.left - b.left, a.top - b.top]
    if (!dx && !dy) continue
    el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], {
      duration: 340,
      easing: "cubic-bezier(0.23, 1, 0.32, 1)",
    })
  }
}

// Cada hábito tiene a lo sumo un temporizador: espera, salida y aviso se reemplazan entre sí.
function runAfter(timers: Map<string, number>, id: string, delay: number, run: () => void) {
  timers.set(
    id,
    window.setTimeout(() => {
      timers.delete(id)
      run()
    }, delay),
  )
}

const drop = (id: string) => (s: ReadonlySet<string>) => {
  const n = new Set(s)
  n.delete(id)
  return n
}
const clearIf = (id: string) => (current: string | null) => (current === id ? null : current)

export function useHabitLinger(entries: { h: Habit; state: { met: boolean } }[]) {
  const [lingering, setLingering] = useState<ReadonlySet<string>>(new Set())
  const [leaving, setLeaving] = useState<string | null>(null)
  const [arrived, setArrived] = useState<string | null>(null)
  const prev = useRef(new Map<string, boolean>())
  const timers = useRef(new Map<string, number>())

  // Los datos pueden refrescarse durante la animación. Solo desmontar cancela todo.
  useEffect(() => {
    const pending = timers.current
    return () => {
      for (const timer of pending.values()) window.clearTimeout(timer)
      pending.clear()
    }
  }, [])

  useEffect(() => {
    const pending = timers.current
    const cancel = (id: string) => {
      window.clearTimeout(pending.get(id))
      pending.delete(id)
      setLingering(drop(id))
      setLeaving(clearIf(id))
      setArrived(clearIf(id))
    }
    const previous = prev.current
    const current = new Map(entries.map(({ h, state }) => [h.id, state.met]))
    prev.current = current
    for (const id of previous.keys()) {
      if (!current.has(id)) cancel(id)
    }
    for (const {
      h: { id, kind },
      state: { met },
    } of entries) {
      const was = previous.get(id)
      // Solo los buenos celebran: un `bad` "cumplido" es no haber recaído, no un logro del momento.
      if (was === undefined || was === met || kind === "bad") continue
      if (!met) {
        cancel(id)
        continue
      }
      setLingering((s) => new Set(s).add(id))
      runAfter(pending, id, LINGER, () => {
        setLeaving(id)
        runAfter(pending, id, LEAVE, () => {
          transition(id, () => {
            setLeaving(clearIf(id))
            setLingering(drop(id))
          })
          setArrived(id)
          runAfter(pending, id, ARRIVED, () => setArrived(clearIf(id)))
        })
      })
    }
  }, [entries])

  return { lingering, leaving, arrived }
}
