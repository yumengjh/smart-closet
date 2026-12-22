/**
 * 百变魔镜的默认封面：后台没上传封面时用这套插画，每个玩法带自己的底色。只是示意画，不冒充生成结果。
 * 画布 300×400，人物位置固定，所以切换玩法时只有变的那部分在动。字符串都是本文件里的常量，可以安全地用 v-html。
 */
const SKIN = '#f5cdb0', SHADE = '#e2a98a', DARK = '#2c2029', SHINE = '#6d5566'
const mirrorX = (s: string) => `<g transform="translate(300 0) scale(-1 1)">${s}</g>`
const body = (fill: string, collar: string) => `<path d="M34 400C38 316 84 292 126 282L174 282C216 292 262 316 266 400Z" fill="${fill}"/><path d="M126 282C134 306 166 306 174 282L166 276H134Z" fill="${collar}"/>`
const NECK = `<path d="M132 218H168V280C162 298 138 298 132 280Z" fill="${SHADE}"/>`
const HEAD = `<circle cx="98" cy="180" r="11" fill="${SHADE}"/><circle cx="202" cy="180" r="11" fill="${SHADE}"/><path d="M98 160C98 116 202 116 202 160C204 214 180 240 150 240C120 240 96 214 98 160Z" fill="${SKIN}"/>`
const FACE = `<g fill="none" stroke="${DARK}" stroke-width="4" stroke-linecap="round"><path d="M117 162q11-7 22-1M161 161q11-6 22 1"/><path d="M136 212q14 12 28 0"/><path d="M150 184q5 9-2 11" stroke="${SHADE}"/></g><ellipse cx="129" cy="179" rx="5" ry="7" fill="${DARK}"/><ellipse cx="171" cy="179" rx="5" ry="7" fill="${DARK}"/><circle cx="131" cy="176" r="1.8" fill="#fff"/><circle cx="173" cy="176" r="1.8" fill="#fff"/><ellipse cx="116" cy="199" rx="10" ry="6" fill="#f0957f" opacity=".55"/><ellipse cx="184" cy="199" rx="10" ry="6" fill="#f0957f" opacity=".55"/>`
const back = (c: string) => `<path d="M88 170C78 84 222 84 212 170L218 250C204 262 190 260 184 250H116C110 260 96 262 82 250Z" fill="${c}"/>`
const front = (c: string, l: string) => `<path d="M92 178C84 110 112 88 150 88C190 88 216 110 208 178C202 152 194 140 180 132C160 146 120 146 108 144C100 152 96 164 92 178Z" fill="${c}"/><path d="M118 108q26-16 56-6" fill="none" stroke="${l}" stroke-width="5" stroke-linecap="round" opacity=".5"/>`
/** 齐刘海 */
const fringe = (c: string, l: string) => `<path d="M92 180C84 110 112 88 150 88C190 88 216 110 208 180L198 154H102Z" fill="${c}"/><path d="M118 108q26-16 56-6" fill="none" stroke="${l}" stroke-width="5" stroke-linecap="round" opacity=".5"/>`
/** 全部向后梳，露额头 */
const swept = (c: string, l: string) => `<path d="M94 170C84 108 112 88 150 88C190 88 216 108 206 170C202 140 186 124 150 124C114 124 98 140 94 170Z" fill="${c}"/><path d="M120 106q28-14 58-2" fill="none" stroke="${l}" stroke-width="5" stroke-linecap="round" opacity=".5"/>`
const person = (top: string, collar: string, over = '') => back(DARK) + body(top, collar) + NECK + HEAD + FACE + front(DARK, SHINE) + over
const room = (wall: string, floor: string, extra = '') => `<rect width="300" height="400" fill="${wall}"/><path d="M0 260H300V400H0Z" fill="${floor}"/>${extra}`
const halo = (outer: string, inner: string) => `<rect width="300" height="400" fill="${outer}"/><circle cx="150" cy="190" r="138" fill="${inner}"/>`
const TAIL = `<path d="M104 118C54 92 22 146 34 210C40 246 30 272 12 290C56 296 88 254 84 206C82 174 92 156 110 146Z" fill="${DARK}"/><path d="M58 140C44 166 52 206 50 240" fill="none" stroke="${SHINE}" stroke-width="5" stroke-linecap="round" opacity=".5"/><path d="M106 134L82 116L86 146ZM106 134L112 108L126 122Z" fill="#e4002b"/><circle cx="106" cy="132" r="7" fill="#a8001f"/>`
/** 右手举到胸前：袖子、手腕、握拳 */
const raised = (sleeve: string, hand: string) => `<path d="M206 400L214 340H262L276 400Z" fill="${sleeve}"/><path d="M220 342L222 306H254L258 342Z" fill="${SKIN}"/>${hand}`
const FIST = `<path d="M214 300C210 276 224 268 240 268C258 268 268 278 264 300C260 314 220 314 214 300Z" fill="${SKIN}"/><path d="M226 272v16M239 270v18M252 273v15" stroke="${SHADE}" stroke-width="3" stroke-linecap="round"/>`
const CAT = `<path d="M92 400C84 336 112 312 152 312C194 312 218 340 210 400Z" fill="#f08a24"/><path d="M110 322L104 282L132 300H168L196 282L192 322C196 350 172 362 151 362C128 362 106 350 110 322Z" fill="#f79a35"/><path d="M112 292L126 300L113 308ZM188 292L175 300L188 308Z" fill="#ffc9b0"/><path d="M151 300V314M139 302V312M163 302V312" stroke="#c4610f" stroke-width="5" stroke-linecap="round"/><ellipse cx="134" cy="326" rx="4.5" ry="6" fill="${DARK}"/><ellipse cx="168" cy="326" rx="4.5" ry="6" fill="${DARK}"/><path d="M151 336l-5-5h10ZM151 336q-6 10-13 4M151 336q6 10 13 4" fill="${DARK}" stroke="${DARK}" stroke-width="2"/><path d="M118 334l-18-4M118 340l-18 3M184 334l18-4M184 340l18 3" stroke="#fff" stroke-width="2.5" stroke-linecap="round"/><path d="M30 400C44 356 84 358 128 374C140 380 134 396 122 396Z" fill="#6d50bd"/><path d="M270 400C256 356 216 362 176 380C166 386 170 398 182 398Z" fill="#6d50bd"/><ellipse cx="128" cy="386" rx="16" ry="11" fill="${SKIN}"/><ellipse cx="174" cy="390" rx="16" ry="11" fill="${SKIN}"/>`
const PALM = `<path d="M218 400L230 352H268L282 400Z" fill="#17171d"/><path d="M232 400L222 322C206 318 194 306 200 300C208 296 216 304 224 306H258C268 302 276 294 282 300C286 308 274 318 262 322L268 400Z" fill="${SKIN}"/><path d="M224 306H258L262 322H222Z" fill="${SHADE}"/><path d="M241 298C196 296 200 250 222 232C224 244 230 246 234 242C228 212 240 188 260 176C256 200 290 222 284 262C280 288 264 298 241 298Z" fill="#3fa4ff"/><path d="M242 294C218 290 222 262 238 248C240 258 246 258 250 246C266 258 270 290 242 294Z" fill="#c9f2ff"/>`
const rose = (x: number, y: number) => `<circle cx="${x}" cy="${y}" r="17" fill="#d81f3a"/><path d="M${x - 9} ${y + 2}q9 9 18 0M${x - 5} ${y - 6}q6-5 11 1" fill="none" stroke="#8f0f24" stroke-width="3.5" stroke-linecap="round"/>`
const SUIT = '<rect x="108" y="318" width="84" height="54" rx="9" fill="#c6cbe0"/><circle cx="126" cy="336" r="7" fill="#e4002b"/><circle cx="148" cy="336" r="7" fill="#f2b441"/><rect x="118" y="352" width="64" height="9" rx="4" fill="#23307d"/><path d="M62 330V400M238 330V400" stroke="#c6cbe0" stroke-width="6"/><path d="M108 286C120 312 180 312 192 286" fill="none" stroke="#c6cbe0" stroke-width="12" stroke-linecap="round"/>'
const SPACE = '<rect width="300" height="400" fill="#121a4e"/><circle cx="238" cy="76" r="44" fill="#f2b441"/><path d="M196 88C226 104 268 82 284 58" stroke="#ffe2a0" stroke-width="7" fill="none" stroke-linecap="round"/><g fill="#fff"><circle cx="40" cy="60" r="3"/><circle cx="84" cy="28" r="2"/><circle cx="24" cy="150" r="2"/><circle cx="270" cy="170" r="3"/><circle cx="150" cy="40" r="2"/><circle cx="58" cy="230" r="2.5"/></g>'
const SEA = '<rect width="300" height="400" fill="#ffb26b"/><rect width="300" height="90" fill="#ff8f5e"/><circle cx="222" cy="196" r="58" fill="#fff0b8"/><rect y="214" width="300" height="110" fill="#2b7a94"/><path d="M176 232H268M190 250H254M200 268H244" stroke="#fff0b8" stroke-width="6" stroke-linecap="round"/><rect y="306" width="300" height="94" fill="#f3d3a0"/><path d="M0 306q38-14 75 0t75 0t75 0t75 0V318H0Z" fill="#fff"/>'
const SNOW = '<rect width="300" height="400" fill="#7cc6f2"/><path d="M-20 320L78 96L150 230L214 120L330 320Z" fill="#4c7fb0"/><path d="M78 96L46 170L66 160L82 178L98 158L112 160ZM214 120L186 168L204 164L220 180L236 164L246 172Z" fill="#fff"/><path d="M0 300Q80 270 150 296T300 286V400H0Z" fill="#f3f9fd"/><g fill="#fff"><circle cx="30" cy="60" r="5"/><circle cx="250" cy="50" r="5"/><circle cx="276" cy="200" r="5"/><circle cx="140" cy="40" r="4"/><circle cx="20" cy="220" r="4"/></g>'
const SHOW = '<rect width="300" height="400" fill="#1d1147"/><path d="M40 0L-30 400H90ZM150 0L70 400H230ZM260 0L210 400H330Z" fill="#6a3df0" opacity=".55"/><rect y="0" width="300" height="16" fill="#0d0726"/><g fill="#8fe3ff"><circle cx="40" cy="16" r="9"/><circle cx="150" cy="16" r="9"/><circle cx="260" cy="16" r="9"/></g><path d="M0 400V356q12-20 24 0q12-24 26 0q12-20 24 0V400ZM226 400V356q12-20 24 0q12-24 26 0q12-20 24 0V400Z" fill="#0d0726"/>'

export type Art = { ground: string; ink: string; svg: string }
const art = (ground: string, ink: string, svg: string): Art => ({ ground, ink, svg })
/** 预置玩法（V103）的末三位编号 → 插画。 */
const SEEDED: Record<string, Art> = {
  '301': art('#f0a878', '#2b1206', halo('#fbd3b4', '#fde6d4') + `<path d="M84 160C70 74 230 74 216 160C236 200 214 226 236 262C250 296 222 326 204 306C196 296 200 270 192 250H108C100 270 104 296 96 306C78 326 50 296 64 262C86 226 64 200 84 160Z" fill="#6b3f2a"/>` + body('#fffaf0', '#e5d3b5') + NECK + HEAD + FACE + '<path d="M150 92C104 84 82 122 92 190C104 178 130 160 150 118C170 160 196 178 208 190C218 122 196 84 150 92Z" fill="#6b3f2a"/><path d="M76 232C70 258 88 272 82 296M224 232C230 258 212 272 218 296" fill="none" stroke="#a56b49" stroke-width="5" stroke-linecap="round"/>'),
  '302': art('#b9a7f2', '#170a3a', halo('#d9cffa', '#ece6fd') + `<path d="M84 166C74 82 226 82 216 166L220 226C222 246 196 250 190 236H110C104 250 78 246 80 226Z" fill="${DARK}"/>` + body('#2f2a6b', '#201c4e') + NECK + HEAD + FACE + fringe(DARK, SHINE)),
  '303': art('#f7b6c8', '#3a0a1c', halo('#fde0e8', '#fff1f5') + back('#e98bab') + body('#ffffff', '#ead7dd') + NECK + HEAD + FACE + front('#f2a0bb', '#ffffff')),
  '304': art('#9cc9ee', '#06213a', halo('#cbe4f7', '#e6f3fc') + body('#1f4f7a', '#163a5a') + NECK + HEAD + FACE + `<path d="M96 164C86 112 108 90 132 92C140 80 178 80 190 94C210 98 212 128 204 164L196 138L180 126L168 140L152 124L138 140L122 128L106 142Z" fill="${DARK}"/>`),
  '305': art('#ff9ec2', '#2a0a18', halo('#ffd3e3', '#ffe7f0') + TAIL + mirrorX(TAIL) + body('#e4002b', '#a8001f') + NECK + HEAD + FACE + fringe(DARK, SHINE)),
  '306': art('#ffb648', '#2e1500', halo('#ffdca3', '#fff0d6') + `<path d="M176 96C232 60 276 116 256 190C250 226 262 250 282 262C240 278 212 240 216 196C218 160 206 130 178 122Z" fill="${DARK}"/>` + body('#0f6b62', '#0a4c46') + NECK + HEAD + FACE + swept(DARK, SHINE) + '<path d="M184 92l16-10 8 18-14 10Z" fill="#e4002b"/>'),
  '307': art('#f3d25a', '#2a2000', room('#fae9a8', '#f0d678') + person('#7a3f1d', '#592c12', '<g fill="#fff" fill-opacity=".28" stroke="#b67a12" stroke-width="4.5"><circle cx="127" cy="180" r="21"/><circle cx="173" cy="180" r="21"/></g><path d="M148 178q2-4 4 0M106 176L96 172M194 176L204 172" fill="none" stroke="#b67a12" stroke-width="4.5" stroke-linecap="round"/>')),
  '308': art('#ffc93c', '#2b1d00', '<rect width="300" height="400" fill="#ffe08a"/><path d="M0 0H70L0 120ZM300 400H190L300 220Z" fill="#fff0bf"/>' + person('#22406e', '#162c4f', '<path d="M88 134C56 128 62 70 130 62C196 52 244 88 224 122C214 138 150 118 88 134Z" fill="#eadcc0"/><path d="M88 134C74 130 68 118 74 104C96 124 176 100 226 116C218 138 150 118 88 134Z" fill="#cdb990"/><path d="M146 62q2-14 10-16" stroke="#cdb990" stroke-width="7" stroke-linecap="round" fill="none"/>')),
  '309': art('#a9bccb', '#0c1c28', halo('#d3dee6', '#e9eff3') + person('#24313c', '#161f27', raised('#33454f', FIST + '<rect x="216" y="314" width="44" height="18" rx="4" fill="#c3ccd3"/><circle cx="238" cy="323" r="17" fill="#e8edf0" stroke="#8b98a2" stroke-width="4"/><path d="M238 314v9l7 4" fill="none" stroke="#2c3a44" stroke-width="3" stroke-linecap="round"/>'))),
  '310': art('#d98f86', '#2e0a06', halo('#f1cdc7', '#f9e6e2') + body('#5b1220', '#3f0a15') + NECK + HEAD + FACE + swept(DARK, SHINE) + `<path d="M126 92C122 62 178 62 174 92Z" fill="${DARK}"/><g fill="#fff" stroke="#d9cfc4" stroke-width="2.5"><circle cx="96" cy="200" r="9"/><circle cx="204" cy="200" r="9"/></g>`),
  '311': art('#9fd3bd', '#06281b', '<rect width="300" height="400" fill="#d5ede2"/><circle cx="222" cy="96" r="52" fill="#fff"/><path d="M0 330Q70 270 140 320T300 300V400H0Z" fill="#b4dccb"/>' + body('#bfe3dc', '#fff') + NECK + `<path d="M120 280L164 372L150 400H96ZM180 280L128 384L142 400H204Z" fill="#fff"/><path d="M180 280L128 384L118 370L166 276Z" fill="#6fb3a6"/>` + HEAD + FACE + swept(DARK, SHINE) + `<path d="M118 94C108 50 192 50 182 94Z" fill="${DARK}"/><path d="M98 70L206 86" stroke="#4fa888" stroke-width="6" stroke-linecap="round"/><circle cx="208" cy="86" r="8" fill="#8fdcbf"/>`),
  '312': art('#1f2230', '#ffffff', '<rect width="300" height="400" fill="#10121c"/><path d="M20 400V190H70V400ZM230 400V150H284V400Z" fill="#1d2233"/><g fill="#4fd8ff"><path d="M32 210h10v10H32zM50 236h10v10H50zM244 176h10v10h-10zM262 206h10v10h-10z"/></g>' + person('#23262f', '#0d0f15', '<path d="M64 344L112 316L122 400M236 344L188 316L178 400" fill="none" stroke="#6a5cff" stroke-width="7" stroke-linejoin="round"/><path d="M150 304V400" stroke="#4fd8ff" stroke-width="7"/><rect x="136" y="330" width="28" height="14" rx="3" fill="#c7ccd8"/>')),
  '313': art('#8f1230', '#ffffff', '<rect width="300" height="400" fill="#4a0a1b"/><path d="M150 -40L20 400H280Z" fill="#7a1a32"/><g fill="#ffd977"><path d="M44 80l5 12 12 5-12 5-5 12-5-12-12-5 12-5ZM250 60l5 12 12 5-12 5-5 12-5-12-12-5 12-5ZM262 220l4 9 9 4-9 4-4 9-4-9-9-4 9-4Z"/></g>' + back(DARK) + body('#b3123c', '#b3123c') + NECK + `<path d="M108 288C120 330 142 332 150 320C158 332 180 330 192 288L168 278H132Z" fill="${SKIN}"/><path d="M84 330q10 30 4 70M216 330q-10 30-4 70" fill="none" stroke="#e0476c" stroke-width="5" stroke-linecap="round" opacity=".7"/>` + HEAD + FACE + front(DARK, SHINE)),
  '314': art('#23307d', '#ffffff', SPACE + person('#f4f5fa', '#c6cbe0', SUIT)),
  '315': art('#5db4ea', '#04202f', SNOW + person('#f2f2f0', '#d2d8db', '<path d="M112 284C124 312 176 312 188 284L194 304C178 330 122 330 106 304Z" fill="#d7263d"/><path d="M116 312L106 384H134L138 318Z" fill="#b81d32"/>')),
  '316': art('#ff7d4d', '#2d0c00', SEA + person('#fffaf0', '#e5d3b5')),
  '317': art('#5a2fd6', '#ffffff', SHOW + person('#f4f0ff', '#cbbdf5', raised('#e2d9ff', FIST + '<rect x="229" y="212" width="20" height="62" rx="8" fill="#2c2f3d"/><circle cx="239" cy="204" r="19" fill="#c7ccd8"/><path d="M222 200h34M224 210h30" stroke="#7d8496" stroke-width="3"/>'))),
  '318': art('#f27f8f', '#33040c', room('#fbd5da', '#f3b9c1') + person('#ffffff', '#ead9db', '<path d="M214 236L240 352L276 236Z" fill="#fff4e0"/><path d="M214 236L240 352L246 236Z" fill="#ecd9b6"/>' + rose(222, 224) + rose(250, 212) + rose(268, 236) + rose(238, 242) + `<path d="M206 400L214 366H268L278 400Z" fill="#f2e6e8"/><path d="M212 350C208 328 224 318 242 320C262 322 270 334 264 352C258 366 218 366 212 350Z" fill="${SKIN}"/><path d="M226 324v14M240 322v16M253 326v13" stroke="${SHADE}" stroke-width="3" stroke-linecap="round"/>`)),
  '319': art('#8fd6c4', '#03261d', '<rect width="300" height="400" fill="#c9efe4"/><path d="M0 250H300V400H0Z" fill="#a9e0d1"/><rect x="206" y="44" width="70" height="96" fill="#fff"/><path d="M241 44V140M206 92H276" stroke="#a9e0d1" stroke-width="6"/>' + person('#5a3fa6', '#402b7c', CAT)),
  '320': art('#4a2a8c', '#ffffff', '<rect width="300" height="400" fill="#2a1558"/><circle cx="241" cy="244" r="112" fill="#3b2280"/><circle cx="241" cy="244" r="72" fill="#4d35a6"/>' + person('#17171d', '#000', PALM)),
}
/** 后台新加的玩法没有专属插画：人物不变，底色按编号从这几组里取，同一个玩法每次都一样。 */
const PLAIN: readonly [string, string, string, string][] = [['#ff9ec2', '#2a0a18', '#ffd3e3', '#ffe7f0'], ['#ffc93c', '#2b1d00', '#ffe08a', '#fff0bf'], ['#8fd6c4', '#03261d', '#c9efe4', '#e4f8f2'], ['#b9a7f2', '#170a3a', '#d9cffa', '#ece6fd'], ['#ff9a6b', '#2d0c00', '#ffd0b5', '#ffe6d8']]
const SEED = /^00000000-0000-4000-8000-000000010(3\d\d)$/
export function artOf(id: string): Art {
  const seeded = SEEDED[SEED.exec(id)?.[1] ?? '']
  if (seeded) return seeded
  let hash = 0
  for (const c of id) hash = (hash * 31 + c.charCodeAt(0)) >>> 0
  const [ground, ink, outer, inner] = PLAIN[hash % PLAIN.length]
  return art(ground, ink, halo(outer, inner) + person('#2f2a6b', '#201c4e'))
}

/** 小图只露出“变的那样东西”：不然一排全是同一张脸，看着都像头饰。发型用整个头，其余取局部；换场景只画风景。 */
const HEAD_BOX = '50 70 200 250'
const DETAIL: Record<string, string> = {
  '307': '96 118 108 132', '308': '75 34 150 183', '309': '193 262 90 110', '310': '166 150 70 86',
  '311': '82 238 136 162', '312': '82 238 136 162', '313': '82 238 136 162', '314': '82 238 136 162',
  '318': '186 194 110 134', '319': '99 277 104 123', '320': '186 168 110 134',
}
const SCENERY: Record<string, string> = { '315': SNOW, '316': SEA, '317': SHOW }
export function thumbOf(id: string): { box: string; svg: string } {
  const key = SEED.exec(id)?.[1] ?? ''
  return SCENERY[key] ? { box: '0 0 300 400', svg: SCENERY[key] } : { box: DETAIL[key] ?? HEAD_BOX, svg: artOf(id).svg }
}
