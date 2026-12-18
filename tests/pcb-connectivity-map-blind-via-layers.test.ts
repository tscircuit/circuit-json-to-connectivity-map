import { expect, test } from "bun:test"
import type { AnyCircuitElement } from "circuit-json"
import { PcbConnectivityMap } from "../src/PcbConnectivityMap"
import circuitJsonFixture from "./assets/repro-termination-stub-on-via-barrel.json"

// The same clock and termination stub, with the via drilled only between inner3 and top: no
// barrel reaches the stub on bottom.
test("a via does not join a trace on a layer it is not drilled through", () => {
  const circuitJson = (circuitJsonFixture as AnyCircuitElement[]).map(
    (element) => {
      if (element.type !== "pcb_via") return element
      return { ...element, layers: ["inner3", "top"] }
    },
  ) as AnyCircuitElement[]
  const connectivityMap = new PcbConnectivityMap(circuitJson)

  expect(
    connectivityMap.areTracesConnected(
      "bus_lane_source_trace_20",
      "source_net_1_mst0_0",
    ),
  ).toBe(false)
})
