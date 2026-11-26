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

import { ct16AuthGet, ct16AuthPost, ct16AuthRequest } from './client'
import type {
  Ct16ApplicationListDto,
  Ct16ApplicationProcessSettingsDto,
  Ct16ApplicationControlDto,
  Ct16ApplicationUpgradeDto,
  Ct16CreateApplicationUploadDto,
} from './types'

const APPLICATION_UPGRADE_API_PREFIX = '/api/app-upgrade'

/** 读取进程参数和配置版本，避免编辑时覆盖其他用户的修改。 */
export function getProcessSettings(packageName: string, processName: string): Promise<Ct16ApplicationProcessSettingsDto> {
  return ct16AuthGet(`${APPLICATION_UPGRADE_API_PREFIX}/apps/${encodeURIComponent(packageName)}/processes/${encodeURIComponent(processName)}/settings`)
}

/** 原子保存进程参数，运行状态与依赖关系由服务端校验。 */
export async function saveProcessSettings(packageName: string, processName: string, settings: Ct16ApplicationProcessSettingsDto): Promise<void> {
  await ct16AuthRequest(`${APPLICATION_UPGRADE_API_PREFIX}/apps/${encodeURIComponent(packageName)}/processes/${encodeURIComponent(processName)}/settings`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ autoStart: settings.autoStart, restart: settings.restart, delayMs: settings.delayMs,
      dependsOn: settings.dependsOn, revision: settings.revision }),
  })
}

/** 创建应用或单进程启停任务，失败时保留服务端依赖提示。 */
export async function controlApplication(packageName: string, action: 'start' | 'stop', processName?: string): Promise<Ct16ApplicationControlDto> {
  const response = await ct16AuthRequest(`${APPLICATION_UPGRADE_API_PREFIX}/apps/${encodeURIComponent(packageName)}/control`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, processName }),
  })
  return response.json() as Promise<Ct16ApplicationControlDto>
}

/** 查询启停任务，允许页面卸载时取消查询。 */
export async function getApplicationControl(id: string, signal?: AbortSignal): Promise<Ct16ApplicationControlDto> {
  const timeout = AbortSignal.timeout(10000)
  const response = await ct16AuthRequest(`${APPLICATION_UPGRADE_API_PREFIX}/control-tasks/${encodeURIComponent(id)}`, {
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  })
  return response.json() as Promise<Ct16ApplicationControlDto>
}

export async function getApplicationList(): Promise<Ct16ApplicationListDto> {
  const response = await ct16AuthRequest(`${APPLICATION_UPGRADE_API_PREFIX}/apps`, { signal: AbortSignal.timeout(10000) })
  return response.json() as Promise<Ct16ApplicationListDto>
}

export function createApplicationUpload(data: Ct16CreateApplicationUploadDto): Promise<Ct16ApplicationUpgradeDto> {
  return ct16AuthPost<Ct16ApplicationUpgradeDto>(`${APPLICATION_UPGRADE_API_PREFIX}/uploads`, data)
}

export function getApplicationUpload(id: string): Promise<Ct16ApplicationUpgradeDto> {
  return ct16AuthGet<Ct16ApplicationUpgradeDto>(`${APPLICATION_UPGRADE_API_PREFIX}/uploads/${id}`)
}

export async function cancelApplicationUpload(id: string): Promise<void> {
  await ct16AuthRequest(`${APPLICATION_UPGRADE_API_PREFIX}/uploads/${id}`, { method: 'DELETE' })
}

export async function uploadApplicationChunk(
  id: string,
  chunk: Blob,
  start: number,
  total: number,
  md5: string,
): Promise<Ct16ApplicationUpgradeDto> {
  const end = start + chunk.size - 1
  const response = await ct16AuthRequest(`${APPLICATION_UPGRADE_API_PREFIX}/uploads/${id}/content`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/octet-stream',
      'Content-Range': `bytes ${start}-${end}/${total}`,
      'X-Chunk-MD5': md5,
    },
    body: chunk,
  })
  return response.json() as Promise<Ct16ApplicationUpgradeDto>
}

export function completeApplicationUpload(id: string): Promise<Ct16ApplicationUpgradeDto> {
  return ct16AuthPost<Ct16ApplicationUpgradeDto>(`${APPLICATION_UPGRADE_API_PREFIX}/uploads/${id}/complete`)
}
