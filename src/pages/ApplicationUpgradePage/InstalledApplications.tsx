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
import { controlApplication, getApplicationControl } from '@/api/appUpgrade'
import type { Ct16ApplicationControlDto, Ct16ApplicationInfoDto } from '@/api/types'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { toast } from 'sonner'
import { Database, Settings2 } from 'lucide-react'
import ApplicationParametersSheet from './ApplicationParametersSheet'
import ProcessSettingsDialog from './ProcessSettingsDialog'
import ProcessMetrics from './ProcessMetrics'

const CONTROL_TASK_KEY = 'ct16:application-control-task'
const STATUS_LABELS = { running: '运行中', stopped: '已停止', partial: '部分运行', unknown: '未知' }

interface ControlSelection {
    packageName: string
    processName?: string
    action: 'start' | 'stop'
}

interface InstalledApplicationsProps {
    apps: Ct16ApplicationInfoDto[]
    disabled: boolean
    loading: boolean
    onRefresh: () => Promise<void>
    onControllingChange: (busy: boolean) => void
}

function FormatMemory(value: number | null | undefined): string {
    return value == null ? '--' : `${(value / 1024 / 1024).toFixed(1)} MB`
}

function FormatCPU(value: number | null | undefined): string {
    return value == null ? '--' : `${value.toFixed(1)}%`
}

function StatusClass(status: string): string {
    return status === 'running' ? 'text-success' : status === 'stopped' ? 'text-muted-foreground' : 'text-warning'
}

/** 在确认前展示依赖提示，实际操作仍由设备再次校验。 */
function DependencyProblem(app: Ct16ApplicationInfoDto, selection: ControlSelection): string | null {
    if (!selection.processName) {
        if (selection.action === 'start' && !app.processes.some((process) => process.autoStart)) {
            return '此应用未配置自动启动进程，请在进程卡片上单独启动。'
        }
        return null
    }
    const byName = new Map(app.processes.map((process) => [process.name, process]))
    const dependencies = (name: string, visited = new Set<string>()): Set<string> => {
        for (const dependency of byName.get(name)?.dependsOn ?? []) {
            if (!visited.has(dependency)) {
                visited.add(dependency)
                dependencies(dependency, visited)
            }
        }
        return visited
    }
    if (selection.action === 'start') {
        const missing = [...dependencies(selection.processName)].filter((name) => byName.get(name)?.status !== 'running')
        return missing.length ? `请先在进程卡片上启动依赖进程：${missing.join('、')}。` : null
    }
    const dependents = app.processes.filter((process) => process.name !== selection.processName
        && process.status !== 'stopped' && dependencies(process.name).has(selection.processName!))
    return dependents.length ? `请先停止依赖当前进程的进程：${dependents.map((process) => process.name).join('、')}。` : null
}

/** 按应用展示资源汇总、进程卡片及带确认的启停控制。 */
export default function InstalledApplications({ apps, disabled, loading, onRefresh, onControllingChange }: InstalledApplicationsProps) {
    const [activePackage, setActivePackage] = useState('')
    const [editing, setEditing] = useState<{ packageName: string; processName: string } | null>(null)
    const [savingSettings, setSavingSettings] = useState(false)
    const [parametersPackage, setParametersPackage] = useState<string | null>(null)
    const [savingParameters, setSavingParameters] = useState(false)
    const [selection, setSelection] = useState<ControlSelection | null>(null)
    const [submitting, setSubmitting] = useState(false)
    const [taskId, setTaskId] = useState(() => sessionStorage.getItem(CONTROL_TASK_KEY))
    const [task, setTask] = useState<Ct16ApplicationControlDto | null>(null)
    const [controlError, setControlError] = useState('')
    const [pollError, setPollError] = useState('')
    const [retry, setRetry] = useState(0)
    const controlling = submitting || taskId !== null
    // 按包名保留当前标签；应用不存在时回退到第一个，避免刷新后出现空面板。
    const visiblePackage = apps.some((app) => app.packageName === activePackage) ? activePackage : (apps[0]?.packageName ?? '')

    useEffect(() => {
        onControllingChange(controlling || savingSettings || savingParameters)
        return () => onControllingChange(false)
    }, [controlling, savingSettings, savingParameters, onControllingChange])

    useEffect(() => {
        if (!taskId) {
            return
        }
        const controller = new AbortController()
        let timer: ReturnType<typeof setTimeout>
        let failures = 0
        const poll = async () => {
            try {
                const next = await getApplicationControl(taskId, controller.signal)
                if (controller.signal.aborted) {
                    return
                }
                failures = 0
                setPollError('')
                setTask(next)
                if (next.status !== 'running') {
                    sessionStorage.removeItem(CONTROL_TASK_KEY)
                    setTaskId(null)
                    if (next.status === 'succeeded') {
                        toast.success(next.action === 'start' ? '启动完成' : '停止完成')
                    } else {
                        setControlError(next.error || '启停操作失败')
                    }
                    await onRefresh()
                    return
                }
            } catch (error) {
                if (controller.signal.aborted) {
                    return
                }
                failures++
                if (failures >= 3) {
                    setPollError(error instanceof Error ? error.message : '无法查询启停任务')
                    return
                }
            }
            if (!controller.signal.aborted) {
                timer = setTimeout(() => void poll(), 1000)
            }
        }
        void poll()
        return () => {
            controller.abort()
            clearTimeout(timer)
        }
    }, [taskId, onRefresh, retry])

    const requestControl = (next: ControlSelection) => {
        setControlError('')
        setSelection(next)
    }
    const selectedApp = apps.find((app) => app.packageName === selection?.packageName)
    const problem = selection ? (selectedApp ? DependencyProblem(selectedApp, selection) : '应用已不存在，请刷新列表。') : null
    const submit = async () => {
        if (!selection || problem) {
            return
        }
        setSubmitting(true)
        try {
            const next = await controlApplication(selection.packageName, selection.action, selection.processName)
            sessionStorage.setItem(CONTROL_TASK_KEY, next.id)
            setTask(next)
            setTaskId(next.id)
            setSelection(null)
        } catch (error) {
            setControlError(error instanceof Error ? error.message : '启停请求失败')
            await onRefresh()
        } finally {
            setSubmitting(false)
        }
    }

    return (
        <div className="min-w-0 space-y-4">
                {controlling && <p role="status" className="text-sm text-primary">
                    {task ? `正在${task.action === 'start' ? '启动' : '停止'}：${task.currentProcess || task.packageName}` : '正在查询启停任务…'}
                </p>}
                {pollError && <div role="alert" className="space-y-2 text-sm text-warning">
                    <p>任务状态暂时无法确认：{pollError}</p>
                    <Button size="sm" variant="outline" onClick={() => setRetry((value) => value + 1)}>重新查询</Button>
                    <Button size="sm" variant="outline" onClick={() => {
                        sessionStorage.removeItem(CONTROL_TASK_KEY)
                        setTaskId(null)
                        setPollError('')
                        void onRefresh()
                    }}>刷新实际状态</Button>
                </div>}
                {controlError && !selection && <p role="alert" className="text-sm text-destructive">{controlError}</p>}
                {apps.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">{loading ? '正在读取应用…' : '暂无可管理的应用'}</p>}
                {apps.length > 0 && <Tabs value={visiblePackage} onValueChange={setActivePackage} className="min-w-0 gap-4">
                    <div className="min-w-0 overflow-x-auto pb-1">
                        <TabsList aria-label="应用切换" className="h-auto min-h-11 justify-start gap-3 bg-transparent p-0">
                            {apps.map((app) => (
                                <TabsTrigger key={app.packageName} value={app.packageName}
                                    className="rounded-full border-transparent bg-muted px-5 py-2 text-base text-muted-foreground hover:bg-accent
                                        data-[state=active]:bg-primary data-[state=active]:text-primary-foreground
                                        dark:text-muted-foreground
                                        dark:data-[state=active]:bg-primary dark:data-[state=active]:text-primary-foreground">
                                    {app.packageName}
                                </TabsTrigger>
                            ))}
                        </TabsList>
                    </div>
                    <Card className="border-border/40 bg-card/60">
                    <CardContent className="min-w-0 pt-6">
                    {apps.map((app, index) => {
                        const hue = (155 + index * 137.508) % 360
                        const runningCount = app.processes.filter((process) => process.status === 'running').length
                        const stoppedCount = app.processes.filter((process) => process.status === 'stopped').length
                        const unknownCount = app.processes.length - runningCount - stoppedCount
                        return (
                            <TabsContent key={app.packageName} value={app.packageName}
                                className="min-w-0 overflow-hidden rounded-xl border border-border/40"
                                style={{ backgroundColor: `hsl(${hue} 55% 55% / 0.10)` }}>
                                <header className="flex flex-wrap items-center justify-start gap-x-6 gap-y-2 border-b border-border/20 px-4 py-3"
                                    style={{ backgroundColor: `hsl(${hue} 55% 45% / 0.18)` }}>
                                    <h3 className="break-all text-left text-base font-bold">{app.packageName}:</h3>
                                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
                                        <span>进程数{app.processes.length}</span>
                                        <span>正在运行{runningCount}</span>
                                        <span>停止{stoppedCount}</span>
                                        {unknownCount > 0 && <span>未知{unknownCount}</span>}
                                    </div>
                                    <span className="text-sm text-muted-foreground">版本 {app.version || '--'}</span>
                                    <span className="text-sm text-muted-foreground">内存 {FormatMemory(app.memoryBytes)}</span>
                                    <span className="text-sm text-muted-foreground" title="占整机总算力的百分比">CPU {FormatCPU(app.cpuPercent)}</span>
                                    <div className="ml-auto flex shrink-0 items-center gap-4">
                                    <Button size="sm" variant="outline" disabled={disabled || controlling || savingSettings}
                                        onClick={() => setParametersPackage(app.packageName)}>
                                        <Database aria-hidden="true" className="size-4" />参数管理
                                    </Button>
                                    <label className="flex shrink-0 items-center gap-2 text-sm">
                                        <span>应用启停</span>
                                        <Switch checked={runningCount > 0} disabled={disabled || controlling || app.status === 'unknown' || app.processes.length === 0}
                                            aria-label={`${app.packageName} 应用启停`}
                                            onCheckedChange={(checked) => requestControl({ packageName: app.packageName, action: checked ? 'start' : 'stop' })} />
                                    </label>
                                    </div>
                                </header>
                                <div className="p-4 lg:p-6">
                                    {app.processes.length === 0 ? <p className="text-center text-sm text-muted-foreground">暂无进程</p> : (
                                        <div role="region" aria-label={`${app.packageName} 进程列表`}>
                                            <ul className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-4">
                                                {app.processes.map((process) => (
                                                    <li key={process.name}
                                                        className="flex min-h-56 min-w-0 flex-col justify-between gap-5 rounded-lg
                                                            border border-border/40 bg-card/90 p-5 shadow-sm hover:border-primary/30 transition-colors duration-300">
                                                        <button type="button" disabled={disabled || controlling || savingSettings}
                                                            className="flex items-start justify-between gap-2 rounded text-left hover:text-primary
                                                                focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50"
                                                            aria-label={`编辑 ${process.name} 的参数`}
                                                            onClick={() => setEditing({ packageName: app.packageName, processName: process.name })}>
                                                            <span className="break-all font-mono text-base font-semibold leading-relaxed">{process.name}</span>
                                                            <Settings2 aria-hidden="true" className="mt-1 size-5 shrink-0" />
                                                        </button>
                                                        <ProcessMetrics process={process} />
                                                        <div className="flex items-center justify-between gap-2">
                                                            <span className={`flex items-center gap-2 text-base ${StatusClass(process.status)}`}>
                                                                <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-current" />
                                                                {STATUS_LABELS[process.status]}
                                                            </span>
                                                            <Switch checked={process.status === 'running'}
                                                                disabled={disabled || controlling || process.status === 'unknown'}
                                                                aria-label={`${process.name} 进程启停`}
                                                                onCheckedChange={(checked) => requestControl({ packageName: app.packageName,
                                                                    processName: process.name, action: checked ? 'start' : 'stop' })} />
                                                        </div>
                                                    </li>
                                                ))}
                                            </ul>
                                        </div>
                                    )}
                                </div>
                            </TabsContent>
                        )
                    })}
                    </CardContent>
                    </Card>
                </Tabs>}
            {parametersPackage && <ApplicationParametersSheet key={parametersPackage} packageName={parametersPackage}
                disabled={disabled || controlling} onClose={() => setParametersPackage(null)} onSavingChange={setSavingParameters} />}
            {editing && <ProcessSettingsDialog key={`${editing.packageName}/${editing.processName}`}
                app={apps.find((app) => app.packageName === editing.packageName)} processName={editing.processName}
                disabled={disabled || controlling} onClose={() => setEditing(null)} onSaved={onRefresh} onSavingChange={setSavingSettings} />}
            <AlertDialog open={selection !== null} onOpenChange={(open) => { if (!open && !submitting) { setSelection(null) } }}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>{problem ? '请先处理进程依赖' : `确认${selection?.action === 'start' ? '启动' : '停止'}？`}</AlertDialogTitle>
                        <AlertDialogDescription className="break-all">
                            {problem || (selection?.processName
                                ? `即将${selection.action === 'start' ? '启动' : '停止'}进程 ${selection.processName}，设备会再次检查依赖关系。`
                                : selection?.action === 'start'
                                    ? `将按配置的依赖与延时启动 ${selection.packageName} 的自动启动进程及其依赖，其他进程请在卡片上单独启动。`
                                    : `将按依赖逆序停止 ${selection?.packageName} 的全部进程，停止后保持停用，直到手动启动。`)}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    {controlError && <p role="alert" className="text-sm text-destructive">{controlError}</p>}
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={submitting}>{problem ? '返回处理' : '取消'}</AlertDialogCancel>
                        {!problem && <AlertDialogAction disabled={submitting || disabled || taskId !== null}
                            onClick={(event) => { event.preventDefault(); void submit() }}>{submitting ? '提交中…' : '确认执行'}</AlertDialogAction>}
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    )
}
