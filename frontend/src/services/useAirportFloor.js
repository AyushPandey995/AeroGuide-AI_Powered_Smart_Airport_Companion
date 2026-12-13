import { useCallback } from 'react'
import { airportApi } from './airportApi.js'
import { useResource } from './useResource.js'

const selectValid = (options, id) => options?.find((item) => item.id === id) ?? (options?.length === 1 ? options[0] : null)

export function useAirportFloor(airportId, terminalId, floorId) {
  const loadTerminals = useCallback((signal) => airportApi.terminals(airportId, signal), [airportId])
  const terminals = useResource(airportId, loadTerminals)
  const terminal = selectValid(terminals.data, terminalId)
  const terminalKey = terminal?.id
  const loadFloors = useCallback((signal) => airportApi.floors(airportId, terminalKey, signal), [airportId, terminalKey])
  const floors = useResource(terminalKey && JSON.stringify([airportId, terminalKey]), loadFloors)
  const floor = selectValid(floors.data, floorId)
  return { terminals, terminal, floors, floor }
}
