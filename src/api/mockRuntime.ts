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

import { MockApplications } from './mockApplications';
import { MockAgent, MockAgentSocket } from './mockAgent';
import { MockDeviceMarket } from './mockDeviceMarket';
import type { Ct16DeviceInstanceDto, Ct16DeviceModelListDto } from './deviceModels';
import { MockTopology } from './mockTopology';
import { MockSystem } from './mockSystem';
import { strToU8, zipSync } from 'fflate';
import type { Ct16DeviceModelDto } from './deviceModels';
import { MOCK_ALERT_EVENTS, MOCK_SYSTEM_INFO, MOCK_SYSTEM_METRICS } from '@/data/dashboard';
import { MOCK_DEVICE_MODELS } from '@/data/device-models';
import { MOCK_DEVICE_NODES, MOCK_MODULE_SLOTS, MOCK_NETWORK_DEVICES } from '@/data/topology';

const MOCK_OTA_UPLOADS = new Map<string, Record<string, unknown>>();
const MOCK_EDGE_PROJECTS = new Map<string, Record<string, any>>([
  ['tunnel-data-service', {
    id: 'tunnel-data-service', name: 'tunnel_data_service', displayName: '隧道数据服务', version: '1.2.0', vendor: 'OpenValley', description: '采集隧道现场数据并提供边缘 Web 服务。', status: 'running', processCount: 2, importedAt: '2026-09-10T09:30:00.000Z', lastStartedAt: '2026-09-10T09:30:05.000Z', parameters: [{ id: 'serverAddress', name: '服务器地址', type: 'string', required: true, default: '192.168.1.100', description: '数据上传服务器地址', sensitive: false }], processes: [
      { id: 'collector', name: 'collector', displayName: '数据采集进程', entry: 'bin/collector', status: 'running', pid: 2410, autoStart: true, restart: true, restartCount: 0, startReason: 'auto', uptimeSeconds: 86400, dependsOn: [], lastError: '', parameters: [{ id: 'sampleInterval', name: '采样周期', type: 'integer', default: 1000, minimum: 100, maximum: 60000, step: 100, unit: 'ms', description: '现场数据采样周期' }] },
      { id: 'uploader', name: 'uploader', displayName: '数据上传进程', entry: 'bin/uploader', status: 'running', pid: 2411, autoStart: true, restart: true, restartCount: 0, startReason: 'dependency', uptimeSeconds: 86400, dependsOn: ['collector'], lastError: '', parameters: [] },
    ],
  }],
  ['water-pump-monitor', {
    id: 'water-pump-monitor', name: 'water_pump_monitor', displayName: '泵站监控服务', version: '1.0.3', vendor: 'OpenValley', description: '水务泵站边缘监控与告警服务。', status: 'stopped', processCount: 1, importedAt: '2026-09-08T14:10:00.000Z', parameters: [], processes: [{ id: 'monitor', name: 'monitor', displayName: '泵站监控进程', entry: 'bin/monitor', status: 'stopped', autoStart: false, restart: true, restartCount: 0, startReason: 'manual', uptimeSeconds: 0, dependsOn: [], lastError: '', parameters: [] }],
  }],
]);
const g_alerts = MOCK_ALERT_EVENTS.map((item, index) => ({ ...item, active: index === 0 }));
const MOCK_EDGE_IMPORTS = new Map<string, Record<string, unknown>>();

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function overview() {
  return {
    device: {
      deviceName: MOCK_SYSTEM_INFO.deviceName,
      model: MOCK_SYSTEM_INFO.model,
      serialNumber: MOCK_SYSTEM_INFO.serialNumber,
      systemVersion: MOCK_SYSTEM_INFO.systemVersion,
      firmwareVersion: MOCK_SYSTEM_INFO.firmwareVersion,
    },
    status: {
      overallStatus: MOCK_SYSTEM_METRICS.overallStatus,
      statusMessage: '系统运行正常',
      uptimeSeconds: Math.floor((Date.now() - Date.parse(MOCK_SYSTEM_INFO.startedAt)) / 1000),
      sampledAt: new Date().toISOString(),
    },
    metrics: {
      cpuUsage: MOCK_SYSTEM_METRICS.cpuUsage,
      memoryUsage: MOCK_SYSTEM_METRICS.memoryUsage,
      diskUsage: MOCK_SYSTEM_METRICS.diskUsage,
      networkInMbps: MOCK_SYSTEM_METRICS.networkIn,
      networkOutMbps: MOCK_SYSTEM_METRICS.networkOut,
    },
    trends: {
      cpu: MOCK_SYSTEM_METRICS.cpuTrend,
      memory: MOCK_SYSTEM_METRICS.memoryTrend,
      disk: MOCK_SYSTEM_METRICS.diskTrend,
      network: MOCK_SYSTEM_METRICS.networkTrend,
    },
    alerts: g_alerts.filter((item) => item.active),
  };
}

function models(): Ct16DeviceModelListDto {
  return {
    models: MOCK_DEVICE_MODELS.map((model) => ({
      schemaVersion: 1,
      id: model.id,
      pluginFile: model.sourceFile || `${model.id}.json`,
      modelName: model.name,
      deviceType: model.type,
      deviceVendor: model.vendor || 'OpenValley',
      deviceModel: model.deviceModel || model.name,
      version: model.version,
      description: model.description,
      protocolDescription: '模拟设备模型接口',
      interfaces: (model.interfaces || []).map((item) => ({
        name: item.name,
        id: item.identifier,
        type: item.type,
        defaultConfigJSON: JSON.stringify(item.defaultConfig),
        description: item.description,
        requiresDeviceAddress: false,
      })),
      statuses: (model.statusDataPoints || model.dataPoints).map((item) => ({
        id: item.id,
        name: item.name,
        dataType: item.dataType,
        isEnum: item.dataType === 'enum',
        required: false,
        unit: item.unit,
        minimum: '',
        maximum: '',
        step: '',
        description: item.description,
        exampleJSON: JSON.stringify(0),
        values: [],
      })),
      controls: (model.controlDataPoints || []).map((item) => ({
        id: item.id,
        name: item.name,
        dataType: item.dataType,
        isEnum: item.dataType === 'enum',
        required: false,
        unit: item.unit,
        minimum: '',
        maximum: '',
        step: '',
        description: item.description,
        exampleJSON: JSON.stringify(0),
        values: [],
      })),
      applicableScenarios: model.applicableScenarios ?? [],
      createdAt: model.createdAt,
      syncStatus: model.status === 'synced' ? 'synced' : 'unsynced',
      tags: model.tags,
      iconId: '',
      iconUrl: '',
    })),
    types: [...new Set(MOCK_DEVICE_MODELS.map((model) => model.type))],
    warnings: [],
  };
}

function modules() {
  const items = MOCK_MODULE_SLOTS.filter((item) => item.status !== 'empty').map((item, index) => ({
    groupIndex: item.slotNumber,
    moduleId: index + 1,
    moduleType: index + 1,
    displayName: item.name,
    category: item.type,
    configStatus: 0,
    errCode: 0,
    canIdUp: 0,
    canIdDown: 0,
    isOnline: item.status !== 'fault',
    version: item.version,
    portStatus: 0,
    funcMask: 0,
    adcValue: item.adcValue,
    channelCount: item.channels,
    ports: item.channelList.map((channel) => ({
      index: channel.index,
      label: channel.label,
      direction: 'io',
      value: channel.value,
      unit: channel.unit,
      status: channel.status,
    })),
  }));
  return { modules: items, totalCount: items.length, onlineCount: items.filter((item) => item.isOnline).length };
}

function deviceInstances(): { instances: Ct16DeviceInstanceDto[] } {
  return {
    instances: MOCK_DEVICE_NODES.slice(0, 6).map((item) => ({
      name: item.name,
      sn: item.serialNumber,
      type: item.deviceType,
      vendor: 'OpenValley',
      model: item.modelName || item.deviceType,
      devPoint: item.address,
      remark: item.description,
      info: item.value,
      location: item.location,
      reportIntervalSec: 15,
      interfaceConfigs: { [item.interfaceType]: [item.address] },
      interfaceTypes: { [item.interfaceType]: item.interfaceType },
    })),
  };
}

const g_deviceModels = models();
const g_deviceInstances = deviceInstances();
const g_deviceDrafts = new Map<string, Ct16DeviceModelDto>();
const g_cloudConnections = new Map([['mock-cloud-1', cloudConnection()]]);

function cloudEndpoint(host: string, port: number) {
  return { host, port, username: 'mock-user', passwordConfigured: true };
}

function cloudConnection() {
  return {
    id: 'mock-cloud-1',
    name: '模拟云平台',
    runtime: { state: 'connected', activeEndpoint: 'primary', activeHost: 'mock-cloud.local', activePort: 1883, lastError: '' },
    provider: 'standard_mqtt',
    config: {
      enabled: true,
      cloudType: 'standard_mqtt',
      clientId: 'ct16-mock-client',
      topicPrefix: 'ct16/mock',
      keepaliveSec: 60,
      qos: 1,
      reportIntervalSec: 30,
      primary: cloudEndpoint('mock-cloud.local', 1883),
      backup: cloudEndpoint('mock-cloud-backup.local', 1883),
      tls: { enabled: false },
    },
  };
}

function otaStatus(id: string, overrides: Record<string, unknown> = {}) {
  const current = MOCK_OTA_UPLOADS.get(id) || {};
  return {
    id,
    fileName: current.fileName || 'ct16-firmware.img',
    fileSize: current.fileSize || 0,
    lastModified: current.lastModified || Date.now(),
    receivedSize: current.receivedSize || 0,
    status: current.status || 'uploading',
    skippedUpload: false,
    createdAt: current.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...current,
    ...overrides,
  };
}

function edgeProject(id: string): Record<string, any> | undefined {
  const project = MOCK_EDGE_PROJECTS.get(id);
  return project ? clone(project) : undefined;
}

function edgeProjectAction(pathname: string, method: string): Response | null {
  const match = pathname.match(/^\/api\/edge-projects\/([^/]+)(?:\/(start|stop|restart))?$/);
  if (!match) return null;
  const id = decodeURIComponent(match[1]);
  const project = MOCK_EDGE_PROJECTS.get(id);
  if (!project) return jsonResponse({ message: '工程不存在' }, 404);
  if (method === 'DELETE') {
    MOCK_EDGE_PROJECTS.delete(id);
    return jsonResponse({ status: 'ok' });
  }
  const action = match[2];
  if (action) {
    const nextStatus = action === 'stop' ? 'stopped' : 'running';
    project.status = nextStatus;
    project.lastStartedAt = action === 'stop' ? project.lastStartedAt : new Date().toISOString();
    project.processes.forEach((item: Record<string, unknown>) => { item.status = nextStatus === 'running' ? 'running' : 'stopped'; item.pid = nextStatus === 'running' ? 2500 + Math.floor(Math.random() * 500) : undefined; });
  }
  return jsonResponse(clone(project));
}

function ExportMockModels(models: Ct16DeviceModelDto[]): Response {
  const files = Object.fromEntries(models.map((item, index) => [`model-${index + 1}.json`, strToU8(JSON.stringify(item, null, 2))]));
  return new Response(new Uint8Array(zipSync(files)), { headers: { 'Content-Type': 'application/zip' } });
}

function SaveMockModel(body: Record<string, unknown>, existing?: Ct16DeviceModelDto): Response {
  const draftId = String(body.draftId);
  const draft = g_deviceDrafts.get(draftId);
  if (!draft) {
    return jsonResponse({ error: '模拟导入已过期' }, 404);
  }
  draft.modelName = String(body.modelName || draft.modelName);
  draft.description = String(body.description ?? draft.description);
  if (existing) {
    Object.assign(existing, { ...draft, id: existing.id });
  } else {
    g_deviceModels.models.push(draft);
  }
  g_deviceDrafts.delete(draftId);
  return jsonResponse(existing ?? draft);
}

async function InspectMockModels(request: Request): Promise<Response | undefined> {
  const path = new URL(request.url).pathname;
  if (!path.startsWith('/api/device-models/') || !path.endsWith('/inspect')) {
    return;
  }
  const form = await request.formData();
  const files = [...form.getAll('file'), ...form.getAll('files')].filter((item): item is File => item instanceof File);
  if (!files.length) {
    return jsonResponse({ error: '请选择要模拟导入的文件' }, 400);
  }
  const preset = models().models[0];
  const items = files.map((file) => {
    const draftId = crypto.randomUUID();
    const model = { ...structuredClone(preset), id: draftId, pluginFile: file.name, modelName: file.name.replace(/\.[^.]+$/, ''),
      description: '浏览器模拟导入的设备模型', createdAt: new Date().toISOString() };
    g_deviceDrafts.set(draftId, model);
    return { source: file.name, draftId, model };
  });
  return jsonResponse(path.endsWith('/packages/inspect') ? { items } : items[0]);
}

function routeResponse(pathname: string, method: string, body: unknown, headers: Headers): Response {
  const data = (body || {}) as Record<string, unknown>;
  const market = MockDeviceMarket(pathname, method, data, g_deviceModels.models);
  if (market) return market;
  const topology = MockTopology(pathname, method, data);
  if (topology) return topology;
  if (pathname === '/api/system/overview') return jsonResponse(overview());
  if (pathname === '/api/system/alerts') {
    if (method === 'DELETE') {
      for (let index = g_alerts.length - 1; index >= 0; index--) {
        if (!g_alerts[index].active) g_alerts.splice(index, 1);
      }
    }
    return jsonResponse({ alerts: g_alerts, total: g_alerts.length });
  }
  if (pathname.startsWith('/api/system/alerts/') && method === 'DELETE') {
    const index = g_alerts.findIndex((item) => item.id === pathname.split('/').at(-1) && !item.active);
    if (index >= 0) g_alerts.splice(index, 1);
    return jsonResponse({ status: 'ok' });
  }
  if (pathname === '/api/edge-projects') return jsonResponse({ projects: [...MOCK_EDGE_PROJECTS.values()].map(clone) });
  if (pathname.startsWith('/api/edge-project-imports')) {
    const parts = pathname.split('/');
    const taskId = parts[3];
    if (pathname === '/api/edge-project-imports' && method === 'POST') {
      const data = (body || {}) as Record<string, unknown>;
      const id = `mock-edge-import-${Date.now()}`;
      MOCK_EDGE_IMPORTS.set(id, { id, fileName: data.fileName || 'project.ohcp', fileSize: data.fileSize || 0, uploadedSize: 0, stage: 'uploading' });
      return jsonResponse(clone(MOCK_EDGE_IMPORTS.get(id)));
    }
    if (taskId && pathname.endsWith('/chunks') && method === 'PUT') {
      const task = MOCK_EDGE_IMPORTS.get(taskId);
      if (!task) return jsonResponse({ message: '导入任务不存在' }, 404);
      const range = headers.get('Content-Range')?.match(/bytes \d+-(\d+)\/(\d+)/);
      if (range) { task.uploadedSize = Number(range[1]) + 1; task.fileSize = Number(range[2]); }
      return jsonResponse(clone(task));
    }
    if (taskId && pathname.endsWith('/complete') && method === 'POST') {
      const task = MOCK_EDGE_IMPORTS.get(taskId);
      if (!task) return jsonResponse({ message: '导入任务不存在' }, 404);
      task.stage = 'succeeded';
      return jsonResponse(clone(task));
    }
    if (taskId && method === 'DELETE') { MOCK_EDGE_IMPORTS.delete(taskId); return jsonResponse({ status: 'ok' }); }
    if (taskId) return jsonResponse(clone(MOCK_EDGE_IMPORTS.get(taskId) || {}));
  }
  if (pathname.startsWith('/api/edge-projects/')) {
    const actionResponse = edgeProjectAction(pathname, method);
    if (actionResponse) return actionResponse;
    const parts = pathname.split('/');
    const project = edgeProject(decodeURIComponent(parts[3]));
    if (!project) return jsonResponse({ message: '工程不存在' }, 404);
    if (parts[4] === 'processes' && parts[6]) {
      const process = project.processes.find((item: Record<string, unknown>) => item.id === decodeURIComponent(parts[5]));
      if (!process) return jsonResponse({ message: '进程不存在' }, 404);
      process.status = parts[6] === 'stop' ? 'stopped' : 'running';
      return jsonResponse(project);
    }
    if (parts[4] === 'parameters') {
      if (method === 'GET') return jsonResponse({ revision: 1, project: { serverAddress: '192.168.1.100' }, processes: { collector: { sampleInterval: 1000 } } });
      return jsonResponse({ project, affectedProcesses: [] });
    }
    if (parts[4] === 'logs') return jsonResponse({ content: `[mock] ${project.displayName} 运行正常\n[mock] 进程状态：${project.status}\n` });
    return jsonResponse(project);
  }
  if (pathname === '/api/settings/time') return jsonResponse({ timezone: 'Asia/Shanghai', ntpServer: 'ntp.aliyun.com', ntpEnabled: true, systemTime: new Date().toISOString() });
  if (pathname === '/api/settings/timezones') return jsonResponse({ timezones: ['Asia/Shanghai', 'Asia/Tokyo', 'UTC'], offsets: { 'Asia/Shanghai': 8, 'Asia/Tokyo': 9, UTC: 0 } });
  if (pathname === '/api/settings/network') return jsonResponse({ global: { netMode: 'dhcp', dnsServers: '223.5.5.5', brMembers: '' }, interfaces: {} });
  if (pathname === '/api/settings/wireless/modules') return jsonResponse({ slot1: 'wifi', slot2: 'ble' });
  if (pathname === '/api/services/status') return jsonResponse({ sshd: true, hdcd: true });
  if (pathname === '/api/topology/modules') return jsonResponse(modules());
  if (pathname === '/api/topology/wireless-modules') return jsonResponse({ slot1: { type: 'wifi', ipAddress: '192.168.1.10', signalStrength: '-48 dBm', broadcastName: 'CT16-Mock', macAddress: '02:16:00:00:00:01', version: '1.0.0' }, slot2: { type: 'ble', version: '1.0.0' } });
  if (pathname === '/api/topology/network/devices') return jsonResponse({ devices: MOCK_NETWORK_DEVICES.map((item) => ({ devId: item.id, devName: item.name, devVersion: item.firmware, deviceType: item.deviceType, onlineStatus: item.status === 'online', role: item.role, isLocal: item.role === 'master' })), totalCount: MOCK_NETWORK_DEVICES.length, onlineCount: MOCK_NETWORK_DEVICES.filter((item) => item.status === 'online').length });
  if (pathname === '/api/topology/network/custom-devices') {
    const devices = MOCK_NETWORK_DEVICES.map((item) => ({
      devId: item.id, devName: item.name, devVersion: item.firmware, deviceType: item.deviceType, onlineStatus: item.status === 'online',
      role: item.role, isLocal: item.role === 'master', sn: item.sn ?? item.id,
      customData: btoa(JSON.stringify({ ip: item.ip, fwVer: item.firmware, master: item.role === 'master' ? 1 : 0 })),
    }));
    return jsonResponse({ devices, totalCount: devices.length, onlineCount: devices.filter((item) => item.onlineStatus).length });
  }
  if (pathname === '/api/device-models') {
    if (method === 'POST') return SaveMockModel(data);
    return jsonResponse(g_deviceModels);
  }
  if (pathname === '/api/device-models/export' && method === 'POST') return ExportMockModels(g_deviceModels.models);
  if (pathname.startsWith('/api/device-models/imports/') && method === 'DELETE') {
    g_deviceDrafts.delete(pathname.split('/').at(-1) ?? '');
    return new Response(null, { status: 204 });
  }
  const modelRoute = pathname.match(/^\/api\/device-models\/([^/]+)(?:\/(export|config|config-package|replace))?$/);
  if (modelRoute && (modelRoute[2] || method !== 'GET')) {
    const modelId = decodeURIComponent(modelRoute[1]);
    const item = g_deviceModels.models.find((model) => model.id === modelId);
    if (!item) return jsonResponse({ error: '模拟模型不存在' }, 404);
    if (modelRoute[2] === 'replace') return SaveMockModel(data, item);
    if (modelRoute[2] === 'export' || modelRoute[2] === 'config-package') return ExportMockModels([item]);
    if (modelRoute[2] === 'config') return jsonResponse(item);
    if (method === 'DELETE') {
      g_deviceModels.models.splice(g_deviceModels.models.indexOf(item), 1);
      return new Response(null, { status: 204 });
    }
    Object.assign(item, data);
    return jsonResponse(item);
  }
  if (pathname.match(/^\/api\/device-models\/[^/]+\/interfaces$/)) {
    const id = decodeURIComponent(pathname.split('/')[3]);
    return jsonResponse({ interfaces: g_deviceModels.models.find((item) => item.id === id)?.interfaces ?? [] });
  }
  if (pathname === '/api/device-instances/batch') {
    const devices = Array.isArray(data.devices) ? data.devices : [];
    const results = devices.map((item) => {
      if (g_deviceInstances.instances.some(({ sn }) => sn === item.sn)) {
        return { sn: item.sn, success: false, error: '模拟设备序列号重复' };
      }
      g_deviceInstances.instances.push(item);
      return { sn: item.sn, success: true };
    });
    return jsonResponse({ results, total: results.length, succeeded: results.filter((result) => result.success).length });
  }
  if (pathname === '/api/device-instances') {
    if (method !== 'POST') return jsonResponse(g_deviceInstances);
    if (g_deviceInstances.instances.some(({ sn }) => sn === data.sn)) return jsonResponse({ error: '模拟设备序列号重复' }, 409);
    g_deviceInstances.instances.push(data as unknown as Ct16DeviceInstanceDto);
    return jsonResponse(data);
  }
  if (pathname.startsWith('/api/device-instances/')) {
    const [, , , rawSn, operation] = pathname.split('/');
    const sn = decodeURIComponent(rawSn);
    const index = g_deviceInstances.instances.findIndex((item) => item.sn === sn);
    if (index < 0) return jsonResponse({ error: '模拟设备不存在' }, 404);
    if (operation) return jsonResponse({ success: true, code: 0, info: JSON.stringify({ temperature: 42.6, status: 1 }) });
    const item = g_deviceInstances.instances[index];
    if (method === 'DELETE') g_deviceInstances.instances.splice(index, 1);
    if (method === 'PUT') Object.assign(item, data);
    return jsonResponse(item);
  }
  if (pathname === '/api/cloud/providers' || pathname === '/api/cloud/plugins') return jsonResponse([{ id: 'standard_mqtt', displayName: '标准 MQTT', available: true, capabilities: 0, source: 'builtin', path: '', fileName: '', size: 0, modifiedMs: 0, activeInstances: 1 }]);
  if (pathname === '/api/cloud/connections') {
    if (method === 'POST') {
      const item = cloudConnection();
      item.id = crypto.randomUUID();
      item.name = String(data.name);
      item.provider = String(data.provider);
      Object.assign(item.config, data.config);
      g_cloudConnections.set(item.id, item);
      return jsonResponse(item);
    }
    const connections = [...g_cloudConnections.values()].map(({ id, name, provider, config, runtime }) => ({
      id, name, provider, enabled: config.enabled, state: runtime.state, lastConnectedAtMs: Date.now(), lastError: runtime.lastError,
    }));
    return jsonResponse({ connections, maxCount: 4 });
  }
  if (pathname.startsWith('/api/cloud/connections/')) {
    const [, , , , id, action] = pathname.split('/');
    const item = g_cloudConnections.get(id);
    if (!item) return jsonResponse({ error: '模拟平台连接不存在' }, 404);
    if (action === 'enabled') {
      item.config.enabled = data.enabled === true;
      item.runtime.state = item.config.enabled ? 'connected' : 'disabled';
    } else if (action === 'reconnect') {
      item.runtime.state = item.config.enabled ? 'connected' : 'disabled';
    } else if (action === 'mqtt-records') {
      return jsonResponse({ records: [], nextCursor: 0, hasMore: false, total: 0, droppedCount: 0 });
    } else if (method === 'DELETE') {
      g_cloudConnections.delete(id);
    } else if (method === 'PUT' || method === 'POST') {
      item.name = String(data.name ?? item.name);
      item.provider = String(data.provider ?? item.provider);
      Object.assign(item.config, data.config);
    }
    return jsonResponse(item);
  }
  if (pathname === '/api/ota/uploads' && method === 'POST') {
    const data = (body || {}) as Record<string, unknown>;
    const id = `mock-ota-${Date.now()}`;
    MOCK_OTA_UPLOADS.set(id, { fileName: data.fileName, fileSize: data.fileSize, lastModified: data.lastModified, status: 'uploading', receivedSize: 0 });
    return jsonResponse(otaStatus(id));
  }
  if (pathname.match(/^\/api\/ota\/uploads\/[^/]+\/content$/) && method === 'PUT') {
    const id = pathname.split('/')[4];
    const range = headers.get('Content-Range')?.match(/bytes \d+-(\d+)\/\d+/);
    if (!MOCK_OTA_UPLOADS.has(id)) return jsonResponse({ error: '模拟升级任务不存在' }, 404);
    MOCK_OTA_UPLOADS.set(id, { ...MOCK_OTA_UPLOADS.get(id), receivedSize: range ? Number(range[1]) + 1 : 0 });
    return jsonResponse(otaStatus(id));
  }
  if (pathname.match(/^\/api\/ota\/(uploads|jobs)\/[^/]+$/)) {
    const id = pathname.split('/')[4];
    if (method === 'DELETE') {
      MOCK_OTA_UPLOADS.delete(id);
      return jsonResponse({ status: 'ok' });
    }
    if (!MOCK_OTA_UPLOADS.has(id)) return jsonResponse({ error: '模拟升级任务不存在' }, 404);
    return jsonResponse(otaStatus(id, pathname.includes('/jobs/') ? { status: 'succeeded', receivedSize: otaStatus(id).fileSize } : {}));
  }
  if (pathname.match(/^\/api\/ota\/uploads\/[^/]+\/complete$/)) {
    const id = pathname.split('/')[4];
    MOCK_OTA_UPLOADS.set(id, { ...MOCK_OTA_UPLOADS.get(id), status: 'succeeded' });
    return jsonResponse(otaStatus(id));
  }
  if (pathname === '/api/files/roots') return jsonResponse({ roots: ['/root', '/data', '/var/log'], defaultLogDir: '/var/log' });
  return jsonResponse({ error: '当前操作缺少演示数据' }, 404);
  return jsonResponse({}, 404);
}

export function installMockRuntime(): void {
  if (typeof window === 'undefined' || window.__ct16MockRuntimeInstalled) return;
  const nativeFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input, window.location.href);
    if (url.origin !== window.location.origin && !['blob:', 'data:'].includes(url.protocol)) {
      throw new Error('演示站只使用本地数据');
    }
    if (!(url.pathname.startsWith('/api/') || url.pathname === '/healthz' || url.pathname === '/node-red/health')) {
      return nativeFetch(input, init);
    }
    const request = new Request(input, init);
    request.signal.throwIfAborted();
    const contentType = request.headers.get('Content-Type') ?? '';
    const body = contentType.includes('application/json') && request.body ? await request.json() : {};
    return MockApplications(request, body) ?? MockAgent(request, body) ?? await MockSystem(request, body) ?? await InspectMockModels(request)
      ?? routeResponse(url.pathname, request.method, body, request.headers);
  };
  const NativeEventSource = window.EventSource;
  class MockEventSource {
    static readonly CONNECTING = 0;
    static readonly OPEN = 1;
    static readonly CLOSED = 2;
    readonly CONNECTING = 0;
    readonly OPEN = 1;
    readonly CLOSED = 2;
    readyState = MockEventSource.OPEN;
    onmessage: ((event: MessageEvent) => void) | null = null;
    onerror: (() => void) | null = null;
    private readonly timer: number;

    constructor() {
      this.timer = window.setInterval(() => {
        if (this.readyState === MockEventSource.OPEN) {
          this.onmessage?.(new MessageEvent('message', { data: `[mock] ${new Date().toISOString()} 系统运行正常` }));
        }
      }, 1300);
    }

    close(): void {
      this.readyState = MockEventSource.CLOSED;
      window.clearInterval(this.timer);
    }
  }
  window.WebSocket = MockAgentSocket as unknown as typeof WebSocket;
  window.EventSource = (MockEventSource as unknown as typeof NativeEventSource);
  window.__ct16MockRuntimeInstalled = true;
}

declare global {
  interface Window { __ct16MockRuntimeInstalled?: boolean }
}
