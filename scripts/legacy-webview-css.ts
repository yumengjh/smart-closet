// 原生应用专用的 CSS 兜底（只在 VITE_NATIVE=true 的构建里启用，网页产物不变）。
// 安卓的系统 WebView 不一定更新：dvh/svh 要 Chrome 108、color-mix 要 111，国内不少手机和模拟器还停在 95 上下。
// 含 var()、env() 的声明在旧内核里能通过解析、到计算时才作废，前面写一条备用声明不起作用，
// 所以把规则改成“先写兜底值，再在 @supports 里写原值”。
import type { AtRule, Declaration, Plugin, Rule } from 'postcss'

const VIEWPORT = /(\d*\.?\d+)[dsl]v([hw])\b/g
const MODERN = /\d[dsl]v[hw]\b|color-mix\(/

/** 按最外层逗号切开，括号里的逗号不算。 */
function splitArgs(text: string): string[] {
  const out: string[] = []; let depth = 0, from = 0
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '(') depth++
    else if (text[i] === ')') depth--
    else if (text[i] === ',' && !depth) { out.push(text.slice(from, i).trim()); from = i + 1 }
  }
  return [...out, text.slice(from).trim()]
}

/** color-mix 取占比大的一侧；与透明混合且占比小的，边框和文字给分隔线颜色，其余就是透明。 */
function mixFallback(args: string, prop: string): string {
  const [, first = '', second = ''] = splitArgs(args)
  const share = (side: string) => { const m = /\s(\d*\.?\d+)%$/.exec(side); return m ? Number(m[1]) : undefined }
  const color = (side: string) => side.replace(/\s\d*\.?\d+%$/, '')
  const weight = share(first) ?? (share(second) === undefined ? 50 : 100 - share(second)!)
  const picked = color(weight >= 50 ? first : second)
  return picked === 'transparent' && /^(border|color|outline)/.test(prop) ? 'var(--line)' : picked
}

export function legacyValue(value: string, prop: string): string {
  let out = value.replace(VIEWPORT, '$1v$2')
  for (let at = out.indexOf('color-mix('); at >= 0; at = out.indexOf('color-mix(')) {
    let end = at + 'color-mix('.length, depth = 1
    while (end < out.length && depth) { if (out[end] === '(') depth++; else if (out[end] === ')') depth--; end++ }
    out = out.slice(0, at) + mixFallback(out.slice(at + 'color-mix('.length, end - 1), prop) + out.slice(end)
  }
  return out
}

export function legacyWebviewCss(): Plugin {
  return {
    postcssPlugin: 'closet-legacy-webview-css',
    OnceExit(root, { atRule }) {
      const rules: Rule[] = []
      root.walkRules(rule => { if (rule.some(node => node.type === 'decl' && MODERN.test(node.value))) rules.push(rule) })
      for (const rule of rules) {
        const originals = rule.nodes.filter((node): node is Declaration => node.type === 'decl' && MODERN.test(node.value))
        // 关键帧里不能套 @supports，只留兜底值。
        const parent = rule.parent as AtRule | undefined
        const keyframes = parent?.type === 'atrule' && /keyframes$/.test(parent.name)
        if (!keyframes) {
          const params = [
            originals.some(d => /\d[dsl]v[hw]\b/.test(d.value)) && '(height: 1dvh)',
            originals.some(d => d.value.includes('color-mix(')) && '(color: color-mix(in srgb, red, blue))',
          ].filter(Boolean).join(' and ')
          rule.after(atRule({ name: 'supports', params, nodes: [rule.clone({ nodes: originals.map(d => d.clone()) })] }))
        }
        for (const decl of originals) decl.value = legacyValue(decl.value, decl.prop)
      }
    },
  }
}
