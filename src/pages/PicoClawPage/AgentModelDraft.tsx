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

import { lazy, Suspense, useState } from 'react';
import { Link } from 'react-router-dom';
import { ct16AuthPost } from '@/api/client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import type { SourceFile } from './ModelCodeEditor';
import type { ModelSourcePreview, SourceChat } from './ModelSourceWorkspace';

const ModelSourceWorkspace = lazy(() => import('./ModelSourceWorkspace'));

type Property = { id: string; name: string; unit: string; register: number; signed: boolean; divisor: number };
type Draft = {
  deviceType: string; vendor: string; model: string; name: string; version: string;
  baud: number; dataBits: number; stopBits: number; parity: string; address: number;
  functionCode: number; properties: Property[];
};
type Model = { id: string; modelName: string; pluginFile: string; deviceType: string; deviceVendor: string; deviceModel: string };
type BuildResult = { model?: Model; conflict?: Model; canReplace?: boolean; archive?: string };

export function parseModelDraft(text: string): Draft | undefined {
  const block = text.match(/```ct16-model\s*\n([^]*?)\n```/);
  if (!block) return;
  try {
    const value = JSON.parse(block[1]);
    if (!value || typeof value !== 'object' || !Array.isArray(value.properties) || value.properties.length > 32) return;
    const asText = (item: unknown) => typeof item === 'string' ? item : '';
    const asNumber = (item: unknown) => typeof item === 'number' && Number.isFinite(item) ? item : 0;
    const properties = value.properties.filter((item: unknown) => item && typeof item === 'object').map((item: Record<string, unknown>) => ({
      id: asText(item.id), name: asText(item.name), unit: asText(item.unit), register: item.register === undefined ? -1 : asNumber(item.register),
      signed: item.signed === true, divisor: asNumber(item.divisor),
    }));
    return {
      deviceType: asText(value.deviceType), vendor: asText(value.vendor), model: asText(value.model), name: asText(value.name), version: asText(value.version),
      baud: asNumber(value.baud), dataBits: asNumber(value.dataBits), stopBits: asNumber(value.stopBits), parity: asText(value.parity),
      address: asNumber(value.address), functionCode: asNumber(value.functionCode), properties,
    };
  } catch {
    return;
  }
}

export function AgentModelDraft({ initial, sourceChat }: { initial: Draft; sourceChat: SourceChat }) {
  const [draft, setDraft] = useState(initial);
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<BuildResult>();
  const [preview, setPreview] = useState<{ model: ModelSourcePreview; draftKey: string }>();
  const [sourceFiles, setSourceFiles] = useState<SourceFile[]>([]);
  const [previewing, setPreviewing] = useState(false);
  const [previewError, setPreviewError] = useState('');
  const draftKey = JSON.stringify(draft);
  const stale = !!preview && preview.draftKey !== draftKey;
  const edited = !!preview && sourceFiles.some((file, index) => file.content !== preview.model.files[index]?.content);

  async function loadPreview() {
    setPreviewing(true);
    setPreviewError('');
    try {
      const model = await ct16AuthPost<ModelSourcePreview>('/api/agent/models/preview', draft);
      if (!model.files?.some((file) => file.path === model.entry)) throw new Error('预览缺少模型源码入口。');
      setPreview({ model, draftKey });
      setSourceFiles(model.files);
    } catch (failure) {
      setPreviewError(failure instanceof Error ? failure.message : '无法生成源码预览');
    } finally {
      setPreviewing(false);
    }
  }

  function onPreviewOpen(open: boolean) {
    if (open && !preview && !previewing) void loadPreview();
  }

  function update<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
    setResult(undefined);
  }

  function changeProperty(index: number, patch: Partial<Property>) {
    update('properties', draft.properties.map((property, row) => row === index ? { ...property, ...patch } : property));
  }

  async function build(replacePlugin?: string) {
    setBusy(true);
    setError('');
    try {
      const response = await ct16AuthPost<BuildResult>('/api/agent/models', { draft, replacePlugin });
      setResult(response);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '板端编译或导入失败');
    } finally {
      setBusy(false);
    }
  }

  const textFields = [
    ['name', '模型名称'], ['deviceType', '设备类型'], ['vendor', '厂商标识'], ['model', '型号标识'], ['version', '软件版本'],
  ] as const;
  const numberFields = [
    ['baud', '波特率', 'ct16-baud'], ['dataBits', '数据位', 'ct16-data-bits'], ['stopBits', '停止位', 'ct16-stop-bits'],
    ['address', '默认从站地址', undefined], ['functionCode', '功能码', 'ct16-function-code'],
  ] as const;

  return (
    <section aria-label="设备模型草稿" className="space-y-3 rounded-lg border p-4">
      <h3 className="text-sm font-medium">设备模型草稿</h3>
      <p className="text-sm text-muted-foreground">{['确认模型标识', '核对 RS485 / Modbus RTU 参数', '核对只读属性和寄存器映射', '确认编译和导入'][step]}</p>
      <div className="flex flex-wrap items-center gap-2">
        <Dialog onOpenChange={onPreviewOpen}>
          <DialogTrigger asChild><Button variant="outline" size="sm">{edited ? '继续编辑源码' : '查看生成源码'}</Button></DialogTrigger>
          <Suspense fallback={<DialogContent><DialogTitle>设备模型源码</DialogTitle><DialogDescription>正在加载编辑器…</DialogDescription></DialogContent>}>
            {preview ? <ModelSourceWorkspace key={preview.draftKey} preview={preview.model} files={sourceFiles} onFiles={setSourceFiles}
              chat={sourceChat} outOfDate={stale} /> : (
              <DialogContent>
                <DialogTitle>设备模型源码</DialogTitle>
                <DialogDescription>{previewing ? '正在生成源码预览…' : '请先补齐模型草稿参数。'}</DialogDescription>
                {previewError && <p className="text-sm text-destructive" role="alert">{previewError}</p>}
                {previewError && <Button variant="outline" onClick={() => void loadPreview()}>重试生成预览</Button>}
              </DialogContent>
            )}
          </Suspense>
        </Dialog>
        {stale && <Button variant="ghost" size="sm" disabled={previewing} onClick={() => {
          if (!edited || window.confirm('重新生成会覆盖当前源码编辑。请先下载需要保留的修改。')) void loadPreview();
        }}>按当前参数重新生成预览</Button>}
      </div>
      {stale && previewError && <p className="text-sm text-destructive" role="alert">{previewError}</p>}
      <fieldset disabled={busy || !!result?.model} className="space-y-3">
        {step === 0 && (
          <div className="grid gap-2 sm:grid-cols-2">
            {textFields.map(([key, label]) => <label key={key} className="space-y-1 text-sm">
              <span>{label}</span><Input value={draft[key]} onChange={(event) => update(key, event.target.value)} />
            </label>)}
          </div>
        )}
        {step === 1 && (
          <div className="grid gap-2 sm:grid-cols-2">
            <datalist id="ct16-baud">{[1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200, 230400].map((item) => <option key={item} value={item} />)}</datalist>
            <datalist id="ct16-data-bits"><option value={8} /></datalist>
            <datalist id="ct16-stop-bits"><option value={1} /><option value={2} /></datalist>
            <datalist id="ct16-function-code"><option value={3} /><option value={4} /></datalist>
            <datalist id="ct16-parity"><option value="none" /><option value="even" /><option value="odd" /></datalist>
            {numberFields.map(([key, label, list]) => <label key={key} className="space-y-1 text-sm">
              <span>{label}</span><Input type="number" list={list} value={draft[key] || ''} onChange={(event) => update(key, Number(event.target.value))} />
            </label>)}
            <label className="space-y-1 text-sm"><span>校验位</span>
              <Input list="ct16-parity" value={draft.parity} onChange={(event) => update('parity', event.target.value)} />
            </label>
            <p className="text-sm text-muted-foreground sm:col-span-2">现场串口在创建设备实例时填写。</p>
          </div>
        )}
        {step === 2 && (
          <div className="space-y-2">
            {draft.properties.map((field, index) => (
              <div key={index} className="grid gap-2 rounded-md border p-2 sm:grid-cols-3">
                <label className="text-sm">标识<Input value={field.id} onChange={(event) => changeProperty(index, { id: event.target.value })} /></label>
                <label className="text-sm">名称<Input value={field.name} onChange={(event) => changeProperty(index, { name: event.target.value })} /></label>
                <label className="text-sm">单位<Input value={field.unit} onChange={(event) => changeProperty(index, { unit: event.target.value })} /></label>
                <label className="text-sm">寄存器地址（十进制）<Input type="number" value={field.register < 0 ? '' : field.register}
                  onChange={(event) => changeProperty(index, { register: event.target.value === '' ? -1 : Number(event.target.value) })} /></label>
                <label className="text-sm">除数<Input type="number" value={field.divisor || ''} onChange={(event) => changeProperty(index, { divisor: Number(event.target.value) })} /></label>
                <div className="flex items-center gap-2">
                  <label className="text-sm"><input type="checkbox" checked={field.signed}
                    onChange={(event) => changeProperty(index, { signed: event.target.checked })} /> 有符号</label>
                  <Button variant="ghost" size="sm" onClick={() => update('properties', draft.properties.filter((_, row) => row !== index))}>移除</Button>
                </div>
              </div>
            ))}
            <Button variant="outline" size="sm" disabled={draft.properties.length >= 32} onClick={() => update('properties', [
              ...draft.properties, { id: '', name: '', unit: '', register: -1, signed: false, divisor: 0 },
            ])}>添加只读属性</Button>
          </div>
        )}
        {step === 3 && (
          <div className="space-y-2 text-sm">
            <p>{draft.name}（{draft.deviceType} / {draft.vendor} / {draft.model}，{draft.version}）</p>
            <p>RS485 · Modbus RTU · {draft.baud} baud · {draft.dataBits}/{draft.parity}/{draft.stopBits} · 地址 {draft.address} · 功能码 {draft.functionCode}</p>
            <ul className="list-inside list-disc">
              {draft.properties.map((item, index) => <li key={index}>{item.name}（{item.id}），寄存器 {item.register}，{item.signed ? '有符号' : '无符号'} 16 位值 ÷ {item.divisor} {item.unit}</li>)}
            </ul>
            <p className="text-muted-foreground">寄存器高字节在前，全部属性只读。</p>
          </div>
        )}
      </fieldset>
      {error && <pre className="whitespace-pre-wrap break-all text-sm text-destructive" role="alert">{error}</pre>}
      {result?.conflict && <p className="text-sm" role="alert">与「{result.conflict.modelName}」冲突。{result.canReplace ? '请核对后确认替换，或返回修改三元组。' : '请返回修改模型名称。'}</p>}
      {!result?.model && <div className="flex flex-wrap gap-2">
        {step > 0 && <Button variant="outline" disabled={busy} onClick={() => { setStep(step - 1); setError(''); }}>上一步</Button>}
        {step < 3 && <Button onClick={() => setStep(step + 1)}>下一步</Button>}
        {step === 3 && edited && <p className="basis-full text-sm text-muted-foreground">下载源码 ZIP 可保留编辑。此处编译使用参数草稿生成的源码。</p>}
        {step === 3 && !result?.conflict && <Button disabled={busy} onClick={() => void build()}>{busy ? '板端编译中…' : edited ? '按参数草稿编译并导入' : '确认编译并导入'}</Button>}
        {step === 3 && result?.canReplace && <Button variant="destructive" disabled={busy}
          onClick={() => void build(result.conflict?.pluginFile)}>{busy ? '正在替换…' : '确认替换模型'}</Button>}
      </div>}
      {result?.model && (
        <div className="flex flex-wrap items-center gap-3 text-sm" role="status">
          <span>已导入 {result.model.modelName}</span>
          <Button asChild variant="outline"><Link to={`/device-models?tab=models&q=${encodeURIComponent(result.model.modelName)}`}>查看设备模型</Link></Button>
          <Button asChild><Link to={`/device-models?create=${encodeURIComponent(result.model.id || result.model.pluginFile)}`}>创建设备实例</Link></Button>
          {result.archive && <a className="underline" href={`data:application/zip;base64,${result.archive}`} download="ct16-device-model.zip">下载模型源码</a>}
        </div>
      )}
    </section>
  );
}
