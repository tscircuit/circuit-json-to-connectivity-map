import { expect, test } from "bun:test"
import type { AnyCircuitElement, PCBTrace, PcbVia } from "circuit-json"
import { PcbConnectivityMap } from "../src/PcbConnectivityMap"

// A trunk changes from top to inner1 through a via drilled through all four layers. A second
// trace ends on that via on inner2, a layer the trunk does not route on but the barrel spans.
const trunk: PCBTrace = {
  type: "pcb_trace",
  pcb_trace_id: "trunk",
  route: [
    { x: -2, y: 0, route_type: "wire", width: 0.2, layer: "top" },
    { x: 0, y: 0, route_type: "wire", width: 0.2, layer: "top" },
    { x: 0, y: 0, route_type: "via", from_layer: "top", to_layer: "inner1" },
    { x: 0, y: 0, route_type: "wire", width: 0.2, layer: "inner1" },
    { x: 2, y: 0, route_type: "wire", width: 0.2, layer: "inner1" },
  ],
}
const via: PcbVia = {
  type: "pcb_via",
  pcb_via_id: "trunk_via",
  pcb_trace_id: "trunk",
  x: 0,
  y: 0,
  outer_diameter: 0.6,
  hole_diameter: 0.3,
  layers: ["top", "inner1", "inner2", "bottom"],
}
const branch: PCBTrace = {
  type: "pcb_trace",
  pcb_trace_id: "branch",
  route: [
    { x: 0, y: -2, route_type: "wire", width: 0.2, layer: "inner2" },
    { x: 0, y: 0, route_type: "wire", width: 0.2, layer: "inner2" },
  ],
}

test("a trace ending on a via layer its trunk does not route on connects through the barrel", () => {
  const connectivityMap = new PcbConnectivityMap([
    trunk,
    via,
    branch,
  ] as AnyCircuitElement[])

  expect(connectivityMap.areTracesConnected("trunk", "branch")).toBe(true)
})

test("a blind via does not reach a trace on a layer it is not drilled through", () => {
  const connectivityMap = new PcbConnectivityMap([
    trunk,
    { ...via, layers: ["top", "inner1"] },
    branch,
  ] as AnyCircuitElement[])

  expect(connectivityMap.areTracesConnected("trunk", "branch")).toBe(false)
})
