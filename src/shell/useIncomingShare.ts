import { onMounted, onUnmounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import { message } from 'ant-design-vue'
import { isNative, onSharedImages } from '../services/native'

/**
 * 应用收到别的应用分享来的图片：放进与网页版相同的本机收件箱（public/sw.js 的 yuda-share-v1），
 * 再打开穿搭收藏，由那一页上传。没登录时先留着，登录后自动继续。
 */
export function useIncomingShare(ready: () => boolean) {
  if (!isNative()) return
  const router = useRouter()
  let waiting = 0, stop: (() => void) | undefined, gone = false
  async function open() {
    if (!waiting || !ready()) return
    const count = waiting; waiting = 0
    await router.isReady()
    void router.push({ path: '/inspirations', query: { shared: String(count) } })
  }
  async function receive(files: File[]) {
    if (!files.length) { message.info('没有收到图片，可以在鱼搭里点“存穿搭图”选图'); return }
    const inbox = await caches.open('yuda-share-v1')
    // 上一次没登录、也没取走的不再保留，避免越积越多。
    for (const key of await inbox.keys()) await inbox.delete(key)
    for (const [index, file] of files.entries()) await inbox.put(`/share-inbox/${index}`, new Response(file, { headers: { 'content-type': file.type, 'x-name': encodeURIComponent(file.name) } }))
    waiting = files.length
    // 刚启动时登录状态还没查完，等第一次路由定下来再说。
    await router.isReady()
    if (ready()) await open(); else message.info('登录后会把图片存进穿搭收藏')
  }
  watch(ready, () => { void open() })
  onMounted(async () => { const off = await onSharedImages(files => { void receive(files).catch(() => message.error('分享过来的图没有读到，请再试一次。')) }); if (gone) off(); else stop = off })
  onUnmounted(() => { gone = true; stop?.() })
}
