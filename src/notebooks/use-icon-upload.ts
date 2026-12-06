import { useState } from "react"
import { toast } from "sonner"
import { store } from "@/core/store"

export type UploadStatus = "idle" | "dragging" | "uploading"

// Reescala a máx 256px y re-encodea a webp (un ícono nunca necesita más). Si el canvas
// falla (gif animado, memoria) sube el original y listo.
async function optimize(f: File): Promise<File | Blob> {
  try {
    const bitmap = await createImageBitmap(f)
    const scale = Math.min(1, 256 / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement("canvas")
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/webp", 0.85))
    bitmap.close()
    return blob && blob.size < f.size ? blob : f
  } catch {
    return f
  }
}

// Un solo `status` para la subida y el drag: uploading gana sobre dragging (la zona está
// deshabilitada subiendo). Las tres entradas (picker, pegar, soltar) terminan en `upload`.
export function useIconUpload(onUploaded: (url: string) => void) {
  const [status, setStatus] = useState<UploadStatus>("idle")

  const setDragging = (on: boolean) =>
    setStatus((s) => (on && s === "idle" ? "dragging" : !on && s === "dragging" ? "idle" : s))

  async function upload(f: File | undefined) {
    if (!f) return
    // El bucket también valida el tipo, pero cortar acá da un error entendible en vez de un 400.
    if (!f.type.startsWith("image/")) return toast.error("Eso no es una imagen")
    setStatus("uploading")
    try {
      // ponytail: sube al elegir, así que cancelar el diálogo deja el archivo huérfano.
      // Limpiarlos en batch si algún día molesta.
      onUploaded(await store.uploadNotebookIcon(await optimize(f)))
    } catch {
      toast.error("No se pudo subir la imagen")
    } finally {
      setStatus("idle")
    }
  }

  return { status, setDragging, upload }
}
