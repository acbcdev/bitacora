import { useMemo } from "react"
import { EMOJI_GROUPS, EMOJI_KEYWORDS } from "@/notebooks/emojis"
import { PRESET_GROUPS } from "@/notebooks/preset-icons"
import { PRESET_KEYWORDS } from "@/notebooks/preset-keywords"

// Sin tildes ni mayúsculas: "termometro" encuentra "termómetro".
const norm = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()

// Índice armado una vez al cargar el módulo, no por tecla. Preset = nombre lucide partido
// ("TrendingUp" → "trending up") + keywords en español; emoji = el glifo + sus keywords. A
// todos se les suma el título de su grupo: "animal" o "comida" traen la categoría entera.
const INDEX = new Map<string, string>([
  ...PRESET_GROUPS.flatMap((g) =>
    g.icons.map(
      (n) =>
        [
          n,
          norm(`${n.replace(/(?<=[a-z0-9])(?=[A-Z])/g, " ")} ${PRESET_KEYWORDS[n]} ${g.label}`),
        ] as const,
    ),
  ),
  ...EMOJI_GROUPS.flatMap((g) =>
    g.emojis.map((e) => [e, `${e} ${norm(`${EMOJI_KEYWORDS[e]} ${g.label}`)}`] as const),
  ),
])

// Cada término del query tiene que aparecer (AND): "cafe taza" acota, no amplía.
const matches = (item: string, terms: string[]) => {
  const hay = INDEX.get(item) ?? ""
  return terms.every((t) => hay.includes(t))
}

// `q` normalizado ("" = sin búsqueda) lo usa el picker para ocultar el nav de categorías.
export function useIconSearch(query: string) {
  const q = norm(query.trim())
  const presetGroups = useMemo(() => {
    const terms = q.split(/\s+/)
    return PRESET_GROUPS.map((g) => ({
      label: g.label,
      icon: g.icon,
      items: g.icons.filter((i) => matches(i, terms)),
    })).filter((g) => g.items.length > 0)
  }, [q])
  const emojiGroups = useMemo(() => {
    const terms = q.split(/\s+/)
    return EMOJI_GROUPS.map((g) => ({
      label: g.label,
      icon: g.icon,
      items: g.emojis.filter((e) => matches(e, terms)),
    })).filter((g) => g.items.length > 0)
  }, [q])
  return { q, presetGroups, emojiGroups }
}

// Texto del tooltip de cada celda.
export const keywordsOf = (item: string) =>
  PRESET_KEYWORDS[item as keyof typeof PRESET_KEYWORDS] ?? EMOJI_KEYWORDS[item]
