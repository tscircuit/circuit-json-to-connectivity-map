import { expect, test } from "bun:test"
import type { AnyCircuitElement } from "circuit-json"
import { getSourcePortConnectivityMapFromCircuitJson } from "../src"

test("connects source_manually_placed_via ports to their declared source net and trace", () => {
  const viaPorts: AnyCircuitElement[] = ["via_top", "via_bottom"].map(
    (portId) => ({
      type: "source_port",
      source_port_id: portId,
      source_component_id: "via_src",
      name: portId,
    }),
  )
  const circuitJson: AnyCircuitElement[] = [
    {
      type: "source_trace",
      source_trace_id: "trace_gnd",
      connected_source_port_ids: ["chip_gnd"],
      connected_source_net_ids: ["net_gnd"],
    },
    {
      type: "source_manually_placed_via",
      source_manually_placed_via_id: "via_src",
      source_net_id: "net_gnd",
      source_group_id: "group_1",
    },
    ...viaPorts,
  ]

  const connMap = getSourcePortConnectivityMapFromCircuitJson(circuitJson)
  expect(
    connMap.areAllIdsConnected([
      "chip_gnd",
      "net_gnd",
      "trace_gnd",
      "via_src",
      "via_top",
      "via_bottom",
    ]),
  ).toBe(true)
})
