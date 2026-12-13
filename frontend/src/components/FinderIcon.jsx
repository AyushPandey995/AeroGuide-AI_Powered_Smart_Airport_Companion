const paths = {
  location: 'M12 22s7-5.5 7-12a7 7 0 1 0-14 0c0 6.5 7 12 7 12Z M12 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z',
  search: 'm21 21-5-5 M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z',
  washroom: 'M5 12v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4 M3 12h18 M12 12V5a3 3 0 0 1 6 0v1 M8 18v3m8-3v3',
  charging: 'm13 2-9 12h7l-1 8 10-12h-8l1-8Z',
  food: 'M4 3v6a3 3 0 0 0 6 0V3 M7 3v18 M19 21V3c-3 2-4 5-4 9h4',
  shopping: 'M5 8h14l2 13H3L5 8Z M9 9V6a3 3 0 0 1 6 0v3',
  banking: 'M2 8l10-5 10 5H2Z M5 11v6m7-6v6m7-6v6 M3 20h18',
  medical: 'M9 3h6v6h6v6h-6v6H9v-6H3V9h6V3Z',
  information: 'M12 11v6m0-10v.1 M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z',
  amenities: 'M4 5v9h16v5H4v-1m4-4V9h10v5m-12 5v2m12-2v2',
  all: 'M4 4h6v6H4z m10 0h6v6h-6z M4 14h6v6H4z m10 0h6v6h-6z',
  check: 'm5 12 4 4L19 6',
  directions: 'M4 18v-3a5 5 0 0 1 5-5h10m-4-4 4 4-4 4',
  chevron: 'm6 9 6 6 6-6',
}

export default function FinderIcon({ name }) {
  return <svg className="finder-icon" viewBox="0 0 24 24" width="20" height="20" fill="none"
    stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={paths[name]} />
  </svg>
}
