import sharp from 'sharp'
import { detectCards } from '../src/features/camera/vision.ts'
const { data, info } = await sharp(process.argv[2]).extract({ left: 0, top: 0, width: 965, height: 300 }).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
const dbg: any = { rects: [] }
detectCards({ data: new Uint8ClampedArray(data), width: info.width, height: info.height }, dbg)
console.log(dbg.rects)
const m = Buffer.alloc(dbg.mask.length); for (let i = 0; i < m.length; i++) m[i] = dbg.mask[i] * 255
await sharp(m, { raw: { width: info.width, height: info.height, channels: 1 } }).png().toFile('/tmp/mask.png')
