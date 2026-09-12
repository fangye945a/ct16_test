import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { Download, RefreshCw } from 'lucide-react'
import { getEdgeProjectLogs, type EdgeProject } from '@/api/edgeProjects'

export default function ProjectLogDialog({ project, processId, open, onOpenChange }: { project: EdgeProject | null; processId?: string; open: boolean; onOpenChange: (open: boolean) => void }) {
  const [selectedProcess, setSelectedProcess] = useState(processId || '')
  const [stream, setStream] = useState<'stdout' | 'stderr'>('stdout')
  const [content, setContent] = useState('')
  const [loading, setLoading] = useState(false)
  const load = async () => { if (!project || !selectedProcess) return; setLoading(true); try { setContent((await getEdgeProjectLogs(project.id, selectedProcess, stream)).content) } finally { setLoading(false) } }
  useEffect(() => { if (open) { setSelectedProcess(processId || project?.processes[0]?.id || ''); setContent('') } }, [open, processId, project])
  useEffect(() => { if (open && selectedProcess) void load() }, [open, selectedProcess, stream])
  const download = () => { const blob = new Blob([content], { type: 'text/plain;charset=utf-8' }); const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = `${project?.id}-${selectedProcess}-${stream}.log`; link.click(); URL.revokeObjectURL(url) }
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent className="max-w-3xl"><DialogHeader><DialogTitle>工程日志</DialogTitle><DialogDescription>查看指定进程最近 200 行输出。</DialogDescription></DialogHeader><div className="flex gap-2"><Select value={selectedProcess} onValueChange={setSelectedProcess}><SelectTrigger className="w-56"><SelectValue placeholder="选择进程" /></SelectTrigger><SelectContent>{project?.processes.map((item) => <SelectItem key={item.id} value={item.id}>{item.displayName}</SelectItem>)}</SelectContent></Select><Select value={stream} onValueChange={(value: 'stdout' | 'stderr') => setStream(value)}><SelectTrigger className="w-32"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="stdout">stdout</SelectItem><SelectItem value="stderr">stderr</SelectItem></SelectContent></Select><Button variant="outline" size="icon" title="刷新日志" onClick={() => void load()} disabled={loading}><RefreshCw className="size-4" /></Button><Button variant="outline" size="icon" title="下载日志" onClick={download}><Download className="size-4" /></Button></div><Textarea readOnly value={loading ? '读取中...' : content} className="min-h-[360px] resize-y font-mono text-xs" /><DialogFooter><Button onClick={() => onOpenChange(false)}>关闭</Button></DialogFooter></DialogContent></Dialog>
}
