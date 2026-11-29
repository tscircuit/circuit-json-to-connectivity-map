export class ConnectivityMap {
  netMap: Record<string, string[]>

  idToNetMap: Record<string, string>

  constructor(netMap: Record<string, string[]>) {
    this.netMap = netMap
    this.idToNetMap = {}
    for (const [netId, ids] of Object.entries(netMap)) {
      for (const id of ids) {
        this.idToNetMap[id] = netId
      }
    }
  }

  private getNextNetId(): string {
    let netIndex = Object.keys(this.netMap).length
    while (Object.hasOwn(this.netMap, `connectivity_net${netIndex}`)) {
      netIndex++
    }
    return `connectivity_net${netIndex}`
  }

  addConnections(connections: string[][]) {
    for (const connection of connections) {
      const existingNets = new Set<string>()

      // Find all existing nets for the connection
      for (const id of connection) {
        const existingNetId = this.idToNetMap[id]
        if (existingNetId) {
          existingNets.add(existingNetId)
        }
      }

      let targetNetId: string

      if (existingNets.size === 0) {
        // If no existing nets found, create a new one
        targetNetId = this.getNextNetId()
        this.netMap[targetNetId] = []
      } else if (existingNets.size === 1) {
        // If only one existing net found, use it
        targetNetId = existingNets.values().next().value ?? this.getNextNetId()
      } else {
        // If multiple nets found, merge them
        targetNetId = existingNets.values().next().value ?? this.getNextNetId()
        for (const netId of existingNets) {
          if (netId !== targetNetId) {
            this.netMap[targetNetId].push(...this.netMap[netId])

            // we could delete the net, but setting it to reference the other net
            // will make sure any usage of the old netId will still work
            this.netMap[netId] = this.netMap[targetNetId]
            for (const id of this.netMap[targetNetId]) {
              this.idToNetMap[id] = targetNetId
            }
          }
        }
      }

      // Add all ids to the target net
      for (const id of connection) {
        // The reverse index is updated by the constructor and every merge.
        // A new ID cannot already be in the target array; existing members
        // need no linear scan of a potentially board-wide power net.
        if (this.idToNetMap[id] !== targetNetId) {
          this.netMap[targetNetId].push(id)
        }
        this.idToNetMap[id] = targetNetId
      }
    }
  }

  getIdsConnectedToNet(netId: string): string[] {
    return Object.hasOwn(this.netMap, netId) ? (this.netMap[netId] ?? []) : []
  }

  getNetConnectedToId(id: string): string | undefined {
    return Object.hasOwn(this.idToNetMap, id) ? this.idToNetMap[id] : undefined
  }

  areIdsConnected(id1: string, id2: string): boolean {
    if (id1 === id2) return true
    const netId1 = this.getNetConnectedToId(id1)
    const netId2 = this.getNetConnectedToId(id2)
    if (netId1 !== undefined && netId2 !== undefined) {
      if (netId1 === netId2 || netId2 === id1 || netId1 === id2) return true
    }
    const members1 =
      netId1 !== undefined
        ? this.netMap[netId1]
        : Object.hasOwn(this.netMap, id1)
          ? this.netMap[id1]
          : undefined
    const members2 =
      netId2 !== undefined
        ? this.netMap[netId2]
        : Object.hasOwn(this.netMap, id2)
          ? this.netMap[id2]
          : undefined
    return (
      members1 !== undefined && members1.length > 0 && members1 === members2
    )
  }

  areAllIdsConnected(ids: string[]): boolean {
    const netId = this.getNetConnectedToId(ids[0])
    for (const id of ids) {
      const nextNetId = this.getNetConnectedToId(id)
      if (nextNetId === undefined) {
        return false
      }
      if (nextNetId !== netId) {
        return false
      }
    }
    return true
  }
}
