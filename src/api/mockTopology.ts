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

const g_levels = new Map<string, number>();
const g_uart = new Map<string, Record<string, number>>();
const g_serial = new Map<string, string>();
const g_analog = new Map<string, number>();
const g_softbus = {
    master: 1, deviceId: 'CT16-MOCK-0001', deviceName: 'CT16 模拟控制器', plugCfgDir: '/userdata/esoftbus/plug/',
    hardwareCfgFile: '/userdata/esoftbus/hw.cfg', dbRootPath: '/niobe470/devDB', regionName: 'region0',
    interfaces: { eth0: 'eth0', eth1: '' }, configPath: '/userdata/esoftbus/esoftbus/esoftbus.cfg',
    hardwareConfigPath: '/userdata/esoftbus/hw.cfg', localIpAddress: '192.0.2.16',
};

/** @brief 模拟本机 I/O 读写与组网设置，所有状态驻留于浏览器。 */
export function MockTopology(path: string, method: string, body: Record<string, unknown>): Response | undefined {
    if (path === '/api/settings/esoftbus') {
        if (method === 'PUT') {
            Object.assign(g_softbus, body);
        }
        return Response.json(g_softbus);
    }
    const match = path.match(/^\/api\/topology\/modules\/(\d+)\/(.+)$/);
    if (!match) {
        return;
    }
    const [, group, operation] = match;
    const groupIndex = Number(group);
    const [kind, number, action] = operation.split('/');
    const index = Number(number);
    const key = `${group}:${number}`;
    if (kind === 'ports') {
        if (action === 'control') {
            g_levels.set(key, Number(body.level) ? 1 : 0);
        }
        const level = g_levels.get(key) ?? index % 2;
        return Response.json({ groupIndex, portNum: index, level, levelStr: level ? '高电平' : '低电平' });
    }
    if (kind === 'group-control' || kind === 'group-detect') {
        let statusCode = 0;
        for (let port = 1; port <= 8; port++) {
            const bit = 1 << (port - 1);
            const portKey = `${group}:${port}`;
            if (kind === 'group-control' && (Number(body.ctrlMask) & bit)) {
                g_levels.set(portKey, Number(Boolean(Number(body.ctrlCode) & bit)));
            }
            if (g_levels.get(portKey) ?? port % 2) {
                statusCode |= bit;
            }
        }
        return Response.json({ statusCode, status: 'ok' });
    }
    if (kind === 'analog') {
        if (action === 'control') {
            g_analog.set(key, Number(body.value) || 0);
        }
        const value = g_analog.get(key) ?? 2.5;
        return Response.json({ groupIndex, channelNum: index, value, unit: 'V', rawValue: Math.round(value * 1000) });
    }
    if (kind === 'ao') {
        const channels = Array.from({ length: 4 }, (_, offset) => {
            const channelNum = offset + 1;
            const value = g_analog.get(`${group}:${channelNum}`) ?? 2.5;
            return { channelNum, value, unit: 'V', rawValue: Math.round(value * 1000), readSuccess: true };
        });
        return Response.json({ groupIndex, channels });
    }
    if (kind === 'uart') {
        if (action === 'attr') {
            if (method === 'PUT' && body.attr && typeof body.attr === 'object') {
                g_uart.set(key, body.attr as Record<string, number>);
            }
            return Response.json({ groupIndex, chx: index, attr: g_uart.get(key) ?? { baudRate: 9600, stopBits: 1, parity: 0, dataBits: 8 } });
        }
        if (action === 'write') {
            g_serial.set(key, String(body.hexData ?? ''));
        }
        const hexData = g_serial.get(key) ?? '43 54 31 36';
        return Response.json({ groupIndex, chx: index, hexData, byteCount: hexData.replace(/\s/g, '').length / 2, status: 'ok' });
    }
    if (kind === 'nmea') {
        return Response.json({ groupIndex, chx: index, satSystem: 'GPS', location: {
            latitude: 28.19, longitude: 112.98, altitude: 45, geoidHeight: 0, speed: 0, course: 0, locStatus: 1, satCount: 8, utcTime: new Date().toISOString(),
        } });
    }
}
