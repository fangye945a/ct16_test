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

import { strToU8, zipSync } from 'fflate';
import { MOCK_LOGS } from '@/data/logs';

const ROOT_LOG = '/storage/data/log';
const DEMO_LOGIN = 'admin';
const MOCK_TOKEN = 'ct16-mock-session';
const PASSWORD_KEY = 'ct16:mock-password-digest';
const g_settings = new Map<string, Record<string, unknown>>();
let g_systemOffset = 0;
const g_logFiles = {
    '/storage/data/log/system.log': MOCK_LOGS.map((item) => `[${item.level}] ${item.timestamp} ${item.source}  ${item.summary}\n${item.detail}`).join('\n'),
    '/storage/data/log/kernel.log': '[INFO] CT16 模拟内核启动\n[INFO] I/O 总线模块已就绪',
    '/data/log/faultlog/temp/fault-ct16-demo.log': '[WARN] 模拟现场网络瞬断，已自动恢复。',
    '/data/device.json': JSON.stringify({ model: 'CT16', environment: 'mock' }, null, 2),
};

async function PasswordDigest(password: string): Promise<string> {
    const bytes = new TextEncoder().encode(password);
    const hash = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function CheckPassword(value: unknown): Promise<boolean> {
    if (typeof value !== 'string') {
        return false;
    }
    const saved = localStorage.getItem(PASSWORD_KEY);
    return saved ? await PasswordDigest(value) === saved : value === 'Demo1234';
}

function LogEntries(directory: string) {
    return Object.entries(g_logFiles).flatMap(([path, content]) => path.slice(0, path.lastIndexOf('/')) === directory
        ? [{ path, name: path.split('/').at(-1), type: 'file', size: strToU8(content).length, modifiedAt: new Date().toISOString() }] : []);
}

function MockLogs(url: URL): Response | undefined {
    const path = url.searchParams.get('path') ?? '';
    const content = g_logFiles[path as keyof typeof g_logFiles];
    switch (url.pathname) {
        case '/api/files/roots':
            return Response.json({ roots: ['/data', ROOT_LOG], defaultLogDir: ROOT_LOG });
        case '/api/files/list':
            return Response.json({ entries: LogEntries(path) });
        case '/api/logs/files':
            return Response.json({ entries: LogEntries(url.searchParams.get('directory') ?? ROOT_LOG) });
        case '/api/files/preview':
        case '/api/logs/tail':
            return Response.json({ path, content: content ?? '', truncated: false, binary: false, nextOffset: 0, fileSize: strToU8(content ?? '').length });
        case '/api/files/download':
        case '/api/logs/download':
            return new Response(content ?? '');
        case '/api/logs/export': {
            const files = Object.fromEntries(url.searchParams.getAll('path').filter((item) => Object.hasOwn(g_logFiles, item))
                .map((item) => [item.split('/').at(-1), strToU8(g_logFiles[item as keyof typeof g_logFiles])]));
            return new Response(new Uint8Array(zipSync(files)), { headers: { 'Content-Type': 'application/zip' } });
        }
    }
}

function Settings(request: Request, body: Record<string, unknown>, path: string, defaults: Record<string, unknown>) {
    if (request.method === 'POST' || request.method === 'PUT') {
        g_settings.set(path, { ...(g_settings.get(path) ?? defaults), ...body });
    }
    return Response.json({ ...defaults, ...g_settings.get(path) });
}

/** @brief 在浏览器中处理会话、日志、重启和配置读写。 */
export async function MockSystem(request: Request, body: Record<string, unknown>): Promise<Response | undefined> {
    const url = new URL(request.url);
    const path = url.pathname;
    if (path === '/api/auth/status') {
        return Response.json({ isLoggedIn: request.headers.get('Authorization') === `Bearer ${MOCK_TOKEN}`, isSetup: true });
    }
    if (path === '/api/auth/login') {
        return body.username === DEMO_LOGIN && await CheckPassword(body.password)
            ? Response.json({ token: MOCK_TOKEN, expiresAt: Date.now() + 86_400_000 })
            : Response.json({ error: '演示账号或密码不正确' }, { status: 401 });
    }
    if (path === '/api/auth/change-password' || path === '/api/auth/verify-password') {
        if (!await CheckPassword(body.currentPassword ?? body.password)) {
            return Response.json({ error: '演示密码不正确' }, { status: 400 });
        }
        if (typeof body.newPassword === 'string') {
            localStorage.setItem(PASSWORD_KEY, await PasswordDigest(body.newPassword));
        }
        return Response.json({ status: 'ok' });
    }
    const log = MockLogs(url);
    if (log) {
        return log;
    }
    if (path === '/healthz' || path === '/node-red/health' || path === '/api/system/reboot') {
        return Response.json({ status: 'ok' });
    }
    if (path === '/api/system/config/backup') {
        return Response.json({ format: 'ct16-demo', settings: Object.fromEntries(g_settings) });
    }
    if (path === '/api/system/config/import') {
        try {
            const file = (await request.formData()).get('file');
            const backup = file instanceof File ? JSON.parse(await file.text()) : null;
            if (backup?.format !== 'ct16-demo' || !backup.settings || typeof backup.settings !== 'object') {
                throw new Error('invalid backup');
            }
            for (const [key, value] of Object.entries(backup.settings)) {
                if (key.startsWith('/api/') && value && typeof value === 'object') {
                    g_settings.set(key, value as Record<string, unknown>);
                }
            }
            return Response.json({ message: '模拟配置已恢复' });
        } catch {
            return Response.json({ error: '请选择通过演示页导出的配置文件' }, { status: 400 });
        }
    }
    if (path === '/api/system/config/factory-reset') {
        g_settings.clear();
        localStorage.removeItem(PASSWORD_KEY);
        return Response.json({ status: 'ok' });
    }
    if (path === '/api/system/appearance' || path === '/api/settings/appearance') {
        return Settings(request, body, '/api/settings/appearance', { systemName: 'CT16 设备管理平台', logoType: 'chip', logoImage: '' });
    }
    if (path === '/api/settings/time') {
        const response = Settings(request, body, path, { timezone: 'Asia/Shanghai', ntpServer: 'ntp.example.test', ntpEnabled: true });
        return Response.json({ ...await response.json(), systemTime: new Date(Date.now() + g_systemOffset).toISOString() });
    }
    if (path === '/api/settings/system-time') {
        const timestamp = Date.parse(String(body.systemTime));
        if (Number.isFinite(timestamp)) {
            g_systemOffset = timestamp - Date.now();
        }
        return Response.json({ status: 'ok' });
    }
    if (path === '/api/settings/appearance/logo') {
        const file = (await request.formData()).get('file');
        if (file instanceof File && file.type.startsWith('image/') && file.size <= 2_000_000) {
            return Settings(request, { logoType: 'custom', logoImage: URL.createObjectURL(file) }, '/api/settings/appearance', {});
        }
        return Response.json({ error: '请选择 2 MB 以内的图片' }, { status: 400 });
    }
    if (path === '/api/services/esoftbus/restart' || path === '/api/settings/network/apply' || path === '/api/settings/wireless/apply') {
        return Response.json({ status: 'ok' });
    }
    if (path === '/api/settings/network/reset' || path === '/api/settings/wireless/reset') {
        const prefix = path.slice(0, -'/reset'.length);
        for (const key of g_settings.keys()) {
            if (key === prefix || key.startsWith(prefix + '/')) {
                g_settings.delete(key);
            }
        }
        return Response.json({ status: 'ok' });
    }
    if (path === '/api/settings/network') {
        return Settings(request, body, path, { ethernetMode: 'independent', global: { netMode: 'dhcp', dnsServers: '192.0.2.53', brMembers: '' },
            interfaces: { eth0: { ifName: 'eth0', enabled: true, addressMode: 'auto', ipAddress: '192.0.2.16', subnetMask: '255.255.255.0' } } });
    }
    if (path === '/api/settings/wireless/modules') {
        return Settings(request, body, path, { slot1: 'wifi', slot2: 'ble' });
    }
    if (path === '/api/settings/wireless/interfaces/wifi/scan') {
        return Response.json({ networks: [{ ssid: 'CT16-Demo', signal: -48, security: 'WPA2' }] });
    }
    if (path.startsWith('/api/settings/wireless/interfaces/')) {
        return Settings(request, body, path, { enabled: true, addressMode: 'auto', ipAddress: '192.0.2.20', ssid: 'CT16-Demo', encryption: 'WPA2' });
    }
    const service = path.match(/^\/api\/services\/(sshd|hdcd)\/(start|stop)$/);
    if (service || path === '/api/services/status') {
        const key = '/api/services/status';
        const status = { sshd: true, hdcd: true, ...g_settings.get(key) };
        if (service) {
            g_settings.set(key, { ...status, [service[1]]: service[2] === 'start' });
        }
        return Response.json(g_settings.get(key) ?? status);
    }
}
