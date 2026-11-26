import { useState, useEffect, useCallback, useRef } from 'react'
import { getCustomNetworkDevices, getEsoftbusSettings, getSystemOverview } from '@/api'
import {
  mapCustomDtoListToNetworkDevices,
  mapOverviewToLocalNetworkDevice,
  type INetworkDevice,
} from '@/data/topology'

export interface NetworkLink {
  id: string
  source: string
  target: string
  label: string
  status: 'active' | 'inactive'
}

export interface NetworkTopologyData {
  devices: INetworkDevice[]
  links: NetworkLink[]
  master: INetworkDevice | undefined
  slaves: INetworkDevice[]
  onlineCount: number
  totalCount: number
}

const EMPTY_TOPOLOGY: NetworkTopologyData = {
  devices: [],
  links: [],
  master: undefined,
  slaves: [],
  onlineCount: 0,
  totalCount: 0,
}

function buildTopologyData(devices: INetworkDevice[], links: NetworkLink[]): NetworkTopologyData {
  return {
    devices,
    links,
    master: devices.find((device) => device.role === 'master'),
    slaves: devices.filter((device) => device.role === 'slave'),
    onlineCount: devices.filter((device) => device.status === 'online').length,
    totalCount: devices.length,
  }
}

export function useNetworkTopology() {
  const [data, setData] = useState<NetworkTopologyData>(EMPTY_TOPOLOGY)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const hasDataRef = useRef(false)

  const fetchNetworkDevices = useCallback(async () => {
    setLoading(true)

    try {
      const list = await getCustomNetworkDevices()
      if (list.devices.length === 0) {
        throw new Error('软总线未返回设备信息')
      }

      const { devices, links } = mapCustomDtoListToNetworkDevices(list)
      setData(buildTopologyData(devices, links))
      hasDataRef.current = true
      setError(null)
    } catch {
      if (hasDataRef.current) {
        setError('软总线组网刷新失败，保留上次设备信息')
        return
      }
      try {
        const [overview, softbusSettings] = await Promise.all([
          getSystemOverview(),
          getEsoftbusSettings(),
        ])
        const localDevice = mapOverviewToLocalNetworkDevice(overview, softbusSettings.master, softbusSettings.localIpAddress)
        setData(buildTopologyData([localDevice], []))
        hasDataRef.current = true
        setError('软总线组网失败，当前仅展示本机信息')
      } catch {
        setData(EMPTY_TOPOLOGY)
        setError('组网信息或本机配置读取失败')
      }
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchNetworkDevices()
    // 每 10 秒自动刷新
    const interval = setInterval(fetchNetworkDevices, 10000)
    return () => clearInterval(interval)
  }, [fetchNetworkDevices])

  return { ...data, loading, error, refresh: fetchNetworkDevices }
}
