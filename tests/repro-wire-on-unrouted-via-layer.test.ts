import { expect, test } from "bun:test"
import type { AnyCircuitElement } from "circuit-json"
import { PcbConnectivityMap } from "../src/PcbConnectivityMap"
import circuitJsonFixture from "./assets/repro-termination-stub-on-via-barrel.json"

// An autorouted DDR3 clock rises from inner3 to top through a via drilled through all six
// layers. Its termination stub ends on that via's barrel on bottom, a layer the clock trace does
// not route on.
test("a termination stub ending on a via layer its clock trace does not route on is connected through the barrel", () => {
  const connectivityMap = new PcbConnectivityMap(
    circuitJsonFixture as AnyCircuitElement[],
  )

  expect(
    connectivityMap.areTracesConnected(
      "bus_lane_source_trace_20",
      "source_net_1_mst0_0",
    ),
  ).toBe(true)
})
