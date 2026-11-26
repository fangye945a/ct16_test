import { useCallback, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import {
  Cpu,
  Cable,
} from 'lucide-react';
import ModuleTopology from './ModuleTopology';
import DeviceTopology from './DeviceTopology';
import NodeDetailDrawer from './NodeDetailDrawer';
import type { IDeviceNode } from '@/data/topology';

type TabKey = 'device' | 'module';

const TABS: { key: TabKey; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: 'module', label: '模块拓扑', icon: Cable },
  { key: 'device', label: '设备拓扑', icon: Cpu },
];

export default function TopologyPage() {
  const [activeTab, setActiveTab] = useState<TabKey>('module');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selectedNode, setSelectedNode] = useState<IDeviceNode | null>(null);
  const [selectedDeviceUpdater, setSelectedDeviceUpdater] = useState<
    ((node: IDeviceNode) => void) | null
  >(null);
  const handleDeviceNodeSelect = (
    node: IDeviceNode,
    updateNode: (node: IDeviceNode) => void,
  ) => {
    setSelectedNode(node);
    setSelectedDeviceUpdater(() => updateNode);
    setDrawerOpen(true);
  };

  const handleDeviceNodeUpdate = useCallback((node: IDeviceNode) => {
    setSelectedNode(node);
    selectedDeviceUpdater?.(node);
  }, [selectedDeviceUpdater]);

  return (
    <div className="space-y-6">
      {/* Tabs */}
      <Tabs
        value={activeTab}
        onValueChange={(value) => {
          const nextTab = value as TabKey;
          setActiveTab(nextTab);
          if (nextTab !== 'device') setDrawerOpen(false);
        }}
        className="w-full"
      >
        <TabsList className="w-full max-w-md bg-[#F3F4F6] rounded-2xl p-1 h-auto">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.key;
            return (
              <TabsTrigger
                key={tab.key}
                value={tab.key}
                className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${
                  isActive
                    ? 'bg-white text-[#111827] shadow-sm'
                    : 'text-[#9CA3AF] hover:text-[#111827]'
                }`}
              >
                <Icon className="size-3.5" />
                {tab.label}
              </TabsTrigger>
            );
          })}
        </TabsList>

        <AnimatePresence mode="wait">
          <TabsContent value="device" key="device" className="mt-6">
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.2 }}
            >
              <DeviceTopology
                active={activeTab === 'device'}
                onNodeSelect={handleDeviceNodeSelect}
              />
            </motion.div>
          </TabsContent>

          <TabsContent value="module" key="module" className="mt-6">
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.2 }}
            >
              <ModuleTopology />
            </motion.div>
          </TabsContent>
        </AnimatePresence>
      </Tabs>

      {/* Node detail drawer */}
      <NodeDetailDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        node={selectedNode}
        tab="device"
        onDeviceNodeUpdate={handleDeviceNodeUpdate}
      />
    </div>
  );
}
