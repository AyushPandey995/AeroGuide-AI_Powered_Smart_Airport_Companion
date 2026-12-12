const base = (import.meta.env?.VITE_API_BASE_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '')

async function request(path, { signal, method = 'GET', payload } = {}) {
  let response
  try {
    response = await fetch(base + '/api/auth' + path, {
      method, signal, credentials: 'include', cache: 'no-store',
      ...(method === 'POST' && { headers: {
        'X-AeroGuide-Request': '1', ...(payload && { 'Content-Type': 'application/json' }),
      } }),
      ...(payload && { body: JSON.stringify(payload) }),
    })
  } catch (error) {
    if (signal?.aborted) throw error
    throw new Error('Could not reach account services. Check that the backend is running.')
  }
  if (response.status === 204) return null
  if (response.status === 401 && path === '/me') return null
  const data = await response.json().catch(() => null)
  if (response.ok && data?.user && Number.isFinite(data.expires_at)) return data
  const messages = {
    INVALID_INPUT: 'Check the highlighted fields and try again.',
    INVALID_CREDENTIALS: 'Email or password is incorrect.',
    REGISTRATION_CONFLICT: 'Could not create this account. Try signing in or use a different email.',
    RATE_LIMITED: 'Too many authentication requests. Try again in a minute.',
    UNTRUSTED_REQUEST: 'Open AeroGuide at http://127.0.0.1:5173 and try again.',
  }
  const code = data?.error?.code
  const error = new Error(Object.hasOwn(messages, code) ? messages[code] : 'Account services are temporarily unavailable.')
  if (code === 'INVALID_INPUT' && ['email', 'full_name', 'password'].includes(data.error.field)) {
    error.field = data.error.field
  }
  throw error
}

export const authApi = {
  me: (signal) => request('/me', { signal }),
  submit: (mode, payload, signal) => request('/' + mode, { method: 'POST', payload, signal }),
  logout: (signal) => request('/logout', { method: 'POST', signal }),
}
