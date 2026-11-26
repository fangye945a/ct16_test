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

import { useEffect, useState, type FormEvent } from 'react';
import QRCode from 'qrcode';
import { ct16AuthRequest } from '@/api/client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export type SocialPlatform = 'weixin' | 'wecom' | 'feishu' | 'qq';

type QRFlow = {
    flow_id: string;
    status: 'wait' | 'scaned' | 'confirmed' | 'expired' | 'error';
    qr_data_uri?: string;
    error?: string;
};

const SOCIAL_PATH = '/api/ct16/social';
const PLATFORM_NAME = { weixin: '微信', wecom: '企业微信', feishu: '飞书', qq: 'QQ' } as const;
const APP_PORTAL = {
    feishu: 'https://open.feishu.cn/app',
    qq: 'https://q.qq.com/qqbot/openclaw/index.html',
} as const;
const QR_TIMEOUT_MS = 5 * 60 * 1000;

export function SocialConnectionDialog({ platform, onClose, restoreFocus }: {
    platform: SocialPlatform;
    onClose: () => void;
    restoreFocus: () => void;
}) {
    const [manualApp, setManualApp] = useState(false);
    const supportsManualApp = platform === 'feishu' || platform === 'qq';
    const appPlatform = supportsManualApp && manualApp;
    const [start, setStart] = useState<number | null>(platform !== 'wecom' ? 0 : null);
    const [flow, setFlow] = useState<QRFlow>();
    const [portalQR, setPortalQR] = useState('');
    const [appID, setAppID] = useState('');
    const [appSecret, setAppSecret] = useState('');
    const [allowed, setAllowed] = useState('');
    const [activeAllowed, setActiveAllowed] = useState<string[]>([]);
    const [error, setError] = useState('');
    const [saving, setSaving] = useState(false);
    const [saved, setSaved] = useState<boolean>();
    const allowFrom = allowed.split(/[\s,，]+/).filter(Boolean);
    const waiting = start !== null && !error && (!flow || flow.status === 'wait' || flow.status === 'scaned');
    const flowPath = `${SOCIAL_PATH}/${platform}/flows`;

    useEffect(() => {
        if (!appPlatform || (platform !== 'feishu' && platform !== 'qq')) {
            return;
        }
        let alive = true;
        void QRCode.toDataURL(APP_PORTAL[platform], { width: 220, margin: 3 }).then((uri) => {
            if (alive) {
                setPortalQR(uri);
            }
        }).catch(() => {
            if (alive) {
                setError('二维码生成失败，请使用官方平台链接。');
            }
        });
        return () => { alive = false; };
    }, [appPlatform, platform]);

    useEffect(() => {
        if (start === null || appPlatform) {
            return;
        }
        const abort = new AbortController();
        const deadline = window.setTimeout(() => {
            abort.abort();
            setError('二维码已过期，请重新生成。');
        }, QR_TIMEOUT_MS);
        let pollTimer: number | undefined;
        async function readFlow(path: string, method: 'GET' | 'POST') {
            const response = await ct16AuthRequest(path, {
                method,
                signal: abort.signal,
                headers: { 'Content-Type': 'application/json' },
                body: method === 'POST' ? JSON.stringify({ allow_from: activeAllowed }) : undefined,
            });
            const next = await response.json() as QRFlow;
            if (abort.signal.aborted) {
                return;
            }
            setFlow(next);
            if (next.status === 'expired') {
                setError('二维码已过期，请重新生成。');
            } else if (next.status === 'error') {
                setError(platform === 'feishu' && next.error ? next.error : '平台授权未完成，请重新生成二维码。');
            } else if (next.status === 'wait' || next.status === 'scaned') {
                pollTimer = window.setTimeout(() => {
                    void run(`${flowPath}/${encodeURIComponent(next.flow_id)}`, 'GET');
                }, 1600);
                return;
            }
            window.clearTimeout(deadline);
        }
        async function run(path: string, method: 'GET' | 'POST') {
            try {
                await readFlow(path, method);
            } catch {
                window.clearTimeout(deadline);
                if (!abort.signal.aborted) {
                    setError('获取扫码状态失败，请检查设备与平台的网络后重试。');
                }
            }
        }
        pollTimer = window.setTimeout(() => { void run(flowPath, 'POST'); }, 0);
        return () => {
            abort.abort();
            window.clearTimeout(deadline);
            window.clearTimeout(pollTimer);
        };
    }, [activeAllowed, appPlatform, flowPath, platform, start]);

    async function submitApp(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setSaving(true);
        setError('');
        try {
            const response = await ct16AuthRequest(`${SOCIAL_PATH}/apps/${platform}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ app_id: appID, app_secret: appSecret, allow_from: allowFrom }),
            });
            const result = await response.json() as { gateway_starting: boolean };
            setSaved(result.gateway_starting);
            setAppSecret('');
        } catch (failure) {
            setError(failure instanceof Error ? failure.message : '保存机器人配置失败。');
        } finally {
            setSaving(false);
        }
    }

    function startQR() {
        setError('');
        setFlow(undefined);
        setActiveAllowed(allowFrom);
        setStart((previous) => (previous ?? 0) + 1);
    }

    function toggleAppMode() {
        setError('');
        setSaved(undefined);
        setFlow(undefined);
        setAppSecret('');
        if (manualApp) {
            startQR();
        }
        setManualApp((previous) => !previous);
    }

    const qr = appPlatform ? portalQR : flow?.qr_data_uri;
    const showQR = qr?.startsWith('data:image/png;base64,') && (!error || appPlatform);
    const portal = platform === 'feishu' || platform === 'qq' ? APP_PORTAL[platform] : '';

    return (
        <Dialog open onOpenChange={(open) => { if (!open) { onClose(); } }}>
            <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-lg" onCloseAutoFocus={(event) => {
                event.preventDefault();
                restoreFocus();
            }}>
                <DialogHeader>
                    <DialogTitle>接入{PLATFORM_NAME[platform]}</DialogTitle>
                    <DialogDescription>
                        {appPlatform
                            ? '扫码打开官方平台创建机器人，再填写应用凭据。设备通过 WebSocket 连接平台。'
                            : platform === 'weixin'
                                ? '用微信扫码并确认，扫码账号可与智能体对话。微信个人版通过长轮询接收消息。'
                                : supportsManualApp
                                    ? `用手机${PLATFORM_NAME[platform]}扫码授权。设备保存机器人凭据并发起 WebSocket 连接。`
                                    : '填写允许使用机器人的企业成员 ID，再用企业微信扫码授权。设备通过 WebSocket 连接平台。'}
                    </DialogDescription>
                </DialogHeader>
                {showQR && <img className="mx-auto size-48 rounded-xl bg-white p-2" src={qr}
                    alt={`${PLATFORM_NAME[platform]}接入二维码`} width={192} height={192} />}
                {appPlatform && <a href={portal} target="_blank" rel="noreferrer"
                    className="text-sm text-primary underline underline-offset-4">打开{PLATFORM_NAME[platform]}官方平台</a>}
                {appPlatform && saved === undefined && (
                    <form className="space-y-3" onSubmit={(event) => void submitApp(event)}>
                        <div className="space-y-1"><Label htmlFor="ct16-social-app-id">App ID</Label>
                            <Input id="ct16-social-app-id" value={appID} onChange={(event) => setAppID(event.target.value)} required maxLength={128} /></div>
                        <div className="space-y-1"><Label htmlFor="ct16-social-app-secret">App Secret</Label>
                            <Input id="ct16-social-app-secret" type="password" autoComplete="off" value={appSecret}
                                onChange={(event) => setAppSecret(event.target.value)} required maxLength={512} /></div>
                        <div className="space-y-1"><Label htmlFor="ct16-social-app-users">允许使用的用户 ID</Label>
                            <Input id="ct16-social-app-users" placeholder={platform === 'feishu' ? '用户 Open ID，多个用逗号分隔' : '用户 OpenID，多个用逗号分隔'}
                                value={allowed} onChange={(event) => setAllowed(event.target.value)} required maxLength={2600} /></div>
                        {platform === 'feishu' && <p className="text-xs text-muted-foreground">在开放平台启用机器人，并为消息接收事件选择「长连接」订阅。</p>}
                        <Button type="submit" disabled={saving || !appID.trim() || !appSecret.trim() || allowFrom.length === 0}>保存并连接</Button>
                    </form>
                )}
                {platform === 'wecom' && !waiting && flow?.status !== 'confirmed' && (
                    <div className="space-y-2"><Label htmlFor="ct16-wecom-users">允许使用的企业成员 ID</Label>
                        <Input id="ct16-wecom-users" value={allowed} onChange={(event) => setAllowed(event.target.value)} placeholder="多个用逗号分隔" maxLength={2600} />
                        <Button onClick={startQR} disabled={allowFrom.length === 0}>生成二维码</Button></div>
                )}
                {platform !== 'wecom' && !appPlatform && error && <Button onClick={startQR}>重新生成二维码</Button>}
                {supportsManualApp && flow?.status !== 'confirmed' && saved === undefined && (
                    <Button type="button" variant="outline" onClick={toggleAppMode} disabled={saving}>
                        {manualApp ? '返回扫码' : '手动填写机器人凭据'}
                    </Button>
                )}
                {waiting && <p className="text-center text-sm" role="status">
                    {!flow ? '正在生成二维码…' : flow.status === 'scaned' ? '已扫码，请在手机上确认' : '等待扫码'}
                </p>}
                {flow?.status === 'confirmed' && <p className="text-sm" role="status">授权已保存。请在手机端发一条消息，验证机器人回复。</p>}
                {saved !== undefined && <p className="text-sm" role="status">
                    {saved ? '配置已保存，网关正在应用。请在手机端发一条消息验证。' : '配置已保存。请检查网关运行状态和默认模型后再试。'}
                </p>}
                {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
            </DialogContent>
        </Dialog>
    );
}
