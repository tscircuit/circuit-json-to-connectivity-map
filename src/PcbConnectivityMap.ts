import { doesLineIntersectLine } from "@tscircuit/math-utils"
import type {
  AnyCircuitElement,
  LayerRef,
  PCBPort,
  PCBTrace,
  PcbTraceRoutePoint,
} from "circuit-json"
import { ConnectivityMap } from "./ConnectivityMap"
import { findConnectedNetworks } from "./findConnectedNetworks"

type CopperPoint = { x: number; y: number }

type CopperSegment = {
  a: CopperPoint
  b: CopperPoint
  layer: LayerRef
  width: number
  minX: number
  minY: number
  maxX: number
  maxY: number
  finiteBounds: boolean
}

/** Build a copper segment with precomputed finite bounds for fast rejection. */
function createCopperSegment(
  a: CopperPoint,
  b: CopperPoint,
  layer: LayerRef,
  width: number,
): CopperSegment {
  const minX = Math.min(a.x, b.x)
  const minY = Math.min(a.y, b.y)
  const maxX = Math.max(a.x, b.x)
  const maxY = Math.max(a.y, b.y)
  return {
    a,
    b,
    layer,
    width,
    minX,
    minY,
    maxX,
    maxY,
    finiteBounds:
      Number.isFinite(minX) &&
      Number.isFinite(minY) &&
      Number.isFinite(maxX) &&
      Number.isFinite(maxY),
  }
}

/** Extract the copper segment connecting two consecutive route points, if any. */
function getTransitionCopperSegment(
  point: PcbTraceRoutePoint,
  next: PcbTraceRoutePoint,
): CopperSegment | null {
  if (point.route_type === "wire") {
    if (next.route_type === "wire") {
      return point.layer === next.layer
        ? createCopperSegment(point, next, point.layer, point.width)
        : null
    }
    if (next.route_type === "via") {
      return createCopperSegment(point, next, point.layer, point.width)
    }
    return point.layer === next.start_layer
      ? createCopperSegment(point, next.start, point.layer, point.width)
      : null
  }

  if (point.route_type === "via") {
    if (next.route_type === "wire") {
      return createCopperSegment(point, next, next.layer, next.width)
    }
    if (
      next.route_type === "through_pad" &&
      (next.start_layer === point.from_layer ||
        next.start_layer === point.to_layer)
    ) {
      return createCopperSegment(
        point,
        next.start,
        next.start_layer,
        next.width,
      )
    }
    return null
  }

  if (next.route_type === "wire") {
    return point.end_layer === next.layer
      ? createCopperSegment(point.end, next, next.layer, next.width)
      : null
  }
  if (next.route_type === "via") {
    return point.end_layer === next.from_layer ||
      point.end_layer === next.to_layer
      ? createCopperSegment(point.end, next, point.end_layer, point.width)
      : null
  }
  return point.end_layer === next.start_layer
    ? createCopperSegment(point.end, next.start, point.end_layer, point.width)
    : null
}

/** Extract per-layer copper primitives for wire, via, and through_pad route points. */
function getTraceCopperSegments(trace: PCBTrace): CopperSegment[] {
  const segments: CopperSegment[] = []
  const { route } = trace

  for (let i = 0; i < route.length; i++) {
    const point = route[i]
    const prev = i > 0 ? route[i - 1] : undefined
    const next = i + 1 < route.length ? route[i + 1] : undefined

    if (point.route_type === "via") {
      const viaDiameter = point.outer_diameter ?? point.hole_diameter ?? 0
      const viaLayers = new Set<LayerRef>([point.from_layer, point.to_layer])
      // Include adjacent wire layers so through-hole inner-layer entries get via copper.
      if (prev?.route_type === "wire") viaLayers.add(prev.layer)
      if (next?.route_type === "wire") viaLayers.add(next.layer)
      for (const layer of viaLayers) {
        segments.push(createCopperSegment(point, point, layer, viaDiameter))
      }
    } else if (point.route_type === "through_pad") {
      segments.push(
        createCopperSegment(
          point.start,
          point.end,
          point.start_layer,
          point.width,
        ),
      )
      if (point.end_layer !== point.start_layer) {
        segments.push(
          createCopperSegment(
            point.start,
            point.end,
            point.end_layer,
            point.width,
          ),
        )
      }
    }

    if (!next) continue
    const transitionSegment = getTransitionCopperSegment(point, next)
    if (transitionSegment) {
      segments.push(transitionSegment)
    }
  }

  return segments
}

/** Check whether any pair of same-layer copper primitives intersects. */
function areCopperSegmentListsConnected(
  segments1: CopperSegment[],
  segments2: CopperSegment[],
): boolean {
  for (const seg1 of segments1) {
    for (const seg2 of segments2) {
      if (seg1.layer !== seg2.layer) continue

      // Reject distant pairs before the unchanged continuous predicate.
      const lineThickness = (seg1.width + seg2.width) / 2
      const expansion = Math.max(0, lineThickness) + 1e-9
      if (
        seg1.finiteBounds &&
        seg2.finiteBounds &&
        Number.isFinite(lineThickness) &&
        (seg2.minX > seg1.maxX + expansion ||
          seg2.maxX < seg1.minX - expansion ||
          seg2.minY > seg1.maxY + expansion ||
          seg2.maxY < seg1.minY - expansion)
      ) {
        continue
      }

      if (
        doesLineIntersectLine([seg1.a, seg1.b], [seg2.a, seg2.b], {
          lineThickness,
        })
      ) {
        return true
      }
    }
  }
  return false
}

/**
 * A PCB Connectivity Map is a connectivity map that has analyzed what traces and ports are actually connected on the
 * PCB.
 *
 * This is useful for determining how to route a trace on the PCB. For example, you may want to determine where the
 * nearest connected net point is to connect an unrouted pin.
 */
export class PcbConnectivityMap {
  circuitJson: AnyCircuitElement[]
  traceIdToElm: Map<string, PCBTrace>
  portIdToElm: Map<string, PCBPort>
  connMap: ConnectivityMap

  constructor(circuitJson?: AnyCircuitElement[]) {
    this.circuitJson = circuitJson || []
    this.traceIdToElm = new Map()
    this.portIdToElm = new Map()
    if (circuitJson) {
      this._buildTraceMap()
      this._buildPortMap()
      this.connMap = this._buildTraceConnectivityMap()
    } else {
      this.connMap = new ConnectivityMap({})
    }
  }

  private _buildPortMap() {
    for (const element of this.circuitJson) {
      if (element.type === "pcb_port") {
        this.portIdToElm.set(element.pcb_port_id, element as PCBPort)
      }
    }
  }

  private _buildTraceMap() {
    for (const element of this.circuitJson) {
      if (element.type === "pcb_trace") {
        this.traceIdToElm.set(element.pcb_trace_id, element as PCBTrace)
      }
    }
  }

  private _buildTraceConnectivityMap(): ConnectivityMap {
    const connections: string[][] = []
    const traceIds = Array.from(this.traceIdToElm.keys())
    const segmentsByTrace = traceIds.map((traceId) =>
      getTraceCopperSegments(this.traceIdToElm.get(traceId)!),
    )

    for (let i = 0; i < traceIds.length; i++) {
      for (let j = i + 1; j < traceIds.length; j++) {
        if (
          areCopperSegmentListsConnected(segmentsByTrace[i], segmentsByTrace[j])
        ) {
          connections.push([traceIds[i], traceIds[j]])
        }
      }
    }

    for (const port of this.portIdToElm.values()) {
      for (const trace of this.traceIdToElm.values()) {
        for (const rp of trace.route) {
          if (rp.route_type === "wire") {
            if (rp.start_pcb_port_id === port.pcb_port_id) {
              connections.push([port.pcb_port_id, trace.pcb_trace_id])
            } else if (rp.end_pcb_port_id === port.pcb_port_id) {
              connections.push([trace.pcb_trace_id, port.pcb_port_id])
            }
          }
        }
      }
    }

    return new ConnectivityMap(findConnectedNetworks(connections))
  }

  addTrace(trace: PCBTrace) {
    this.traceIdToElm.set(trace.pcb_trace_id, trace)
    const connections: string[][] = []
    for (const rp of trace.route) {
      if (rp.route_type === "wire") {
        if (rp.start_pcb_port_id) {
          connections.push([rp.start_pcb_port_id, trace.pcb_trace_id])
        }
        if (rp.end_pcb_port_id) {
          connections.push([rp.end_pcb_port_id, trace.pcb_trace_id])
        }
      }
    }

    this.connMap.addConnections(connections)
  }

  _arePcbTracesConnected(trace1: PCBTrace, trace2: PCBTrace): boolean {
    return areCopperSegmentListsConnected(
      getTraceCopperSegments(trace1),
      getTraceCopperSegments(trace2),
    )
  }

  areTracesConnected(traceId1: string, traceId2: string): boolean {
    return this.connMap.areIdsConnected(traceId1, traceId2)
  }

  getAllTracesConnectedToTrace(traceId: string): PCBTrace[] {
    const netId = this.connMap.getNetConnectedToId(traceId)
    return netId
      ? this.connMap
          .getIdsConnectedToNet(netId)
          .filter((id) => this.traceIdToElm.has(id))
          .map((id) => this.traceIdToElm.get(id) as PCBTrace)
      : []
  }

  getAllTracesConnectedToPort(portId: string): PCBTrace[] {
    const netId = this.connMap.getNetConnectedToId(portId)
    return netId
      ? this.connMap
          .getIdsConnectedToNet(netId)
          .filter((id) => this.traceIdToElm.has(id))
          .map((id) => this.traceIdToElm.get(id) as PCBTrace)
      : []
  }
}
