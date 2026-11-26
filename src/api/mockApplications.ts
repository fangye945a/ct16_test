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

import type { Ct16ApplicationInfoDto, Ct16ApplicationUpgradeDto, Ct16ApplicationControlDto, Ct16ApplicationProcessSettingsDto } from './types';

const g_apps: Ct16ApplicationInfoDto[] = [
    { packageName: 'tunnel_data_service', version: '1.2.0', status: 'running', memoryBytes: 12_582_912, cpuPercent: 2.1,
        processes: [
            { name: 'collector', status: 'running', pid: 2410, autoStart: true, dependsOn: [], memoryBytes: 8_388_608, cpuPercent: 1.4 },
            { name: 'uploader', status: 'running', pid: 2411, autoStart: true, dependsOn: ['collector'], memoryBytes: 4_194_304, cpuPercent: 0.7 },
        ] },
    { packageName: 'pump_monitor', version: '1.0.3', status: 'stopped', memoryBytes: null, cpuPercent: null,
        processes: [{ name: 'monitor', status: 'stopped', autoStart: false, dependsOn: [], memoryBytes: null, cpuPercent: null }] },
];
const g_tasks = new Map<string, Ct16ApplicationControlDto>();
const g_uploads = new Map<string, Ct16ApplicationUpgradeDto>();
const g_settings = new Map<string, Ct16ApplicationProcessSettingsDto>();
const g_parameters = new Map<string, { key: string; description: string; value: string; revision: string }[]>();

const PREFIX = '/api/app-upgrade';

/** @brief 模拟应用管理、分块上传与进程启停。 */
export function MockApplications(request: Request, body: Record<string, unknown>): Response | undefined {
    const path = new URL(request.url).pathname;
    if (!path.startsWith(PREFIX + '/')) {
        return;
    }
    const [, group, key, operation, processName] = path.slice(PREFIX.length).split('/').map(decodeURIComponent);
    if (group === 'apps' && !key) {
        return Response.json({ apps: g_apps, totalCount: g_apps.length });
    }
    if (group === 'apps') {
        const app = g_apps.find((item) => item.packageName === key);
        if (!app) {
            return Response.json({ error: '模拟应用不存在' }, { status: 404 });
        }
        if (operation === 'control' && (body.action === 'start' || body.action === 'stop')) {
            const status = body.action === 'start' ? 'running' : 'stopped';
            const targets = typeof body.processName === 'string' ? app.processes.filter((item) => item.name === body.processName) : app.processes;
            targets.forEach((item, index) => Object.assign(item, {
                status, pid: status === 'running' ? 2510 + index : undefined,
                memoryBytes: status === 'running' ? 4_194_304 : null, cpuPercent: status === 'running' ? 0.8 : null,
            }));
            app.status = app.processes.every((item) => item.status === status) ? status : 'partial';
            app.memoryBytes = app.processes.reduce((sum, item) => sum + (item.memoryBytes ?? 0), 0);
            app.cpuPercent = app.processes.reduce((sum, item) => sum + (item.cpuPercent ?? 0), 0);
            const task: Ct16ApplicationControlDto = { id: crypto.randomUUID(), packageName: key, action: body.action, status: 'succeeded' };
            g_tasks.set(task.id, task);
            return Response.json(task);
        }
        if (operation === 'processes') {
            const process = app.processes.find((item) => item.name === processName);
            if (!process) {
                return Response.json({ error: '模拟进程不存在' }, { status: 404 });
            }
            const id = JSON.stringify([key, processName]);
            const value = g_settings.get(id) ?? {
                autoStart: process.autoStart, restart: true, delayMs: 0, dependsOn: process.dependsOn, revision: '1', lifecycleSupported: true,
            };
            if (request.method === 'PUT') {
                const next = { ...value, ...body, revision: crypto.randomUUID() };
                g_settings.set(id, next);
                Object.assign(process, { autoStart: next.autoStart, dependsOn: next.dependsOn });
            }
            return Response.json(g_settings.get(id) ?? value);
        }
        if (operation === 'parameters') {
            const current = g_parameters.get(key) ?? [{ key: 'sampleInterval', description: '采样周期（毫秒）', value: '1000', revision: '1' }];
            const next = current.filter((item) => item.key !== body.key);
            if (request.method === 'POST' || request.method === 'PUT') {
                next.push({ key: String(body.key), description: String(body.description ?? ''), value: String(body.value ?? ''), revision: crypto.randomUUID() });
            }
            if (request.method !== 'GET') {
                g_parameters.set(key, next);
            }
            return Response.json(request.method === 'GET' ? current : next);
        }
    }
    if (group === 'control-tasks') {
        return Response.json(g_tasks.get(key) ?? { error: '模拟任务不存在' }, { status: g_tasks.has(key) ? 200 : 404 });
    }
    if (group === 'uploads' && !key && request.method === 'POST') {
        const stamp = new Date().toISOString();
        const upload: Ct16ApplicationUpgradeDto = {
            id: crypto.randomUUID(), fileName: String(body.fileName ?? ''), fileSize: Number(body.fileSize),
            lastModified: Number(body.lastModified), receivedSize: 0, status: 'uploading', operator: 'admin',
            rolledBack: false, createdAt: stamp, updatedAt: stamp,
        };
        g_uploads.set(upload.id, upload);
        return Response.json(upload);
    }
    const upload = g_uploads.get(key);
    if (group === 'uploads' && upload) {
        if (request.method === 'DELETE') {
            g_uploads.delete(key);
            return new Response(null, { status: 204 });
        }
        if (operation === 'content') {
            const end = request.headers.get('Content-Range')?.match(/^bytes \d+-(\d+)\//)?.[1];
            upload.receivedSize = Math.min(upload.fileSize, Number(end ?? -1) + 1);
        }
        if (operation === 'complete') {
            upload.status = 'succeeded';
            upload.packageName = upload.fileName.replace(/\.[^.]+$/, '');
            upload.version = '1.0.0';
            upload.log = '模拟安装完成。';
            if (!g_apps.some((app) => app.packageName === upload.packageName)) {
                g_apps.push({ packageName: upload.packageName, version: upload.version, status: 'stopped', processes: [], memoryBytes: null, cpuPercent: null });
            }
        }
        upload.updatedAt = new Date().toISOString();
        return Response.json(upload);
    }
    return Response.json({ error: '模拟应用请求不存在' }, { status: 404 });
}
