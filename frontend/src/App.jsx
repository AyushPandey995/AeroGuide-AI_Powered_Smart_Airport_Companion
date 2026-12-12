import { useEffect, useState } from 'react'

const healthUrl = 'http://127.0.0.1:8000/api/health'

export default function App() {
  const [apiStatus, setApiStatus] = useState('Checking API connection…')

  useEffect(() => {
    const controller = new AbortController()

    async function checkApi() {
      try {
        const response = await fetch(healthUrl, { signal: controller.signal })
        if (!response.ok) {
          throw new Error('Health check failed')
        }
        const health = await response.json()
        setApiStatus(health.status === 'ok' ? 'API connected' : 'API unavailable')
      } catch {
        if (!controller.signal.aborted) {
          setApiStatus('API unavailable')
        }
      }
    }

    checkApi()
    return () => controller.abort()
  }, [])

  return (
    <main className="grid min-h-screen place-items-center bg-slate-50 px-6 text-center text-slate-900">
      <div>
        <h1 className="text-5xl font-bold tracking-tight">AeroGuide</h1>
        <p className="mt-3 text-slate-600" role="status">{apiStatus}</p>
      </div>
    </main>
  )
}
