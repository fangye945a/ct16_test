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

import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Progress } from '@/components/ui/progress'
import { cancelApplicationUpload, completeApplicationUpload, createApplicationUpload, getApplicationList, getApplicationUpload, uploadApplicationChunk } from '@/api/appUpgrade'
import type { Ct16ApplicationInfoDto, Ct16ApplicationUpgradeDto } from '@/api/types'
import { md5Blob } from '@/lib/md5'
import { AppWindow, CircleAlert, FileArchive, RefreshCw, ShieldCheck, Upload, XCircle } from 'lucide-react'
import InstalledApplications from './InstalledApplications'
import { toast } from 'sonner'

const CHUNK_SIZE = 4 * 1024 * 1024
const MAX_PACKAGE_SIZE = 256 * 1024 * 1024
const RESUME_KEY = 'ct16:application-upgrade-upload'

type UpgradePhase = 'idle' | 'uploading' | 'upgrading' | 'succeeded' | 'failed'

interface ResumeRecord {
  id: string
  fileName: string
  fileSize: number
  lastModified: number
}

function phaseFromStatus(status: Ct16ApplicationUpgradeDto['status']): UpgradePhase {
  if (status === 'uploading') return 'uploading'
  if (status === 'succeeded') return 'succeeded'
  if (status === 'failed' || status === 'rolled_back') return 'failed'
  return 'upgrading'
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

function readResumeRecord(): ResumeRecord | null {
  try {
    const record = JSON.parse(localStorage.getItem(RESUME_KEY) || '') as ResumeRecord
    return record?.id ? record : null
  } catch {
    return null
  }
}

function saveResumeRecord(status: Ct16ApplicationUpgradeDto): void {
  localStorage.setItem(RESUME_KEY, JSON.stringify({ id: status.id, fileName: status.fileName, fileSize: status.fileSize, lastModified: status.lastModified } satisfies ResumeRecord))
}

function isSameFile(file: File, record: ResumeRecord | Ct16ApplicationUpgradeDto): boolean {
  return file.name === record.fileName && file.size === record.fileSize && file.lastModified === record.lastModified
}

export default function ApplicationUpgradePage() {
  const [apps, setApps] = useState<Ct16ApplicationInfoDto[]>([])
  const [phase, setPhase] = useState<UpgradePhase>('idle')
  const [status, setStatus] = useState<Ct16ApplicationUpgradeDto | null>(null)
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [refreshingPage, setRefreshingPage] = useState(false)
  const [dragOver, setDragOver] = useState(false)
  const [loadingApps, setLoadingApps] = useState(false)
  const [controlling, setControlling] = useState(false)
  const refreshingRef = useRef(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const refreshApps = useCallback(async (silent = false) => {
    if (refreshingRef.current) {
      return
    }
    refreshingRef.current = true
    setLoadingApps(true)
    try {
      const response = await getApplicationList()
      setApps(response.apps)
    } catch (error) {
      if (!silent) {
        toast.error(error instanceof Error ? error.message : '读取应用列表失败')
      }
    } finally {
      setLoadingApps(false)
      refreshingRef.current = false
    }
  }, [])

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refreshApps(true)
      }
    }, 3000)
    return () => window.clearInterval(timer)
  }, [refreshApps])

  const pollUpgrade = useCallback(async (id: string) => {
    for (;;) {
      await new Promise((resolve) => window.setTimeout(resolve, 1500))
      const next = await getApplicationUpload(id)
      setStatus(next)
      setPhase(phaseFromStatus(next.status))
      if (next.status === 'succeeded' || next.status === 'failed' || next.status === 'rolled_back') {
        localStorage.removeItem(RESUME_KEY)
        await refreshApps()
        if (next.status === 'succeeded') toast.success('应用导入已完成')
        else toast.error(next.error || '应用导入失败')
        return
      }
    }
  }, [refreshApps])

  useEffect(() => {
    void refreshApps()
    const resume = readResumeRecord()
    if (!resume) return
    void getApplicationUpload(resume.id).then((next) => {
      setStatus(next)
      setImportOpen(true)
      setPhase(next.status === 'uploading' ? 'idle' : phaseFromStatus(next.status))
      if (next.status === 'uploading') return
      if (next.status === 'validating' || next.status === 'stopping' || next.status === 'replacing' || next.status === 'starting') void pollUpgrade(next.id)
      else localStorage.removeItem(RESUME_KEY)
    }).catch(() => localStorage.removeItem(RESUME_KEY))
  }, [pollUpgrade, refreshApps])

  const selectFile = (file: File) => {
    if (!file.name.toLowerCase().endsWith('.ohcp')) {
      toast.error('仅支持 SDK 生成的 .ohcp 工程包')
      return
    }
    if (file.size <= 0 || file.size > MAX_PACKAGE_SIZE) {
      toast.error(`应用包大小必须在 1 到 ${formatBytes(MAX_PACKAGE_SIZE)} 之间`)
      return
    }
    setSelectedFile(file)
    setStatus(null)
    setPhase('idle')
  }

  const transferAndUpgrade = async () => {
    if (!selectedFile) return
    setConfirmOpen(false)
    setPhase('uploading')
    try {
      const resume = readResumeRecord()
      let active = resume && isSameFile(selectedFile, resume) ? await getApplicationUpload(resume.id).catch(() => null) : null
      if (resume && !active) {
        const previous = await getApplicationUpload(resume.id).catch(() => null)
        if (previous?.status === 'uploading') await cancelApplicationUpload(previous.id)
      }
      if (!active || active.status !== 'uploading') {
        active = await createApplicationUpload({ fileName: selectedFile.name, fileSize: selectedFile.size, lastModified: selectedFile.lastModified })
      }
      saveResumeRecord(active)
      setStatus(active)
      while (active.receivedSize < selectedFile.size) {
        const start = active.receivedSize
        const chunk = selectedFile.slice(start, Math.min(start + CHUNK_SIZE, selectedFile.size))
        active = await uploadApplicationChunk(active.id, chunk, start, selectedFile.size, await md5Blob(chunk))
        setStatus(active)
        saveResumeRecord(active)
      }
      const completed = await completeApplicationUpload(active.id)
      setStatus(completed)
      setPhase(phaseFromStatus(completed.status))
      if (completed.status !== 'succeeded' && completed.status !== 'failed' && completed.status !== 'rolled_back') {
        await pollUpgrade(completed.id)
      } else {
        localStorage.removeItem(RESUME_KEY)
        await refreshApps()
      }
    } catch (error) {
      setPhase('failed')
      toast.error(error instanceof Error ? error.message : '应用导入失败')
    }
  }

  const isBusy = phase === 'uploading' || phase === 'upgrading' || controlling
  const uploadProgress = status ? Math.round(status.receivedSize / status.fileSize * 100) : 0

  const refreshPage = async () => {
    setRefreshingPage(true)
    try {
      await refreshApps()
      if (status?.id) {
        const next = await getApplicationUpload(status.id)
        setStatus(next)
        if (next.status !== 'uploading') {
          setPhase(phaseFromStatus(next.status))
        }
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '刷新工程状态失败')
    } finally {
      setRefreshingPage(false)
    }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-semibold"><AppWindow className="size-5 text-primary" />应用管理</h1>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" title="刷新页面数据" aria-label="刷新页面数据"
            disabled={loadingApps || refreshingPage} onClick={() => void refreshPage()}>
            <RefreshCw className={`size-4 ${loadingApps || refreshingPage ? 'animate-spin' : ''}`} />
          </Button>
          <Button disabled={controlling} onClick={() => setImportOpen(true)}><Upload className="mr-2 size-4" />应用导入</Button>
        </div>
      </header>

      <InstalledApplications apps={apps} disabled={phase === 'uploading' || phase === 'upgrading'}
        loading={loadingApps} onRefresh={refreshApps} onControllingChange={setControlling} />

      <Dialog open={importOpen} onOpenChange={(open) => { if (!isBusy) setImportOpen(open) }}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl" showCloseButton={!isBusy}>
          <DialogHeader>
            <DialogTitle>应用导入</DialogTitle>
            <DialogDescription>选择 SDK 生成的 .ohcp 工程包。同名工程将升级，校验通过后才会停止和替换旧应用。</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
          <div className={`rounded-xl border-2 border-dashed p-8 text-center transition-colors
            ${dragOver ? 'border-primary bg-primary/5' : 'border-border/40'} ${isBusy ? 'cursor-not-allowed opacity-60' : ''}`}
            onDragOver={(event) => {
              event.preventDefault()
              if (!isBusy) {
                setDragOver(true)
              }
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(event) => {
              event.preventDefault()
              setDragOver(false)
              const file = event.dataTransfer.files[0]
              if (!isBusy && file) {
                selectFile(file)
              }
            }}>
            <FileArchive className="mx-auto size-10 text-primary" />
            <p className="mt-3 text-sm">拖拽工程包到此处，或 <button type="button"
              className="text-primary hover:underline disabled:no-underline" disabled={isBusy}
              onClick={() => fileInputRef.current?.click()}>点击选择</button></p>
            <p className="mt-1 text-xs text-muted-foreground">仅支持 .ohcp 工程包，最大 256 MB</p>
            <input ref={fileInputRef} className="hidden" type="file" accept=".ohcp" disabled={isBusy} onChange={(event) => {
              const file = event.target.files?.[0]
              if (file) {
                selectFile(file)
              }
              event.currentTarget.value = ''
            }} />
          </div>

          {selectedFile && <div className="rounded-lg border border-primary/30 bg-primary/5 p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="text-sm font-medium">已选择工程包</p>
                <p className="mt-1 truncate text-sm text-muted-foreground">{selectedFile.name}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {formatBytes(selectedFile.size)} · 修改时间：{new Date(selectedFile.lastModified).toLocaleString()}
                </p>
              </div>
              <Button size="sm" disabled={isBusy} onClick={() => setConfirmOpen(true)}><Upload className="mr-1.5 size-4" />开始导入</Button>
            </div>
          </div>}
          {status && phase === 'uploading' && <ProgressInfo
            label={`正在上传 ${status.fileName}（${formatBytes(status.receivedSize)} / ${formatBytes(status.fileSize)}）`} value={uploadProgress} />}
          {phase === 'upgrading' && <ProgressInfo label={status?.status === 'validating' ? '正在校验工程包...'
            : status?.status === 'stopping' ? '正在停止应用进程...'
            : status?.status === 'replacing' ? '正在替换应用目录...' : '正在启动新版本应用...'} value={100} />}
          {status?.error && <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
            <CircleAlert className="mt-0.5 size-4 shrink-0" /><span>{status.error}</span>
          </div>}
          {phase === 'succeeded' && <div className="flex items-center gap-2 rounded-lg border border-success/30 bg-success/10 p-3 text-sm text-success">
            <ShieldCheck className="size-4" />应用导入已完成，需要启动的进程已通过状态检查。
          </div>}
          {phase === 'failed' && <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
            <XCircle className="size-4" />应用导入失败{status?.rolledBack ? '，已恢复旧版本。' : '。'}
          </div>}
          {(phase === 'uploading' || phase === 'upgrading') && <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <RefreshCw className="size-3 animate-spin" />升级期间请勿关闭控制器。
          </p>}
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmOpen} onOpenChange={(open) => { if (!isBusy) setConfirmOpen(open) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>确认导入工程？</AlertDialogTitle>
            <AlertDialogDescription>
              校验通过后安装工程。同名工程会停止旧进程并升级，随后恢复原运行进程；新工程只启动自动启动进程及其依赖。启动失败时尝试恢复旧版本。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction onClick={(event) => { event.preventDefault(); void transferAndUpgrade() }}>确认导入</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function ProgressInfo({ label, value }: { label: string; value: number }) {
  return <div className="space-y-2"><div className="flex justify-between text-sm"><span>{label}</span><span className="font-mono">{value}%</span></div><Progress value={value} className="h-2" /></div>
}
