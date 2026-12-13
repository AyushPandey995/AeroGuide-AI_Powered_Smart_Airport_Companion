const emailPattern = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/
const guestKey = 'aeroguide.guest'

export function guestPreference(storage = globalThis) {
  try { return storage.localStorage.getItem(guestKey) === '1' } catch { return false }
}

export function saveGuestPreference(value, storage = globalThis) {
  try {
    if (value) storage.localStorage.setItem(guestKey, '1')
    else storage.localStorage.removeItem(guestKey)
  } catch {
    // The current tab can still navigate when browser storage is unavailable.
  }
}

export function resolvedAccount(session, guest) {
  return session ? { kind: 'authenticated', ...session } : { kind: guest ? 'guest' : 'anonymous' }
}

export function validateAccountForm(mode, fields) {
  const email = fields.email.trim().toLowerCase()
  const fullName = fields.full_name?.trim() ?? ''
  const password = fields.password
  const passwordLength = Array.from(password).length
  const errors = {}
  if (mode === 'register' && (!fullName || Array.from(fullName).length > 120)) {
    errors.full_name = 'Enter your full name (up to 120 characters).'
  }
  if (!emailPattern.test(email) || email.length > 254 || email.split('@')[0].length > 64) {
    errors.email = 'Enter a valid email address.'
  }
  if (mode === 'register' ? passwordLength < 15 || passwordLength > 256 : !passwordLength || passwordLength > 256) {
    errors.password = mode === 'register' ? 'Use 15 to 256 characters.' : 'Enter your password.'
  }
  if (mode === 'register' && password !== fields.confirm) errors.confirm = 'The passwords do not match.'
  return {
    errors,
    payload: mode === 'register' ? { full_name: fullName, email, password } : { email, password },
  }
}

const paths = new Set(['/login', '/register', '/home', '/navigation', '/facilities', '/profile'])

export function accountPath(path, kind) {
  if (kind === 'loading') return path
  if (kind === 'anonymous' || kind === 'error') return path === '/register' ? path : '/login'
  if (path === '/login' || path === '/register') return kind === 'guest' ? path : '/home'
  if (path === '/profile' && kind !== 'authenticated') return '/login'
  return paths.has(path) ? path : '/home'
}
