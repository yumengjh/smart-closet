// 把内置头像导出成 SVG 文件，给管理前端用：node --experimental-strip-types scripts/export-avatars.mjs <输出目录>
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { AVATAR_BOX, AVATARS } from '../src/figure/avatars.ts'

const out = process.argv[2]
if (!out) { console.error('缺少输出目录'); process.exit(1) }
mkdirSync(out, { recursive: true })
for (const { key, svg } of AVATARS) writeFileSync(join(out, `${key}.svg`), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${AVATAR_BOX}">${svg}</svg>\n`)
console.log(`${AVATARS.length} 个头像已写到 ${out}`)
