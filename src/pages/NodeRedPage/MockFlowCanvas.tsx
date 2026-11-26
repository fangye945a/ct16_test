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

import { useState } from 'react';
import { CirclePlay, Workflow } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { MOCK_FLOWS, MOCK_NODE_PALETTE, type INodeRedNode } from '@/data/nodered';

/** @brief 静态站点中的流程编辑器，部署仅保存当前浏览器中的模拟流程。 */
export function MockFlowCanvas() {
    const [flowId, setFlowId] = useState(MOCK_FLOWS[0].id);
    const [edits, setEdits] = useState<Record<string, INodeRedNode[]>>({});
    const [selected, setSelected] = useState('');
    const [output, setOutput] = useState('');
    const flow = MOCK_FLOWS.find((item) => item.id === flowId) ?? MOCK_FLOWS[0];
    const nodes = edits[flow.id] ?? flow.nodes;
    const node = nodes.find((item) => item.id === selected);

    function UpdateNodes(next: INodeRedNode[]) {
        setEdits((previous) => ({ ...previous, [flow.id]: next }));
        setOutput('');
    }

    return (
        <div className="flex h-full min-h-0 flex-col text-sm">
            <div className="flex flex-wrap items-center gap-2 border-b bg-muted/50 p-2">
                <Workflow className="size-4" />
                <select aria-label="示例流程" className="max-w-44 rounded border bg-background p-1" value={flow.id}
                    onChange={(event) => { setFlowId(event.target.value); setSelected(''); setOutput(''); }}>
                    {MOCK_FLOWS.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
                <Button size="sm" className="ml-auto" onClick={() => setOutput('模拟部署完成，示例流程已运行。')}>
                    <CirclePlay />部署
                </Button>
            </div>
            <div className="flex min-h-0 flex-1">
                <aside className="hidden w-36 shrink-0 overflow-auto border-r bg-muted/30 p-2 lg:block" aria-label="节点库">
                    {MOCK_NODE_PALETTE.map((category) => (
                        <details key={category.name} open={category.name === '输入' || category.name === '输出'} className="mb-2">
                            <summary className="cursor-pointer font-medium">{category.name}</summary>
                            {category.nodes.map((item) => (
                                <button key={item.type} type="button" className="mt-1 block w-full rounded border bg-card p-1 text-left hover:bg-accent"
                                    onClick={() => {
                                        const id = crypto.randomUUID();
                                        const y = Math.min(465, 340 + Math.floor((nodes.length - flow.nodes.length) / 4) * 38);
                                        UpdateNodes([...nodes, { ...item, category: category.name, id, x: 120 + (nodes.length % 4) * 200, y, config: {} }]);
                                        setSelected(id);
                                    }}>{item.label}</button>
                            ))}
                        </details>
                    ))}
                </aside>
                <div className="relative min-w-0 flex-1 overflow-auto bg-muted/20" aria-label="模拟流程画布">
                    <div className="relative h-[520px] w-[880px] bg-[radial-gradient(var(--border)_1px,transparent_1px)] bg-size-[16px_16px]">
                        <svg aria-hidden="true" className="absolute inset-0 size-full text-muted-foreground">
                            {flow.connections.map((line) => {
                                const from = nodes.find((item) => item.id === line.sourceId);
                                const to = nodes.find((item) => item.id === line.targetId);
                                return from && to ? <line key={line.id} x1={from.x + 110} y1={from.y + 16} x2={to.x} y2={to.y + 16}
                                    stroke="currentColor" strokeWidth="2" /> : null;
                            })}
                        </svg>
                        {nodes.map((item) => (
                            <button key={item.id} type="button" aria-pressed={selected === item.id}
                                className="absolute w-[110px] truncate rounded border border-primary/40 bg-card px-2 py-1.5 shadow-sm hover:bg-accent aria-pressed:ring-2"
                                style={{ left: item.x, top: item.y }} onClick={() => setSelected(item.id)}>{item.label}</button>
                        ))}
                    </div>
                </div>
                {node && <aside className="hidden w-40 shrink-0 space-y-2 border-l p-2 xl:block">
                    <label className="block">节点名称
                        <input className="mt-1 w-full rounded border p-1" value={node.label}
                            onChange={(event) => UpdateNodes(nodes.map((item) => item.id === node.id ? { ...item, label: event.target.value } : item))} />
                    </label>
                    {Object.entries(node.config).map(([key, value]) => <p className="break-all text-xs text-muted-foreground" key={key}>{key} · {value}</p>)}
                </aside>}
            </div>
            {output && <div className="border-t bg-card p-2 text-success" role="status">{output}</div>}
        </div>
    );
}
