// Click en una zona vacía = foco al prompt, con el cursor al final (como el body del notebook).
// Los controles conservan su propio click.
export function focusPrompt(e: React.MouseEvent<HTMLElement>) {
  if ((e.target as HTMLElement).closest("input,button,[role=menuitem],.ProseMirror")) return
  const pm = e.currentTarget.querySelector<HTMLElement>(".ProseMirror")
  if (!pm) return
  pm.focus()
  const range = document.createRange()
  range.selectNodeContents(pm)
  range.collapse(false)
  const sel = window.getSelection()
  sel?.removeAllRanges()
  sel?.addRange(range)
}
