import { expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { gunzipSync } from "node:zlib"
import type { AnyCircuitElement, LayerRef, PcbTrace } from "circuit-json"
import { PcbConnectivityMap } from "../src/PcbConnectivityMap"

const makeWireTrace = (
  pcbTraceId: string,
  layer: LayerRef,
  start: { x: number; y: number },
  end: { x: number; y: number },
  width = 0.2,
): PcbTrace => ({
  type: "pcb_trace",
  pcb_trace_id: pcbTraceId,
  route: [
    { ...start, route_type: "wire", width, layer },
    { ...end, route_type: "wire", width, layer },
  ],
})

test("connects NEMA8 board traces that terminate at or transition through route vias", () => {
  const bytes = gunzipSync(
    readFileSync(
      new URL("./fixtures/nema8-controller/circuit.json.gz", import.meta.url),
    ),
  )
  const circuitJson = JSON.parse(bytes.toString("utf8")) as AnyCircuitElement[]
  const pcbMap = new PcbConnectivityMap(circuitJson)

  expect(
    pcbMap.areTracesConnected("pcb_trace_9", "source_trace_130_manual_ground"),
  ).toBe(true)
  expect(pcbMap.connMap.areIdsConnected("pcb_port_109", "pcb_port_176")).toBe(
    true,
  )

  expect(
    pcbMap.areTracesConnected("pcb_trace_22", "source_trace_145_manual_ground"),
  ).toBe(true)
  expect(pcbMap.connMap.areIdsConnected("pcb_port_164", "pcb_port_200")).toBe(
    true,
  )

  expect(
    pcbMap.areTracesConnected("pcb_trace_39", "source_trace_136_manual_ground"),
  ).toBe(true)
  expect(pcbMap.connMap.areIdsConnected("pcb_port_103", "pcb_port_190")).toBe(
    true,
  )
})

test("connects wire -> via -> wire routes without redundant zero-length wire anchors", () => {
  const traceWithVia: PcbTrace = {
    type: "pcb_trace",
    pcb_trace_id: "trace_with_via",
    route: [
      { route_type: "wire", x: 0, y: 0, width: 0.2, layer: "top" },
      {
        route_type: "via",
        x: 5,
        y: 0,
        from_layer: "top",
        to_layer: "bottom",
      },
      { route_type: "wire", x: 10, y: 0, width: 0.2, layer: "bottom" },
    ],
  }

  const topCrossing = makeWireTrace(
    "top_crossing",
    "top",
    { x: 2.5, y: -1 },
    { x: 2.5, y: 1 },
  )
  const bottomCrossing = makeWireTrace(
    "bottom_crossing",
    "bottom",
    { x: 7.5, y: -1 },
    { x: 7.5, y: 1 },
  )
  const wrongLayerTopCrossing = makeWireTrace(
    "wrong_layer_top",
    "top",
    { x: 7.5, y: -1 },
    { x: 7.5, y: 1 },
  )
  const wrongLayerBottomCrossing = makeWireTrace(
    "wrong_layer_bottom",
    "bottom",
    { x: 2.5, y: -1 },
    { x: 2.5, y: 1 },
  )

  const pcbMap = new PcbConnectivityMap([
    traceWithVia,
    topCrossing,
    bottomCrossing,
    wrongLayerTopCrossing,
    wrongLayerBottomCrossing,
  ] as AnyCircuitElement[])

  expect(pcbMap.areTracesConnected("trace_with_via", "top_crossing")).toBe(true)
  expect(pcbMap.areTracesConnected("trace_with_via", "bottom_crossing")).toBe(
    true,
  )
  expect(pcbMap.areTracesConnected("trace_with_via", "wrong_layer_top")).toBe(
    false,
  )
  expect(
    pcbMap.areTracesConnected("trace_with_via", "wrong_layer_bottom"),
  ).toBe(false)
})

test("connects two-point wire -> via trace segments and terminal via junctions", () => {
  const traceEndingAtVia: PcbTrace = {
    type: "pcb_trace",
    pcb_trace_id: "trace_ending_at_via",
    route: [
      { route_type: "wire", x: 0, y: 0, width: 0.2, layer: "bottom" },
      {
        route_type: "via",
        x: 0,
        y: 2,
        from_layer: "bottom",
        to_layer: "top",
      },
    ],
  }
  const bottomSegmentCrossing = makeWireTrace(
    "bottom_segment_crossing",
    "bottom",
    { x: -1, y: 1 },
    { x: 1, y: 1 },
  )
  const topViaMeeting = makeWireTrace(
    "top_via_meeting",
    "top",
    { x: 0, y: 2 },
    { x: 2, y: 2 },
  )
  const topSegmentMiss = makeWireTrace(
    "top_segment_miss",
    "top",
    { x: -1, y: 1 },
    { x: 1, y: 1 },
  )

  const pcbMap = new PcbConnectivityMap([
    traceEndingAtVia,
    bottomSegmentCrossing,
    topViaMeeting,
    topSegmentMiss,
  ] as AnyCircuitElement[])

  expect(
    pcbMap.areTracesConnected("trace_ending_at_via", "bottom_segment_crossing"),
  ).toBe(true)
  expect(
    pcbMap.areTracesConnected("trace_ending_at_via", "top_via_meeting"),
  ).toBe(true)
  expect(
    pcbMap.areTracesConnected("trace_ending_at_via", "top_segment_miss"),
  ).toBe(false)
})

test("connects traces through via pad copper while keeping disjoint via spans separate", () => {
  const viaTraceTopInner1: PcbTrace = {
    type: "pcb_trace",
    pcb_trace_id: "via_top_inner1",
    route: [
      { route_type: "wire", x: 0, y: 0, width: 0.2, layer: "top" },
      {
        route_type: "via",
        x: 5,
        y: 0,
        from_layer: "top",
        to_layer: "inner1",
        outer_diameter: 0.6,
      },
    ],
  }
  const inner1RingTouch = makeWireTrace(
    "inner1_ring_touch",
    "inner1",
    { x: 5, y: 0.4 },
    { x: 8, y: 0.4 },
  )
  const inner1OutsideRing = makeWireTrace(
    "inner1_outside_ring",
    "inner1",
    { x: 5, y: -0.41 },
    { x: 8, y: -0.41 },
  )
  const viaTraceInner1Bottom: PcbTrace = {
    type: "pcb_trace",
    pcb_trace_id: "via_inner1_bottom",
    route: [
      {
        route_type: "via",
        x: 5.5,
        y: 0,
        from_layer: "inner1",
        to_layer: "bottom",
        outer_diameter: 0.6,
      },
      { route_type: "wire", x: 9, y: 0, width: 0.2, layer: "bottom" },
    ],
  }
  const viaTraceInner2Bottom: PcbTrace = {
    type: "pcb_trace",
    pcb_trace_id: "via_inner2_bottom",
    route: [
      {
        route_type: "via",
        x: 5,
        y: 0,
        from_layer: "inner2",
        to_layer: "bottom",
        outer_diameter: 0.6,
      },
      { route_type: "wire", x: 9, y: 2, width: 0.2, layer: "bottom" },
    ],
  }

  const map = new PcbConnectivityMap([
    viaTraceTopInner1,
    inner1RingTouch,
    inner1OutsideRing,
    viaTraceInner1Bottom,
    viaTraceInner2Bottom,
  ] as AnyCircuitElement[])

  expect(map.areTracesConnected("via_top_inner1", "inner1_ring_touch")).toBe(
    true,
  )
  expect(map.areTracesConnected("via_top_inner1", "inner1_outside_ring")).toBe(
    false,
  )
  expect(map.areTracesConnected("via_top_inner1", "via_inner1_bottom")).toBe(
    true,
  )
  expect(
    map._arePcbTracesConnected(viaTraceTopInner1, viaTraceInner2Bottom),
  ).toBe(false)

  const disjointMap = new PcbConnectivityMap([
    viaTraceTopInner1,
    viaTraceInner2Bottom,
  ] as AnyCircuitElement[])
  expect(
    disjointMap.areTracesConnected("via_top_inner1", "via_inner2_bottom"),
  ).toBe(false)
})

test("connects traces through through_pad route points on matching layers", () => {
  const traceThroughPad: PcbTrace = {
    type: "pcb_trace",
    pcb_trace_id: "trace_through_pad",
    route: [
      { route_type: "wire", x: 0, y: 0, width: 0.2, layer: "top" },
      {
        route_type: "through_pad",
        start: { x: 2, y: 0 },
        end: { x: 4, y: 0 },
        width: 0.4,
        start_layer: "top",
        end_layer: "bottom",
        pcb_plated_hole_id: "hole_1",
      },
      { route_type: "wire", x: 6, y: 0, width: 0.2, layer: "bottom" },
    ],
  }

  const incomingCrossing = makeWireTrace(
    "incoming_crossing",
    "top",
    { x: 1, y: -1 },
    { x: 1, y: 1 },
  )
  const padBottomCrossing = makeWireTrace(
    "pad_bottom_crossing",
    "bottom",
    { x: 3, y: -1 },
    { x: 3, y: 1 },
  )
  const outgoingCrossing = makeWireTrace(
    "outgoing_crossing",
    "bottom",
    { x: 5, y: -1 },
    { x: 5, y: 1 },
  )
  const innerLayerCrossing = makeWireTrace(
    "inner_crossing",
    "inner1",
    { x: 3, y: -1 },
    { x: 3, y: 1 },
  )

  const map = new PcbConnectivityMap([
    traceThroughPad,
    incomingCrossing,
    padBottomCrossing,
    outgoingCrossing,
    innerLayerCrossing,
  ] as AnyCircuitElement[])

  expect(map.areTracesConnected("trace_through_pad", "incoming_crossing")).toBe(
    true,
  )
  expect(
    map.areTracesConnected("trace_through_pad", "pad_bottom_crossing"),
  ).toBe(true)
  expect(map.areTracesConnected("trace_through_pad", "outgoing_crossing")).toBe(
    true,
  )
  expect(map.areTracesConnected("trace_through_pad", "inner_crossing")).toBe(
    false,
  )

  const viaToPadTrace: PcbTrace = {
    type: "pcb_trace",
    pcb_trace_id: "via_to_pad_trace",
    route: [
      { route_type: "wire", x: 0, y: 5, width: 0.2, layer: "top" },
      {
        route_type: "via",
        x: 2,
        y: 5,
        from_layer: "top",
        to_layer: "bottom",
        hole_diameter: 0.3,
      },
      {
        route_type: "through_pad",
        start: { x: 4, y: 5 },
        end: { x: 5, y: 5 },
        width: 0.2,
        start_layer: "bottom",
        end_layer: "bottom",
        pcb_smtpad_id: "smtpad_1",
      },
    ],
  }
  const viaToPadCrossing = makeWireTrace(
    "via_to_pad_crossing",
    "bottom",
    { x: 3, y: 4 },
    { x: 3, y: 6 },
  )
  const holeRadiusTouch = makeWireTrace(
    "hole_radius_touch",
    "bottom",
    { x: 2, y: 5.25 },
    { x: 3, y: 5.25 },
  )
  const viaPadMap = new PcbConnectivityMap([
    viaToPadTrace,
    viaToPadCrossing,
    holeRadiusTouch,
  ] as AnyCircuitElement[])
  expect(
    viaPadMap.areTracesConnected("via_to_pad_trace", "via_to_pad_crossing"),
  ).toBe(true)
  expect(
    viaPadMap.areTracesConnected("via_to_pad_trace", "hole_radius_touch"),
  ).toBe(true)
})
