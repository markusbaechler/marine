// v58 · Strömungsbänder auf der grossen Tauchkarte.
// Gleiche Darstellung wie in der Detailansicht: wenige lange Bänder entlang der Stromfunktion,
// die um Land und Riffe herumlaufen und sich davor teilen. Keine kurzen Windstriche.
import { useEffect, useRef } from 'react'
import type maplibregl from 'maplibre-gl'
import { pointAlong, type ReefFlowField, type Streamline } from '../../lib/mv/reefFlow'

interface Props {
  map: maplibregl.Map | null
  field: ReefFlowField | null
  lines: Streamline[]
  active: boolean
  originLat: number
  originLon: number
}

const RIBBON_MIN_PX = 36
const RIBBON_MAX_PX = 84

export function MvChartFlowOverlay({ map, field, lines, active, originLat, originLon }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const stateRef = useRef({ field, lines, active, originLat, originLon })
  stateRef.current = { field, lines, active, originLat, originLon }

  useEffect(() => {
    const canvas = canvasRef.current
    if (!map || !canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    let raf = 0
    let disposed = false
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
      const ox = s.field?.originX ?? 0
      const oy = s.field?.originY ?? 0
      return [
        s.originLon + (x + ox) / (111320 * Math.cos((s.originLat * Math.PI) / 180)),
        s.originLat + (y + oy) / 110540,
      ]
    }
    const proj = (x: number, y: number) => map.project(toLL(x, y))

    const speedColour = (rel: number, alpha: number) => {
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
      const p0 = proj(0, 0)
      const p1 = proj(100, 0)
      const pxPerM = Math.max(0.01, Math.hypot(p1.x - p0.x, p1.y - p0.y) / 100)
      let smax = 0.4
      for (const line of st.lines) smax = Math.max(smax, line.meanSpeed)
      const tempo = 1

      // Sichtbare Stromlinien: sie zeigen, wie die Stroemung um Riffe laeuft und sich teilt.
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      for (const line of st.lines) {
        if (line.pts.length < 2) continue
        ctx.strokeStyle = line.meanSpeed < 0.55 ? 'rgba(150, 220, 232, 0.28)' : 'rgba(190, 240, 248, 0.48)'
        ctx.lineWidth = 1.6
        ctx.beginPath()
        line.pts.forEach((pt, i) => {
          const q = proj(pt.x, pt.y)
          if (i === 0) ctx.moveTo(q.x, q.y)
          else ctx.lineTo(q.x, q.y)
        })
        ctx.stroke()
      }
      st.lines.forEach((line, idx) => {
        const lee = line.meanSpeed < 0.55
        const ribbonM = (RIBBON_MIN_PX + (RIBBON_MAX_PX - RIBBON_MIN_PX) * Math.min(1, line.meanSpeed / 1.2)) / pxPerM
        const gap = line.length + ribbonM
        const offset = ((idx * 0.37) % 1) * gap
        const head = (time * tempo * 0.045 + offset) % gap
        const tail = head - ribbonM
        if (head <= 0 || tail >= line.length) return
        const s0 = Math.max(0, tail)
        const s1 = Math.min(line.length, head)
        const steps = Math.max(4, Math.ceil((s1 - s0) / (6 / pxPerM)))
        for (let q = 0; q < steps; q++) {
          const sa = s0 + ((s1 - s0) * q) / steps
          const sb = s0 + ((s1 - s0) * (q + 1)) / steps
          const a = pointAlong(line, sa)
          const b = pointAlong(line, sb)
          const pa = proj(a.x, a.y)
          const pb = proj(b.x, b.y)
          const along = (q + 1) / steps
          const rel = b.speed / smax
          const fade = Math.pow(along, 1.4)
          const base = lee ? 0.45 : 0.9
          const width = (lee ? 2.4 : 3.4) + rel * 2.4 * fade
          ctx.strokeStyle = 'rgba(0, 25, 40,' + (0.35 * fade * base).toFixed(3) + ')'
          ctx.lineWidth = width + 1.2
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
        if (head <= line.length) {
          const hp = pointAlong(line, s1)
          const pp = proj(hp.x, hp.y)
          const rel = hp.speed / smax
          ctx.fillStyle = speedColour(Math.max(rel, 0.6), lee ? 0.5 : 0.95)
          ctx.beginPath()
          ctx.arc(pp.x, pp.y, (lee ? 1.8 : 2.3) + rel * 1.2, 0, Math.PI * 2)
          ctx.fill()
        }
      })
    }

    const frame = (t: number) => {
      raf = 0
      if (disposed) return
      const dt = last ? Math.min(0.1, (t - last) / 1000) : 1 / 60
      last = t
      phase += dt * 1000 * 8
      draw(phase)
      raf = requestAnimationFrame(frame)
    }
    const kick = () => {
      if (disposed) return
      if (raf) cancelAnimationFrame(raf)
      raf = 0
      last = 0
      if (stateRef.current.active) raf = requestAnimationFrame(frame)
      else draw(phase)
    }
    const onMove = () => draw(phase)
    const onResize = () => {
      resize()
      kick()
    }
    resize()
    map.on('move', onMove)
    map.on('resize', onResize)
    kick()
    return () => {
      disposed = true
      if (raf) cancelAnimationFrame(raf)
      map.off('move', onMove)
      map.off('resize', onResize)
    }
  }, [map, field, lines, active])

  return <canvas ref={canvasRef} data-testid="mv-chart-flow" className="pointer-events-none absolute inset-0 z-[3] h-full w-full" />
}
