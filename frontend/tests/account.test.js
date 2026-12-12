import assert from 'node:assert/strict'
import test from 'node:test'
import { accountPath, guestPreference, resolvedAccount, saveGuestPreference, validateAccountForm } from '../src/services/accountState.js'

test('the guest preference stores only a flag and survives reload', () => {
  const values = new Map()
  const storage = { localStorage: { getItem: (key) => values.get(key), setItem: (...args) => values.set(...args),
    removeItem: (key) => values.delete(key) } }
  assert.equal(guestPreference(storage), false)
  saveGuestPreference(true, storage)
  assert.equal(guestPreference(storage), true)
  assert.deepEqual([...values], [['aeroguide.guest', '1']])
  saveGuestPreference(false, storage)
  assert.equal(guestPreference(storage), false)
  assert.equal(values.size, 0)
  assert.equal(guestPreference({ get localStorage() { throw new Error('disabled') } }), false)
})

test('server session wins over the guest flag and missing session becomes guest or anonymous', () => {
  const session = { user: { id: 'u', full_name: 'Test User', email: 'test@example.test' }, expires_at: 123 }
  assert.deepEqual(resolvedAccount(session, true), { kind: 'authenticated', ...session })
  assert.deepEqual(resolvedAccount(null, true), { kind: 'guest' })
  assert.deepEqual(resolvedAccount(null, false), { kind: 'anonymous' })
})

test('page guards keep profile private and preserve authorized refresh and navigation paths', () => {
  assert.equal(accountPath('/profile', 'loading'), '/profile')
  assert.equal(accountPath('/profile', 'anonymous'), '/login')
  assert.equal(accountPath('/profile', 'guest'), '/login')
  assert.equal(accountPath('/profile', 'authenticated'), '/profile')
  assert.equal(accountPath('/navigation', 'anonymous'), '/login')
  assert.equal(accountPath('/navigation', 'guest'), '/navigation')
  assert.equal(accountPath('/navigation', 'authenticated'), '/navigation')
  assert.equal(accountPath('/register', 'guest'), '/register')
  assert.equal(accountPath('/register', 'authenticated'), '/home')
  assert.equal(accountPath('/', 'guest'), '/home')
})

test('registration normalizes identity, preserves passwords and rejects invalid fields', () => {
  const password = ' ' + '🛫'.repeat(64) + ' '
  const fields = { full_name: '  Demo User ', email: '  HELLO@example.test ', password, confirm: password }
  assert.deepEqual(validateAccountForm('register', fields), {
    errors: {}, payload: { full_name: 'Demo User', email: 'hello@example.test', password },
  })
  const invalid = validateAccountForm('register', { full_name: ' ', email: 'bad', password: 'x', confirm: 'y' })
  assert.deepEqual(Object.keys(invalid.errors), ['full_name', 'email', 'password', 'confirm'])
  assert.ok(validateAccountForm('register', { ...fields, password: '🛫'.repeat(257) }).errors.password)
  assert.deepEqual(validateAccountForm('login', { email: fields.email, password: 'x' }).errors, {})
})
