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
import { Cpu, MemoryStick, Hash } from 'lucide-react'
import type { Ct16ApplicationProcessDto } from '@/api/types'

/** 按PID、内存、CPU顺序显示实时指标，图标与数值分别对齐。 */
export default function ProcessMetrics({ process }: { process: Ct16ApplicationProcessDto }) {
    return (
        <dl className="space-y-3 text-base text-muted-foreground tabular-nums">
            <div className="flex items-center justify-between gap-2">
                <dt className="flex items-center gap-2"><Hash className="size-4 shrink-0" aria-hidden="true" />PID</dt>
                <dd>{process.pid || '--'}</dd>
            </div>
            <div className="flex items-center justify-between gap-2">
                <dt className="flex items-center gap-2"><MemoryStick className="size-4 shrink-0" aria-hidden="true" />内存</dt>
                <dd>{process.memoryBytes == null ? '--' : `${(process.memoryBytes / 1024 / 1024).toFixed(1)} MB`}</dd>
            </div>
            <div className="flex items-center justify-between gap-2">
                <dt className="flex items-center gap-2"><Cpu className="size-4 shrink-0" aria-hidden="true" />CPU</dt>
                <dd>{process.cpuPercent == null ? '--' : `${process.cpuPercent.toFixed(1)}%`}</dd>
            </div>
        </dl>
    )
}
