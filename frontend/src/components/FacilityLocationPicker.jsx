import { useEffect, useRef, useState } from 'react'
import { matchingLocations, nextLocationIndex } from '../services/facilitySearch.js'
import FinderIcon from './FinderIcon.jsx'

const listId = 'facility-start-options'

export default function FacilityLocationPicker({ options, selected, onSelect }) {
  const [open, setOpen] = useState(false)
  const [filter, setFilter] = useState('')
  const [active, setActive] = useState(-1)
  const input = useRef(null)
  const matches = matchingLocations(options, filter)
  const highlighted = open && matches[active]
  const optionId = (index) => listId + '-' + index

  useEffect(() => {
    if (highlighted) document.getElementById(optionId(active))?.scrollIntoView({ block: 'nearest' })
  }, [active, highlighted])

  function close() {
    setOpen(false)
    setFilter('')
    setActive(-1)
  }

  function select(option) {
    onSelect(option)
    input.current.focus()
    close()
  }

  function onKeyDown(event) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      setOpen(true)
      setActive(nextLocationIndex(open ? active : -1, event.key === 'ArrowDown' ? 1 : -1, matches.length))
    } else if (open && event.key === 'Escape') {
      event.preventDefault()
      close()
    } else if (open && event.key === 'Enter') {
      event.preventDefault()
      if (highlighted) select(highlighted)
    }
  }

  return <div className="finder-location" onBlur={(event) => {
    if (!event.currentTarget.contains(event.relatedTarget)) close()
  }}>
    <label htmlFor="facility-start-search">Starting location</label>
    <div className="finder-location-control">
      <FinderIcon name="search" />
      <input ref={input} id="facility-start-search" type="text" role="combobox" autoComplete="off"
        aria-autocomplete="list" aria-expanded={open} aria-controls={listId}
        aria-activedescendant={highlighted ? optionId(active) : undefined}
        placeholder={open && selected ? selected.label : 'Search for an entrance, gate or facility'}
        value={open ? filter : selected?.label ?? ''} disabled={!options.length}
        onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onKeyDown={onKeyDown} onChange={(event) => {
          setOpen(true)
          setFilter(event.target.value)
          setActive(-1)
        }} />
      {selected && <button type="button" onClick={() => select(null)}>Clear<span className="sr-only"> starting location</span></button>}
      <button type="button" disabled={!options.length} aria-label={open ? 'Close starting locations' : 'Browse starting locations'}
        onMouseDown={(event) => event.preventDefault()} onClick={() => {
          input.current.focus()
          if (open) close()
          else setOpen(true)
        }}><FinderIcon name="chevron" /></button>
    </div>
    <div className="finder-location-popup" hidden={!open}>
      <ul id={listId} role="listbox" aria-label="Starting locations">
        {open && matches.map((option, index) => (
          <li key={option.key} id={optionId(index)} role="option" aria-selected={option.key === selected?.key}
            data-active={active === index} data-location-key={option.key}
            onMouseDown={(event) => event.preventDefault()} onClick={() => select(option)}>
            <strong>{option.label}</strong>
            <span className="muted">{option.category || 'Map point'}
              {option.node.access_zone === 'screened' ? ' · Screened area' : ''}</span>
          </li>
        ))}
      </ul>
      {open && !matches.length && <p role="status">No matching locations. Try a different name or category.</p>}
    </div>
  </div>
}
