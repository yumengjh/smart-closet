import { request } from '../services/api'
import type { Prepared } from '../tryon/api'
import type { PlayList } from './plays'

export type PlayPrepared = { id: string; revision: number; playId: string; name: string; prompt: string; restoreFace: boolean; selfPhoto: boolean; expiresAtMs: number }
export type SelfPhoto = { id: string; expiresAtMs: number }

export const mirrorApi = {
  plays: () => request<PlayList>('/api/mirror/plays'),
  photo: (blob: Blob) => { const form = new FormData(); form.append('file', blob, 'me.jpg'); return request<SelfPhoto>('/api/mirror/photos', { method: 'POST', body: form }) },
  prepare: (playId: string, photoId?: string) => request<PlayPrepared>('/api/mirror/preparations', { method: 'POST', body: JSON.stringify({ playId, photoId }) }),
}
/** 实时试穿的会话只认“准备”：玩法带着自己的提示词，没有衣物。 */
export const asPrepared = (p: PlayPrepared): Prepared => ({ id: p.id, revision: p.revision, items: [], previewUrl: '', expiresAtMs: p.expiresAtMs, prompt: p.prompt, faceRestoration: p.restoreFace })
