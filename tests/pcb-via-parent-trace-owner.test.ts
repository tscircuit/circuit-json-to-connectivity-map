import { expect, test } from "bun:test"
import type { AnyCircuitElement } from "circuit-json"
import { getFullConnectivityMapFromCircuitJson } from "../src/getFullConnectivityMapFromCircuitJson"

test("resolves pcb_via ownership through declared trace source owners without shadowing port owners", () => {
  const unownedViaCircuit: AnyCircuitElement[] = [
    { type: "pcb_trace", pcb_trace_id: "unowned_trace", route: [] },
    {
      type: "pcb_via",
      pcb_via_id: "via_unowned",
      pcb_trace_id: "unowned_trace",
      x: 0,
      y: 0,
      hole_diameter: 0.3,
      outer_diameter: 0.6,
      layers: ["top", "bottom"],
    },
  ]
  const unownedMap = getFullConnectivityMapFromCircuitJson(unownedViaCircuit)
  expect(unownedMap.getNetConnectedToId("unowned_trace")).toBeUndefined()
  expect(unownedMap.getNetConnectedToId("via_unowned")).toBeUndefined()

  const manualViaShadowedCircuit: AnyCircuitElement[] = [
    {
      type: "source_net",
      source_net_id: "gnd",
      name: "GND",
      member_source_group_ids: [],
    },
    {
      type: "source_manually_placed_via",
      source_manually_placed_via_id: "via_src",
      source_net_id: "gnd",
      source_group_id: "board",
    },
    {
      type: "source_port",
      source_port_id: "via_top",
      source_component_id: "via_src",
      name: "top",
    },
    {
      type: "source_port",
      source_port_id: "via_bottom",
      source_component_id: "via_src",
      name: "bottom",
    },
    {
      type: "pcb_port",
      pcb_port_id: "pcb_top",
      source_port_id: "via_top",
      x: 0,
      y: 0,
      layers: ["top"],
    },
    {
      type: "pcb_port",
      pcb_port_id: "pcb_bottom",
      source_port_id: "via_bottom",
      x: 0,
      y: 0,
      layers: ["bottom"],
    },
    ...unownedViaCircuit,
  ]
  const lastElement = manualViaShadowedCircuit.at(-1)
  if (lastElement?.type === "pcb_via") {
    lastElement.pcb_port_ids = ["pcb_top", "pcb_bottom"]
  }
  const manualViaMap = getFullConnectivityMapFromCircuitJson(
    manualViaShadowedCircuit,
  )
  expect(manualViaMap.areIdsConnected("via_unowned", "gnd")).toBe(true)
})
