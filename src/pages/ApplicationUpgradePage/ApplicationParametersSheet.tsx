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
import { Database, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { changeApplicationParameter, getApplicationParameters } from '@/api/applicationParameters'
import type { ApplicationParameter } from '@/api/applicationParameters'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
    AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'

interface Props {
    packageName: string
    disabled: boolean
    onClose: () => void
    onSavingChange: (saving: boolean) => void
}

function ErrorMessage(error: unknown): string {
    return error instanceof Error ? error.message : '应用参数操作失败'
}

/** 独立业务参数抽屉；不修改进程启动配置，不自动重启应用。 */
export default function ApplicationParametersSheet({ packageName, disabled, onClose, onSavingChange }: Props) {
    const [entries, setEntries] = useState<ApplicationParameter[]>([])
    const [loading, setLoading] = useState(true)
    const [loadError, setLoadError] = useState('')
    const [error, setError] = useState('')
    const [reload, setReload] = useState(0)
    const [search, setSearch] = useState('')
    const [draft, setDraft] = useState<ApplicationParameter | null>(null)
    const [deleting, setDeleting] = useState<ApplicationParameter | null>(null)
    const [saving, setSaving] = useState(false)
    const busy = disabled || saving
    const visible = entries.filter((entry) => `${entry.key} ${entry.description}`.toLowerCase().includes(search.toLowerCase()))

    useEffect(() => {
        onSavingChange(saving)
        return () => onSavingChange(false)
    }, [saving, onSavingChange])

    useEffect(() => {
        const controller = new AbortController()
        void getApplicationParameters(packageName, controller.signal).then((items) => {
            if (!controller.signal.aborted) {
                setEntries(items)
                setLoadError('')
            }
        }).catch((reason: unknown) => {
            if (!controller.signal.aborted) {
                setLoadError(ErrorMessage(reason))
                setEntries([])
            }
        }).finally(() => {
            if (!controller.signal.aborted) {
                setLoading(false)
            }
        })
        return () => controller.abort()
    }, [packageName, reload])

    const refresh = () => {
        setLoading(true)
        setError('')
        setReload((value) => value + 1)
    }
    const save = async () => {
        if (!draft || busy) {
            return
        }
        const byteLength = (value: string) => new TextEncoder().encode(value).length
        if (!/^[A-Za-z0-9_-]{1,63}$/.test(draft.key) || draft.value.includes('\0') || draft.description.includes('\0')
            || byteLength(draft.value) > 4095 || byteLength(draft.description) > 255) {
            setError('参数名限1～63位英文字母、数字、下划线或连字符；描述最多255字节，值最多4095字节，不能包含空字符。')
            return
        }
        setSaving(true)
        setError('')
        try {
            const { key, description, value, revision } = draft
            await changeApplicationParameter(packageName, revision ? 'PUT' : 'POST',
                { key, description, value, ...(revision ? { revision } : {}) })
            setDraft(null)
            toast.success('参数已保存，生效时间取决于应用的读取方式')
            refresh()
        } catch (reason) {
            setError(`${ErrorMessage(reason)}。如需重新读取，请取消编辑后刷新；请求超时时也请先刷新确认结果。`)
        } finally {
            setSaving(false)
        }
    }
    const remove = async () => {
        if (!deleting || busy) {
            return
        }
        setSaving(true)
        setError('')
        try {
            await changeApplicationParameter(packageName, 'DELETE', { key: deleting.key, revision: deleting.revision })
            setDeleting(null)
            toast.success('参数已删除')
            refresh()
        } catch (reason) {
            setError(ErrorMessage(reason))
        } finally {
            setSaving(false)
        }
    }

    return <Sheet open onOpenChange={(open) => { if (!open && !saving) { onClose() } }}>
        <SheetContent className="w-full gap-5 overflow-y-auto sm:max-w-3xl">
            <SheetHeader className="p-0 pr-6">
                <SheetTitle className="flex items-center gap-2 break-all text-xl">
                    <Database aria-hidden="true" className="size-5 shrink-0 text-primary" />{packageName} · 应用参数
                </SheetTitle>
                <SheetDescription>同一应用内的进程共享这些参数。保存后是否立即生效，取决于应用的读取方式。</SheetDescription>
            </SheetHeader>
            <div className="flex flex-wrap items-center gap-2">
                <Input className="min-w-40 flex-1" aria-label="搜索参数名称或描述" placeholder="搜索参数名称或描述"
                    value={search} onChange={(event) => setSearch(event.target.value)} />
                <Button variant="outline" disabled={busy || loading || draft !== null || deleting !== null} onClick={refresh}>
                    <RefreshCw aria-hidden="true" className={loading ? 'size-4 animate-spin' : 'size-4'} />刷新
                </Button>
                <Button disabled={busy || loading || !!loadError || draft !== null || entries.length >= 128}
                    onClick={() => { setError(''); setDraft({ key: '', description: '', value: '', revision: '' }) }}>
                    <Plus aria-hidden="true" className="size-4" />新增参数
                </Button>
            </div>
            <p className="text-sm text-muted-foreground">共 {entries.length} / 128 项 · 参数值按字符串保存</p>
            {loadError && <p role="alert" className="text-sm text-destructive">{loadError}</p>}
            {error && !deleting && <p role="alert" className="text-sm text-destructive">{error}</p>}
            {loading ? <p role="status" className="py-8 text-center text-muted-foreground">正在读取应用参数…</p> :
                !loadError && <div className="overflow-x-auto rounded-lg border border-border">
                    <table className="w-full table-fixed text-left text-sm">
                        <thead className="bg-muted/60"><tr>
                            <th className="w-[24%] p-3 font-medium">参数名称</th>
                            <th className="w-[32%] p-3 font-medium">参数值</th>
                            <th className="p-3 font-medium">描述</th>
                            <th className="w-24 p-3 font-medium">操作</th>
                        </tr></thead>
                        <tbody>
                            {visible.map((entry) => <tr key={entry.key} className="border-t border-border hover:bg-accent/40">
                                <td className="break-all p-3 align-top font-mono">{entry.key}</td>
                                <td className="p-3 align-top"><div className="max-h-28 overflow-auto whitespace-pre-wrap break-all font-mono">
                                    {entry.value === '' ? <span className="text-muted-foreground">（空字符串）</span> : entry.value}
                                </div></td>
                                <td className="break-all p-3 align-top text-muted-foreground">{entry.description || '—'}</td>
                                <td className="p-2 align-top">
                                    <div className="flex">
                                        <Button variant="ghost" size="icon" aria-label={`编辑参数 ${entry.key}`}
                                            disabled={busy || draft !== null} onClick={() => { setError(''); setDraft({ ...entry }) }}>
                                            <Pencil aria-hidden="true" className="size-4" />
                                        </Button>
                                        <Button variant="ghost" size="icon" aria-label={`删除参数 ${entry.key}`}
                                            className="text-destructive" disabled={busy || draft !== null}
                                            onClick={() => { setError(''); setDeleting(entry) }}>
                                            <Trash2 aria-hidden="true" className="size-4" />
                                        </Button>
                                    </div>
                                </td>
                            </tr>)}
                            {visible.length === 0 && <tr><td colSpan={4} className="p-8 text-center text-muted-foreground">
                                {entries.length === 0 ? '暂无应用参数，可点击“新增参数”添加。' : '没有匹配的参数'}
                            </td></tr>}
                        </tbody>
                    </table>
                </div>}
            {draft && <form className="space-y-4 rounded-lg border border-primary/30 bg-card p-4"
                onSubmit={(event) => { event.preventDefault(); void save() }}>
                <h3 className="font-semibold">{draft.revision ? '编辑参数' : '新增参数'}</h3>
                <div className="space-y-2">
                    <Label htmlFor="application-parameter-key">参数名称</Label>
                    <Input id="application-parameter-key" value={draft.key} maxLength={63}
                        disabled={busy || !!draft.revision} required
                        onChange={(event) => setDraft({ ...draft, key: event.target.value })} />
                    <p className="text-xs text-muted-foreground">英文、数字、下划线或连字符，保存后名称不可修改。</p>
                </div>
                <div className="space-y-2">
                    <Label htmlFor="application-parameter-description">描述（可选）</Label>
                    <Input id="application-parameter-description" value={draft.description} disabled={busy}
                        onChange={(event) => setDraft({ ...draft, description: event.target.value })} />
                </div>
                <div className="space-y-2">
                    <Label htmlFor="application-parameter-value">参数值</Label>
                    <Textarea id="application-parameter-value" className="min-h-28 font-mono" value={draft.value} disabled={busy}
                        onChange={(event) => setDraft({ ...draft, value: event.target.value })} />
                </div>
                <div className="flex justify-end gap-2">
                    <Button type="button" variant="outline" disabled={saving} onClick={() => { setDraft(null); setError('') }}>取消编辑</Button>
                    <Button type="submit" disabled={busy}>{saving ? '保存中…' : '保存参数'}</Button>
                </div>
            </form>}
            <AlertDialog open={deleting !== null} onOpenChange={(open) => { if (!open && !saving) { setDeleting(null); setError('') } }}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>确认删除参数？</AlertDialogTitle>
                        <AlertDialogDescription className="break-all">
                            即将删除 {packageName} 的参数 {deleting?.key}。应用再次读取时将得到参数不存在的结果，可能使用自身默认值。
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={saving}>取消</AlertDialogCancel>
                        <AlertDialogAction disabled={busy} onClick={(event) => { event.preventDefault(); void remove() }}>
                            {saving ? '删除中…' : '确认删除'}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </SheetContent>
    </Sheet>
}
