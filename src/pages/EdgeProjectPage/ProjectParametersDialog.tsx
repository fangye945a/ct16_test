import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { getEdgeProjectParameters, updateEdgeProjectParameters, type EdgeProject, type ParameterDefinition, type ProjectParameterValues } from '@/api/edgeProjects'

function ParameterField({ definition, value, onChange }: { definition: ParameterDefinition; value: unknown; onChange: (value: unknown) => void }) {
  const label = <Label htmlFor={definition.id}>{definition.name}{definition.unit ? ` (${definition.unit})` : ''}</Label>
  if (definition.type === 'boolean') return <div className="flex items-center justify-between rounded-md border p-3"><div><div className="text-sm font-medium">{definition.name}</div><div className="text-xs text-muted-foreground">{definition.description}</div></div><Switch checked={Boolean(value)} onCheckedChange={onChange} /></div>
  if (definition.type === 'enum') return <div className="space-y-2">{label}<Select value={String(value ?? '')} onValueChange={onChange}><SelectTrigger><SelectValue placeholder="请选择" /></SelectTrigger><SelectContent>{definition.options?.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent></Select>{definition.description && <p className="text-xs text-muted-foreground">{definition.description}</p>}</div>
  return <div className="space-y-2">{label}<Input id={definition.id} type={definition.type === 'string' ? 'text' : 'number'} value={value === undefined ? '' : String(value)} min={definition.minimum} max={definition.maximum} step={definition.step} onChange={(event) => onChange(definition.type === 'string' ? event.target.value : Number(event.target.value))} />{definition.description && <p className="text-xs text-muted-foreground">{definition.description}</p>}</div>
}

export default function ProjectParametersDialog({ project, open, onOpenChange, onUpdated }: { project: EdgeProject | null; open: boolean; onOpenChange: (open: boolean) => void; onUpdated: (project: EdgeProject) => void }) {
  const [values, setValues] = useState<ProjectParameterValues | null>(null)
  const [restart, setRestart] = useState(false)
  const [saving, setSaving] = useState(false)
  useEffect(() => { if (open && project) void getEdgeProjectParameters(project.id).then(setValues) }, [open, project])
  if (!project) return null
  const setProjectValue = (definition: ParameterDefinition, value: unknown) => setValues((current) => current ? { ...current, project: { ...current.project, [definition.id]: value } } : current)
  const setProcessValue = (processId: string, definition: ParameterDefinition, value: unknown) => setValues((current) => current ? { ...current, processes: { ...current.processes, [processId]: { ...current.processes[processId], [definition.id]: value } } } : current)
  const save = async () => { if (!values) return; setSaving(true); try { const result = await updateEdgeProjectParameters(project.id, values, restart); onUpdated(result.project); onOpenChange(false) } finally { setSaving(false) } }
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto"><DialogHeader><DialogTitle>工程参数</DialogTitle><DialogDescription>参数来自 manifest.json。敏感参数只保存配置状态，不在页面回显原值。</DialogDescription></DialogHeader>{!values ? <div className="py-8 text-center text-sm text-muted-foreground">读取参数中...</div> : <div className="space-y-6"><section className="space-y-4"><h3 className="text-sm font-semibold">工程级参数</h3>{project.parameters.length ? project.parameters.map((definition) => <ParameterField key={definition.id} definition={definition} value={values.project[definition.id] ?? definition.default} onChange={(value) => setProjectValue(definition, value)} />) : <p className="text-sm text-muted-foreground">暂无工程级参数</p>}</section>{project.processes.map((process) => <section key={process.id} className="space-y-4 border-t pt-4"><h3 className="text-sm font-semibold">{process.displayName}</h3>{process.parameters.length ? process.parameters.map((definition) => <ParameterField key={definition.id} definition={definition} value={values.processes[process.id]?.[definition.id] ?? definition.default} onChange={(value) => setProcessValue(process.id, definition, value)} />) : <p className="text-sm text-muted-foreground">暂无进程级参数</p>}</section>)}<div className="flex items-center gap-2 border-t pt-4"><Checkbox id="restart-after-save" checked={restart} onCheckedChange={(checked) => setRestart(checked === true)} /><Label htmlFor="restart-after-save">保存后按依赖顺序重启受影响进程</Label></div></div>}<DialogFooter><Button variant="outline" onClick={() => onOpenChange(false)}>取消</Button><Button onClick={() => void save()} disabled={!values || saving}>{saving ? '保存中...' : '保存配置'}</Button></DialogFooter></DialogContent></Dialog>
}
