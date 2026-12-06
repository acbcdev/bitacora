import { useCallback } from "react"
import { flushSync } from "react-dom"
import { useLocalStorage, type Codec } from "@/core/lib/hooks/use-stored"

const KEY = "bita-theme"
// Mismo default que el script de index.html (antes del primer paint): oscuro salvo "light".
const codec: Codec<boolean> = {
  parse: (raw) => raw !== "light",
  serialize: (v) => (v ? "dark" : "light"),
}

// Clase `dark` + barra de estado del navegador (valores de --background en index.css).
function applyTheme(dark: boolean) {
  document.documentElement.classList.toggle("dark", dark)
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
  if (meta) meta.content = dark ? "#131315" : "#f3f3f0"
}

// `storage` sólo dispara en las OTRAS pestañas. useStored sincroniza el VALOR (re-render), pero
// la clase `dark` y el meta viven fuera de React: los aplica este listener, uno de módulo y no
// uno por consumidor. `key === null` = localStorage.clear() en otra pestaña: vuelve al default.
window.addEventListener("storage", (e) => {
  if (e.key === KEY || e.key === null) applyTheme(codec.parse(e.newValue))
})

// El efecto en el DOM vive en toggle, no en un effect: corre una vez por click, no por consumidor.
export function useTheme() {
  const [dark, setDark] = useLocalStorage(KEY, codec)
  const toggle = useCallback(() => {
    const flip = () => {
      setDark(!dark)
      applyTheme(!dark)
    }
    // View Transition nativa: cross-fade del root entre temas. Sin soporte o con reduced-motion, cambio seco.
    if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches)
      return flip()
    // Los tiles de hábitos tienen view-transition-name propio y se pintarían ENCIMA del dialog:
    // se anulan (index.css) mientras dura el cambio de tema.
    const root = document.documentElement
    root.classList.add("theme-switching")
    document
      .startViewTransition(() => flushSync(flip))
      .finished.finally(() => root.classList.remove("theme-switching"))
  }, [dark, setDark])
  return [dark, toggle] as const
}
