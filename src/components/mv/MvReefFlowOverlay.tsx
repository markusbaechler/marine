// v53 · Animierte Strömungsbänder (Stromlinien) über der Satelliten-Nahaufnahme.
// Wenige, lange, weiche Bänder statt kurzer Striche. Jedes Band läuft entlang einer vorberechneten
// Stromlinie; der Kopf ist hell, das Ende läuft aus. Farbe von Türkis nach Weiss mit der Geschwindigkeit.
// Ein Canvas, Pause wenn verdeckt, reduzierte Bewegung zeigt stehende Bänder.
import { useEffect, useRef } from 'react'
import type maplibregl from 'maplibre-gl'
import { pointAlong, type ReefFlowField, type Streamline } from '../../lib/mv/reefFlow'

interface Props {
  map: maplibregl.Map | null
  field: ReefFlowField | null
  lines: Streamline[]
  /** Modellgeschwindigkeit am Platz in kn, skaliert das Tempo der Bänder */
  siteKn: number | null
  active: boolean
  reducedMotion: boolean
  siteLat: number
  siteLon: number
  lang: 'de' | 'en'
}

const RIBBON_MIN_PX = 42
const RIBBON_MAX_PX = 96

export function MvReefFlowOverlay({ map, field, lines, siteKn, active, reducedMotion, siteLat, siteLon, lang }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const stateRef = useRef({ field, lines, siteKn, active, reducedMotion, siteLat, siteLon, lang })
  stateRef.current = { field, lines, siteKn, active, reducedMotion, siteLat, siteLon, lang }
  const kickRef = useRef<() => void>(() => {})

  useEffect(() => {
    const canvas = canvasRef.current
    if (!map || !canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    let raf = 0
    let disposed = false
    let inView = true
    let cssW = 0
    let cssH = 0
    let phase = 0
    let last = 0

    const resize = () => {
      const w = map.getContainer().clientWidth
      const h = map.getContainer().clientHeight
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      cssW = w
      cssH = h
      canvas.width = Math.max(1, Math.round(w * dpr))
      canvas.height = Math.max(1, Math.round(h * dpr))
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }

    const toLL = (x: number, y: number): [number, number] => {
      const s = stateRef.current
      return [s.siteLon + x / (111320 * Math.cos((s.siteLat * Math.PI) / 180)), s.siteLat + y / 110540]
    }
    const proj = (x: number, y: number) => map.project(toLL(x, y))

    const speedColour = (rel: number, alpha: number) => {
      // rel 0..1: tiefes Türkis -> helles Cyan -> Weiss
      const t = Math.max(0, Math.min(1, rel))
      const r = Math.round(20 + 235 * Math.pow(t, 1.3))
      const g = Math.round(170 + 85 * t)
      const b = Math.round(190 + 65 * t)
      return 'rgba(' + r + ',' + g + ',' + b + ',' + alpha.toFixed(3) + ')'
    }

    const draw = (time: number) => {
      const st = stateRef.current
      ctx.clearRect(0, 0, cssW, cssH)
      const f = st.field
      if (!f || !st.active || st.lines.length === 0) return
      // Meter pro Pixel
      const p0 = proj(0, 0)
      const p1 = proj(100, 0)
      const pxPerM = Math.max(0.01, Math.hypot(p1.x - p0.x, p1.y - p0.y) / 100)
      let smax = 0.6
      for (const l of st.lines) for (const p of l.pts) if (p.speed > smax) smax = p.speed
      smax = Math.min(smax, 2.2)
      const kn = st.siteKn ?? 0.5
      const tempo = 0.55 + Math.min(1.6, kn) * 0.55 // langsam, ruhig

      ctx.lineCap = 'butt'
      ctx.lineJoin = 'round'
      ctx.lineWidth = 1.4
      for (const line of st.lines) {
        ctx.strokeStyle = line.meanSpeed < 0.55 ? 'rgba(150, 230, 240, 0.16)' : 'rgba(170, 240, 250, 0.30)'
        ctx.beginPath()
        line.pts.forEach((p, k) => {
          const q = proj(p.x, p.y)
          if (k === 0) ctx.moveTo(q.x, q.y)
          else ctx.lineTo(q.x, q.y)
        })
        ctx.stroke()
      }
      st.lines.forEach((line, idx) => {
        const lee = line.meanSpeed < 0.55
        const ribbonM = (RIBBON_MIN_PX + (RIBBON_MAX_PX - RIBBON_MIN_PX) * Math.min(1, line.meanSpeed / 1.2)) / pxPerM
        const gap = line.length + ribbonM
        const offset = ((idx * 0.37) % 1) * gap
        const heads = st.reducedMotion ? [0.35, 0.8] : [0]
        for (const hfrac of heads) {
          const head = st.reducedMotion ? hfrac * line.length : ((time * tempo * 0.045 + offset) % gap)
          const tail = head - ribbonM
          if (head <= 0 || tail >= line.length) continue
          const s0 = Math.max(0, tail)
          const s1 = Math.min(line.length, head)
          const steps = Math.max(4, Math.ceil((s1 - s0) / (6 / pxPerM)))
          // Band in Abschnitten zeichnen, damit Farbe und Breite entlang des Bandes wechseln.
          for (let q = 0; q < steps; q++) {
            const sa = s0 + ((s1 - s0) * q) / steps
            const sb = s0 + ((s1 - s0) * (q + 1)) / steps
            const a = pointAlong(line, sa)
            const b = pointAlong(line, sb)
            const pa = proj(a.x, a.y)
            const pb = proj(b.x, b.y)
            const along = (q + 1) / steps // 0 hinten, 1 Kopf
            const rel = b.speed / smax
            const fade = Math.pow(along, 1.4)
            const base = lee ? 0.45 : 0.9
            const width = (lee ? 3.0 : 4.2) + rel * 3.2 * fade
            // dunkler Saum für Lesbarkeit auf hellem Riff
            ctx.strokeStyle = 'rgba(0, 25, 40,' + (0.35 * fade * base).toFixed(3) + ')'
            ctx.lineWidth = width + 2.4
            ctx.beginPath()
            ctx.moveTo(pa.x, pa.y)
            ctx.lineTo(pb.x, pb.y)
            ctx.stroke()
            ctx.strokeStyle = speedColour(rel, fade * base)
            ctx.lineWidth = width
            ctx.beginPath()
            ctx.moveTo(pa.x, pa.y)
            ctx.lineTo(pb.x, pb.y)
            ctx.stroke()
          }
          if (!st.reducedMotion && head <= line.length) {
            const hp = pointAlong(line, s1)
            const pp = proj(hp.x, hp.y)
            const rel = hp.speed / smax
            ctx.fillStyle = speedColour(Math.max(rel, 0.6), lee ? 0.5 : 0.95)
            ctx.beginPath()
            ctx.arc(pp.x, pp.y, (lee ? 2 : 2.6) + rel * 1.4, 0, Math.PI * 2)
            ctx.fill()
          }
        }
      })

      // Aufteilungspunkt: kleiner pulsierender Ring am Staupunkt
      for (const sp of f.splits) {
        const p = proj(sp.x, sp.y)
        if (p.x < -20 || p.y < -20 || p.x > cssW + 20 || p.y > cssH + 20) continue
        const pulse = st.reducedMotion ? 0.5 : (Math.sin(time / 420) + 1) / 2
        ctx.strokeStyle = 'rgba(255,255,255,0.95)'
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.arc(p.x, p.y, 5, 0, Math.PI * 2)
        ctx.stroke()
        ctx.strokeStyle = 'rgba(255, 214, 102,' + (0.85 - 0.5 * pulse).toFixed(3) + ')'
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.arc(p.x, p.y, 8 + pulse * 7, 0, Math.PI * 2)
        ctx.stroke()
        ctx.fillStyle = 'rgba(255, 214, 102, 0.95)'
        ctx.beginPath()
        ctx.arc(p.x, p.y, 2.2, 0, Math.PI * 2)
        ctx.fill()
      }

      // Kurze Seitenbeschriftung
      const label = (pt: { x: number; y: number } | null, text: string) => {
        if (!pt) return
        const p = proj(pt.x, pt.y)
        if (p.x < 8 || p.y < 30 || p.x > cssW - 8 || p.y > cssH - 24) return
        ctx.font = '700 11px system-ui, sans-serif'
        const w = ctx.measureText(text).width
        ctx.fillStyle = 'rgba(0, 20, 32, 0.55)'
        ctx.beginPath()
        ctx.roundRect(p.x - w / 2 - 5, p.y - 9, w + 10, 18, 6)
        ctx.fill()
        ctx.fillStyle = 'rgba(255,255,255,0.95)'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(text, p.x, p.y)
      }
      if (f.reefNearSite && f.splits.length) {
        const de = st.lang === 'de'
        label(f.lees[0] ?? null, 'Lee')
        label(f.exposed, de ? 'Strömungsseite' : 'Current side')
      }
    }

    const shouldRun = () => inView && document.visibilityState !== 'hidden' && !stateRef.current.reducedMotion && stateRef.current.active

    const frame = (t: number) => {
      raf = 0
      if (disposed) return
      if (!shouldRun()) {
        canvas.dataset.animState = stateRef.current.reducedMotion ? 'static' : 'paused'
        draw(phase)
        return
      }
      const dt = last ? Math.min(0.1, (t - last) / 1000) : 1 / 60
      last = t
      phase += dt * 1000
      draw(phase)
      canvas.dataset.frames = String((Number(canvas.dataset.frames) || 0) + 1)
      canvas.dataset.animState = 'running'
      raf = requestAnimationFrame(frame)
    }

    const kick = () => {
      if (disposed) return
      if (raf) cancelAnimationFrame(raf)
      raf = 0
      if (shouldRun()) {
        last = 0
        raf = requestAnimationFrame(frame)
      } else {
        draw(phase)
        canvas.dataset.animState = !stateRef.current.active ? 'none' : stateRef.current.reducedMotion ? 'static' : 'paused'
      }
    }
    kickRef.current = kick

    const onMove = () => {
      if (!raf) draw(phase)
    }
    const onResize = () => {
      resize()
      kick()
    }
    resize()
    map.on('move', onMove)
    map.on('resize', onResize)
    document.addEventListener('visibilitychange', kick)
    const io = new IntersectionObserver(
      (entries) => {
        inView = entries.some((e) => e.isIntersecting)
        kick()
      },
      { threshold: 0.05 }
    )
    io.observe(canvas)
    kick()
    return () => {
      disposed = true
      if (raf) cancelAnimationFrame(raf)
      map.off('move', onMove)
      map.off('resize', onResize)
      document.removeEventListener('visibilitychange', kick)
      io.disconnect()
      kickRef.current = () => {}
    }
  }, [map])

  useEffect(() => {
    kickRef.current()
  }, [field, lines, siteKn, active, reducedMotion, siteLat, siteLon, lang])

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none absolute inset-0 z-[1] h-full w-full"
      data-testid="mv-flow-canvas"
      data-anim-state="init"
      data-frames="0"
      aria-hidden="true"
    />
  )
}
