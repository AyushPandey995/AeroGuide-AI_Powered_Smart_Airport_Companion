export default function StatusMessage({ resource, loading, empty }) {
  if (resource.status === 'loading') return <p className="muted" role="status">{loading}</p>
  if (resource.status === 'error') {
    return <div className="status-error" role="alert">
      <p>{resource.message}</p>
      <button type="button" onClick={resource.retry}>Retry</button>
    </div>
  }
  if (empty && resource.status === 'ready' && resource.data.length === 0) {
    return <p className="muted" role="status">{empty}</p>
  }
  return null
}
