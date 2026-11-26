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
import { ct16AuthGet, ct16AuthPost } from '@/api/client';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { AgentWriteConfirmation } from './AgentWriteConfirmation';

export type DeviceControlIntent = { action: 'control'; query: string; property: string; value: unknown };
type Choice = { sn: string; name: string };
type Plan = { id: string; sn: string; deviceName: string; propertyName: string; property: string; value: unknown };
type Result = { success: boolean; code: number; info?: string; error?: string };

type AgentDeviceActionsProps = {
  sessionId: string;
  intent: DeviceControlIntent;
  onClose: () => void;
};

export function AgentDeviceActions({ sessionId, intent, onClose }: AgentDeviceActionsProps) {
  const [choices, setChoices] = useState<Choice[]>([]);
  const [selected, setSelected] = useState('');
  const [plan, setPlan] = useState<Plan>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const requestKey = useRef('');
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const prepareControl = useCallback(async (sn: string) => {
    const response = await ct16AuthPost<Plan>('/api/agent/control', {
      sessionId, sn, property: intent.property, value: intent.value,
    });
    if (mounted.current) {
      setChoices([]);
      setPlan(response);
    }
  }, [intent.property, intent.value, sessionId]);

  const findControlTarget = useCallback(async () => {
    setBusy(true);
    setError('');
    try {
      const matches = await ct16AuthGet<Choice[]>(`/api/agent/devices?query=${encodeURIComponent(intent.query)}`);
      if (!mounted.current) return;
      if (!matches.length) {
        setError('没有与该名称或 SN 匹配的设备实例。');
      } else if (matches.length === 1) {
        await prepareControl(matches[0].sn);
      } else {
        setChoices(matches);
      }
    } catch (failure) {
      if (mounted.current) {
        setError(failure instanceof Error ? failure.message : '设备操作失败');
      }
    } finally {
      if (mounted.current) {
        setBusy(false);
      }
    }
  }, [intent.query, prepareControl]);

  async function selectControlTarget() {
    if (!selected || busy) return;
    setBusy(true);
    setError('');
    try {
      await prepareControl(selected);
    } catch (failure) {
      if (mounted.current) {
        setError(failure instanceof Error ? failure.message : '设备操作失败');
      }
    } finally {
      if (mounted.current) {
        setBusy(false);
      }
    }
  }

  useEffect(() => {
    const key = `${sessionId}\u0000${intent.query}\u0000${intent.property}\u0000${JSON.stringify(intent.value)}`;
    if (requestKey.current === key) return;
    requestKey.current = key;
    setChoices([]);
    setSelected('');
    setPlan(undefined);
    void findControlTarget();
  }, [findControlTarget, intent.property, intent.query, intent.value, sessionId]);

  async function resolve(decision: 'confirm' | 'cancel') {
    if (!plan || busy) return;
    const id = plan.id;
    setBusy(true);
    setError('');
    try {
      const response = await ct16AuthPost<Result | { status: 'cancelled' }>(`/api/agent/control/${encodeURIComponent(id)}`, { sessionId, decision });
      if (!mounted.current) return;
      if ('status' in response) {
        toast.info('已取消设备控制');
      } else if (response.success) {
        toast.success(response.info || '设备控制指令已执行');
      } else {
        setError(`执行失败（${response.code}）${response.error ? ` ${response.error}` : ''}`);
        return;
      }
      onClose();
    } catch (failure) {
      if (mounted.current) {
        setError(failure instanceof Error ? failure.message : '设备操作失败');
      }
    } finally {
      if (mounted.current) {
        setBusy(false);
      }
    }
  }

  if (plan) {
    return (
      <AgentWriteConfirmation title="确认执行设备控制" description="确认后系统将向设备下发一次写入操作。"
        busy={busy} error={error} onDecision={(decision) => void resolve(decision)}>
        <p className="font-medium">目标设备：{plan.deviceName}</p>
        <p>设备 SN：{plan.sn}</p>
        <p className="break-all">控制项：{plan.propertyName}（{plan.property}）</p>
        <p className="break-all">目标值：<span className="font-semibold text-foreground">{JSON.stringify(plan.value)}</span></p>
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
            <AlertDialogTitle>{choices.length > 1 ? '选择控制设备' : error ? '无法准备控制指令' : '正在核对控制指令'}</AlertDialogTitle>
          </div>
          <AlertDialogDescription>
            {choices.length > 1 ? `“${intent.query}”匹配到多个设备，请选择本次要控制的设备。`
              : busy ? '正在核对设备状态和控制参数，请稍候。' : '请检查设备连接后重试。'}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {choices.length > 1 && (
          <label className="space-y-2 text-sm">
            <span className="font-medium">设备实例</span>
            <select aria-label="选择设备实例" className="min-h-10 w-full rounded-md border bg-background px-3"
              value={selected} onChange={(event) => setSelected(event.target.value)} disabled={busy}>
              <option value="">请选择设备实例</option>
              {choices.map((choice) => <option key={choice.sn} value={choice.sn}>{choice.name}（{choice.sn}）</option>)}
            </select>
          </label>
        )}
        {error && <p role="alert" className="rounded-lg bg-destructive/8 px-3 py-2 text-sm text-destructive">{error}</p>}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy} onClick={onClose}>取消</AlertDialogCancel>
          {choices.length > 1 && (
            <AlertDialogAction disabled={!selected || busy} onClick={(event) => {
              event.preventDefault();
              void selectControlTarget();
            }}>继续核对</AlertDialogAction>
          )}
          {error && (
            <AlertDialogAction onClick={(event) => { event.preventDefault(); void findControlTarget(); }}>重试</AlertDialogAction>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
