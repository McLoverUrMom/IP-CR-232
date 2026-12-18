export type State = 'online' | 'offline' | 'unknown'

async function check(url: string, signal: AbortSignal, request: typeof fetch): Promise<State> {
  try {
    const response = await request(url, { signal, cache: 'no-store', credentials: 'include' })
    const data = await response.json()
    if (response.ok && data.status === 'ok') return 'online'
    if (response.status === 503 && data.status === 'unavailable') return 'offline'
  } catch {
  }
  return 'unknown'
}

export async function getHealth(base: string, signal: AbortSignal, request = fetch) {
  const endpoint = base.replace(/\/+$/, '') + '/health'
  const [api, database] = await Promise.all([
    check(endpoint, signal, request),
    check(endpoint + '/db', signal, request),
  ])
  return { backend: api === 'unknown' ? 'offline' : api, database } as const
}
