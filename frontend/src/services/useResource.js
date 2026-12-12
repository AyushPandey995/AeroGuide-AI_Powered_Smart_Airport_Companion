import { useEffect, useState } from 'react'

const idle = { status: 'idle' }
const loading = { status: 'loading' }

export function useResource(key, load) {
  const [revision, setRevision] = useState(0)
  const [result, setResult] = useState(idle)

  useEffect(() => {
    if (!key) return
    const controller = new AbortController()
    // Commit only from the live request, even if a response arrives after abort.
    load(controller.signal).then((data) => {
      if (!controller.signal.aborted) setResult({ key, revision, status: 'ready', data })
    }).catch((error) => {
      if (!controller.signal.aborted) setResult({ key, revision, status: 'error', message: error.message })
    })
    return () => controller.abort()
  }, [key, revision, load])

  const state = !key ? idle : result.key === key && result.revision === revision ? result : loading
  return { ...state, retry: () => setRevision((current) => current + 1) }
}
