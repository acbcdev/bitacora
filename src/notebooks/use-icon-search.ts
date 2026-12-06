import { useMemo } from "react"
import { EMOJI_GROUPS, EMOJI_KEYWORDS } from "@/notebooks/emojis"
import { PRESET_GROUPS } from "@/notebooks/preset-icons"

// Filtrado del buscador: presets por nombre, emojis por su keyword en español (emojis.ts).
// `q` normalizado ("" = sin búsqueda) lo usa el picker para ocultar el nav de categorías.
export function useIconSearch(query: string) {
  const q = query.trim().toLowerCase()
  const presetGroups = useMemo(
    () =>
      PRESET_GROUPS.map((g) => ({
        label: g.label,
        icon: g.icon,
        items: g.icons.filter((i) => i.toLowerCase().includes(q)),
      })).filter((g) => g.items.length > 0),
    [q],
  )
  const emojiGroups = useMemo(
    () =>
      EMOJI_GROUPS.map((g) => ({
        label: g.label,
        icon: g.icon,
        items: g.emojis.filter((e) => e.includes(q) || EMOJI_KEYWORDS[e].includes(q)),
      })).filter((g) => g.items.length > 0),
    [q],
  )
  return { q, presetGroups, emojiGroups }
}
