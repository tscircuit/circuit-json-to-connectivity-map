import { cjuIndexed } from "@tscircuit/circuit-json-util"
import type { AnyCircuitElement } from "circuit-json"
import { ConnectivityMap } from "./ConnectivityMap"
import { findConnectedNetworks } from "./findConnectedNetworks"

export const getSourcePortConnectivityMapFromCircuitJson = (
  circuitJson: AnyCircuitElement[],
) => {
  const connections: string[][] = []
  const db = cjuIndexed([...circuitJson], {
    indexConfig: { byId: true, byType: true },
  })

  for (const element of circuitJson) {
    if (element.type === "source_trace") {
      connections.push([
        element.source_trace_id,
        ...(element.connected_source_port_ids ?? []),
        ...(element.connected_source_net_ids ?? []),
      ])
    } else if (element.type === "source_component") {
      if (element.internally_connected_source_port_ids) {
        for (const portGroup of element.internally_connected_source_port_ids) {
          connections.push(portGroup)
        }
      }
    } else if (element.type === "source_component_internal_connection") {
      connections.push([
        element.source_component_internal_connection_id,
        ...element.source_port_ids,
      ])
    } else if (element.type === "source_manually_placed_via") {
      const sourcePortIds = db.source_port
        .list({ source_component_id: element.source_manually_placed_via_id })
        .map((port) => port.source_port_id)
      connections.push(
        [
          element.source_manually_placed_via_id,
          ...sourcePortIds,
          element.source_net_id,
          element.source_trace_id,
        ].filter((id): id is string => Boolean(id)),
      )
    }
  }

  const netMap = findConnectedNetworks(connections)

  return new ConnectivityMap(netMap)
}
