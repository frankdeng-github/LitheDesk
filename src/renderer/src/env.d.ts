/// <reference types="vite/client" />

import type { LitheDeskApi } from '@shared/ipc'

declare global {
  interface Window {
    litheDesk: LitheDeskApi
  }
}

export {}
