import sharp from 'sharp'
import { edgeRects } from '../src/features/camera/edgeDetect.ts'
const { data, info } = await sharp(process.argv[2]).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
const r = edgeRects({ data: new Uint8ClampedArray(data), width: info.width, height: info.height }, { max: 60 })
for (const x of r) console.log(x.s.toFixed(0), x.landscape ? 'L' : 'P', `@${x.x},${x.y} ${x.w}x${x.h}`)
