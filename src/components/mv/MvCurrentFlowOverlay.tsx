// v50 · Animierte Modellströmung über der Satelliten-Nahaufnahme.
// Canvas-Overlay über der MapLibre-Karte. Partikel sind geografisch verankert, damit sie beim
// Verschieben und Zoomen am Bild haften. Ein Modellvektor (~8 km Raster) bzw. ein bilinear
// interpoliertes Feld aus den umliegenden Modellzellen – keine erfundenen Wirbel.
import { useEffect, useRef } from 'react'
import type maplibregl from 'maplibre-gl'
import { dirToOf, particleStep, speedOf, type FlowField } from '../../lib/mv/currentFlow'
import { maskAt, obstacleAt, sampleField, type FlowGridField, type ObstacleSet } from '../../lib/mv/flowObstacles'

interface Props {
  map: maplibregl.Map | null
  field: FlowField
  /** Richtung am Platz für Stillwasser (sichtbares Minimum), falls vorhanden */
  slackDirToDeg: number | null
  reducedMotion: boolean
  /** v50b: umgelenktes Feld um kartierte Hindernisse (auf Anströmung 1 normiert) */
  deflected?: FlowGridField | null
  obstacles?: ObstacleSet | null
  siteLat?: number
  siteLon?: number
}

interface Particle {
  lng: number
  lat: number
  age: number
  life: number
}

const COUNT = 90
const MAX_DT = 0.05

export function MvCurrentFlowOverlay({
  map,
  field,
  slackDirToDeg,
  reducedMotion,
  deflected = null,
  obstacles = null,
  siteLat = 0,
  siteLon = 0,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const fieldRef = useRef(field)
  fieldRef.current = field
  const slackRef = useRef(slackDirToDeg)
  slackRef.current = slackDirToDeg
  const reducedRef = useRef(reducedMotion)
  reducedRef.current = reducedMotion
  const kickRef = useRef<() => void>(() => {})
  const deflRef = useRef(deflected)
  deflRef.current = deflected
  const obstRef = useRef(obstacles)
  obstRef.current = obstacles
  const siteRef = useRef({ lat: siteLat, lon: siteLon })
  siteRef.current = { lat: siteLat, lon: siteLon }

  useEffect(() => {
    const canvas = canvasRef.current
    if (!map || !canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let particles: Particle[] = []
    let raf = 0
    let last = 0
    let inView = true
    let disposed = false
    let cssW = 0
    let cssH = 0

    const setState = (s: string) => {
      canvas.dataset.animState = s
    }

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

    const toM = (lat: number, lng: number) => {
      const s0 = siteRef.current
      return { x: (lng - s0.lon) * 111320 * Math.cos((s0.lat * Math.PI) / 180), y: (lat - s0.lat) * 110540 }
    }
    /** v50c: nur Land sperrt Partikel. Riffe sind weich und werden überströmt. */
    const blocked = (lat: number, lng: number) => {
      const o = obstRef.current
      if (!o || !o.polys.length) return false
      const m = toM(lat, lng)
      if (obstacleAt(o, m.x, m.y) === 'land') return true
      const d = deflRef.current
      return d ? maskAt(d, m.x, m.y) === 1 : false
    }
    /** Modellvektor, um Hindernisse umgelenkt. */
    const localVec = (lat: number, lng: number) => {
      const v = fieldRef.current.sample(lat, lng)
      const d = deflRef.current
      if (!v || !d || !d.hasObstacles) return v
      const m = toM(lat, lng)
      const g = sampleField(d, m.x, m.y)
      const kn = speedOf(v)
      return { u: g.u * kn, v: g.v * kn }
    }

    const spawn = (p?: Particle): Particle => {
      const b = map.getBounds()
      const west = b.getWest()
      const east = b.getEast()
      const south = b.getSouth()
      const north = b.getNorth()
      const q = p ?? { lng: 0, lat: 0, age: 0, life: 0 }
      for (let tries = 0; tries < 12; tries++) {
        q.lng = west + Math.random() * (east - west)
        q.lat = south + Math.random() * (north - south)
        if (!blocked(q.lat, q.lng)) break
      }
      q.age = 0
      q.life = 50 + Math.floor(Math.random() * 70)
      return q
    }

    const resetParticles = () => {
      particles = Array.from({ length: COUNT }, () => {
        const p = spawn()
        p.age = Math.floor(Math.random() * p.life)
        return p
      })
    }

    const clear = () => ctx.clearRect(0, 0, cssW, cssH)

    const drawStatic = () => {
      clear()
      const f = fieldRef.current
      if (f.mode === 'none') return
      const cols = 5
      const rows = 3
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = ((c + 0.5) / cols) * cssW
          // Obere und untere Zone (Legende, Hinweis) freihalten
          const top = 40
          const bottom = 52
          const y = top + ((r + 0.5) / rows) * Math.max(30, cssH - top - bottom)
          const ll = map.unproject([x, y])
          if (blocked(ll.lat, ll.lng)) continue
          const v = localVec(ll.lat, ll.lng)
          if (!v) continue
          const kn = speedOf(v)
          const dir = kn > 1e-9 ? dirToOf(v) : slackRef.current
          if (dir === null) continue
          const len = 16 + Math.min(kn, 2.5) * 10
          const a = (dir * Math.PI) / 180
          const dx = Math.sin(a)
          const dy = -Math.cos(a)
          const x0 = x - (dx * len) / 2
          const y0 = y - (dy * len) / 2
          const x1 = x + (dx * len) / 2
          const y1 = y + (dy * len) / 2
          for (const [color, width] of [
            ['rgba(0,20,30,0.45)', 4.5],
            ['rgba(240,250,255,0.85)', 2],
          ] as const) {
            ctx.strokeStyle = color
            ctx.fillStyle = color
            ctx.lineWidth = width
            ctx.lineCap = 'round'
            ctx.beginPath()
            ctx.moveTo(x0, y0)
            ctx.lineTo(x1, y1)
            ctx.stroke()
            const hs = width > 3 ? 7 : 5
            ctx.beginPath()
            ctx.moveTo(x1 + dx * 2, y1 + dy * 2)
            ctx.lineTo(x1 - dx * hs - dy * hs * 0.6, y1 - dy * hs + dx * hs * 0.6)
            ctx.lineTo(x1 - dx * hs + dy * hs * 0.6, y1 - dy * hs - dx * hs * 0.6)
            ctx.closePath()
            ctx.fill()
          }
        }
      }
    }

    const step = (dt: number) => {
      const f = fieldRef.current
      // Spuren ausblenden lassen
      ctx.globalCompositeOperation = 'destination-out'
      ctx.fillStyle = 'rgba(0,0,0,0.10)'
      ctx.fillRect(0, 0, cssW, cssH)
      ctx.globalCompositeOperation = 'source-over'
      if (f.mode === 'none') return
      ctx.lineCap = 'round'
      ctx.lineWidth = 1.8
      const b = map.getBounds()
      for (const p of particles) {
        const s = map.project([p.lng, p.lat])
        p.age += 1
        const outside = p.lng < b.getWest() || p.lng > b.getEast() || p.lat < b.getSouth() || p.lat > b.getNorth()
        if (outside || p.age > p.life || blocked(p.lat, p.lng)) {
          spawn(p)
          continue
        }
        const v = localVec(p.lat, p.lng)
        if (!v) {
          spawn(p)
          continue
        }
        const d = particleStep(v, dt, slackRef.current)
        let nx = s.x + d.dx
        let ny = s.y + d.dy
        let ll = map.unproject([nx, ny])
        if (blocked(ll.lat, ll.lng)) {
          // Am Hindernis abgleiten: nur den freien Achsenanteil übernehmen.
          const ax = map.unproject([nx, s.y])
          const ay = map.unproject([s.x, ny])
          if (!blocked(ax.lat, ax.lng)) {
            ny = s.y
            ll = ax
          } else if (!blocked(ay.lat, ay.lng)) {
            nx = s.x
            ll = ay
          } else {
            spawn(p)
            continue
          }
        }
        const fade = Math.min(1, p.age / 8, (p.life - p.age) / 12)
        ctx.strokeStyle = `rgba(236,248,255,${(0.8 * Math.max(0, fade)).toFixed(3)})`
        ctx.beginPath()
        ctx.moveTo(s.x, s.y)
        ctx.lineTo(nx, ny)
        ctx.stroke()
        p.lng = ll.lng
        p.lat = ll.lat
      }
    }

    const shouldRun = () => inView && document.visibilityState !== 'hidden' && !reducedRef.current && fieldRef.current.mode !== 'none'

    const frame = (t: number) => {
      raf = 0
      if (disposed) return
      if (!shouldRun()) {
        setState(reducedRef.current ? 'static' : 'paused')
        return
      }
      const dt = last ? Math.min(MAX_DT, (t - last) / 1000) : 1 / 60
      last = t
      step(dt)
      canvas.dataset.frames = String((Number(canvas.dataset.frames) || 0) + 1)
      setState('running')
      raf = requestAnimationFrame(frame)
    }

    const kick = () => {
      if (disposed) return
      if (reducedRef.current || fieldRef.current.mode === 'none') {
        if (raf) cancelAnimationFrame(raf)
        raf = 0
        if (fieldRef.current.mode === 'none') {
          clear()
          setState('none')
        } else {
          drawStatic()
          setState('static')
        }
        return
      }
      if (!shouldRun()) {
        if (raf) cancelAnimationFrame(raf)
        raf = 0
        setState('paused')
        return
      }
      if (!raf) {
        last = 0
        raf = requestAnimationFrame(frame)
      }
    }
    kickRef.current = kick

    const onMove = () => {
      // Spuren sind Bildschirmspuren; beim Verschieben/Zoomen neu beginnen, Partikel bleiben geografisch.
      clear()
      if (reducedRef.current) drawStatic()
    }
    const onResize = () => {
      resize()
      clear()
      resetParticles()
      kick()
    }
    const onVisibility = () => kick()

    resize()
    resetParticles()
    map.on('move', onMove)
    map.on('resize', onResize)
    document.addEventListener('visibilitychange', onVisibility)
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
      document.removeEventListener('visibilitychange', onVisibility)
      io.disconnect()
      kickRef.current = () => {}
    }
  }, [map])

  useEffect(() => {
    kickRef.current()
  }, [field, reducedMotion, slackDirToDeg, deflected, obstacles])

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
