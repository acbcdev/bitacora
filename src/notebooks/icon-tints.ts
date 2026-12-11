// Tintes preset para los íconos lucide (IconPicker): pocos, no custom — así la clase queda
// explícita en el código y Tailwind la genera siempre. El ícono lo guarda como
// 'lucide:<Nombre>|<clase>' (NotebookIcon la valida antes de aplicar).
export const ICON_TINTS = [
  "text-red-500",
  "text-orange-500",
  "text-amber-500",
  "text-green-500",
  "text-sky-500",
  "text-violet-500",
  "text-pink-500",
] as const

// Mismo orden que ICON_TINTS: bg-* para mostrar el color como dot en el picker.
export const TINT_DOTS = [
  "bg-red-500",
  "bg-orange-500",
  "bg-amber-500",
  "bg-green-500",
  "bg-sky-500",
  "bg-violet-500",
  "bg-pink-500",
] as const
