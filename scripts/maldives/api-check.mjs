#!/usr/bin/env node
// Lokale Konfigurations- und Fehlerprüfungen + optionale --online Stichproben
// Nachbau von api-check.mjs gemäss Abschnitt 5 des Entwicklungsauftrags
import fs from 'node:fs'
import path from 'node:path'

const online = process.argv.includes('--online')
let failures = 0

function assert(cond, msg) {
  if (!cond) {
    console.error('FAIL:', msg)
    failures++
  } else {
    console.log('OK:  ', msg)
  }
}

// 1. Quellenkonfiguration prüfen
const quellenPath = path.resolve(process.cwd(), 'scripts/maldives/quellen.json')
const quellen = JSON.parse(fs.readFileSync(quellenPath, 'utf8'))
assert(quellen.sources.length === 12, 'quellen.json enthält alle 12 Quellen')
assert(quellen.budgetChf === 0, 'Budget ist CHF 0')

// 2. Umrechnungen, Null-Schutz und Zeitzone (Kriterium 5)
const kmhToKn = (v) => (v === null || v === undefined || Number.isNaN(Number(v)) ? null : Number(v) / 1.852)
assert(Math.abs(kmhToKn(1.852) - 1) < 1e-9, '1,852 km/h ergibt exakt 1 kn')
assert(kmhToKn(null) === null, 'null ergibt null (nie 0 kn)')
assert(kmhToKn(0) === 0, '0 km/h ergibt 0 kn')

// 19:00 UTC -> 00:00 Folgetag in Indian/Maldives (UTC+5)
const utcTs = Date.UTC(2026, 11, 29, 19, 0, 0)
const mvFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Indian/Maldives',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
}).format(new Date(utcTs))
assert(mvFmt.includes('30/12/2026') && (mvFmt.includes('00:00') || mvFmt.includes('24:00')), `19:00 UTC -> 30.12.2026 00:00 Indian/Maldives (${mvFmt})`)

// 3. Tierwelt-Radiusprüfung: 4.9 km + 0.2 km = 5.1 km > 5.0 km -> ausgeschlossen
const withinLocalRadius = (distKm, uncertaintyM, radiusKm) => {
  if (uncertaintyM === null || uncertaintyM === undefined || !Number.isFinite(uncertaintyM)) return false
  return distKm + uncertaintyM / 1000 <= radiusKm
}
assert(withinLocalRadius(4.9, 200, 5) === false, '4,9 km + 0,2 km Unsicherheit ausgeschlossen bei 5 km')
assert(withinLocalRadius(4.7, 200, 5) === true, '4,7 km + 0,2 km Unsicherheit enthalten bei 5 km')

if (online) {
  console.log('\n--- Online-Stichproben (6 öffentliche GET-Ziele) ---')
  const checks = [
    ['GBIF', 'https://api.gbif.org/v1/occurrence/search?country=MV&datasetKey=50c9509d-22c7-4a22-a47d-8c48425ef4a7&hasCoordinate=true&hasGeospatialIssue=false&occurrenceStatus=PRESENT&limit=5&offset=0'],
    ['WoRMS', 'https://www.marinespecies.org/rest/AphiaRecordsByName/Rhincodon%20typus?like=false&marine_only=true'],
    ['Open-Meteo Weather', 'https://api.open-meteo.com/v1/forecast?latitude=3.56&longitude=72.90&timezone=GMT&timeformat=unixtime&forecast_hours=48&wind_speed_unit=kn&hourly=wind_speed_10m,wind_gusts_10m,wind_direction_10m,precipitation,weather_code&models=gfs_seamless,ecmwf_ifs025'],
    ['Open-Meteo Marine', 'https://marine-api.open-meteo.com/v1/marine?latitude=3.56&longitude=72.90&timezone=GMT&timeformat=unixtime&forecast_hours=48&hourly=ocean_current_velocity,ocean_current_direction,sea_level_height_msl,sea_surface_temperature,wave_height,wave_period,wave_direction,swell_wave_height,swell_wave_direction,swell_wave_period'],
    ['OpenFreeMap Liberty', 'https://tiles.openfreemap.org/styles/liberty'],
    ['EOxCloudless WMTS', 'https://tiles.maps.eox.at/wmts/1.0.0/WMTSCapabilities.xml'],
  ]
  for (const [label, url] of checks) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(15000) })
      if (res.status === 429) {
        console.log(`WARN: ${label} -> HTTP 429 (Retry-After: ${res.headers.get('retry-after') || 'n/a'})`)
      } else {
        assert(res.ok, `${label} -> HTTP ${res.status}`)
      }
    } catch (err) {
      console.error(`FAIL: ${label} -> ${err.message}`)
      failures++
    }
  }
}

if (failures > 0) {
  console.error(`\n${failures} Prüfung(en) fehlgeschlagen.`)
  process.exit(1)
}
console.log('\nAlle Prüfungen bestanden.')
