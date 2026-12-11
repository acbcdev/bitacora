import type { useSlash } from "@/agent/use-slash"

export function SlashMenu({ slash }: { slash: ReturnType<typeof useSlash> }) {
  const { options, active, setActive, choose } = slash
  return (
    <div
      role="listbox"
      aria-label="Comandos y skills"
      className="absolute right-3 bottom-full left-3 z-10 mb-1 flex h-64 flex-col overflow-hidden rounded-menu border bg-popover shadow-lg"
    >
      <p className="shrink-0 px-3 pt-2 pb-1 text-xs text-muted-foreground">Comandos y skills</p>
      <div className="min-h-0 flex-1 overflow-y-auto p-1">
        {options.length === 0 && (
          <p className="px-3 py-2 text-sm text-muted-foreground">Nada coincide</p>
        )}
        {options.map((s, i) => (
          <div
            key={s.name}
            role="option"
            tabIndex={-1}
            aria-selected={i === active}
            ref={(el) => {
              if (el && i === active) el.scrollIntoView({ block: "nearest" })
            }}
            onMouseEnter={() => setActive(i)}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => choose(s)}
            className="flex cursor-pointer items-baseline gap-3 rounded-menu-item px-3 py-1.5 aria-selected:bg-muted"
          >
            <span className="font-mono text-sm">/{s.name}</span>
            <span className="truncate text-xs text-muted-foreground">{s.description}</span>
          </div>
        ))}
      </div>
      <p className="shrink-0 border-t px-3 py-1.5 text-xs text-muted-foreground max-md:hidden">
        ↑ ↓ elegir · ⏎ usar · esc cerrar
      </p>
    </div>
  )
}
