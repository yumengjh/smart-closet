import { back, body, DARK, FACE, fringe, front, HEAD, mirrorX, NECK, SHADE, SHINE, SKIN, swept, TAIL } from './parts.ts'

/**
 * 内置头像：和百变魔镜是同一个人偶（server 设计 2026-12-22-账号管理完善 第三节）。
 * key 与顺序和服务端 AccountAvatars 一致；加头像时两边一起加，管理前端的图用 scripts/export-avatars.mjs 重新导出。
 */
export const AVATAR_BOX = '34 52 232 232'
const eyes = `<ellipse cx="129" cy="179" rx="5" ry="7" fill="${DARK}"/><ellipse cx="171" cy="179" rx="5" ry="7" fill="${DARK}"/><circle cx="131" cy="176" r="1.8" fill="#fff"/><circle cx="173" cy="176" r="1.8" fill="#fff"/>`
const cheeks = '<ellipse cx="116" cy="199" rx="10" ry="6" fill="#f0957f" opacity=".55"/><ellipse cx="184" cy="199" rx="10" ry="6" fill="#f0957f" opacity=".55"/>'
const brows = 'M117 162q11-7 22-1M161 161q11-6 22 1'
const line = (d: string, c = DARK) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="4" stroke-linecap="round"/>`
const nose = line('M150 184q5 9-2 11',SHADE)
const LAUGH = line(brows)+nose+eyes+cheeks+'<path d="M134 207H166C166 226 134 226 134 207Z" fill="#8d2b32"/><path d="M141 219q9-6 18 0q-9 5-18 0Z" fill="#f0957f"/>'
const WINK = line(brows)+nose+cheeks+eyes.replace(/<ellipse cx="171"[^>]*>/,'').replace(/<circle cx="173"[^>]*>/,'')+line('M162 181q9-9 18 0')+line('M137 211q14 13 27-2')
const HAPPY = line(brows)+nose+cheeks+line('M120 182q9-10 18 0M162 182q9-10 18 0')+line('M136 210q14 14 28 0')
const CALM = line('M118 163h20M162 163h20')+nose+eyes+cheeks+line('M140 213q10 5 20 0')
const G = '<g transform="translate(0 -24)">'
const doll = (bg: string, behind: string, top: string, collar: string, face: string, over: string) => `<rect x="34" y="52" width="232" height="232" fill="${bg}"/>${behind}${G}${body(top,collar)}${NECK}</g><path d="M99 165C97 100 203 100 201 165Z" fill="${SKIN}"/>${HEAD}${face}${over}`
const BR = '#6b3f2a', BRL = '#a8714f', GO = '#c98a3a', GOL = '#f0c27a', GR = '#7c7f8c'
const crop = `<path d="M96 164C86 112 108 90 132 92C140 80 178 80 190 94C210 98 212 128 204 164L196 138L180 126L168 140L152 124L138 140L122 128L106 142Z" fill="${DARK}"/>`
const curls = (c: string) => `<g fill="${c}"><circle cx="104" cy="128" r="22"/><circle cx="126" cy="106" r="24"/><circle cx="154" cy="98" r="25"/><circle cx="182" cy="110" r="23"/><circle cx="198" cy="132" r="20"/><circle cx="94" cy="152" r="14"/><circle cx="207" cy="154" r="13"/><path d="M104 118H198V142C176 130 160 146 142 134C128 144 114 136 104 148Z"/></g><path d="M118 100q8-9 18-8M150 88q10-2 17 4" fill="none" stroke="${BRL}" stroke-width="5" stroke-linecap="round" opacity=".6"/>`
const specs = '<g fill="#fff" fill-opacity=".28" stroke="#b67a12" stroke-width="4.5"><circle cx="127" cy="180" r="21"/><circle cx="173" cy="180" r="21"/></g><path d="M148 178q2-4 4 0M106 176L96 172M194 176L204 172" fill="none" stroke="#b67a12" stroke-width="4.5" stroke-linecap="round"/>'
const bucket = '<path d="M104 128C104 84 120 66 150 66C180 66 196 84 196 128Z" fill="#4f7a52"/><path d="M104 116H196V130H104Z" fill="#3d6240"/><path d="M104 126C84 134 74 148 72 158C116 142 184 142 228 158C226 148 216 134 196 126C170 134 130 134 104 126Z" fill="#5f8f62"/>'
const beret = '<path d="M92 132C70 118 78 78 134 70C192 62 232 88 220 116C212 134 150 118 92 132Z" fill="#c2412f"/><path d="M92 132C82 128 78 118 80 108C110 122 184 104 222 110C216 134 150 118 92 132Z" fill="#9c2f21"/><path d="M150 68q0-10 7-13" stroke="#9c2f21" stroke-width="7" stroke-linecap="round" fill="none"/>'
const phones = '<path d="M92 170C84 96 118 76 150 76C182 76 216 96 208 170" fill="none" stroke="#f4f0ff" stroke-width="11" stroke-linecap="round"/><rect x="80" y="156" width="24" height="46" rx="12" fill="#ff7d4d"/><rect x="196" y="156" width="24" height="46" rx="12" fill="#ff7d4d"/>'
const bun = (c: string) => `<circle cx="150" cy="80" r="25" fill="${c}"/>`
const long = (c: string) => `<path d="M88 166C74 82 226 82 212 166C226 200 222 240 232 290H68C78 240 74 200 88 166Z" fill="${c}"/>`
const part = (c: string, l: string) => `<path d="M150 90C108 84 86 118 93 186C108 170 134 148 150 112C166 148 192 170 207 186C214 118 192 84 150 90Z" fill="${c}"/><path d="M114 112q12-12 24-13" fill="none" stroke="${l}" stroke-width="5" stroke-linecap="round" opacity=".55"/>`
const LIST: [string, string, string][] = [
  ['crop','碎短发',doll('#9cc9ee','','#1f4f7a','#163a5a',FACE,crop)],
  ['bob','齐刘海',doll('#c9b8f7',back(DARK),'#2f2a6b','#201c4e',HAPPY,fringe(DARK,SHINE))],
  ['pink','粉头发',doll('#fbd0dc',back('#e98bab'),'#ffffff','#ead7dd',WINK,front('#f2a0bb','#ffffff'))],
  ['twin','双马尾',doll('#ff9ec2',TAIL+mirrorX(TAIL),'#fff3f7','#f0cfdb',LAUGH,fringe(DARK,SHINE))],
  ['curl','小卷毛',doll('#ffb08a','','#fffaf0','#e5d3b5',LAUGH,curls(BR))],
  ['specs','圆眼镜',doll('#f3d25a','','#7a3f1d','#592c12',FACE,swept(DARK,SHINE)+specs)],
  ['bucket','渔夫帽',doll('#cfe3a4','','#fff7df','#e2d3a6',HAPPY,`<path d="M96 178C88 140 100 118 120 122H180C200 118 212 140 204 178L196 148H104Z" fill="${BR}"/>`+bucket)],
  ['beret','贝雷帽',doll('#f4e2c6',back(BR),'#24313c','#161f27',CALM,front(BR,BRL)+beret)],
  ['bun','丸子头',doll('#9fdcc3','','#ffffff','#d4e6de',WINK,bun(DARK)+swept(DARK,SHINE)+'<path d="M128 97q22 9 44 0" fill="none" stroke="#e4002b" stroke-width="8" stroke-linecap="round"/>')],
  ['phones','戴耳机',doll('#5b4bd1','','#f4f0ff','#cbbdf5',HAPPY,crop+phones)],
  ['long','长头发',doll('#ff8d6e',long(GO),'#0f6b62','#0a4c46',FACE,part(GO,GOL))],
  ['silver','银灰发',doll('#b9c6d2',back(GR),'#d7263d','#b81d32',CALM,front(GR,'#ffffff'))],
]
export type Avatar = { key: string; name: string; svg: string }
export const AVATARS: Avatar[] = LIST.map(([key, name, svg]) => ({ key, name, svg }))
export const avatarOf = (key?: string | null) => AVATARS.find(a => a.key === key)
