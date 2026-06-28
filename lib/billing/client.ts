export async function authFetch(input: RequestInfo | URL, init: RequestInit = {}, token: string) {
  const headers = new Headers(init.headers)
  headers.set('Authorization', `Bearer ${token}`)
  if (!headers.has('Content-Type') && init.body) headers.set('Content-Type', 'application/json')
  return fetch(input, { ...init, headers })
}
