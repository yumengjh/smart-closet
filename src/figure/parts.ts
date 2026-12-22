/**
 * 人偶零件：百变魔镜的封面（src/mirror/art.ts）和账号头像（avatars.ts）共用，改一处两边都变。
 * 坐标以 300×400 的画布为准。字符串都是本文件里的常量，可以安全地用 v-html。
 */
export const SKIN = '#f5cdb0', SHADE = '#e2a98a', DARK = '#2c2029', SHINE = '#6d5566'
export const mirrorX = (s: string) => `<g transform="translate(300 0) scale(-1 1)">${s}</g>`
export const body = (fill: string, collar: string) => `<path d="M34 400C38 316 84 292 126 282L174 282C216 292 262 316 266 400Z" fill="${fill}"/><path d="M126 282C134 306 166 306 174 282L166 276H134Z" fill="${collar}"/>`
export const NECK = `<path d="M132 218H168V280C162 298 138 298 132 280Z" fill="${SHADE}"/>`
export const HEAD = `<circle cx="98" cy="180" r="11" fill="${SHADE}"/><circle cx="202" cy="180" r="11" fill="${SHADE}"/><path d="M98 160C98 116 202 116 202 160C204 214 180 240 150 240C120 240 96 214 98 160Z" fill="${SKIN}"/>`
export const FACE = `<g fill="none" stroke="${DARK}" stroke-width="4" stroke-linecap="round"><path d="M117 162q11-7 22-1M161 161q11-6 22 1"/><path d="M136 212q14 12 28 0"/><path d="M150 184q5 9-2 11" stroke="${SHADE}"/></g><ellipse cx="129" cy="179" rx="5" ry="7" fill="${DARK}"/><ellipse cx="171" cy="179" rx="5" ry="7" fill="${DARK}"/><circle cx="131" cy="176" r="1.8" fill="#fff"/><circle cx="173" cy="176" r="1.8" fill="#fff"/><ellipse cx="116" cy="199" rx="10" ry="6" fill="#f0957f" opacity=".55"/><ellipse cx="184" cy="199" rx="10" ry="6" fill="#f0957f" opacity=".55"/>`
export const back = (c: string) => `<path d="M88 170C78 84 222 84 212 170L218 250C204 262 190 260 184 250H116C110 260 96 262 82 250Z" fill="${c}"/>`
export const front = (c: string, l: string) => `<path d="M92 178C84 110 112 88 150 88C190 88 216 110 208 178C202 152 194 140 180 132C160 146 120 146 108 144C100 152 96 164 92 178Z" fill="${c}"/><path d="M118 108q26-16 56-6" fill="none" stroke="${l}" stroke-width="5" stroke-linecap="round" opacity=".5"/>`
/** 齐刘海 */
export const fringe = (c: string, l: string) => `<path d="M92 180C84 110 112 88 150 88C190 88 216 110 208 180L198 154H102Z" fill="${c}"/><path d="M118 108q26-16 56-6" fill="none" stroke="${l}" stroke-width="5" stroke-linecap="round" opacity=".5"/>`
/** 全部向后梳，露额头 */
export const swept = (c: string, l: string) => `<path d="M94 170C84 108 112 88 150 88C190 88 216 108 206 170C202 140 186 124 150 124C114 124 98 140 94 170Z" fill="${c}"/><path d="M120 106q28-14 58-2" fill="none" stroke="${l}" stroke-width="5" stroke-linecap="round" opacity=".5"/>`
export const TAIL = `<path d="M104 118C54 92 22 146 34 210C40 246 30 272 12 290C56 296 88 254 84 206C82 174 92 156 110 146Z" fill="${DARK}"/><path d="M58 140C44 166 52 206 50 240" fill="none" stroke="${SHINE}" stroke-width="5" stroke-linecap="round" opacity=".5"/><path d="M106 134L82 116L86 146ZM106 134L112 108L126 122Z" fill="#e4002b"/><circle cx="106" cy="132" r="7" fill="#a8001f"/>`
