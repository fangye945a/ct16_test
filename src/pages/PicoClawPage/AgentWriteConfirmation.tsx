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

import type { ReactNode } from 'react';
import { LoaderCircle, ShieldAlert } from 'lucide-react';
import {
    AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
    AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';

type ConfirmationProps = {
    title: string;
    description: string;
    children: ReactNode;
    busy?: boolean;
    error?: string;
    confirmLabel?: string;
    onDecision: (decision: 'confirm' | 'cancel') => void;
};

export function AgentWriteConfirmation({
    title, description, children, busy = false, error, confirmLabel = '确认执行', onDecision,
}: ConfirmationProps) {
    return (
        <AlertDialog open>
            <AlertDialogContent className="max-w-2xl border-primary/25 shadow-2xl" onEscapeKeyDown={(event) => {
                event.preventDefault();
                if (!busy) {
                    onDecision('cancel');
                }
            }}>
                <AlertDialogHeader>
                    <div className="mb-1 flex items-center gap-3 text-left">
                        <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-amber-500/12 text-amber-600">
                            <ShieldAlert className="size-5" aria-hidden="true" />
                        </span>
                        <div className="space-y-1">
                            <AlertDialogTitle>{title}</AlertDialogTitle>
                            <p className="text-xs font-medium text-amber-700">该操作会直接作用于设备，请再次核对。</p>
                        </div>
                    </div>
                    <AlertDialogDescription>{description}</AlertDialogDescription>
                </AlertDialogHeader>
                <div className="max-h-[50dvh] space-y-3 overflow-auto rounded-xl border bg-muted/30 p-4 text-sm">{children}</div>
                {error && <p role="alert" className="rounded-lg bg-destructive/8 px-3 py-2 text-sm text-destructive">{error}</p>}
                <AlertDialogFooter>
                    <AlertDialogCancel disabled={busy} onClick={() => onDecision('cancel')}>取消</AlertDialogCancel>
                    <AlertDialogAction disabled={busy} onClick={() => onDecision('confirm')}>
                        {busy && <LoaderCircle className="animate-spin" aria-hidden="true" />}
                        {busy ? '正在执行…' : confirmLabel}
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    );
}
