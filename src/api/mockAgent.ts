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

import { MOCK_SYSTEM_METRICS } from '@/data/dashboard';
import type { ModelInfo } from '@/pages/PicoClawPage/api';
import type { NodeMeta } from '@/pages/NodeRedPage/device-nodes/api';

const FIRST_MODEL = 'ct16-demo';
const g_models: ModelInfo[] = [{
    index: 0, model_name: FIRST_MODEL, provider: 'ollama', model: 'ollama/ct16-demo', api_key: '',
    enabled: true, available: true, status: 'available', is_default: true, is_virtual: false, default_model_allowed: true,
}];
let g_defaultModel = FIRST_MODEL;
let g_config = { agents: { defaults: { max_tokens: 32768 } } };
const g_skills = new Map([
    ['device-summary', { name: 'device-summary', description: '读取模拟整机指标与系统告警', source: 'builtin', enabled: true, available: true }],
]);
const g_nodes = new Map<string, NodeMeta>([['ct16-temperature', {
    code: 'ct16-temperature', name: '温度输入', version: '1.0.0', deviceKind: 'pin', description: '返回模拟温度读数',
    commands: ['read'], inputPins: [], outputPins: [{ name: 'temperature', type: 'number', direction: 'output' }],
    files: { html: '<!-- CT16 温度输入示例 -->', js: '// 模拟节点由浏览器提供读数。' }, updatedAt: new Date().toISOString(),
}]]);

function StoreModel(body: Record<string, unknown>, index?: number) {
    const old = g_models.find((item) => item.index === index);
    const name = String(body.model_name ?? old?.model_name ?? '演示模型');
    const entry: ModelInfo = {
        ...old, index: old?.index ?? Math.max(-1, ...g_models.map((item) => item.index)) + 1,
        model_name: name, provider: String(body.provider ?? old?.provider ?? 'ollama'), model: String(body.model ?? old?.model ?? FIRST_MODEL),
        api_base: String(body.api_base ?? old?.api_base ?? ''), api_key: '', enabled: body.enabled !== false, available: true,
        status: 'available', is_default: name === g_defaultModel, is_virtual: false, default_model_allowed: true,
    };
    if (old) {
        Object.assign(old, entry);
    } else {
        g_models.push(entry);
    }
    return Response.json({ status: 'ok', index: entry.index });
}

/** @brief 响应智能体和节点编辑器使用的浏览器内模拟接口。 */
export function MockAgent(request: Request, body: Record<string, unknown>): Response | undefined {
    const path = new URL(request.url).pathname;
    const method = request.method;
    const key = decodeURIComponent(path.split('/')[3] ?? '');
    if (path === '/api/models') {
        if (method === 'POST') {
            return StoreModel(body);
        }
        return Response.json({
            models: g_models.map((item) => ({ ...item, is_default: item.model_name === g_defaultModel })),
            total: g_models.length, default_model: g_defaultModel || '',
            provider_options: [{ id: 'ollama', default_api_base: '', empty_api_key_allowed: true, create_allowed: true, default_model_allowed: true }],
        });
    }
    if (path === '/api/models/default') {
        g_defaultModel = String(body.model_name ?? g_models.find((item) => item.index === Number(body.index))?.model_name ?? FIRST_MODEL);
        return Response.json({ status: 'ok', default_model: g_defaultModel });
    }
    if (path.startsWith('/api/models/') || path.startsWith('/api/ct16/model-credentials/')) {
        if (path.endsWith('/fetch')) {
            return Response.json({ models: [{ id: FIRST_MODEL, owned_by: 'mock' }], total: 1 });
        }
        if (path.endsWith('/catalog')) {
            return Response.json({ catalogs: [] });
        }
        if (/test(?:-inline)?$/.test(path)) {
            return Response.json({ status: 'available', success: true, latency_ms: 250, content: '模拟模型连接成功' });
        }
        if (path.endsWith('/add')) {
            return StoreModel(body);
        }
        if (method === 'PUT' || method === 'PATCH') {
            return StoreModel(body, Number(key));
        }
        if (method === 'DELETE') {
            const position = g_models.findIndex((item) => item.index === Number(key));
            if (position >= 0) {
                const [removed] = g_models.splice(position, 1);
                if (g_defaultModel === removed.model_name) {
                    g_defaultModel = g_models[0]?.model_name ?? '';
                }
            }
            return Response.json({ status: 'ok' });
        }
    }
    if (path === '/api/config') {
        if (method === 'PATCH') {
            g_config = body as typeof g_config;
        }
        return Response.json(method === 'PATCH' ? { status: 'ok' } : g_config);
    }
    if (path.startsWith('/api/gateway/')) {
        return Response.json({ status: 'ok', gateway_status: 'running', gateway_start_allowed: true, gateway_restart_required: false,
            pid: 1600, config_default_model: g_defaultModel, boot_default_model: g_defaultModel });
    }
    if (path === '/api/skills') {
        return Response.json({ skills: [...g_skills.values()], total: g_skills.size });
    }
    if (path.startsWith('/api/skills/')) {
        if (key === 'import' && method === 'POST') {
            const skill = { name: 'demo-import', description: '模拟导入技能', source: 'workspace', enabled: true, available: true };
            g_skills.set(skill.name, skill);
            return Response.json(skill);
        }
        if (method === 'DELETE') {
            g_skills.delete(key);
            return Response.json({ status: 'ok' });
        }
        return Response.json({ ...g_skills.get(key), content: '此技能读取浏览器中的模拟设备数据。' });
    }
    if (path === '/api/nodes') {
        return Response.json({ nodes: [...g_nodes.values()] });
    }
    if (path.startsWith('/api/nodes/')) {
        if (method === 'DELETE') {
            g_nodes.delete(key);
            return Response.json({ status: 'ok' });
        }
        const node = g_nodes.get(key);
        if (path.endsWith('/pins')) {
            return Response.json({ pins: [...(node?.inputPins ?? []), ...(node?.outputPins ?? [])] });
        }
        return node ? Response.json({ node, files: node.files }) : Response.json({ error: '节点不存在' }, { status: 404 });
    }
    if (path === '/api/simulate') {
        return Response.json({ status: 'success', output: { temperature: 42.6, value: 1 }, duration: '18 ms', timestamp: new Date().toISOString() });
    }
    if (path.startsWith('/api/ct16/social/')) {
        return Response.json({ error: '演示环境使用本地数据，第三方账号绑定仅在设备中启用。' }, { status: 409 });
    }
}

/** @brief 以页面原有协议模拟消息和取消事件，问答数据来自同一套整机样例。 */
export class MockAgentSocket {
    static readonly CONNECTING = 0;
    static readonly OPEN = 1;
    static readonly CLOSING = 2;
    static readonly CLOSED = 3;
    readyState = MockAgentSocket.CONNECTING;
    onopen: (() => void) | null = null;
    onclose: (() => void) | null = null;
    onerror: (() => void) | null = null;
    onmessage: ((event: MessageEvent<string>) => void) | null = null;
    private readonly session: string;
    private readonly openTimer: number;
    private replyTimer = 0;

    constructor(address: string | URL) {
        this.session = new URL(address).searchParams.get('session_id') ?? '';
        this.openTimer = window.setTimeout(() => {
            this.readyState = MockAgentSocket.OPEN;
            this.onopen?.();
        }, 60);
    }

    send(data: string): void {
        const payload = JSON.parse(data) as { id?: string; payload?: { content?: string } };
        const question = payload.payload?.content ?? '';
        window.clearTimeout(this.replyTimer);
        if (question === '/stop') {
            this.Emit('typing.stop');
            return;
        }
        this.replyTimer = window.setTimeout(() => {
            const metrics = MOCK_SYSTEM_METRICS;
            const content = /nodered-flow-generator|流程/.test(question)
                ? '可以在画布选用「传感器数据采集」示例。该流程先读取 Modbus 输入，再过滤并转换数据，最后模拟发布 MQTT。'
                : `模拟设备当前 CPU 使用率 ${metrics.cpuUsage}%，内存使用率 ${metrics.memoryUsage}%，磁盘使用率 ${metrics.diskUsage}%。`;
            this.Emit('message.create', { message_id: `demo-${payload.id ?? crypto.randomUUID()}`, content });
            this.Emit('typing.stop');
        }, 650);
    }

    close(): void {
        window.clearTimeout(this.openTimer);
        window.clearTimeout(this.replyTimer);
        this.readyState = MockAgentSocket.CLOSED;
        this.onclose?.();
    }

    private Emit(type: string, payload?: Record<string, unknown>) {
        this.onmessage?.(new MessageEvent('message', { data: JSON.stringify({ type, payload, session_id: this.session }) }));
    }
}
