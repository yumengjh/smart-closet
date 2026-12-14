import type { BuildInfo, ServerInfo } from '../domain/app-version'
import { apiUrl } from './urls'
import { usingMocks } from './api'
import { clientFetch } from './clientFetch'

/** Injected by vite.config.ts at build time. */
export const webBuild: BuildInfo = { version: __APP_VERSION__, commit: __APP_COMMIT__, builtAt: __APP_BUILT_AT__ }

/** Reachability from the public /api/health (no version since #192); null when it cannot be reached. */
export async function serverBuild(): Promise<ServerInfo | null> {
  if (usingMocks) return { version: 'mock' }
  try {
    const response = await clientFetch(apiUrl('/api/health'), { credentials: 'include' })
    return response.ok ? await response.json() as ServerInfo : null
  } catch { return null }
}
