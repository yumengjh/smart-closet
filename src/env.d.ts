/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string
  readonly VITE_USE_MOCKS?: string
  /** 'true' 只在 npm run build:app（原生应用）时设置，见 services/native.ts。 */
  readonly VITE_NATIVE?: string
}

declare const __APP_VERSION__: string
declare const __APP_COMMIT__: string
declare const __APP_BUILT_AT__: string
