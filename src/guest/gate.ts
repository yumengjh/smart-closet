// 路由组件的“门”：网址不变，没登录且游客体验开启时挂载游客版页面，否则挂载原页面。
// 当前身份对应的那一边在导航时就加载好（已登录用户的加载过程与原来一样）；另一边用到时才按需加载。
import { defineAsyncComponent, defineComponent, h, type Component } from 'vue'
import { useGuestStore } from './store'

type Loader = () => Promise<{ default: Component }>

export function gated(real: Loader, guest: Loader) {
  return async () => {
    const store = useGuestStore()
    const first = store.active
    const loaded = await (first ? guest() : real())
    const loadedComponent = loaded.default
    const lazyReal = first ? defineAsyncComponent(real) : null
    const lazyGuest = first ? null : defineAsyncComponent(guest)
    const Real: Component = (first ? lazyReal : loadedComponent) as Component
    const Guest: Component = (first ? loadedComponent : lazyGuest) as Component
    return { default: defineComponent({ name: 'GuestGate', setup: () => () => h(store.active ? Guest : Real) }) }
  }
}
