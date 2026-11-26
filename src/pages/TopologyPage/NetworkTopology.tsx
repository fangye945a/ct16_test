import { useState, useRef, useCallback, useLayoutEffect } from 'react';
import { motion } from 'framer-motion';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';
import {
  Crown,
  Home,
  Wifi,
  Users,
  Loader2,
} from 'lucide-react';
import { type INetworkDevice } from '@/data/topology';
import { useNetworkTopology } from '@/hooks/useNetworkTopology';
import NetworkDeviceImage from './components/NetworkDeviceImage';

// ── 设备名称滚动显示 ──────────────────────────────────

function ScrollingDeviceName({ name }: { name: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [overflowWidth, setOverflowWidth] = useState(0);

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    const measureOverflow = () => {
      setOverflowWidth(Math.max(0, container.scrollWidth - container.clientWidth));
    };

    measureOverflow();
    const observer = new ResizeObserver(measureOverflow);
    observer.observe(container);
    return () => observer.disconnect();
  }, [name]);

  const isOverflowing = overflowWidth > 1;
  const duration = Math.max(4, Math.min(12, overflowWidth / 8));

  return (
    <div ref={containerRef} className="w-full overflow-hidden text-center" title={name} aria-label={name}>
      <motion.div
        className="inline-block whitespace-nowrap"
        animate={{ x: isOverflowing ? [0, -overflowWidth, -overflowWidth, 0] : 0 }}
        transition={isOverflowing ? {
          duration,
          times: [0, 0.42, 0.68, 1],
          repeat: Infinity,
          repeatDelay: 1.2,
          ease: 'linear',
        } : { duration: 0 }}
      >
        {name}
      </motion.div>
    </div>
  );
}

// ── 总线节点卡片（简约版）─────────────────────────────────

function BusNodeCard({
  device,
  isMaster,
  isLocal,
  onSelect,
}: {
  device: INetworkDevice;
  isMaster: boolean;
  isLocal: boolean;
  onSelect: (d: INetworkDevice) => void;
}) {
  const isOnline = device.status === 'online';
  const highlight = isMaster || isLocal;

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.4 }}
      className="flex flex-col items-center cursor-pointer group"
      onClick={() => onSelect(device)}
    >
      {/* 节点卡片 */}
      <Card
        className={`relative px-3 py-3 rounded-[20px] border bg-white transition-all duration-300 group-hover:shadow-md group-hover:border-[#00B894]/40 w-[110px] ${
          highlight
            ? 'shadow-sm ring-1 ring-[#00B894]/25 border-[#00B894]/30'
            : 'shadow-sm border-[#F3F4F6]'
        }`}
      >
        {/* 角色标签 */}
        <div className="absolute -top-2 left-1/2 -translate-x-1/2 flex items-center gap-1">
          {isMaster && (
            <Badge className="text-[9px] font-black uppercase px-1.5 py-0 rounded-full bg-[#00B894] text-white border-[#00B894] flex items-center gap-0.5">
              <Crown className="size-2" />主机
            </Badge>
          )}
          {!isMaster && device.role === 'slave' && (
            <Badge className="text-[9px] font-black uppercase px-1.5 py-0 rounded-full bg-[#6B7280] text-white border-[#6B7280]">
              从机
            </Badge>
          )}
          {!isMaster && device.role === 'unknown' && (
            <Badge className="text-[9px] font-black uppercase px-1.5 py-0 rounded-full bg-[#D97706] text-white border-[#D97706]">
              未知角色
            </Badge>
          )}
          {isLocal && (
            <Badge className="text-[9px] font-black uppercase px-1.5 py-0 rounded-full bg-[#1F2937] text-white border-[#1F2937] flex items-center gap-0.5">
              <Home className="size-2" />本机
            </Badge>
          )}
        </div>

        {/* 设备图片 */}
        <div className="flex justify-center mt-1 mb-2">
          <NetworkDeviceImage deviceType={device.deviceType} status={device.status} className="size-14" />
        </div>

        {/* 设备名称 */}
        <div className="text-center">
          <Tooltip>
            <TooltipTrigger asChild>
              <div className="text-[11px] font-black text-[#111827] leading-tight">
                <ScrollingDeviceName name={device.name} />
              </div>
            </TooltipTrigger>
            <TooltipContent>
              <p>{device.name}</p>
            </TooltipContent>
          </Tooltip>
          <div className="mt-0.5 text-xs font-bold text-[#9CA3AF]">{device.model}</div>
        </div>

        {/* 状态指示灯 */}
        <div className="flex items-center justify-center gap-1 mt-2 pt-2 border-t border-[#F3F4F6]">
          <span
            className={`size-2 rounded-full ${
              isOnline ? 'bg-[#00B894] animate-pulse' : 'bg-[#9CA3AF]'
            }`}
          />
          <span
            className={`text-xs font-black uppercase ${
              isOnline ? 'text-[#00B894]' : 'text-[#9CA3AF]'
            }`}
          >
            {isOnline ? '在线' : '离线'}
          </span>
        </div>
      </Card>
    </motion.div>
  );
}

// ── 主组件 ─────────────────────────────────────────────

export default function NetworkTopology({ onNodeSelect }: { onNodeSelect: (d: INetworkDevice) => void }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragStart = useRef({ x: 0, y: 0, panX: 0, panY: 0 });
  const busYPct = 54;
  const { devices, links: _links, onlineCount, totalCount, loading, error, refresh } = useNetworkTopology();

  // 主机优先排列，保留所有设备，本机身份与排序无关。
  const orderedDevices = [...devices].sort((a, b) => Number(b.role === 'master') - Number(a.role === 'master'));
  const deviceXPct = orderedDevices.length > 1
    ? orderedDevices.map((_, i) => 10 + (i / (orderedDevices.length - 1)) * 80)
    : [50];
  const deviceLayout = orderedDevices.map((device, i) => {
    const isAbove = i % 2 === 0;
    return {
      device,
      xPct: deviceXPct[i],
      isAbove,
      nodeYPct: isAbove ? 32 : 76,
      cardTopPct: isAbove ? 26 : 70,
    };
  });
  const masterLayout = deviceLayout.find((item) => item.device.role === 'master');
  const connectionFlowSpecs = deviceLayout
    .filter((item) => item.device.role === 'slave')
    .flatMap((item, index) => {
      if (error || !masterLayout || masterLayout.device.status !== 'online' || item.device.status !== 'online') {
        return [];
      }

      return [
        {
          key: `${item.device.id}-downlink`,
          direction: 'downlink' as const,
          startX: masterLayout.xPct,
          startY: masterLayout.nodeYPct,
          busY: busYPct,
          endX: item.xPct,
          endY: item.nodeYPct,
          duration: 3.2 + (index % 3) * 0.35,
          delay: index * 0.32,
          dotFill: '#8CF9FF',
          glowFill: '#00D4FF',
        },
        {
          key: `${item.device.id}-uplink`,
          direction: 'uplink' as const,
          startX: item.xPct,
          startY: item.nodeYPct,
          busY: busYPct,
          endX: masterLayout.xPct,
          endY: masterLayout.nodeYPct,
          duration: 3.55 + (index % 3) * 0.4,
          delay: 0.6 + index * 0.36,
          dotFill: '#B8FFCF',
          glowFill: '#00B894',
        },
      ];
    });
  const horizontalBusSegments = deviceLayout.slice(0, -1).map((item, index) => {
    const nextItem = deviceLayout[index + 1];
    return {
      key: `${item.device.id}-${nextItem.device.id}`,
      startX: item.xPct,
      endX: nextItem.xPct,
      active: !error && item.device.status === 'online' && nextItem.device.status === 'online',
    };
  });

  const handleWheel = useCallback((e: React.WheelEvent) => {
    e.preventDefault();
    setScale((prev) => Math.min(2, Math.max(0.3, prev - e.deltaY * 0.001)));
  }, []);

  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      if ((e.target as HTMLElement).closest('[data-node]')) return;
      setIsDragging(true);
      dragStart.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
    },
    [pan],
  );

  const handleMouseMove = useCallback(
    (e: React.MouseEvent) => {
      if (!isDragging) return;
      setPan({
        x: dragStart.current.panX + (e.clientX - dragStart.current.x),
        y: dragStart.current.panY + (e.clientY - dragStart.current.y),
      });
    },
    [isDragging],
  );

  const handleMouseUp = useCallback(() => setIsDragging(false), []);

  const zoomIn = () => setScale((s) => Math.min(2, s + 0.15));
  const zoomOut = () => setScale((s) => Math.max(0.3, s - 0.15));
  const resetView = () => {
    setScale(1);
    setPan({ x: 0, y: 0 });
  };

  // 加载状态
  if (loading && devices.length === 0) {
    return (
      <div className="relative bg-white rounded-[48px] border border-[#F3F4F6] shadow-sm overflow-hidden">
        <div className="flex items-center justify-center h-[620px]">
          <div className="flex flex-col items-center gap-3">
            <Loader2 className="size-8 text-[#00B894] animate-spin" />
            <span className="text-sm font-bold text-[#9CA3AF]">正在加载组网拓扑...</span>
          </div>
        </div>
      </div>
    );
  }

  // 错误状态
  if (error && devices.length === 0) {
    return (
      <div className="relative bg-white rounded-[48px] border border-[#F3F4F6] shadow-sm overflow-hidden">
        <div className="flex items-center justify-center h-[620px]">
          <div className="flex flex-col items-center gap-3 max-w-md text-center">
            <Wifi className="size-8 text-[#9CA3AF]" />
            <span className="text-sm font-bold text-[#9CA3AF]">{error}</span>
            <button
              onClick={refresh}
              className="px-4 py-2 rounded-2xl bg-[#00B894]/10 text-sm font-black text-[#00B894] hover:bg-[#00B894]/20 transition-all"
            >
              重试
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 空状态
  if (devices.length === 0) {
    return (
      <div className="relative bg-white rounded-[48px] border border-[#F3F4F6] shadow-sm overflow-hidden">
        <div className="flex items-center justify-center h-[620px]">
          <div className="flex flex-col items-center gap-3">
            <Wifi className="size-8 text-[#9CA3AF]" />
            <span className="text-sm font-bold text-[#9CA3AF]">暂未发现局域网设备</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative bg-white rounded-[48px] border border-[#F3F4F6] shadow-sm overflow-hidden">
      {/* ── 工具栏 ── */}
      <div className="absolute top-4 right-4 z-20 flex items-center gap-2">
        <button
          onClick={zoomIn}
          className="size-9 rounded-2xl bg-[#F9FAFB] border border-[#F3F4F6] flex items-center justify-center text-[#9CA3AF] hover:text-[#00B894] hover:border-[#00B894]/30 transition-all text-sm font-black"
        >
          +
        </button>
        <button
          onClick={zoomOut}
          className="size-9 rounded-2xl bg-[#F9FAFB] border border-[#F3F4F6] flex items-center justify-center text-[#9CA3AF] hover:text-[#00B894] hover:border-[#00B894]/30 transition-all text-sm font-black"
        >
          −
        </button>
        <button
          onClick={resetView}
          className="px-3 py-2 rounded-2xl bg-[#F9FAFB] border border-[#F3F4F6] text-sm font-black text-[#9CA3AF] uppercase tracking-widest hover:text-[#00B894] hover:border-[#00B894]/30 transition-all"
        >
          适应
        </button>
      </div>

      {/* ── 总线信息面板 ── */}
      <div className="absolute top-4 left-4 z-20 flex items-center gap-4 px-4 py-2.5 bg-white/90 backdrop-blur-sm rounded-2xl border border-[#F3F4F6] shadow-sm">
        <div className="flex items-center gap-2">
          <div className="flex size-7 items-center justify-center rounded-xl bg-[#00B894]/10">
            <Wifi className="size-3.5 text-[#00B894]" />
          </div>
          <div>
            <div className="text-sm font-black text-[#111827]">在鸿轻量软总线</div>
            <div className="text-xs font-bold text-[#9CA3AF]">{error ? '组网未建立' : '轻量协同组网通道'}</div>
          </div>
        </div>
        <span className="h-7 w-px bg-[#E5E7EB]" />
        <div className="flex items-center gap-1.5">
          <Users className="size-3 text-[#9CA3AF]" />
          <span className="text-sm font-black text-[#9CA3AF]">
            {error ? (
              <span className="text-[#D97706]">仅本机</span>
            ) : (
              <><span className="text-[#00B894]">{onlineCount}</span>/{totalCount} 在线</>
            )}
          </span>
        </div>
      </div>

      {/* ── 画布 ── */}
      <div
        ref={containerRef}
        className="relative w-full h-[620px] overflow-hidden cursor-grab active:cursor-grabbing"
        style={{
          background:
            'radial-gradient(circle at center, #F3F4F6 1px, transparent 1px)',
          backgroundSize: '24px 24px',
        }}
        onWheel={handleWheel}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
      >
        <div
          className="absolute inset-0 transition-transform duration-75"
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})`,
          }}
        >
          {/* ── 总线 SVG 层 ── */}
          <svg
            className="absolute inset-0 w-full h-full pointer-events-none"
            style={{ overflow: 'visible' }}
          >
            {/* 水平总线 */}
            <line
              x1="5%"
              y1={`${busYPct}%`}
              x2="95%"
              y2={`${busYPct}%`}
              stroke={error ? '#D1D5DB' : '#00B894'}
              strokeWidth="6"
              strokeLinecap="round"
              opacity={error ? 0.45 : 0.55}
            />
            {/* 总线光晕 */}
            <line
              x1="5%"
              y1={`${busYPct}%`}
              x2="95%"
              y2={`${busYPct}%`}
              stroke={error ? '#D1D5DB' : '#00B894'}
              strokeWidth="14"
              strokeLinecap="round"
              opacity={error ? 0.08 : 0.12}
            />
            {horizontalBusSegments.map((segment) => (
              <line
                key={segment.key}
                x1={`${segment.startX}%`}
                y1={`${busYPct}%`}
                x2={`${segment.endX}%`}
                y2={`${busYPct}%`}
                stroke={segment.active ? '#00B894' : '#D1D5DB'}
                strokeWidth="1.5"
                strokeLinecap="round"
                opacity={segment.active ? 0.35 : 0.18}
              />
            ))}
            {connectionFlowSpecs.map((segment) => (
              <motion.g
                key={segment.key}
                initial={{ opacity: 0 }}
                animate={{ opacity: [0, 1, 1, 0] }}
                transition={{
                  duration: segment.duration,
                  delay: segment.delay,
                  repeat: Infinity,
                  repeatDelay: 0.4,
                  ease: 'linear',
                }}
              >
                <motion.circle
                  r="3.5"
                  fill={segment.dotFill}
                  animate={{
                    cx: [`${segment.startX}%`, `${segment.startX}%`, `${segment.endX}%`, `${segment.endX}%`],
                    cy: [`${segment.startY}%`, `${segment.busY}%`, `${segment.busY}%`, `${segment.endY}%`],
                  }}
                  transition={{
                    duration: segment.duration,
                    delay: segment.delay,
                    repeat: Infinity,
                    repeatDelay: 0.4,
                    ease: 'linear',
                  }}
                />
                <motion.circle
                  r="8"
                  fill={segment.glowFill}
                  opacity={0.14}
                  animate={{
                    cx: [`${segment.startX}%`, `${segment.startX}%`, `${segment.endX}%`, `${segment.endX}%`],
                    cy: [`${segment.startY}%`, `${segment.busY}%`, `${segment.busY}%`, `${segment.endY}%`],
                  }}
                  transition={{
                    duration: segment.duration,
                    delay: segment.delay,
                    repeat: Infinity,
                    repeatDelay: 0.4,
                    ease: 'linear',
                  }}
                />
              </motion.g>
            ))}

            {/* 设备连接线 */}
            {deviceLayout.map(({ device, xPct, nodeYPct }) => {
              const isOnline = device.status === 'online';
              const isMaster = device.role === 'master';
              const lineColor = error ? '#D1D5DB' : isOnline ? '#00B894' : '#D1D5DB';
              const lineOpacity = error ? 0.35 : isOnline ? 0.5 : 0.25;

              return (
                <g key={`conn-${device.id}`}>
                  {/* 垂直连接线 */}
                  <line
                    x1={`${xPct}%`}
                    y1={`${busYPct}%`}
                    x2={`${xPct}%`}
                    y2={`${nodeYPct}%`}
                    stroke={lineColor}
                    strokeWidth={isMaster ? 2.5 : 1.5}
                    strokeLinecap="round"
                    opacity={lineOpacity}
                  />
                  {/* 连接点 */}
                  <circle
                    cx={`${xPct}%`}
                    cy={`${busYPct}%`}
                    r={isMaster ? 5 : 3.5}
                    fill="white"
                    stroke={lineColor}
                    strokeWidth={isMaster ? 2.5 : 1.5}
                  />
                  <circle
                    cx={`${xPct}%`}
                    cy={`${busYPct}%`}
                    r={isMaster ? 2.5 : 1.5}
                    fill={lineColor}
                    className={!error && isOnline ? 'animate-pulse' : ''}
                  />
                </g>
              );
            })}
          </svg>

          {/* ── 设备节点 ── */}
          {deviceLayout.map(({ device, xPct, cardTopPct }) => {
            const isMaster = device.role === 'master';
            const isLocal = device.isLocal === true;

            return (
              <div
                key={device.id}
                data-node
                className="absolute"
                style={{
                  left: `${xPct}%`,
                  top: `${cardTopPct}%`,
                  transform: 'translate(-50%, -50%)',
                }}
              >
                <BusNodeCard
                  device={device}
                  isMaster={isMaster}
                  isLocal={isLocal}
                  onSelect={onNodeSelect}
                />
              </div>
            );
          })}
        </div>
      </div>

      {/* ── 图例 ── */}
      <div className="absolute bottom-4 left-4 z-20 flex items-center gap-4 px-4 py-2.5 bg-white/90 backdrop-blur-sm rounded-2xl border border-[#F3F4F6] shadow-sm">
        <div className="flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-[#00B894] animate-pulse" />
          <span className="text-sm font-black text-[#9CA3AF] uppercase">在线</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-[#9CA3AF]" />
          <span className="text-sm font-black text-[#9CA3AF] uppercase">离线</span>
        </div>
        <span className="w-px h-3 bg-[#E5E7EB]" />
        <div className="flex items-center gap-1.5">
          <Crown className="size-3 text-[#00B894]" />
          <span className="text-sm font-black text-[#9CA3AF] uppercase">主机</span>
        </div>
        <div className="flex items-center gap-1.5">
          <Home className="size-3 text-[#1F2937]" />
          <span className="text-sm font-black text-[#9CA3AF] uppercase">本机</span>
        </div>
      </div>
    </div>
  );
}
