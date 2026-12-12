import { useCallback, useEffect, useRef, useState } from 'react'
import { authApi } from './authApi.js'
import { guestPreference, resolvedAccount, saveGuestPreference } from './accountState.js'

export function useAccount() {
  const [account, setAccount] = useState({ kind: 'loading' })
  const active = useRef(null)
  const guest = useRef(guestPreference())
  const begin = useCallback((mutation) => {
    active.current?.controller.abort()
    const operation = { controller: new AbortController(), mutation }
    active.current = operation
    return operation
  }, [])

  const check = useCallback(async (blocking) => {
    if (active.current?.mutation) return
    const operation = begin(false)
    if (blocking) setAccount({ kind: 'loading' })
    try {
      const session = await authApi.me(operation.controller.signal)
      if (active.current === operation) {
        if (session) {
          guest.current = false
          saveGuestPreference(false)
        }
        setAccount(resolvedAccount(session, guest.current))
      }
    } catch (error) {
      if (blocking && active.current === operation) {
        setAccount(guest.current ? resolvedAccount(null, true) : { kind: 'error', message: error.message })
      }
    } finally {
      if (active.current === operation) active.current = null
    }
  }, [begin])

  useEffect(() => {
    void check(true)
    return () => {
      active.current?.controller.abort()
      active.current = null
    }
  }, [check])

  useEffect(() => {
    if (account.kind !== 'authenticated') return
    const refresh = () => { if (document.visibilityState === 'visible') void check(false) }
    const expiration = window.setTimeout(() => {
      if (!active.current?.mutation) {
        active.current?.controller.abort()
        active.current = null
        setAccount({ kind: 'anonymous' })
      }
      // A pending login or logout resolves its own state.
    }, Math.max(0, account.expires_at * 1000 - Date.now()))
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearTimeout(expiration)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [account, check])

  function enterGuest() {
    if (active.current?.mutation) return false
    active.current?.controller.abort()
    active.current = null
    guest.current = true
    saveGuestPreference(true)
    setAccount(resolvedAccount(null, true))
    return true
  }

  async function submit(mode, payload) {
    if (active.current?.mutation) return false
    const operation = begin(true)
    try {
      const session = await authApi.submit(mode, payload, operation.controller.signal)
      if (active.current !== operation) return false
      guest.current = false
      saveGuestPreference(false)
      setAccount(resolvedAccount(session, false))
      return true
    } finally {
      if (active.current === operation) active.current = null
    }
  }

  async function logout() {
    if (active.current?.mutation) return false
    const operation = begin(true)
    try {
      await authApi.logout(operation.controller.signal)
      if (active.current !== operation) return false
      guest.current = false
      saveGuestPreference(false)
      setAccount(resolvedAccount(null, false))
      return true
    } catch (error) {
      if (active.current === operation && account.expires_at * 1000 <= Date.now()) {
        setAccount({ kind: 'anonymous' })
      }
      throw error
    } finally {
      if (active.current === operation) active.current = null
    }
  }

  return { account, enterGuest, submit, logout, retry: () => check(true) }
}
