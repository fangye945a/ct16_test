import { useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Progress } from '@/components/ui/progress'
import { AlertCircle, FileArchive, Upload } from 'lucide-react'
import { cancelEdgeProjectImport, completeEdgeProjectImport, createEdgeProjectImport, uploadEdgeProjectChunk, type ImportTask } from '@/api/edgeProjects'

const CHUNK_SIZE = 4 * 1024 * 1024
const formatBytes = (value: number) => value < 1024 * 1024 ? `${(value / 1024).toFixed(1)} KB` : `${(value / 1024 / 1024).toFixed(1)} MB`
const stageLabels: Record<ImportTask['stage'], string> = { uploading: '上传中', validating: '完整性校验', installing: '安装中', starting: '启动中', succeeded: '导入成功', failed: '导入失败', canceled: '已取消' }

export default function ImportProjectDialog({ open, onOpenChange, onCompleted }: { open: boolean; onOpenChange: (open: boolean) => void; onCompleted: () => void }) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [task, setTask] = useState<ImportTask | null>(null)
  const [working, setWorking] = useState(false)

  const reset = () => { setFile(null); setTask(null); setWorking(false) }
  const close = (nextOpen: boolean) => { if (!working) { if (!nextOpen) reset(); onOpenChange(nextOpen) } }
  const importProject = async () => {
    if (!file) return
    setWorking(true)
    try {
      let current = await createEdgeProjectImport(file)
      setTask(current)
      for (let start = 0; start < file.size; start += CHUNK_SIZE) {
        current = await uploadEdgeProjectChunk(current.id, file.slice(start, Math.min(start + CHUNK_SIZE, file.size)), start, file.size)
        setTask(current)
      }
      current = await completeEdgeProjectImport(current.id)
      setTask(current)
      if (current.stage === 'succeeded') { onCompleted(); onOpenChange(false); reset() }
    } catch (error) {
      setTask((current) => ({ ...(current || { id: '', fileName: file.name, fileSize: file.size, uploadedSize: 0, stage: 'failed' }), stage: 'failed', error: error instanceof Error ? error.message : '工程导入失败' }))
    } finally { setWorking(false) }
  }
  const cancel = async () => { if (task?.id) await cancelEdgeProjectImport(task.id).catch(() => undefined); close(false) }

  return <Dialog open={open} onOpenChange={close}>
    <DialogContent>
      <DialogHeader><DialogTitle>工程导入</DialogTitle><DialogDescription>选择经过 SDK 打包的 .ohcp 工程包，导入成功后工程进程会立即启动。</DialogDescription></DialogHeader>
      {!task && <div className="space-y-4">
        <input ref={inputRef} type="file" accept=".ohcp" className="hidden" onChange={(event) => { const selected = event.target.files?.[0]; if (selected?.name.toLowerCase().endsWith('.ohcp')) setFile(selected) }} />
        <button type="button" className="flex w-full flex-col items-center gap-2 rounded-lg border border-dashed p-8 text-sm text-muted-foreground hover:border-primary hover:text-foreground" onClick={() => inputRef.current?.click()}>
          <Upload className="size-6" /><span>{file ? file.name : '选择 .ohcp 工程包'}</span><span className="text-xs">{file ? formatBytes(file.size) : '单包最大 256 MiB'}</span>
        </button>
      </div>}
      {task && <div className="space-y-4">
        <div className="flex items-center gap-3"><FileArchive className="size-5 text-primary" /><div className="min-w-0"><div className="truncate text-sm font-medium">{task.fileName}</div><div className="text-xs text-muted-foreground">{formatBytes(task.uploadedSize)} / {formatBytes(task.fileSize)}</div></div></div>
        <Progress value={task.fileSize ? task.uploadedSize / task.fileSize * 100 : 0} />
        <div className="text-sm text-muted-foreground">当前阶段：{stageLabels[task.stage]}</div>
        {task.error && <div className="flex gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"><AlertCircle className="size-4 shrink-0" />{task.error}</div>}
      </div>}
      <DialogFooter>{task?.stage === 'succeeded' ? <Button onClick={() => close(false)}>关闭</Button> : <><Button variant="outline" onClick={() => void cancel()} disabled={working}>取消</Button><Button onClick={() => void importProject()} disabled={!file || working}>{working ? '处理中...' : '开始导入'}</Button></>}</DialogFooter>
    </DialogContent>
  </Dialog>
}
