import type { ObjectDirective } from 'vue'
import '../styles/image-loading.css'

type ImageState = { load: () => void; error: () => void; source: string }
const images = new WeakMap<HTMLImageElement, ImageState>()

function source(image: HTMLImageElement) {
  return `${image.getAttribute('src') || ''}\n${image.getAttribute('srcset') || ''}`
}

function sync(image: HTMLImageElement) {
  const state = images.get(image)!
  state.source = source(image)
  const hasSource = Boolean(image.getAttribute('src') || image.getAttribute('srcset'))
  image.classList.toggle('image-loading', hasSource && !image.complete)
  image.classList.toggle('image-failed', hasSource && image.complete && !image.naturalWidth)
}

export const imageLoading: ObjectDirective<HTMLImageElement> = {
  mounted(image) {
    const load = () => { image.classList.remove('image-loading', 'image-failed') }
    const error = () => { image.classList.remove('image-loading'); image.classList.add('image-failed') }
    images.set(image, { load, error, source: '' })
    image.addEventListener('load', load)
    image.addEventListener('error', error)
    sync(image)
  },
  updated(image) {
    if (images.get(image)?.source !== source(image)) sync(image)
  },
  beforeUnmount(image) {
    const state = images.get(image)
    if (!state) return
    image.removeEventListener('load', state.load)
    image.removeEventListener('error', state.error)
    images.delete(image)
  },
}
