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

import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react';
import { ArrowUp, BookOpen, ChevronDown, FileText, Image as ImageIcon, Paperclip, Plus, QrCode, X } from 'lucide-react';
import agentImage from '@/assets/ct16-agent.webp';
import { Button } from '@/components/ui/button';
import {
    DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup,
    DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Textarea } from '@/components/ui/textarea';
import { ATTACHMENT_ACCEPT, resolveAttachmentMeta } from '../NodeRedPage/device-nodes/chat/attachments';
import { cn } from '@/lib/utils';
import { SocialConnectionDialog, type SocialPlatform } from './SocialConnectionDialog';

type AgentComposerProps = {
    content: string;
    files: File[];
    canSend: boolean;
    preparing: boolean;
    modelNames: string[];
    modelName: string;
    modelBusy: boolean;
    switching: boolean;
    onContentChange: (content: string) => void;
    onAddFiles: (files: File[]) => void;
    onRemoveFile: (index: number) => void;
    onSubmit: () => void;
    onModelChange: (name: string) => void;
    onConfigure: () => void;
};

function hasFiles(event: DragEvent) {
    return event.dataTransfer.types.includes('Files');
}

function PendingAttachment({ file, index, preparing, onRemove }: {
    file: File;
    index: number;
    preparing: boolean;
    onRemove: (index: number) => void;
}) {
    const isImage = resolveAttachmentMeta(file)?.type === 'image';
    const [preview, setPreview] = useState('');

    useEffect(() => {
        if (!isImage) {
            setPreview('');
            return;
        }
        const url = URL.createObjectURL(file);
        setPreview(url);
        return () => URL.revokeObjectURL(url);
    }, [file, isImage]);

    return (
        <li title={file.name} className="flex max-w-full items-center gap-2 rounded-xl border bg-muted/40 p-1 pr-0.5 text-xs">
            {preview ? (
                <img src={preview} alt="" className="size-9 shrink-0 rounded-lg border border-border/60 object-cover" />
            ) : (
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                    {isImage ? <ImageIcon className="size-4" /> : <FileText className="size-4" />}
                </span>
            )}
            <span className="max-w-48 truncate">{file.name}</span>
            <Button type="button" variant="ghost" size="icon" className="size-7 shrink-0" disabled={preparing}
                aria-label={`移除附件 ${file.name}`} onClick={() => onRemove(index)}><X /></Button>
        </li>
    );
}

export function AgentComposer({
    content, files, canSend, preparing, modelNames, modelName, modelBusy, switching,
    onContentChange, onAddFiles, onRemoveFile, onSubmit, onModelChange, onConfigure,
}: AgentComposerProps) {
    const fileInput = useRef<HTMLInputElement>(null);
    const addContentButton = useRef<HTMLButtonElement>(null);
    const pendingSocialPlatform = useRef<SocialPlatform | undefined>(undefined);
    const questionInput = useRef<HTMLTextAreaElement>(null);
    const dragDepth = useRef(0);
    const [dragging, setDragging] = useState(false);
    const [socialPlatform, setSocialPlatform] = useState<SocialPlatform>();

    function submit(event: FormEvent) {
        event.preventDefault();
        if (canSend) {
            onSubmit();
        }
    }

    return (
        <div className="relative pt-16">
            <img src={agentImage} width={320} height={253} alt="" aria-hidden="true" draggable={false}
                className="pointer-events-none absolute right-5 bottom-[calc(100%-4rem)] w-[4.5rem] drop-shadow-md sm:w-20" />
            <form
                className={cn('relative overflow-hidden rounded-[2rem] border bg-card px-4 pb-3 pt-4 shadow-sm transition-colors sm:px-5',
                    dragging ? 'border-primary ring-2 ring-primary/20' : 'border-border/80 focus-within:border-primary/50')}
                onSubmit={submit}
                onDragEnter={(event) => {
                    if (hasFiles(event)) {
                        event.preventDefault();
                        dragDepth.current += 1;
                        setDragging(!preparing);
                    }
                }}
                onDragOver={(event) => {
                    if (hasFiles(event)) {
                        event.preventDefault();
                        event.dataTransfer.dropEffect = preparing ? 'none' : 'copy';
                    }
                }}
                onDragLeave={() => {
                    dragDepth.current = Math.max(0, dragDepth.current - 1);
                    if (dragDepth.current === 0) {
                        setDragging(false);
                    }
                }}
                onDrop={(event) => {
                    if (hasFiles(event) || event.dataTransfer.files.length > 0) {
                        event.preventDefault();
                        dragDepth.current = 0;
                        setDragging(false);
                        if (!preparing) {
                            onAddFiles(Array.from(event.dataTransfer.files));
                            questionInput.current?.focus();
                        }
                    }
                }}
            >
                {files.length > 0 && (
                    <ul aria-label="待发送附件" className="mb-2 flex flex-wrap gap-2 px-1 pt-1">
                        {files.map((file, index) => <PendingAttachment key={`${file.name}-${index}-${file.lastModified}`}
                            file={file} index={index} preparing={preparing} onRemove={onRemoveFile} />)}
                    </ul>
                )}
                <Textarea
                    ref={questionInput}
                    aria-label="输入问题"
                    placeholder="问问智能体，支持粘贴图片、上传说明书…"
                    value={content}
                    maxLength={12000}
                    readOnly={preparing}
                    onChange={(event) => onContentChange(event.target.value)}
                    onPaste={(event) => {
                        const images = Array.from(event.clipboardData.items)
                            .filter((item) => item.kind === 'file' && item.type.startsWith('image/'))
                            .flatMap((item) => {
                                const file = item.getAsFile();
                                return file ? [file] : [];
                            });
                        if (images.length === 0) {
                            return;
                        }
                        event.preventDefault();
                        if (!preparing) {
                            onAddFiles(images);
                        }
                    }}
                    onKeyDown={(event) => {
                        if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.keyCode === 229) {
                            return;
                        }
                        event.preventDefault();
                        if (!event.repeat && canSend) {
                            event.currentTarget.form?.requestSubmit();
                        }
                    }}
                    className="min-h-20 max-h-64 resize-none border-0 bg-transparent px-1.5 py-2.5 text-base leading-7 shadow-none
                        focus-visible:ring-0 dark:bg-transparent"
                />
                <div className="flex min-w-0 items-center gap-1.5">
                    <input ref={fileInput} hidden type="file" aria-label="上传文件或图片" accept={ATTACHMENT_ACCEPT} multiple disabled={preparing}
                        onChange={(event) => {
                            const selected = Array.from(event.target.files ?? []);
                            event.target.value = '';
                            if (selected.length > 0) {
                                onAddFiles(selected);
                                questionInput.current?.focus();
                            }
                        }} />
                    <DropdownMenu modal={false}>
                        <DropdownMenuTrigger asChild>
                            <Button ref={addContentButton} type="button" variant="ghost" size="icon" className="shrink-0 rounded-xl" aria-label="添加内容"><Plus /></Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="start" className="w-56" onCloseAutoFocus={(event) => {
                            if (pendingSocialPlatform.current) {
                                event.preventDefault();
                                setSocialPlatform(pendingSocialPlatform.current);
                                pendingSocialPlatform.current = undefined;
                            }
                        }}>
                            <DropdownMenuItem disabled={preparing} onSelect={() => fileInput.current?.click()}><Paperclip />添加文件或图片</DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuLabel>社交平台接入</DropdownMenuLabel>
                            <DropdownMenuItem onSelect={() => { pendingSocialPlatform.current = 'feishu'; }}><QrCode />接入飞书</DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => { pendingSocialPlatform.current = 'qq'; }}><QrCode />接入 QQ</DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => { pendingSocialPlatform.current = 'weixin'; }}><QrCode />接入微信</DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => { pendingSocialPlatform.current = 'wecom'; }}><QrCode />接入企业微信</DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem disabled><BookOpen />添加知识库</DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                    <div className="ml-auto flex min-w-0 items-center gap-1.5">
                        <Button type="submit" size="icon" className="shrink-0 rounded-full" aria-label="发送" title="发送 (Enter)" disabled={!canSend}>
                            <ArrowUp />
                        </Button>
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button type="button" variant="ghost" size="sm" disabled={modelBusy}
                                    className="min-w-0 max-w-48 gap-1 rounded-xl text-muted-foreground" aria-label="选择模型">
                                    <span className="truncate">{switching ? '切换中…' : modelName || '选择模型'}</span><ChevronDown />
                                </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-56">
                                <DropdownMenuLabel>切换平台默认模型</DropdownMenuLabel>
                                <DropdownMenuRadioGroup value={modelName} onValueChange={onModelChange}>
                                    {modelNames.map((name) => <DropdownMenuRadioItem key={name} value={name}>{name}</DropdownMenuRadioItem>)}
                                </DropdownMenuRadioGroup>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem onSelect={onConfigure}>前往模型配置</DropdownMenuItem>
                            </DropdownMenuContent>
                        </DropdownMenu>
                    </div>
                </div>
                {dragging && (
                    <div className="pointer-events-none absolute inset-0 grid place-items-center bg-card/95 text-sm font-medium text-primary">
                        松开以添加附件
                    </div>
                )}
            </form>
            {socialPlatform && <SocialConnectionDialog key={socialPlatform} platform={socialPlatform}
                onClose={() => setSocialPlatform(undefined)} restoreFocus={() => addContentButton.current?.focus()} />}
            <p className="mt-2 px-2 text-center text-xs text-muted-foreground">Enter 发送 · Shift + Enter 换行 · 支持直接粘贴图片</p>
        </div>
    );
}
