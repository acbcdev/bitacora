import { useEffect, useEffectEvent } from "react"

type Opts = { capture?: boolean; enabled?: boolean; target?: Window | Document }

// keydown en window (o `target`) mientras `enabled`. El handler filtra la tecla: varios sitios
// atienden más de una (dígitos, Esc/Enter). useEffectEvent: el handler siempre ve el render
// actual y la suscripción solo se rehace al cambiar capture/enabled/target.
// `capture` importa: Radix escucha Esc en capture sobre document; window+capture corre antes.
export function useKey(
  handler: (e: KeyboardEvent) => void,
  { capture = false, enabled = true, target }: Opts = {},
) {
  const onKey = useEffectEvent(handler)
  useEffect(() => {
    if (!enabled) return
    const t: EventTarget = target ?? window
    const listener = onKey as (e: Event) => void
    t.addEventListener("keydown", listener, { capture })
    return () => t.removeEventListener("keydown", listener, { capture })
  }, [enabled, capture, target])
}
