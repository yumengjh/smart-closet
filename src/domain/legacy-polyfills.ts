// 旧版系统 WebView 缺的几个接口（Chrome 97～103 才有）。只由原生构建放在 main.ts 最前面（vite.config.ts 的 nativeEntry），网页产物不带。
// 有原生实现时一律不覆盖。
type Dict = Record<PropertyKey, unknown>

/** 够用的 structuredClone：普通对象、数组、Date、Map、Set 与循环引用；函数与 Symbol 照标准抛 DataCloneError；Blob 等不可变对象直接引用。 */
export function cloneValue<T>(value: T, seen = new Map<unknown, unknown>()): T {
  if (typeof value === 'function' || typeof value === 'symbol') throw new DOMException(`${String(value)} could not be cloned.`, 'DataCloneError')
  if (typeof value !== 'object' || value === null) return value
  if (seen.has(value)) return seen.get(value) as T
  const keep = <C>(copy: C) => { seen.set(value, copy); return copy }
  if (value instanceof Date) return keep(new Date(value.getTime())) as T
  if (value instanceof ArrayBuffer) return keep(value.slice(0)) as T
  if (ArrayBuffer.isView(value) && !(value instanceof DataView)) return keep((value as unknown as Uint8Array).slice()) as T
  if (value instanceof Map) { const copy = keep(new Map()); value.forEach((v, k) => copy.set(cloneValue(k, seen), cloneValue(v, seen))); return copy as T }
  if (value instanceof Set) { const copy = keep(new Set()); value.forEach(v => copy.add(cloneValue(v, seen))); return copy as T }
  if (Array.isArray(value)) { const copy = keep(new Array(value.length)) as unknown[]; Object.keys(value).forEach(k => { copy[Number(k)] = cloneValue((value as unknown[])[Number(k)], seen) }); return copy as T }
  const tag = Object.prototype.toString.call(value)
  if (tag !== '[object Object]') return value
  const copy = keep({} as Dict)
  for (const key of Object.keys(value)) copy[key] = cloneValue((value as Dict)[key], seen)
  return copy as T
}

function findLastIndex(this: ArrayLike<unknown>, test: (value: unknown, index: number, list: unknown) => unknown, self?: unknown) {
  for (let i = this.length - 1; i >= 0; i--) if (test.call(self, this[i], i, this)) return i
  return -1
}

function define(target: object, name: string, value: unknown) {
  if (!(name in target)) Object.defineProperty(target, name, { value, configurable: true, writable: true })
}

export function installLegacyPolyfills() {
  define(globalThis, 'structuredClone', (value: unknown) => cloneValue(value))
  for (const proto of [Array.prototype, Object.getPrototypeOf(Uint8Array.prototype) as object]) {
    define(proto, 'findLastIndex', findLastIndex)
    define(proto, 'findLast', function (this: ArrayLike<unknown>, test: Parameters<typeof findLastIndex>[0], self?: unknown) { const at = findLastIndex.call(this, test, self); return at < 0 ? undefined : this[at] })
  }
  if (typeof AbortSignal !== 'undefined') define(AbortSignal, 'timeout', (ms: number) => {
    const controller = new AbortController()
    // 旧内核的 abort() 不收原因，超时会表现为 AbortError。
    setTimeout(() => controller.abort(new DOMException('signal timed out', 'TimeoutError')), ms)
    return controller.signal
  })
}

installLegacyPolyfills()
