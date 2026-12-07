import { render } from "@testing-library/react"
import { Editor } from "@tiptap/react"
import StarterKit from "@tiptap/starter-kit"
import { expect, it } from "vitest"
import { BlockHoldDrag } from "@/core/components/block-touch"

// Suspense al re-revelarse reconecta este effect antes que el useEditor del padre, con el editor
// viejo ya destruido: leer view.dom tiraba "The editor view is not available".
it("montar con un editor destruido no revienta", () => {
  const editor = new Editor({ extensions: [StarterKit] })
  editor.destroy()
  expect(() => render(<BlockHoldDrag editor={editor} />)).not.toThrow()
})
