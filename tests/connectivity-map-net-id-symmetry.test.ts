import { expect, test } from "bun:test"
import { cju } from "@tscircuit/circuit-json-util"
import type { AnyCircuitElement } from "circuit-json"
import { ConnectivityMap, getFullConnectivityMapFromCircuitJson } from "../src"

test("ConnectivityMap resolves net IDs symmetrically and avoids generated net-ID collisions", () => {
  const circuitJson: AnyCircuitElement[] = [
    {
      type: "source_net",
      source_net_id: "source_net_gnd",
      name: "GND",
      member_source_group_ids: [],
    },
    {
      type: "source_port",
      source_port_id: "source_port_1",
      name: "pin1",
      source_component_id: "source_component_1",
    },
    {
      type: "source_trace",
      source_trace_id: "source_trace_1",
      connected_source_port_ids: ["source_port_1"],
      connected_source_net_ids: ["source_net_gnd"],
    },
    {
      type: "pcb_port",
      pcb_port_id: "pcb_port_1",
      source_port_id: "source_port_1",
      x: 0,
      y: 0,
      layers: ["top"],
    },
  ]

  const db = cju(circuitJson)
  const [sourceNet] = db.source_net.list()
  const [pcbPort] = db.pcb_port.list()
  if (!sourceNet || !pcbPort) {
    throw new Error("Expected source_net and pcb_port in circuit JSON")
  }

  const connMap = getFullConnectivityMapFromCircuitJson(circuitJson)
  const netKey = connMap.getNetConnectedToId(sourceNet.source_net_id)
  if (!netKey) {
    throw new Error("Expected generated connectivity net key for GND")
  }

  expect(connMap.areIdsConnected(netKey, pcbPort.pcb_port_id)).toBe(true)
  expect(connMap.areIdsConnected(pcbPort.pcb_port_id, netKey)).toBe(true)

  const nestedNetMap = new ConnectivityMap({
    net_inner: ["port_a"],
    net_outer: ["net_inner"],
  })
  expect(nestedNetMap.areIdsConnected("net_inner", "port_a")).toBe(true)
  expect(nestedNetMap.areIdsConnected("port_a", "net_inner")).toBe(true)

  const mergedMap = new ConnectivityMap({
    net_left: ["port_a", "port_b"],
    net_right: ["port_c", "port_d"],
  })
  mergedMap.addConnections([["port_b", "port_c"]])
  expect(mergedMap.areIdsConnected("net_right", "port_a")).toBe(true)
  expect(mergedMap.areIdsConnected("port_a", "net_right")).toBe(true)
  expect(mergedMap.areIdsConnected("net_left", "net_right")).toBe(true)

  const sparseNetMap = new ConnectivityMap({
    connectivity_net1: ["port_a", "port_b"],
  })
  sparseNetMap.addConnections([["port_c", "port_d"]])
  expect(sparseNetMap.areIdsConnected("port_a", "port_c")).toBe(false)
  expect(sparseNetMap.getIdsConnectedToNet("connectivity_net1")).toEqual([
    "port_a",
    "port_b",
  ])
})
