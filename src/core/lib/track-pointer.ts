// Ciclo pointermove/up/cancel de un gesto que arranca en pointerdown. Función y no hook: los sitios
// son handlers de eventos, no efectos. Devuelve `stop` (idempotente, también lo llama el caller
// cuando el gesto termina por otra vía, ej. pasó el umbral de movimiento).
// `cancel` es opt-in: table-controls nunca escuchó pointercancel y agregarlo cambia comportamiento.
export function trackPointer(
  target: Document | Window,
  h: { move: (e: PointerEvent) => void; up: () => void; cancel?: () => void },
): () => void {
  const ac = new AbortController()
  const opts = { signal: ac.signal }
  const t = target as EventTarget
  t.addEventListener("pointermove", h.move as EventListener, opts)
  t.addEventListener("pointerup", h.up, opts)
  if (h.cancel) t.addEventListener("pointercancel", h.cancel, opts)
  return () => ac.abort()
}
