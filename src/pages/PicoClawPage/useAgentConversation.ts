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

import { useCallback, useEffect, useRef, useState } from 'react';
import { getSessionToken } from '@/api/client';
import {
  buildChatAttachmentsFromFiles,
  MAX_ATTACHMENTS,
  MAX_ATTACHMENT_SIZE_BYTES,
  resolveAttachmentMeta,
} from '../NodeRedPage/device-nodes/chat/attachments';
import { handlePicoMessage, type PicoMessage } from '../NodeRedPage/device-nodes/chat/protocol';
import type { ChatAttachment, ChatStoreState } from '../NodeRedPage/device-nodes/chat/types';

type ChatUpdate = Partial<ChatStoreState> | ((previous: ChatStoreState) => Partial<ChatStoreState>);

function newSession(): ChatStoreState {
  const random = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0'));
  return { activeSessionId: `ct16-qa-${random.join('')}`, messages: [], isTyping: false, connectionState: 'disconnected' };
}

/** 在登录后的路由外层持有会话，离开问答页时仍接收回复和保留附件。 */
export function useAgentConversation() {
  const [chat, setChat] = useState(newSession);
  const [activeModel, setActiveModel] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [error, setError] = useState('');
  const [content, setContent] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [preparing, setPreparing] = useState(false);
  const sending = useRef(false);
  const socket = useRef<WebSocket | null>(null);
  const inFlight = useRef<{ content: string; attachments: ChatAttachment[]; displayText?: string } | null>(null);
  const handledCommandIds = useRef(new Set<string>());
  const messageSequence = useRef(0);
  const sessionId = chat.activeSessionId;

  const hasHandledCommand = useCallback((id: string) => handledCommandIds.current.has(id), []);
  const markCommandHandled = useCallback((id: string) => {
    handledCommandIds.current.add(id);
  }, []);

  const updateChat = useCallback((patch: ChatUpdate) => {
    setChat((previous) => previous.activeSessionId === sessionId
      ? { ...previous, ...(typeof patch === 'function' ? patch(previous) : patch) }
      : previous);
  }, [sessionId]);

  useEffect(() => {
    if (!activeModel) {
      updateChat({ connectionState: 'disconnected', isTyping: false });
      return;
    }
    const token = getSessionToken();
    if (!token) {
      return;
    }
    const url = new URL('/pico/ws', window.location.href);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    url.searchParams.set('session_id', sessionId);
    const connection = new WebSocket(url, ['ct16-qa', `ct16-auth.${token}`]);
    socket.current = connection;
    updateChat({ connectionState: 'connecting', isTyping: false });
    const timeout = window.setTimeout(() => {
      if (connection.readyState === WebSocket.CONNECTING) {
        connection.close();
      }
    }, 10000);
    const failed = () => {
      if (socket.current === connection) {
        updateChat({ connectionState: 'error', isTyping: false });
        setError('智能体网关连接失败或已断开，请重试。');
      }
    };
    connection.onopen = () => {
      window.clearTimeout(timeout);
      updateChat({ connectionState: 'connected', isTyping: false });
    };
    connection.onerror = failed;
    connection.onclose = failed;
    connection.onmessage = (event) => {
      if (socket.current !== connection) {
        return;
      }
      try {
        const message = JSON.parse(String(event.data)) as PicoMessage;
        if (message.session_id && message.session_id !== sessionId) {
          return;
        }
        if (message.type === 'typing.stop') {
          inFlight.current = null;
        }
        handlePicoMessage(message, sessionId, updateChat, setError);
      } catch {
        setError('智能体网关返回了无法识别的消息。');
      }
    };
    return () => {
      window.clearTimeout(timeout);
      connection.onopen = null;
      connection.onerror = null;
      connection.onclose = null;
      connection.onmessage = null;
      socket.current = null;
      connection.close();
    };
  }, [activeModel, retry, sessionId, updateChat]);

  const connected = !!activeModel && chat.connectionState === 'connected';
  const canSend = connected && !preparing && !chat.isTyping && Boolean(content.trim() || files.length);

  function send(text: string, attachments: ChatAttachment[], displayText?: string) {
    const connection = socket.current;
    if (!activeModel || connection?.readyState !== WebSocket.OPEN) {
      setError('智能体网关尚未连接，请连接后重试。');
      return;
    }
    const id = `${displayText ? 'qa-source' : 'qa'}-${Date.now()}-${++messageSequence.current}`;
    try {
      connection.send(JSON.stringify({
        type: 'message.send', id, payload: {
          content: text,
          attachments: attachments.map((item) => ({
            type: item.type, url: item.url, filename: item.filename, content_type: item.contentType,
          })),
        },
      }));
    } catch {
      setError('消息发送失败，请重试。');
      return;
    }
    setError('');
    inFlight.current = { content: text, attachments, displayText };
    updateChat((previous) => ({
      isTyping: true,
      messages: [...previous.messages, { id, role: 'user', content: displayText ?? text, attachments, timestamp: Date.now() }],
    }));
    return id;
  }

  function addFiles(selected: File[]) {
    if (!selected.length || sending.current) {
      return;
    }
    const invalid = selected.find((file) => !resolveAttachmentMeta(file) || file.size > MAX_ATTACHMENT_SIZE_BYTES);
    if (invalid || selected.length + files.length > MAX_ATTACHMENTS) {
      setError(invalid ? `${invalid.name}：仅支持图片、PDF、DOCX、Markdown 和文本，且大小不能超过 7 MiB` : `每条消息最多 ${MAX_ATTACHMENTS} 个附件`);
      return;
    }
    setError('');
    setFiles((current) => [...current, ...selected]);
  }

  async function submit() {
    if (!canSend || sending.current) {
      return;
    }
    sending.current = true;
    setPreparing(true);
    try {
      const result = await buildChatAttachmentsFromFiles({ files, existingCount: 0 });
      if (result.errors.length) {
        setError(result.errors.map((item) => item.kind === 'limitReached' ? '每条消息最多 5 个附件' : `${item.name}：无法读取或大小超过 7 MiB`).join('。'));
        return;
      }
      if (send(content.trim(), result.attachments)) {
        setFiles([]);
        setContent('');
      }
    } finally {
      sending.current = false;
      setPreparing(false);
    }
  }

  function reconnect() {
    setError('');
    setRetry((value) => value + 1);
  }

  function resend() {
    const pending = inFlight.current;
    if (pending) {
      send(pending.content, pending.attachments, pending.displayText);
    }
  }

  function resetSession() {
    if (sending.current) {
      return;
    }
    socket.current = null;
    inFlight.current = null;
    handledCommandIds.current.clear();
    setError('');
    setContent('');
    setFiles([]);
    setChat(newSession());
  }

  return {
    chat, setActiveModel, content, setContent, files, addFiles, preparing, error, setError, connected, canSend,
    removeFile: (index: number) => setFiles((current) => current.filter((_, i) => i !== index)),
    submit, send, reconnect, resend, canRetryMessage: Boolean(inFlight.current), resetSession,
    hasHandledCommand, markCommandHandled,
  };
}
