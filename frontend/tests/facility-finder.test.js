import assert from 'node:assert/strict'
import test from 'node:test'

import { accountPath } from '../src/services/accountState.js'
import {
  buildHandoff, categoryIds, emptySearch, formatFacilityTime, groupFacilityCategories, matchingLocations,
  nextLocationIndex, outcomeHeading, searchReducer, simulationFor, simulationLabel, validStartingLocation,
} from '../src/services/facilitySearch.js'
import { resolveHandoff } from '../src/services/navigationHandoff.js'

const draft = { eligibility: 'landside_only', confirmedScreened: false, start: null }
const landside = { key: 'start', node: { id: 'start', airport_id: 'airport', floor_id: 'floor', access_zone: 'landside' } }
const screened = { key: 'secure', node: { id: 'secure', floor_id: 'upper', access_zone: 'screened' } }
const result = (id) => ({ facility_id: id })
const page = (results, offset = 0) => ({ outcome: 'ok', results, offset, limit: 5, total_reachable: 8,
  has_more: offset === 0, warnings: [] })

test('category groups submit only airport-supported IDs, including ungrouped individual categories', () => {
  const catalog = [{ id: 'washroom-men', group: 'Washrooms' }, { id: 'washroom-accessible', group: 'Washrooms' },
    { id: 'new-local-category', group: 'Other facilities' }]
  assert.deepEqual(categoryIds({ kind: 'group', id: 'Washrooms' }, catalog), ['washroom-men', 'washroom-accessible'])
  assert.deepEqual(categoryIds({ kind: 'category', id: 'new-local-category' }, catalog), ['new-local-category'])
  assert.deepEqual(categoryIds({ kind: 'group', id: 'Food and shops' }, catalog), [])
})

test('quick cards regroup actual categories without dropping other catalog choices', () => {
  const catalog = groupFacilityCategories([
    { id: 'charging', name: 'Charging station' }, { id: 'first-aid', name: 'First-aid centre' },
    { id: 'atm', name: 'ATM' }, { id: 'boarding-gate', name: 'Boarding gate' },
    { id: 'custom', name: 'Custom facility' },
  ])
  for (const [group, id] of [['Charging stations', 'charging'], ['Medical assistance', 'first-aid'], ['Banking', 'atm']]) {
    assert.deepEqual(categoryIds({ kind: 'group', id: group }, catalog), [id])
  }
  assert.deepEqual(categoryIds({ kind: 'category', id: 'boarding-gate' }, catalog), ['boarding-gate'])
  assert.deepEqual(categoryIds({ kind: 'category', id: 'custom' }, catalog), ['custom'])
})

test('the unified location picker searches labels and categories and moves through matching choices', () => {
  const options = [{ key: 'facility-id', label: 'Passenger Entrance A', category: 'Entrance' },
    { key: 'node-id', label: 'West Junction' }, { key: 'charging-id', label: 'Station B', category: 'Charging' }]
  assert.deepEqual(matchingLocations(options, ' A  PASSENGER ').map(({ key }) => key), ['facility-id'])
  assert.deepEqual(matchingLocations(options, 'junction WEST').map(({ key }) => key), ['node-id'])
  assert.deepEqual(matchingLocations(options, 'charging b').map(({ key }) => key), ['charging-id'])
  assert.deepEqual(matchingLocations(options, 'unknown'), [])
  assert.deepEqual([nextLocationIndex(-1, 1, 3), nextLocationIndex(-1, -1, 3),
    nextLocationIndex(2, 1, 3), nextLocationIndex(0, -1, 3), nextLocationIndex(0, 1, 0)], [0, 2, 0, 2, -1])
})

test('simulation label and request state use the same valid values', () => {
  const eligible = { ...draft, start: screened, eligibility: 'eligible_departure' }
  assert.equal(validStartingLocation(draft), false)
  assert.equal(validStartingLocation({ ...draft, start: landside }), true)
  assert.equal(validStartingLocation({ ...draft, start: screened, confirmedScreened: true }), false)
  assert.equal(validStartingLocation(eligible), false)
  assert.deepEqual(simulationFor(eligible), { eligibility: 'eligible_departure', initial_screening_state: 'unscreened' })
  assert.equal(simulationLabel(simulationFor(draft)), 'Landside only · Unscreened')
  assert.equal(simulationLabel(simulationFor(eligible)), 'Eligible departure · Unscreened')
  assert.equal(validStartingLocation({ ...eligible, confirmedScreened: true }), true)
  assert.equal(simulationLabel(simulationFor({ ...eligible, confirmedScreened: true })), 'Eligible departure · Screened')
})

test('result reductions preserve rank, deduplicate pages and reject stale search and pagination', () => {
  const first = searchReducer(emptySearch, { type: 'start', token: 1, offset: 0 })
  const ranked = searchReducer(first, { type: 'success', token: 1, page: page([result('b'), result('a')]) })
  assert.equal(first.status, 'loading')
  assert.equal(ranked.nextOffset, 5)
  const next = searchReducer(ranked, { type: 'start', token: 2, offset: 5 })
  const paged = searchReducer(next, { type: 'success', token: 2, page: page([result('a'), result('c')], 5) })
  assert.deepEqual(paged.results, [result('b'), result('a'), result('c')])
  const cleared = searchReducer(next, { type: 'clear' })
  assert.equal(searchReducer(cleared, { type: 'success', token: 2, page: page([result('old')], 5) }), emptySearch)
  const replacement = searchReducer(cleared, { type: 'start', token: 3, offset: 0 })
  assert.equal(searchReducer(replacement, { type: 'success', token: 1, page: page([result('old')]) }), replacement)
})

test('empty outcomes, errors and retry offsets are distinct and do not carry simulation edits', () => {
  const pending = searchReducer(emptySearch, { type: 'start', token: 1, offset: 0 })
  for (const outcome of ['no_matching_facilities', 'no_reachable_facilities']) {
    const empty = searchReducer(pending, { type: 'success', token: 1, page: { ...page([]), outcome, has_more: false } })
    assert.equal(empty.outcome, outcome)
    assert.equal(empty.simulation, undefined)
    assert.equal(searchReducer(empty, { type: 'clear' }).outcome, undefined)
  }
  assert.notEqual(outcomeHeading.no_matching_facilities, outcomeHeading.no_reachable_facilities)
  const more = searchReducer({ ...pending, results: [result('first')] }, { type: 'start', token: 2, offset: 5 })
  const error = searchReducer(more, { type: 'error', token: 2, error: { retryable: true } })
  assert.equal(error.outcome, undefined)
  assert.equal(error.offset, 5)
  assert.equal(error.error.retryable, true)
})

test('zero route cost and estimated times have distinct presentation', () => {
  assert.equal(formatFacilityTime(0), 'Already here')
  assert.equal(formatFacilityTime(55), '55 sec estimated')
  assert.equal(formatFacilityTime(340), '5 min 40 sec estimated')
})

test('handoff resolves selected facility identity and rejects invalid endpoints without calculating a route', async () => {
  const facility = { facility_id: 'second', node_id: 'secure', terminal_id: 't2', floor_id: 'upper' }
  const simulation = { eligibility: 'eligible_departure', initial_screening_state: 'unscreened' }
  const intent = buildHandoff('airport', landside, 't1', facility, 'fastest', simulation)
  const reads = []
  const api = {
    nodes: async (airport, terminal, floor) => {
      reads.push([airport, terminal, floor])
      return [floor === 'floor' ? landside.node : screened.node]
    },
    facilities: async (_, __, floor) => floor === 'floor' ? [] : [
      { id: 'first', node_id: 'secure', category_id: 'charging', name: 'First', access_zone: 'screened' },
      { id: 'second', node_id: 'secure', category_id: 'charging', name: 'Selected', access_zone: 'screened' },
    ],
  }
  const resolved = await resolveHandoff(intent, api)
  assert.deepEqual(reads, [['airport', 't1', 'floor'], ['airport', 't2', 'upper']])
  assert.equal(resolved.destination.label, 'Selected')
  assert.equal(resolved.eligibility, simulation.eligibility)
  await assert.rejects(resolveHandoff({ ...intent, destination: { ...intent.destination, choiceId: 'missing' } }, api))
  await assert.rejects(resolveHandoff({ ...intent, simulation: simulationFor(draft) }, api))
})

test('guests and authenticated users can both open the finder without changing screening defaults', () => {
  assert.equal(accountPath('/facilities', 'guest'), '/facilities')
  assert.equal(accountPath('/facilities', 'authenticated'), '/facilities')
  assert.equal(accountPath('/facilities', 'anonymous'), '/login')
  assert.equal(simulationLabel(simulationFor(draft)), 'Landside only · Unscreened')
})
