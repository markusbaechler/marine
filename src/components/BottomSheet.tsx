import { useEffect, type ReactNode } from 'react'
import { X } from 'lucide-react'

interface BottomSheetProps {
  open: boolean
  onClose: () => void
  title: string
  subtitle?: string
  headerAction?: ReactNode
  children: ReactNode
}

/** Natives Mobile Bottom-Sheet mit Drag-Handle, Backdrop-Dismiss und flüssiger Animation */
export function BottomSheet({
  open,
  onClose,
  title,
  subtitle,
  headerAction,
  children,
}: BottomSheetProps) {
  useEffect(() => {
    if (!open) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onKey)
    }
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 backdrop-blur-[2px] lg:items-center lg:p-6"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="sheet-enter flex max-h-[82dvh] w-full max-w-lg flex-col rounded-t-3xl border-t border-line bg-surface shadow-2xl lg:rounded-3xl lg:border"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drag handle */}
        <div className="flex shrink-0 justify-center pt-2.5 pb-1 lg:hidden">
          <span className="h-1.5 w-11 rounded-full bg-line" />
        </div>

        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line px-5 py-3">
          <div className="min-w-0">
            <h3 className="truncate font-display text-xl font-bold leading-tight text-ink">{title}</h3>
            {subtitle && <p className="truncate text-xs font-medium text-muted">{subtitle}</p>}
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {headerAction}
            <button
              type="button"
              onClick={onClose}
              aria-label="Schliessen"
              className="grid size-10 place-items-center rounded-full border border-line bg-surface-2 text-ink"
            >
              <X className="size-4" />
            </button>
          </div>
        </div>

        {/* Scrollable body */}
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-4 pb-[max(1.5rem,env(safe-area-inset-bottom,0px))]">
          {children}
        </div>
      </div>
    </div>
  )
}
