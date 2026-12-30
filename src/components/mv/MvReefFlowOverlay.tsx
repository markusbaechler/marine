// v60 · Animierte Potentialströmung über dem gerenderten Satellitenbild.
// Hindernismaske = Vereinigung aus kartierten Riff-/Landpolygonen (Allen Coral Atlas + OSM)
// und den im sichtbaren Satellitenbild erkannten flachen Riffen.
// Partikel starten gleichmässig über die gesamte Wasserfläche, betreten nie die Maske
// und zeigen mit hellem Kopf und auslaufendem Schweif eindeutig in Strömungsrichtung.
import { useEffect, useRef } from 'react'
import type maplibregl from 'maplibre-gl'
import type { ObstacleSet } from '../../lib/mv/flowObstacles'
import {
  combineAndDilateMask,
  createParticles,
  detectVisualReefMask,
  evaluateFlowMetrics,
  rasterizeScreenPolygons,
  solveScreenPotentialFlow,
  stepParticles,
  traceScreenStreamlines,
  type FlowParticle,
  type ScreenFlowField,
  type ScreenStreamline,
} from '../../lib/mv/screenFlow'

interface Props {
  map: maplibregl.Map | null
  obstacles: ObstacleSet | null
  /** Richtung, IN DIE die Strömung setzt (0° N, 90° O, 225° SW) */
  dirToDeg: number | null
  /** Modellgeschwindigkeit am Platz in kn */
  siteKn: number | null
  active: boolean
  reducedMotion: boolean
  siteLat: number
  siteLon: number
  lang: 'de' | 'en'
}

export function MvReefFlowOverlay({
  map,
  obstacles,
  dirToDeg,
  siteKn,
  active,
  reducedMotion,
  siteLat,
  siteLon,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const stateRef = useRef({ obstacles, dirToDeg, siteKn, active, reducedMotion, siteLat, siteLon })
  stateRef.current = { obstacles, dirToDeg, siteKn, active, reducedMotion, siteLat, siteLon }
  const rebuildRef = useRef<() => void>(() => {})

  useEffect(() => {
    const canvas = canvasRef.current
    if (!map || !canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let raf = 0
    let disposed = false
    let inView = true
    let moving = false
    let cssW = 0
    let cssH = 0
    let lastTs = 0
    let rebuildTimer = 0
    let field: ScreenFlowField | null = null
    let lines: ScreenStreamline[] = []
    let particles: FlowParticle[] = []
    let debugCanvas: HTMLCanvasElement | null = null

    const showDebugMask =
      typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('debugMask') === '1'

    const sampleCanvas = document.createElement('canvas')
    const sampleCtx = sampleCanvas.getContext('2d', { willReadFrequently: true })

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

    const buildDebugLayer = (f: ScreenFlowField) => {
      if (!showDebugMask) {
        debugCanvas = null
        return
      }
      const dc = document.createElement('canvas')
      dc.width = f.width
      dc.height = f.height
      const dctx = dc.getContext('2d')
      if (!dctx) return
      const img = dctx.createImageData(f.width, f.height)
      const d = img.data
      for (let i = 0; i < f.debugMask.length; i++) {
        const v = f.debugMask[i]
        if (!v) continue
        const p = i * 4
        if (v === 1) {
          // Nur Polygon: Grün
          d[p] = 34; d[p + 1] = 211; d[p + 2] = 94; d[p + 3] = 125
        } else if (v === 2) {
          // Nur Satellitenbild: Magenta/Rot
          d[p] = 244; d[p + 1] = 63; d[p + 2] = 94; d[p + 3] = 135
        } else if (v === 3) {
          // Beide: Gelb
          d[p] = 250; d[p + 1] = 204; d[p + 2] = 21; d[p + 3] = 135
        } else {
          // Dilatations-Puffer: Cyan
          d[p] = 56; d[p + 1] = 189; d[p + 2] = 248; d[p + 3] = 85
        }
      }
      dctx.putImageData(img, 0, 0)
      debugCanvas = dc
    }

    const rebuildField = () => {
      if (disposed || cssW < 20 || cssH < 20) return
      const st = stateRef.current
      if (!st.active || st.dirToDeg === null || !Number.isFinite(st.dirToDeg)) {
        field = null
        lines = []
        particles = []
        debugCanvas = null
        ctx.clearRect(0, 0, cssW, cssH)
        return
      }

      // Feines Raster: 2–3 CSS-px pro Zelle, mindestens 120 x 200 Zellen.
      const gridW = Math.max(120, Math.min(180, Math.round(cssW / 2.6)))
      const gridH = Math.max(200, Math.min(260, Math.round(cssH / 2.6)))

      // 1) Sichtbare Riffe direkt aus dem gerenderten Satellitenbild lesen.
      let visualMask: Uint8Array | null = null
      if (sampleCtx) {
        try {
          const mapCanvas = map.getCanvas()
          if (mapCanvas.width > 0 && mapCanvas.height > 0) {
            sampleCanvas.width = gridW
            sampleCanvas.height = gridH
            sampleCtx.clearRect(0, 0, gridW, gridH)
            sampleCtx.drawImage(mapCanvas, 0, 0, gridW, gridH)
            const imgData = sampleCtx.getImageData(0, 0, gridW, gridH)
            visualMask = detectVisualReefMask(imgData.data, gridW, gridH)
          }
        } catch {
          visualMask = null
        }
      }

      // 2) Kartierte Riff- und Landpolygone auf das gleiche Bildschirmraster projizieren.
      const cosLat = Math.cos((st.siteLat * Math.PI) / 180)
      const kx = 111320 * cosLat
      const sx = gridW / cssW
      const sy = gridH / cssH
      const polyMask = rasterizeScreenPolygons(st.obstacles?.polys, gridW, gridH, (xm, ym) => {
        const pt = map.project([st.siteLon + xm / kx, st.siteLat + ym / 110540])
        return { x: pt.x * sx, y: pt.y * sy }
      })

      // 3) Vereinigen, leicht erweitern (Puffer) und Potentialströmung lösen.
      const { mask, debugMask } = combineAndDilateMask(polyMask, visualMask, gridW, gridH, 1)
      const solved = solveScreenPotentialFlow(mask, gridW, gridH, st.dirToDeg, {
        cssWidth: cssW,
        cssHeight: cssH,
        debugMask,
      })

      field = solved
      lines = traceScreenStreamlines(solved, 24)
      particles = createParticles(solved, 88, 42)
      // Kurzer Vorlauf, damit beim ersten Frame sofort saubere Schweife sichtbar sind.
      for (let k = 0; k < 32; k++) stepParticles(solved, particles, 1 / 60, 34, 42)
      buildDebugLayer(solved)

      canvas.dataset.grid = gridW + 'x' + gridH
      canvas.dataset.solveMs = solved.solveMs.toFixed(1)
      canvas.dataset.obstacles = String(solved.obstacleCount)
      ;(window as unknown as Record<string, unknown>).__mvFlowDebug = {
        field: solved,
        linesCount: lines.length,
        particlesCount: particles.length,
        evaluate: (steps = 2000) => evaluateFlowMetrics(solved, steps, 88),
      }
      kick()
    }
    rebuildRef.current = rebuildField

    const scheduleRebuild = (delayMs = 140) => {
      window.clearTimeout(rebuildTimer)
      rebuildTimer = window.setTimeout(rebuildField, delayMs)
    }

    const draw = () => {
      const st = stateRef.current
      ctx.clearRect(0, 0, cssW, cssH)
      if (!st.active || !field || moving) return

      if (debugCanvas) {
        ctx.save()
        ctx.imageSmoothingEnabled = false
        ctx.drawImage(debugCanvas, 0, 0, cssW, cssH)
        ctx.restore()
      }

      // 1) Ruhige, feine Führungslinien (respektieren die Maske strikt, beidseitig gleichmässig).
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.lineWidth = 1.0
      ctx.strokeStyle = 'rgba(165, 234, 245, 0.16)'
      for (let i = 0; i < lines.length; i++) {
        const pts = lines[i].pts
        if (pts.length < 2) continue
        ctx.beginPath()
        ctx.moveTo(pts[0].x, pts[0].y)
        for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k].x, pts[k].y)
        ctx.stroke()
      }

      // 2) Bewegte Partikel: Schweif läuft hinten aus, heller Kopf zeigt in Strömungsrichtung.
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i]
        const tr = p.trail
        const len = tr.length
        if (len < 2) continue

        const fadeIn = Math.min(1, p.age / 0.45)
        const fadeOut = Math.min(1, (p.maxAge - p.age) / 0.55)
        const life = Math.max(0, Math.min(fadeIn, fadeOut))
        if (life < 0.02) continue

        // Schweif in Abschnitten zeichnen (von alt/hinten = 0 nach neu/Kopf = 1).
        for (let q = 0; q < len - 1; q++) {
          const a = tr[q]
          const b = tr[q + 1]
          const t = (q + 1) / (len - 1)
          const alpha = life * Math.pow(t, 1.7) * 0.85
          if (alpha < 0.02) continue
          const speedBoost = Math.min(1, b.speed / 1.5)
          const width = 0.8 + (1.7 + speedBoost * 0.7) * t
          const r = Math.round(60 + 175 * Math.pow(t, 1.4))
          const g = Math.round(205 + 48 * t)
          const bl = Math.round(225 + 30 * t)

          ctx.strokeStyle = 'rgba(2, 22, 34,' + (alpha * 0.32).toFixed(3) + ')'
          ctx.lineWidth = width + 1.2
          ctx.beginPath()
          ctx.moveTo(a.x, a.y)
          ctx.lineTo(b.x, b.y)
          ctx.stroke()

          ctx.strokeStyle = 'rgba(' + r + ',' + g + ',' + bl + ',' + alpha.toFixed(3) + ')'
          ctx.lineWidth = width
          ctx.beginPath()
          ctx.moveTo(a.x, a.y)
          ctx.lineTo(b.x, b.y)
          ctx.stroke()
        }

        // Helle Spitze (Kopf) am vordersten Punkt in Strömungsrichtung.
        const head = tr[len - 1]
        const headR = 1.65 + Math.min(0.55, head.speed * 0.35)
        ctx.fillStyle = 'rgba(2, 22, 34,' + (life * 0.45).toFixed(3) + ')'
        ctx.beginPath()
        ctx.arc(head.x, head.y, headR + 0.9, 0, Math.PI * 2)
        ctx.fill()

        ctx.fillStyle = 'rgba(232, 253, 255,' + (life * 0.96).toFixed(3) + ')'
        ctx.beginPath()
        ctx.arc(head.x, head.y, headR, 0, Math.PI * 2)
        ctx.fill()
      }
    }

    const shouldRun = () =>
      !disposed &&
      inView &&
      !moving &&
      !document.hidden &&
      stateRef.current.active &&
      !stateRef.current.reducedMotion &&
      field !== null

    const frame = (ts: number) => {
      raf = 0
      if (disposed) return
      if (!shouldRun()) {
        canvas.dataset.animState = stateRef.current.reducedMotion ? 'static' : 'paused'
        draw()
        return
      }
      const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 1 / 60
      lastTs = ts
      const kn = stateRef.current.siteKn ?? 0.5
      // Ruhiges, klar lesbares Tempo in CSS-px/s
      const pxPerSec = 22 + Math.min(1.6, kn) * 22
      if (field) stepParticles(field, particles, dt, pxPerSec, 42)
      draw()
      canvas.dataset.frames = String((Number(canvas.dataset.frames) || 0) + 1)
      canvas.dataset.animState = 'running'
      raf = requestAnimationFrame(frame)
    }

    const kick = () => {
      if (disposed) return
      if (raf) cancelAnimationFrame(raf)
      raf = 0
      if (shouldRun()) {
        lastTs = 0
        raf = requestAnimationFrame(frame)
      } else {
        draw()
        canvas.dataset.animState = !stateRef.current.active ? 'none' : stateRef.current.reducedMotion ? 'static' : 'paused'
      }
    }

    const onMoveStart = () => {
      moving = true
      ctx.clearRect(0, 0, cssW, cssH)
    }
    const onMoveEnd = () => {
      moving = false
      scheduleRebuild(120)
    }
    const onIdle = () => {
      if (!moving) scheduleRebuild(80)
    }
    const onResize = () => {
      resize()
      scheduleRebuild(100)
    }

    resize()
    map.on('movestart', onMoveStart)
    map.on('moveend', onMoveEnd)
    map.on('idle', onIdle)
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
    scheduleRebuild(200)

    return () => {
      disposed = true
      window.clearTimeout(rebuildTimer)
      if (raf) cancelAnimationFrame(raf)
      map.off('movestart', onMoveStart)
      map.off('moveend', onMoveEnd)
      map.off('idle', onIdle)
      map.off('resize', onResize)
      document.removeEventListener('visibilitychange', kick)
      io.disconnect()
      rebuildRef.current = () => {}
    }
  }, [map])

  // Bei Richtungs-, Hindernis- oder Aktiv-Wechsel neu rechnen.
  const dirBucket = dirToDeg !== null && Number.isFinite(dirToDeg) ? Math.round(dirToDeg / 3) : null
  useEffect(() => {
    rebuildRef.current()
  }, [obstacles, dirBucket, active, reducedMotion, siteLat, siteLon])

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
