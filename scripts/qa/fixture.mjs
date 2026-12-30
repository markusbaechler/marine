import { Encoder, Profile, Decoder, Stream } from '@garmin/fitsdk'
const n = Profile.MesgNum
const enc = new Encoder()
const start = new Date('2026-12-28T08:30:00Z')
const end = new Date(+start + 2400000)
enc.onMesg(n.FILE_ID, { manufacturer: 'development', product: 1, timeCreated: start, type: 'activity' })
for (const [sec, depth, temperature] of [
  [0, 0, 29],
  [1200, 17.5, 27],
  [2400, 0, 29],
]) {
  enc.onMesg(n.RECORD, { timestamp: new Date(+start + sec * 1000), depth, temperature })
}
enc.onMesg(n.SESSION, {
  sport: 'diving',
  startTime: start,
  timestamp: end,
  totalTimerTime: 2400,
  totalElapsedTime: 2400,
  avgDepth: 14.3,
  maxDepth: 28.6,
  minTemperature: 24,
  avgTemperature: 28,
  minHeartRate: 51,
})
enc.onMesg(n.DIVE_SUMMARY, { avgDepth: 14.3, maxDepth: 28.6, bottomTime: 2280, timestamp: end })
const bytes = enc.close()
const valid = new Decoder(Stream.fromByteArray(bytes)).checkIntegrity()
if (!valid) throw Error('Ungültiger Testdatensatz')
const fitBuffer = Uint8Array.from(bytes).buffer

import fs from 'node:fs'
const decoded = new Decoder(Stream.fromByteArray(bytes)).read()
if (decoded.errors.length) throw Error(decoded.errors.join(','))
const s = decoded.messages.sessionMesgs[0]
console.log('SDK', s.sport, s.maxDepth, s.avgDepth, s.minTemperature, s.totalTimerTime)
fs.writeFileSync(process.argv[2], Buffer.from(fitBuffer))
