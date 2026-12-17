import { useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { facilityIcon } from './map/facilityIcons.js'
import { facilityInformation, fallbackAlt, menuNotice } from '../data/facilities/catalogue.js'
import { floorLabel } from '../services/floorLabel.js'

const photos = import.meta.glob('../assets/facilities/*/*.webp', { eager: true, query: '?url', import: 'default' })
const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })
const mobileQuery = '(max-width: 760px)'
const isMobile = () => window.matchMedia(mobileQuery).matches

function subscribeToViewport(onChange) {
  const media = window.matchMedia(mobileQuery)
  media.addEventListener('change', onChange)
  return () => media.removeEventListener('change', onChange)
}

function Pictogram({ appearance, label }) {
  return <span className={`legend-symbol tone-${appearance.tone}`}>
    <svg viewBox="0 0 24 24" role={label ? 'img' : undefined} aria-label={label}
      aria-hidden={label ? undefined : true} focusable="false"><path d={appearance.path} /></svg>
  </span>
}

function FacilityImage({ image, appearance, label, compact = false }) {
  const [failed, setFailed] = useState(false)
  const source = image.path && photos[`../assets/facilities/${image.path}`]
  const showPhoto = Boolean(source && !failed)
  return <figure className={`facility-photo${compact ? ' facility-photo-small' : ''}`}>
    {showPhoto
      ? <img src={source} alt={image.alt} loading="lazy" decoding="async" onError={() => setFailed(true)} />
      : <div className="facility-illustration">
        <Pictogram appearance={image.pathData ? { ...appearance, path: image.pathData } : appearance}
          label={image.path ? (compact ? `Illustration of ${label.toLowerCase()}` : fallbackAlt(label)) : image.alt} />
      </div>}
    <figcaption>
      {showPhoto ? <>Representative image{image.context && ` · ${image.context}`}
        <span className="facility-credit">
          <a href={image.sourceUrl} target="_blank" rel="noreferrer">
            {image.creditTitle ? `${image.creditTitle} from Wikimedia Commons by ${image.creator}` : `${image.creator} · source`}
          </a>
          {' · '}<a href={image.licenseUrl} target="_blank" rel="noreferrer">{image.license}</a>
          {image.modifications && <> · {image.modifications}</>}
        </span>
      </> : compact ? 'Menu illustration' : 'Category illustration'}
    </figcaption>
  </figure>
}

function FacilityRating({ rating }) {
  return <p className="facility-rating">
    <span className="facility-stars" aria-hidden="true">
      <span>★★★★★</span><span style={{ width: `${rating.value / 5 * 100}%` }}>★★★★★</span>
    </span>
    <span aria-hidden="true">{rating.value.toFixed(1)} / 5</span>
    <span className="sr-only">{rating.value.toFixed(1)} out of 5 stars</span>
    <strong>{rating.label}</strong>
  </p>
}

function FacilityMenu({ detail, appearance }) {
  return <section className="facility-menu">
    <h3>{detail.menuTitle}</h3>
    <p className="muted">{menuNotice}</p>
    <ul className="facility-menu-list">
      {detail.menu.map((item) => <li key={item.id}>
        <div className="facility-menu-item">
          <div><h4>{item.name}</h4><p>{item.description}</p></div>
          <strong>{inr.format(item.price)}</strong>
        </div>
        <FacilityImage image={item.image} label={item.name} appearance={appearance} compact />
      </li>)}
    </ul>
    <details className="facility-menu-card">
      <summary>Open sample menu card</summary>
      <p>{menuNotice}</p>
      <dl>{detail.menu.map((item) => <div key={item.id}>
        <dt>{item.name}</dt><dd>{inr.format(item.price)}</dd>
      </div>)}</dl>
    </details>
  </section>
}

export default function FacilityDetailsPanel({ facility, onClose, onNavigate, onSetStart, canNavigate = true }) {
  const { name, airportName, terminalName, floorLevel, floorName, category, categoryId, accessZone, checkpointRequired, verification } = facility
  const detail = facilityInformation(facility)
  const appearance = facilityIcon(categoryId)
  const mobile = useSyncExternalStore(subscribeToViewport, isMobile)
  const titleId = useId()
  const surface = useRef(null)
  const close = useRef(null)

  useLayoutEffect(() => {
    const panel = surface.current
    if (mobile) panel.showModal()
    close.current.focus({ preventScroll: true })
    return () => { if (mobile && panel.open) panel.close() }
  }, [mobile])

  const content = <>
    <header className="facility-details-header">
      <Pictogram appearance={appearance} />
      <div><h3 id={titleId}>{name}</h3><p className="muted">{category}</p></div>
      <button ref={close} className="facility-details-close" type="button"
        aria-label="Close location details" onClick={onClose}>×</button>
    </header>
    <div className="facility-details-body">
      <p className="muted">{[airportName, terminalName, floorLabel(floorLevel, floorName)].filter(Boolean).join(' · ')}</p>
      <p>{detail.description}</p>
      {verification === 'illustrative' && <p className="muted">Academic demonstration facility</p>}
      {accessZone === 'screened' && <p className="warning-text">Screened area in the passenger simulation.</p>}
      {checkpointRequired && <p className="warning-text">This result requires a simulated checkpoint.</p>}
      {detail.rating && <FacilityRating rating={detail.rating} />}
      {detail.images.map((image) => <FacilityImage key={image.id || image.alt} image={image} label={category} appearance={appearance} />)}
      {!!detail.menu.length && <FacilityMenu detail={detail} appearance={appearance} />}
    </div>
    <footer className="facility-details-actions">
      {onSetStart && <button type="button" onClick={onSetStart}>Set as start</button>}
      <button type="button" className="primary" disabled={!canNavigate} onClick={onNavigate}>Navigate</button>
    </footer>
  </>
  return mobile
    ? <dialog ref={surface} className="facility-detail facility-details-panel facility-details-sheet" aria-labelledby={titleId}
      onCancel={(event) => { event.preventDefault(); onClose() }}>{content}</dialog>
    : <aside ref={surface} className="facility-detail facility-details-panel" aria-labelledby={titleId}
      onKeyDown={(event) => { if (event.key === 'Escape') { event.preventDefault(); onClose() } }}>{content}</aside>
}
