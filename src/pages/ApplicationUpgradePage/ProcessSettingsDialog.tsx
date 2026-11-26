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

import { useEffect, useState } from 'react'
import { getProcessSettings, saveProcessSettings } from '@/api/appUpgrade'
import type { Ct16ApplicationInfoDto, Ct16ApplicationProcessSettingsDto } from '@/api/types'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { toast } from 'sonner'

interface ProcessSettingsDialogProps {
    app: Ct16ApplicationInfoDto | undefined
    processName: string
    disabled: boolean
    onClose: () => void
    onSaved: () => Promise<void>
    onSavingChange: (saving: boolean) => void
}

/** 编辑清单参数；实时刷新仅更新状态，不覆盖用户尚未保存的输入。 */
export default function ProcessSettingsDialog({ app, processName, disabled, onClose, onSaved, onSavingChange }: ProcessSettingsDialogProps) {
    const [settings, setSettings] = useState<Ct16ApplicationProcessSettingsDto | null>(null)
    const [delay, setDelay] = useState('')
    const [error, setError] = useState('')
    const [saving, setSaving] = useState(false)
    const packageName = app?.packageName
    const process = app?.processes.find((item) => item.name === processName)
    const stopped = !!app && app.processes.every((item) => item.status === 'stopped')

    useEffect(() => {
        if (!packageName) {
            return
        }
        let active = true
        void getProcessSettings(packageName, processName).then((value) => {
            if (active) {
                setSettings(value)
                setDelay(String(value.delayMs))
            }
        }).catch((reason: unknown) => {
            if (active) {
                setError(reason instanceof Error ? reason.message : '读取参数失败')
            }
        })
        return () => { active = false }
    }, [packageName, processName])

    const save = async () => {
        if (!settings?.lifecycleSupported || !packageName || !stopped || disabled || saving) {
            return
        }
        const delayMs = Number(delay)
        if (delay.trim() === '' || !Number.isInteger(delayMs) || delayMs < 0 || delayMs > 60000) {
            setError('启动延时必须为0～60000之间的整数，单位毫秒')
            return
        }
        setSaving(true)
        onSavingChange(true)
        setError('')
        try {
            await saveProcessSettings(packageName, processName, { ...settings, delayMs, dependsOn: settings.dependsOn ?? [] })
            toast.success('进程参数已保存')
            await onSaved()
            onClose()
        } catch (reason) {
            setError(reason instanceof Error ? reason.message : '保存参数失败')
        } finally {
            setSaving(false)
            onSavingChange(false)
        }
    }

    return (
        <Dialog open onOpenChange={(open) => { if (!open && !saving) { onClose() } }}>
            <DialogContent className="max-h-[85vh] overflow-y-auto" showCloseButton={!saving}>
                <DialogHeader>
                    <DialogTitle className="break-all leading-normal">进程参数 · {processName}</DialogTitle>
                    <DialogDescription>
                        应用 {packageName || '--'} · PID {process?.pid || '--'}。保存前请先停止整个应用。
                    </DialogDescription>
                </DialogHeader>
                {!app && <p role="alert" className="text-sm text-destructive">应用已不存在，请关闭后刷新页面。</p>}
                {settings && !settings.lifecycleSupported && <p role="alert" className="text-sm text-warning">
                    设备管理器版本不支持独立自启动与重启策略，请同步更新 app_manager 和 app_ctl 后再修改参数。
                </p>}
                {!settings && !error && app && <p role="status">正在读取参数…</p>}
                {settings && <fieldset disabled={saving || disabled} className="space-y-5">
                    <div className="flex items-center justify-between gap-4">
                        <Label htmlFor="process-auto-start">上电自启动（autoStart）</Label>
                        <Switch id="process-auto-start" checked={settings.autoStart}
                            onCheckedChange={(value) => setSettings({ ...settings, autoStart: value })} />
                    </div>
                    <div className="space-y-2">
                        <div className="flex items-center justify-between gap-4">
                            <Label htmlFor="process-restart">意外退出后重启（restart）</Label>
                            <Switch id="process-restart" checked={settings.restart}
                                onCheckedChange={(value) => setSettings({ ...settings, restart: value })} />
                        </div>
                        <p className="text-sm text-muted-foreground">进程启动后非手动停止导致的退出会自动恢复，手动停止不会重新拉起。</p>
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="process-delay">启动延时（delayMs，毫秒）</Label>
                        <Input id="process-delay" type="number" min={0} max={60000} step={1} value={delay}
                            onChange={(event) => setDelay(event.target.value)} />
                    </div>
                    <fieldset className="space-y-3">
                        <legend className="mb-2 text-sm font-medium">依赖进程（dependsOn，最多8个）</legend>
                        {app?.processes.filter((item) => item.name !== processName).map((item) => (
                            <Label key={item.name} className="flex items-center gap-3 break-all leading-normal">
                                <Checkbox checked={settings.dependsOn?.includes(item.name) ?? false}
                                    disabled={!settings.dependsOn?.includes(item.name) && (settings.dependsOn?.length ?? 0) >= 8}
                                    onCheckedChange={(checked) => setSettings({ ...settings, dependsOn: checked === true
                                        ? [...(settings.dependsOn ?? []), item.name]
                                        : (settings.dependsOn ?? []).filter((name) => name !== item.name) })} />
                                {item.name}
                            </Label>
                        ))}
                        {app?.processes.length === 1 && <p className="text-sm text-muted-foreground">没有其他可选进程。</p>}
                    </fieldset>
                    <p className="text-sm text-muted-foreground">自启动配置在下次设备上电或重启时使用。保存不会主动启动应用，手动停止标记仍然有效。</p>
                </fieldset>}
                {!stopped && app && <p className="text-sm text-warning">应用中仍有运行中或状态未知的进程，请先关闭弹窗并停止应用。</p>}
                {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
                <DialogFooter>
                    <Button variant="outline" disabled={saving} onClick={onClose}>取消</Button>
                    <Button disabled={!settings?.lifecycleSupported || !process || !stopped || disabled || saving} onClick={() => void save()}>
                        {saving ? '保存中…' : '保存参数'}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}
