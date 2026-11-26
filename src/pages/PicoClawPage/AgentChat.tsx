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

import { useEffect, useRef, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { cn } from '@/lib/utils';
import { NodeEditorMessagesList } from '../NodeRedPage/device-nodes/chat/ChatMessages';
import { AgentBoardActions, parseAgentBoardRequest, parseAgentBoardToolCalls, type AgentBoardRequest } from './AgentBoardActions';
import { AgentDeviceActions, type DeviceControlIntent } from './AgentDeviceActions';
import { AgentModelDraft, parseModelDraft } from './AgentModelDraft';
import { AgentComposer } from './AgentComposer';
import type { useAgentConversation } from './useAgentConversation';

function deviceControlIntent(content: string): DeviceControlIntent | undefined {
  const proposal = content.match(/```ct16-device\s*\n([^]*?)\n```/);
  if (!proposal) return;
  try {
    const value = JSON.parse(proposal[1]) as Partial<DeviceControlIntent> | null;
    if (!value || typeof value.query !== 'string' || !value.query.trim()) return;
    if (value.action === 'control' && typeof value.property === 'string' && 'value' in value) {
      return { action: 'control', query: value.query.trim(), property: value.property, value: value.value };
    }
  } catch {
    // 普通文本中的不完整建议不产生设备操作。
  }
}

export function AgentChat({ available, modelName, modelNames, modelBusy, loading, modelError, onConfigure, onRetry, onModelChange }: {
  available: boolean;
  modelName: string;
  modelNames: string[];
  modelBusy: boolean;
  loading: boolean;
  modelError: string;
  onConfigure: () => void;
  onRetry: () => Promise<void>;
  onModelChange: (name: string) => void;
}) {
  const {
    chat, setActiveModel, content, setContent, files, addFiles, preparing, error, setError, connected: socketConnected,
    canSend: readyToSend, removeFile, submit, send, reconnect, resend, canRetryMessage, resetSession,
    hasHandledCommand, markCommandHandled,
  } = useOutletContext<ReturnType<typeof useAgentConversation>>();
  const [commandRequest, setCommandRequest] = useState<
    { id: string; kind: 'device'; intent: DeviceControlIntent } | { id: string; kind: 'board'; request: AgentBoardRequest }
  >(undefined);
  const scroll = useRef<HTMLDivElement>(null);
  const sessionId = chat.activeSessionId;

  useEffect(() => {
    if (!loading || modelBusy) {
      setActiveModel(available && !modelError && !modelBusy ? modelName : null);
    }
  }, [available, loading, modelBusy, modelError, modelName, setActiveModel]);

  useEffect(() => {
    if (scroll.current) {
      scroll.current.scrollTop = scroll.current.scrollHeight;
    }
  }, [chat.messages]);

  const lastUserIndex = chat.messages.findLastIndex((item) => item.role === 'user');
  const lastUser = chat.messages[lastUserIndex];
  const latest = chat.messages.findLast((item) => item.role === 'assistant' && (!item.kind || item.kind === 'normal'));
  const proposal = !chat.isTyping && latest ? deviceControlIntent(latest.content) : undefined;
  const toolBoardMessage = !chat.isTyping ? chat.messages.findLast((item, index) => index > lastUserIndex
    && item.role === 'assistant' && item.kind === 'tool_calls' && Boolean(parseAgentBoardToolCalls(item.toolCalls))) : undefined;
  const toolBoardRequest = toolBoardMessage ? parseAgentBoardToolCalls(toolBoardMessage.toolCalls) : undefined;
  const boardRequest = !chat.isTyping && latest ? parseAgentBoardRequest(latest.content) : undefined;
  const commandMessage = toolBoardMessage ?? latest;
  useEffect(() => {
    const fromAgentSource = latest && chat.messages[chat.messages.findLastIndex((item) => item.role === 'user')]?.id.startsWith('qa-source-');
    if (!commandMessage || fromAgentSource || (!toolBoardRequest && !proposal && !boardRequest) || hasHandledCommand(commandMessage.id)) return;
    markCommandHandled(commandMessage.id);
    const request = toolBoardRequest || boardRequest;
    if (request) {
      setCommandRequest({ id: commandMessage.id, kind: 'board', request });
    } else if (proposal) {
      setCommandRequest({ id: commandMessage.id, kind: 'device', intent: proposal });
    }
  }, [boardRequest, chat.messages, commandMessage, hasHandledCommand, latest, markCommandHandled, proposal, toolBoardRequest]);
  const draftMessage = chat.messages.findLast((item, index) => {
    if (item.role !== 'assistant' || (item.kind && item.kind !== 'normal') || !item.content.includes('```ct16-model')) return false;
    if (chat.isTyping && index > lastUserIndex) return false;
    const request = chat.messages.slice(0, index).findLast((message) => message.role === 'user');
    return !request?.id.startsWith('qa-source-') && !!parseModelDraft(item.content);
  });
  const modelDraft = draftMessage && parseModelDraft(draftMessage.content);
  const connected = available && !modelBusy && !modelError && socketConnected;
  const canSend = connected && readyToSend;
  const empty = !chat.messages.length && !chat.isTyping;
  const status = modelBusy ? '正在应用模型配置' : connected ? '已连接智能体' :
    loading ? '正在检查模型配置' : modelError ? '模型配置加载失败' : !available ? '未配置可用模型' :
      chat.connectionState === 'error' ? '智能体网关未连接' : '正在连接智能体网关';

  return (
    <div className={cn('flex min-h-[min(82vh,54rem)] flex-col rounded-[2rem] border border-border/60 px-3 py-4 sm:px-7 sm:py-5',
      empty ? 'bg-radial-[at_65%_12%] from-primary/10 to-transparent bg-muted/25' : 'bg-background/50')}>
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
          <span className={cn('size-1.5 shrink-0 rounded-full', connected ? 'bg-emerald-500' : 'bg-muted-foreground/60')} />{status}
        </p>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="outline" size="sm" className="shrink-0 rounded-xl" disabled={preparing || modelBusy}>新建会话</Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>新建会话？</AlertDialogTitle>
              <AlertDialogDescription>新建会话会清除当前对话记录、附件和未发送的内容。</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>取消</AlertDialogCancel>
              <AlertDialogAction disabled={preparing || modelBusy} onClick={() => {
                setCommandRequest(undefined);
                resetSession();
              }}>确认新建</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
      {!empty && (
        <div ref={scroll} role="log" aria-label="智能问答消息" className="mx-auto my-4 max-h-[min(60vh,42rem)] min-h-48 w-full max-w-6xl flex-1 space-y-5 overflow-auto px-1 py-3 sm:px-4">
          <NodeEditorMessagesList messages={chat.messages} isTyping={chat.isTyping} mode="qa" />
        </div>
      )}
      <div className={cn('mx-auto w-full max-w-6xl space-y-3', empty ? 'my-auto py-8' : 'mt-auto')}>
        {empty && (
          <div className="px-2 text-center">
            <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">今天想了解什么？</h2>
            <p className="mt-3 text-base text-muted-foreground">查询接口状态和告警，上传设备说明书，或粘贴图片让智能体分析。</p>
          </div>
        )}
        {!toolBoardRequest && proposal && commandMessage && !lastUser?.id.startsWith('qa-source-') && !hasHandledCommand(commandMessage.id) && (
          <Button variant="outline" onClick={() => setCommandRequest({ id: commandMessage.id, kind: 'device', intent: proposal })}>
            重新打开控制确认
          </Button>
        )}
        {(toolBoardRequest || boardRequest) && commandMessage && !lastUser?.id.startsWith('qa-source-') && !hasHandledCommand(commandMessage.id) && (
          <Button variant="outline" onClick={() => setCommandRequest({ id: commandMessage.id, kind: 'board', request: (toolBoardRequest || boardRequest)! })}>
            重新打开控制确认
          </Button>
        )}
        {modelDraft && draftMessage && <AgentModelDraft key={draftMessage.id} initial={modelDraft} sourceChat={{
          busy: chat.isTyping || preparing || modelBusy, connected, error, messages: chat.messages,
          send: (text) => connected ? send(text, [], '请 Agent 查看或修改选中的设备模型源码。') : undefined,
        }} />}
        {modelError && (
          <div className="flex flex-wrap items-center gap-3 text-sm text-destructive" role="alert">
            <span>{modelError}</span><Button variant="outline" size="sm" onClick={() => void onRetry()}>重试</Button>
          </div>
        )}
        {!modelError && !loading && !available && !modelBusy && (
          <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            请先选择可用模型。<Button variant="outline" size="sm" onClick={onConfigure}>前往模型配置</Button>
          </p>
        )}
        {error && (
          <div className="flex flex-wrap items-center gap-3 text-sm text-destructive" role="alert">
            <span>{error}</span>
            {!connected ? <Button variant="outline" size="sm" disabled={modelBusy || !available || Boolean(modelError)} onClick={reconnect}>
              重连网关
            </Button> : canRetryMessage && <Button variant="outline" size="sm" disabled={chat.isTyping || preparing} onClick={resend}>
              重试消息
            </Button>}
          </div>
        )}
        <AgentComposer content={content} files={files} canSend={canSend} preparing={preparing}
          modelNames={modelNames} modelName={modelName} modelBusy={loading || modelBusy || preparing || chat.isTyping} switching={modelBusy}
          onContentChange={setContent} onAddFiles={addFiles} onRemoveFile={removeFile}
          onSubmit={() => void submit()} onConfigure={onConfigure} onModelChange={(name) => {
            if (name !== modelName) {
              setError('');
              onModelChange(name);
            }
          }} />
        {commandRequest?.kind === 'device' && (
          <AgentDeviceActions key={`${sessionId}-${commandRequest.id}`} sessionId={sessionId}
            intent={commandRequest.intent} onClose={() => setCommandRequest(undefined)} />
        )}
        {commandRequest?.kind === 'board' && commandRequest.request && (
          <AgentBoardActions key={`${sessionId}-${commandRequest.id}`} sessionId={sessionId}
            request={commandRequest.request} onClose={() => setCommandRequest(undefined)} />
        )}
      </div>
    </div>
  );
}
