// desktop/src/api/santicodeOAuth.ts

import { api, getBaseUrl } from './client'

export type SantiCodeOAuthStatus =
  | { loggedIn: false }
  | {
      loggedIn: true
      expiresAt: number | null
      scopes: string[]
      subscriptionType: 'pro' | 'max' | 'team' | 'enterprise' | null
    }

function currentServerPort(): number {
  const port = new URL(getBaseUrl()).port
  const parsed = Number.parseInt(port, 10)
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`Cannot determine server port from baseUrl: ${getBaseUrl()}`)
  }
  return parsed
}

export const santicodeOAuthApi = {
  start() {
    return api.post<{ authorizeUrl: string; state: string }>(
      '/api/santicode-oauth/start',
      { serverPort: currentServerPort() },
    )
  },

  status() {
    return api.get<SantiCodeOAuthStatus>('/api/santicode-oauth')
  },

  logout() {
    return api.delete<{ ok: true }>('/api/santicode-oauth')
  },
}
