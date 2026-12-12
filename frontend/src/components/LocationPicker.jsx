import { useState } from 'react'

export default function LocationPicker({ id, label, options, selected, onSelect }) {
  const [query, setQuery] = useState('')
  const words = query.trim().toLowerCase().split(/\s+/)
  const matching = options.filter((option) =>
    words.every((word) => `${option.label} ${option.category ?? ''}`.toLowerCase().includes(word)))
  const facilities = matching.filter((option) => option.category)
  const points = matching.filter((option) => !option.category)
  const labelFor = (option) => [
    option.label, option.category, option.node.access_zone === 'screened' ? 'Screened area' : null,
  ].filter(Boolean).join(' · ')

  return <div className="location-picker">
    <label htmlFor={id}>{label}</label>
    <input
      id={`${id}-search`} type="search" placeholder="Search name or category"
      aria-label={`Search ${label.toLowerCase()}`} value={query}
      onChange={(event) => setQuery(event.target.value)}
    />
    <select id={id} value={selected?.key ?? ''} onChange={(event) => {
      onSelect(options.find((option) => option.key === event.target.value) ?? null)
      setQuery('')
    }}>
      <option value="">Choose {label.toLowerCase()}</option>
      {selected && !matching.some((option) => option.key === selected.key) &&
        <option value={selected.key}>{labelFor(selected)}</option>}
      {!!facilities.length && <optgroup label="Facilities">
        {facilities.map((option) => <option key={option.key} value={option.key}>{labelFor(option)}</option>)}
      </optgroup>}
      {!!points.length && <optgroup label="Other map points">
        {points.map((option) => <option key={option.key} value={option.key}>{labelFor(option)}</option>)}
      </optgroup>}
    </select>
    {query.trim() && !matching.length && <p className="muted" role="status">No matching locations.</p>}
  </div>
}
