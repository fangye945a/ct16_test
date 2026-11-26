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
import { LoaderCircle, TriangleAlert } from 'lucide-react';
import { toast } from 'sonner';
import { ct16AuthPost } from '@/api/client';
import {
    AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
    AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import type { ChatToolCall } from '../NodeRedPage/device-nodes/chat/types';
import { AgentWriteConfirmation } from './AgentWriteConfirmation';

type ConfigPatch = { location?: string; remark?: string; reportIntervalSec?: number };
type OutputTarget = { group: number; port: number; level: 0 | 1 };
export type AgentBoardRequest = { action: 'set_output'; group: number; port: number; level: 0 | 1 }
    | { action: 'batch_output'; outputs: OutputTarget[] }
    | { action: 'batch_config'; sns: string[]; patch: ConfigPatch };
type ConfigChange = { sn: string; name: string; before: ConfigPatch; after: ConfigPatch };
type OutputPreview = { module: string; group: number; label: string; port: number; before: string; after: string };
type Plan = {
    id: string;
    action: 'set_output' | 'batch_output' | 'batch_config';
    output?: OutputPreview;
    outputs?: OutputPreview[];
    changes?: ConfigChange[];
};
type ConfigResult = { sn: string; name: string; status: 'success' | 'failed' | 'skipped' | 'unchanged'; error?: string };
type OutputResult = { group: number; port: number; module: string; label: string; status: 'success' | 'failed'; error?: string };
type Result = {
    status: 'sent' | 'complete' | 'cancelled';
    items?: (ConfigResult | OutputResult)[];
};

const CONFIG_FIELDS = { location: '位置', remark: '备注', reportIntervalSec: '上报周期（秒）' } as const;

export function parseAgentBoardRequest(content: string): AgentBoardRequest | undefined {
    const match = content.match(/```ct16-board[ \t]*\r?\n([\s\S]*?)\r?\n```/);
    if (!match || match[1].length > 4096) {
        return;
    }
    try {
        return validateBoardRequest(JSON.parse(match[1]));
    } catch {
        // 不完整的建议不能生成变更预览。
    }
}

export function parseAgentBoardToolCalls(toolCalls?: ChatToolCall[]): AgentBoardRequest | undefined {
    const proposal = toolCalls?.findLast((call) => call.function?.name === 'ct16_board_propose_outputs');
    if (!proposal?.function?.arguments) return;
    try {
        const args = JSON.parse(proposal.function.arguments) as Record<string, unknown> | null;
        if (!args || typeof args !== 'object' || Array.isArray(args)) return;
        return validateBoardRequest({ action: 'batch_output', outputs: args.outputs });
    } catch {
        // 不完整的工具参数不能生成控制预览。
    }
}

function validateBoardRequest(value: unknown): AgentBoardRequest | undefined {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        return;
    }
    const request = value as Record<string, unknown>;
    if (request.action === 'set_output') {
        const { group, port, level } = request;
        if (Object.keys(request).length === 4 && typeof group === 'number' && Number.isSafeInteger(group) && group > 0
            && typeof port === 'number' && Number.isSafeInteger(port) && port > 0 && (level === 0 || level === 1)) {
            return { action: 'set_output', group, port, level };
        }
        return;
    }
    if (request.action === 'batch_output') {
        const { outputs } = request;
        if (Object.keys(request).length !== 2 || !Array.isArray(outputs) || outputs.length === 0 || outputs.length > 32) {
            return;
        }
        const seen = new Set<string>();
        const normalized: OutputTarget[] = [];
        for (const output of outputs) {
            if (!output || typeof output !== 'object' || Array.isArray(output)) return;
            const target = output as Record<string, unknown>;
            const { group, port, level } = target;
            if (Object.keys(target).length !== 3 || typeof group !== 'number' || !Number.isSafeInteger(group) || group <= 0
                || typeof port !== 'number' || !Number.isSafeInteger(port) || port <= 0 || (level !== 0 && level !== 1)) {
                return;
            }
            const key = `${group}:${port}`;
            if (seen.has(key)) return;
            seen.add(key);
            normalized.push({ group, port, level });
        }
        return { action: 'batch_output', outputs: normalized };
    }
    const { sns, patch } = request;
    if (request.action !== 'batch_config' || Object.keys(request).length !== 3
        || !Array.isArray(sns) || sns.length === 0 || sns.length > 20 || sns.some((sn) => typeof sn !== 'string' || !sn.trim())
        || !patch || typeof patch !== 'object' || Array.isArray(patch)) {
        return;
    }
    const fields = Object.entries(patch);
    if (!fields.length || fields.some(([key, data]) => {
        if (key === 'reportIntervalSec') {
            return typeof data !== 'number' || !Number.isInteger(data) || data < 1 || data > 86400;
        }
        return (key !== 'location' && key !== 'remark') || typeof data !== 'string';
    })) {
        return;
    }
    return { action: 'batch_config', sns, patch };
}

function configValue(value: string | number | undefined) {
    return value === undefined || value === '' ? '空' : value;
}

function ConfigPreview({ changes }: { changes: ConfigChange[] }) {
    return (
        <ul className="space-y-2">
            {changes.map(({ sn, name, before, after }) => (
                <li key={sn} className="space-y-1 rounded-lg border px-3 py-2">
                    <p className="break-all font-medium">{name}（SN {sn}）</p>
                    {(Object.keys(CONFIG_FIELDS) as (keyof ConfigPatch)[]).filter((key) => after[key] !== undefined).map((key) => (
                        <p className="break-all" key={key}>{CONFIG_FIELDS[key]}：{configValue(before[key])} → {configValue(after[key])}</p>
                    ))}
                </li>
            ))}
        </ul>
    );
}

export function AgentBoardActions({ sessionId, request, onClose }: {
    sessionId: string;
    request: AgentBoardRequest;
    onClose: () => void;
}) {
    const [plan, setPlan] = useState<Plan>();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const running = useRef(false);
    const requested = useRef(false);
    const mounted = useRef(true);
    const configBatch = request.action === 'batch_config';

    useEffect(() => {
        mounted.current = true;
        return () => {
            mounted.current = false;
        };
    }, []);

    const preparePlan = useCallback(async () => {
        if (running.current) return;
        running.current = true;
        setBusy(true);
        setError('');
        try {
            const response = await ct16AuthPost<Plan>('/api/agent/board/plans', { ...request, sessionId });
            if (mounted.current) {
                setPlan(response);
            }
        } catch (failure) {
            if (mounted.current) {
                setError(failure instanceof Error ? failure.message : '处理板端操作失败');
            }
        } finally {
            running.current = false;
            if (mounted.current) {
                setBusy(false);
            }
        }
    }, [request, sessionId]);

    useEffect(() => {
        if (requested.current) return;
        requested.current = true;
        void preparePlan();
    }, [preparePlan]);

    async function resolve(decision: 'confirm' | 'cancel') {
        if (!plan || running.current) {
            return;
        }
        const id = plan.id;
        running.current = true;
        setBusy(true);
        setError('');
        try {
            const response = await ct16AuthPost<Result>(`/api/agent/board/plans/${encodeURIComponent(id)}`, { sessionId, decision });
            if (!mounted.current) return;
            if (response.status === 'cancelled') {
                toast.info('已取消板端控制操作');
            } else if (response.status === 'sent') {
                toast.success('数字输出控制指令已下发');
            } else {
                const failed = response.items?.filter((item) => item.status === 'failed').length ?? 0;
                if (configBatch) {
                    toast[failed ? 'error' : 'success'](failed ? `${failed} 台设备配置失败` : '批量配置已完成');
                } else {
                    toast[failed ? 'error' : 'success'](failed ? `${failed} 路数字输出控制失败` : '批量数字输出控制已完成');
                }
            }
            onClose();
        } catch (failure) {
            if (mounted.current) {
                setError(failure instanceof Error ? failure.message : '处理板端操作失败');
            }
        } finally {
            running.current = false;
            if (mounted.current) {
                setBusy(false);
            }
        }
    }

    if (plan) {
        const outputs = plan.outputs?.length ? plan.outputs : plan.output ? [plan.output] : [];
        return (
            <AgentWriteConfirmation title={configBatch ? '确认批量修改设备配置'
                : outputs.length > 1 ? '确认批量执行数字输出控制' : '确认执行数字输出控制'}
                description={configBatch ? `确认后将逐台保存 ${plan.changes?.length ?? 0} 台设备的新配置。`
                    : outputs.length > 1 ? `确认后将依次向 ${outputs.length} 路数字输出下发控制，并返回逐路执行结果。`
                        : '确认后将立即向指定数字输出端口下发控制。'}
                busy={busy} error={error} onDecision={(decision) => void resolve(decision)}>
                {outputs.length > 0 && (
                    <ul className="space-y-2" aria-label="待执行的数字输出列表">
                        {outputs.map((output) => (
                            <li key={`${output.group}:${output.port}`} className="space-y-1 rounded-lg border px-3 py-2">
                                <p className="font-medium">{output.module} · 分组 {output.group} · {output.label}</p>
                                <p>端口：{output.port}</p>
                                <p>输出状态：<span className="font-semibold">{output.before} → {output.after}</span></p>
                            </li>
                        ))}
                    </ul>
                )}
                {plan.changes && <ConfigPreview changes={plan.changes} />}
            </AgentWriteConfirmation>
        );
    }

    return (
        <AlertDialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
            <AlertDialogContent className="max-w-lg border-primary/20 shadow-2xl">
                <AlertDialogHeader>
                    <div className="mb-1 flex items-center gap-3 text-left">
                        <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                            {busy ? <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
                                : <TriangleAlert className="size-5" aria-hidden="true" />}
                        </span>
                        <AlertDialogTitle>{error ? '无法准备控制指令' : '正在核对控制指令'}</AlertDialogTitle>
                    </div>
                    <AlertDialogDescription>
                        {busy ? '正在生成设备变更预览，请稍候。' : '请检查设备连接和网关状态后重试。'}
                    </AlertDialogDescription>
                </AlertDialogHeader>
                {error && <p role="alert" className="rounded-lg bg-destructive/8 px-3 py-2 text-sm text-destructive">{error}</p>}
                <AlertDialogFooter>
                    <AlertDialogCancel disabled={busy} onClick={onClose}>取消</AlertDialogCancel>
                    {error && <AlertDialogAction onClick={(event) => { event.preventDefault(); void preparePlan(); }}>重试</AlertDialogAction>}
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    );
}
