import { useRef } from 'react'
import { quickFacilityGroups, sameChoice } from '../services/facilitySearch.js'
import FinderIcon from './FinderIcon.jsx'
import StatusMessage from './StatusMessage.jsx'

export default function FacilityCategoryPicker({ resource, categories, choice, query, onQuery, onChoose }) {
  const all = useRef(null)
  const groups = quickFacilityGroups.filter(({ name }) => categories.some((category) => category.group === name))
  const matches = categories.filter(({ name }) => name.toLowerCase().includes(query.trim().toLowerCase()))
  const chosenCategory = categories.find(({ id }) => choice?.kind === 'category' && id === choice.id)
  const selected = choice?.kind === 'group' ? choice.id : chosenCategory?.name

  function chooseCategory(id) {
    onChoose({ kind: 'category', id })
    onQuery('')
    all.current.open = false
    all.current.querySelector('summary').focus()
  }

  return <section className="finder-section" aria-labelledby="finder-category-title">
    <h2 id="finder-category-title">2. What are you looking for?</h2>
    <StatusMessage resource={resource} loading="Loading categories…" empty="No public facility categories are available." />
    {!!groups.length && <div className="finder-category-grid">
      {groups.map(({ name, icon }) => <button key={name} type="button" className="finder-category-card"
        aria-pressed={sameChoice(choice, { kind: 'group', id: name })} onClick={() => onChoose({ kind: 'group', id: name })}>
        <FinderIcon name={icon} /><span>{name}</span>
        {choice?.kind === 'group' && choice.id === name && <span className="finder-card-check"><FinderIcon name="check" /></span>}
      </button>)}
    </div>}
    {!!categories.length && <details className="facility-category-list finder-disclosure" ref={all}>
      <summary>
        <FinderIcon name="all" /><span>View all categories{chosenCategory && <small>{chosenCategory.name}</small>}</span>
        <FinderIcon name="chevron" />
      </summary>
      <div className="finder-disclosure-body">
        <label className="field">Search categories
          <input id="facility-category-search" type="search" value={query} onChange={(event) => onQuery(event.target.value)} />
        </label>
        <div className="facility-group-buttons">
          {matches.map(({ id, name }) => <button key={id} type="button"
            aria-pressed={sameChoice(choice, { kind: 'category', id })} onClick={() => chooseCategory(id)}>{name}</button>)}
        </div>
        {!matches.length && <p className="muted" role="status">No matching categories.</p>}
      </div>
    </details>}
    <p className="muted" role="status">{selected ? `Selected: ${selected}` : 'Choose a category to search.'}</p>
  </section>
}
