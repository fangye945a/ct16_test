/*
 * Copyright (c) 2026 Hunan OpenValley Digital Industry Development Co., Ltd.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *    http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Network, Save, Share2, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ESOFTBUS_INTERFACES, getEsoftbusSettings, restartEsoftbusService, updateEsoftbusSettings } from '@/api';
import type { Ct16EsoftbusSettingsDto, EsoftbusInterface } from '@/api';
import type { INetworkDevice } from '@/data/topology';
import NetworkTopology from '@/pages/TopologyPage/NetworkTopology';
import NodeDetailDrawer from '@/pages/TopologyPage/NodeDetailDrawer';

type SoftbusTab = 'topology' | 'settings';

type EsoftbusForm = Ct16EsoftbusSettingsDto;

function selectedInterfaces(selected: EsoftbusInterface): EsoftbusForm['interfaces'] {
  return Object.fromEntries(ESOFTBUS_INTERFACES.map((name) => [name, name === selected ? name : ''])) as EsoftbusForm['interfaces'];
}

const DEFAULT_ESOFTBUS: EsoftbusForm = {
  master: 1,
  deviceId: 'TEST_ESB_DEV_9234567890',
  deviceName: 'test_client_dev_9234567890',
  plugCfgDir: '/userdata/esoftbus/plug/',
  hardwareCfgFile: '/userdata/esoftbus/hw.cfg',
  dbRootPath: '/niobe470/devDB',
  regionName: 'region0',
  interfaces: selectedInterfaces('eth0'),
  configPath: '/userdata/esoftbus/esoftbus/esoftbus.cfg',
  hardwareConfigPath: '/userdata/esoftbus/hw.cfg',
};

function EsoftbusSettings() {
  const [esoftbus, setEsoftbus] = useState<EsoftbusForm>({ ...DEFAULT_ESOFTBUS, interfaces: { ...DEFAULT_ESOFTBUS.interfaces } });
  const [selectedInterface, setSelectedInterface] = useState<EsoftbusInterface>('eth0');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const initialRef = useRef<EsoftbusForm | null>(null);

  const loadSettings = useCallback(async () => {
    try {
      setLoading(true);
      setLoadError('');
      const dto = await getEsoftbusSettings();
      const configured = Object.entries(dto.interfaces ?? {}).filter(([, value]) => value !== '');
      const activeInterface = ESOFTBUS_INTERFACES.find((name) => configured.length === 1 &&
        configured[0][0] === name && configured[0][1] === name);
      if (!activeInterface) {
        throw new Error('无法识别当前业务网卡配置，请检查配置后重新加载');
      }
      const loaded: EsoftbusForm = {
        ...DEFAULT_ESOFTBUS,
        ...dto,
        master: dto.master === 0 ? 0 : 1,
        interfaces: selectedInterfaces(activeInterface),
      };
      setEsoftbus(loaded);
      setSelectedInterface(activeInterface);
      initialRef.current = loaded;
      return loaded;
    } catch (err) {
      initialRef.current = null;
      setLoadError(err instanceof Error ? err.message : '软总线配置读取失败');
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const getPayload = () => ({
    master: esoftbus.master,
    deviceId: esoftbus.deviceId,
    deviceName: esoftbus.deviceName,
    plugCfgDir: esoftbus.plugCfgDir,
    dbRootPath: esoftbus.dbRootPath,
    regionName: esoftbus.regionName,
    interfaces: selectedInterfaces(selectedInterface),
  });

  const requestSave = () => {
    if (loading || saving || loadError || !initialRef.current) { return; }
    const initial = initialRef.current;
    if (initial && JSON.stringify(getPayload()) === JSON.stringify({
      master: initial.master,
      deviceId: initial.deviceId,
      deviceName: initial.deviceName,
      plugCfgDir: initial.plugCfgDir,
      dbRootPath: initial.dbRootPath,
      regionName: initial.regionName,
      interfaces: initial.interfaces,
    })) {
      toast.info('配置未发生变化');
      return;
    }
    setShowConfirm(true);
  };

  const saveSettings = async () => {
    if (loading || saving || loadError || !initialRef.current) { return; }
    setShowConfirm(false);
    setSaving(true);
    let configSaved = false;
    try {
      await updateEsoftbusSettings(getPayload());
      configSaved = true;
      await restartEsoftbusService();
      toast.success('配置已保存，服务已重启');
      const loaded = await loadSettings();
      if (loaded && !loaded.localIpAddress) {
        toast.info('未获取 IPv4，请确认网络就绪后重启软总线');
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : '保存配置失败';
      toast.error(configSaved ? `配置已写入，但软总线服务重启失败：${message}` : message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Card className="border-border/40 bg-card/60">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Network className="size-4 text-primary" />
            软总线设置
          </CardTitle>
          <CardDescription>配置网络接口、运行模式和区域</CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center justify-center py-6 text-muted-foreground">
              <Loader2 className="mr-2 size-5 animate-spin" />正在加载配置...
            </div>
          ) : loadError ? (
            <div className="space-y-3" role="alert">
              <p className="text-sm text-destructive">{loadError}</p>
              <Button size="sm" variant="outline" onClick={() => void loadSettings()}>重新加载</Button>
            </div>
          ) : (
            <div className="max-w-2xl space-y-4">
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <Label className="text-sm">网卡配置</Label>
                  <Select
                    value={selectedInterface}
                    disabled={saving}
                    onValueChange={(value: EsoftbusInterface) => {
                      setSelectedInterface(value);
                      setEsoftbus((current) => ({
                        ...current,
                        interfaces: selectedInterfaces(value),
                      }));
                    }}
                  >
                    <SelectTrigger className="h-9 w-full text-base"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {ESOFTBUS_INTERFACES.map((name) => <SelectItem key={name} value={name}>{name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  {initialRef.current?.interfaces[selectedInterface] && (
                    <p className="text-sm text-muted-foreground">
                      {esoftbus.localIpAddress ? `当前 IPv4：${esoftbus.localIpAddress}` : '未获取 IPv4，请确认网络就绪后重启软总线'}
                    </p>
                  )}
                </div>
                <div className="space-y-1.5">
                  <Label className="text-sm">主从模式</Label>
                  <Select disabled={saving} value={String(esoftbus.master)} onValueChange={(value) => setEsoftbus((current) => ({ ...current, master: value === '0' ? 0 : 1 }))}>
                    <SelectTrigger className="h-9 w-full text-base"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="1">主模式</SelectItem>
                      <SelectItem value="0">从模式</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-sm">区域配置</Label>
                  <Input disabled={saving} value={esoftbus.regionName} onChange={(event) => setEsoftbus((current) => ({ ...current, regionName: event.target.value }))} className="h-9 text-base" placeholder="region0" />
                </div>
              </div>
              <div className="flex justify-start">
                <Button size="sm" onClick={requestSave} disabled={saving}>
                  {saving ? <Loader2 className="mr-1 size-3.5 animate-spin" /> : <Save className="mr-1 size-3.5" />}
                  {saving ? '保存中...' : '保存设置'}
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <AlertDialog open={showConfirm} onOpenChange={setShowConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>确认应用配置？</AlertDialogTitle>
            <AlertDialogDescription>确认后将写入配置并重启软总线服务，相关连接会短暂中断。</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={saving}>取消</AlertDialogCancel>
            <AlertDialogAction onClick={() => void saveSettings()} disabled={saving}>确认并重启服务</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export default function SoftbusPage() {
  const [activeTab, setActiveTab] = useState<SoftbusTab>('topology');
  const [selectedNode, setSelectedNode] = useState<INetworkDevice | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const handleNodeSelect = (node: INetworkDevice) => {
    setSelectedNode(node);
    setDrawerOpen(true);
  };

  return (
    <div className="space-y-6">
      <Tabs value={activeTab} onValueChange={(value) => { setActiveTab(value as SoftbusTab); setDrawerOpen(false); }} className="w-full">
        <TabsList aria-label="软总线分类" className="h-auto w-full max-w-md rounded-xl bg-[#F3F4F6] p-1">
          <TabsTrigger value="topology" className="flex-1 gap-2 rounded-lg py-2.5 text-xs font-semibold text-[#6B7280] data-[state=active]:bg-white data-[state=active]:text-[#111827] data-[state=active]:shadow-sm">
            <Share2 className="size-3.5" />设备组网
          </TabsTrigger>
          <TabsTrigger value="settings" className="flex-1 gap-2 rounded-lg py-2.5 text-xs font-semibold text-[#6B7280] data-[state=active]:bg-white data-[state=active]:text-[#111827] data-[state=active]:shadow-sm">
            <Network className="size-3.5" />软总线配置
          </TabsTrigger>
        </TabsList>

        <AnimatePresence mode="wait">
          <TabsContent value="topology" className="mt-6">
            {activeTab === 'topology' && <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.2 }}><NetworkTopology onNodeSelect={handleNodeSelect} /></motion.div>}
          </TabsContent>
          <TabsContent value="settings" className="mt-6">
            {activeTab === 'settings' && <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.2 }}><EsoftbusSettings /></motion.div>}
          </TabsContent>
        </AnimatePresence>
      </Tabs>

      <NodeDetailDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} node={selectedNode} tab="network" onDeviceNodeUpdate={() => undefined} />
    </div>
  );
}
