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

import type { Ct16DeviceModelDto } from './deviceModels';

const SCENARIO = { industryId: 'industrial', industryName: '工业控制', scenarioId: 'monitor', scenarioName: '设备监测' };
const PREFIX = '/api/device-model-market';
let g_config = { baseUrl: 'https://market.example.test', clientId: 'ct16-demo', clientSecretConfigured: true };

/** @brief 模拟模型市场的筛选、详情下载与本地配置。 */
export function MockDeviceMarket(path: string, method: string, body: Record<string, unknown>, models: Ct16DeviceModelDto[]): Response | undefined {
    if (!path.startsWith(PREFIX + '/')) {
        return;
    }
    const command = decodeURIComponent(path.slice(PREFIX.length + 1));
    const records = models.map((item) => ({
        ...item, resourceId: item.id, protocolCode: item.id, modelVersion: item.version,
        scenarios: [SCENARIO], updatedAt: item.createdAt, createTime: item.createdAt, updateTime: item.createdAt,
        shelveStatus: 'online', modelSnapshotJson: item,
    }));
    if (command === 'config') {
        if (method === 'PUT') {
            g_config = { baseUrl: String(body.baseUrl), clientId: String(body.clientId), clientSecretConfigured: Boolean(body.clientSecret) };
        }
        return Response.json(g_config);
    }
    if (command === 'facets' || command === 'industries' || command === 'scenarios') {
        return Response.json({ deviceTypes: [...new Set(models.map((item) => item.deviceType))], scenarios: [SCENARIO],
            industries: [{ industryId: SCENARIO.industryId, industryName: SCENARIO.industryName, childs: [] }] });
    }
    if (command === 'query') {
        const query = String(body.keyword ?? '').trim().toLowerCase();
        const size = Math.max(1, Number(body.size) || 12);
        const current = Math.max(1, Number(body.current) || 1);
        const matches = records.filter((item) => [item.modelName, item.deviceType, item.deviceVendor, item.deviceModel]
            .some((value) => value.toLowerCase().includes(query)));
        return Response.json({ current, size, total: matches.length, records: matches.slice((current - 1) * size, current * size) });
    }
    if (command === 'download') {
        const ids: unknown[] = Array.isArray(body.resourceIds) ? body.resourceIds : [];
        return Response.json({ results: ids.map((resourceId) => ({ resourceId, model: models.find((item) => item.id === resourceId) })) });
    }
    if (command === 'publish') {
        return Response.json({ success: true, releaseId: crypto.randomUUID(), message: '模型已模拟发布' });
    }
    if (command === 'sync-status') {
        return Response.json({ models });
    }
    const item = records.find((value) => value.resourceId === command);
    return item ? Response.json(item) : Response.json({ error: '演示模型不存在' }, { status: 404 });
}
