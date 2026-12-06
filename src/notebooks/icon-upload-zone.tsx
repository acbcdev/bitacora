import { Image as ImageIcon, Loader2 } from "lucide-react"
import { Button } from "@/core/ui/button"
import { cn } from "@/core/lib/utils"
import type { UploadStatus } from "@/notebooks/use-icon-upload"

// `preventDefault` en dragOver es lo único que hace la zona soltable: sin eso el browser abre la
// imagen en la pestaña. En mobile el botón crece para llenar el alto del drawer (max-md:flex-1).
export function IconUploadZone({
  status,
  onClick,
  onDragging,
  onFile,
}: {
  status: UploadStatus
  onClick: () => void
  onDragging: (on: boolean) => void
  onFile: (f: File | undefined) => void
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      disabled={status === "uploading"}
      className={cn(
        "w-full gap-2 rounded-xl border border-dashed text-base transition-colors md:h-32 max-md:flex-1",
        status === "dragging"
          ? "border-ring bg-muted text-foreground"
          : "border-border bg-muted/40 text-muted-foreground",
      )}
      onClick={onClick}
      onDragOver={(e) => {
        e.preventDefault()
        onDragging(true)
      }}
      onDragLeave={() => onDragging(false)}
      onDrop={(e) => {
        e.preventDefault()
        onDragging(false)
        onFile(e.dataTransfer.files[0])
      }}
    >
      {status === "uploading" ? <Loader2 className="animate-spin" /> : <ImageIcon />}
      {status === "uploading"
        ? "Subiendo…"
        : status === "dragging"
          ? "Soltá acá"
          : "Subir una imagen"}
    </Button>
  )
}
