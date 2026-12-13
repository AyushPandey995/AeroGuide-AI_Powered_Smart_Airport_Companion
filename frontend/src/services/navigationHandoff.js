import { passengerLocations } from '../components/map/schematic.js'

export async function resolveHandoff(intent, api, signal) {
  async function options({ terminalId, floorId }) {
    const [nodes, facilities] = await Promise.all([
      api.nodes(intent.airportId, terminalId, floorId, signal),
      api.facilities(intent.airportId, terminalId, floorId, signal),
    ])
    return passengerLocations({ nodes, facilities })
  }
  const { start, destination, simulation } = intent
  const startOptions = options(start)
  const sameFloor = start.terminalId === destination.terminalId && start.floorId === destination.floorId
  const [origins, targets] = await Promise.all([startOptions, sameFloor ? startOptions : options(destination)])
  const origin = origins.find((item) => item.node.id === start.nodeId && item.key === start.choiceId)
  const target = targets.find((item) => item.node.id === destination.nodeId && item.key === destination.choiceId && item.categoryId)
  const confirmedScreened = simulation.initial_screening_state === 'screened'
  if (!origin || !target ||
      (origin.node.access_zone === 'screened' ? !confirmedScreened || simulation.eligibility !== 'eligible_departure'
        : confirmedScreened) ||
      (target.node.access_zone === 'screened' && simulation.eligibility !== 'eligible_departure')) {
    throw new Error('The selected route details are no longer available.')
  }
  return { start: origin, destination: target, preference: intent.preference,
    eligibility: simulation.eligibility, confirmedScreened }
}
