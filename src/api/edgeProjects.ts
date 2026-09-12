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

export type ProjectStatus = 'running' | 'partial_running' | 'stopped' | 'starting' | 'stopping' | 'failed' | 'upgrading'
export type ProcessStatus = 'starting' | 'running' | 'stopping' | 'stopped' | 'exited' | 'start_failed' | 'crash_loop' | 'blocked'
export type ParameterType = 'string' | 'integer' | 'number' | 'boolean' | 'enum'

export interface ParameterDefinition {
  id: string
  name: string
  type: ParameterType
  required?: boolean
  default?: string | number | boolean
  minimum?: number
  maximum?: number
  step?: number
  unit?: string
  description?: string
  sensitive?: boolean
  options?: Array<{ value: string; label: string }>
}

export interface ProcessInfo {
  id: string
  name: string
  displayName: string
  entry: string
  status: ProcessStatus
  pid?: number
  autoStart: boolean
  restart: boolean
  restartCount: number
  startReason: 'manual' | 'auto' | 'dependency' | 'unknown'
  uptimeSeconds: number
  dependsOn: string[]
  lastError?: string
  parameters: ParameterDefinition[]
}

export interface EdgeProject {
  id: string
  name: string
  displayName: string
  version: string
  vendor: string
  description: string
  status: ProjectStatus
  processCount: number
  importedAt: string
  lastStartedAt?: string
  lastError?: string
  parameters: ParameterDefinition[]
  processes: ProcessInfo[]
}

export interface ProjectParameterValues {
  revision: number
  project: Record<string, unknown>
  processes: Record<string, Record<string, unknown>>
}

export interface ImportTask {
  id: string
  fileName: string
  fileSize: number
  uploadedSize: number
  stage: 'uploading' | 'validating' | 'installing' | 'starting' | 'succeeded' | 'failed' | 'canceled'
  error?: string
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, { credentials: 'same-origin', ...init })
  if (!response.ok) throw new Error((await response.text()) || `请求失败：${response.status}`)
  return response.json() as Promise<T>
}

export function listEdgeProjects(signal?: AbortSignal): Promise<{ projects: EdgeProject[] }> {
  return request('/api/edge-projects', { signal })
}

export function getEdgeProject(id: string, signal?: AbortSignal): Promise<EdgeProject> {
  return request(`/api/edge-projects/${encodeURIComponent(id)}`, { signal })
}

export function startEdgeProject(id: string): Promise<EdgeProject> {
  return request(`/api/edge-projects/${encodeURIComponent(id)}/start`, { method: 'POST' })
}

export function stopEdgeProject(id: string, cascade = false): Promise<EdgeProject> {
  return request(`/api/edge-projects/${encodeURIComponent(id)}/stop`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cascade }) })
}

export function restartEdgeProject(id: string): Promise<EdgeProject> {
  return request(`/api/edge-projects/${encodeURIComponent(id)}/restart`, { method: 'POST' })
}

export function deleteEdgeProject(id: string): Promise<{ status: string }> {
  return request(`/api/edge-projects/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export function startEdgeProcess(projectId: string, processId: string): Promise<EdgeProject> {
  return request(`/api/edge-projects/${encodeURIComponent(projectId)}/processes/${encodeURIComponent(processId)}/start`, { method: 'POST' })
}

export function stopEdgeProcess(projectId: string, processId: string, cascade = false): Promise<EdgeProject> {
  return request(`/api/edge-projects/${encodeURIComponent(projectId)}/processes/${encodeURIComponent(processId)}/stop`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cascade }) })
}

export function restartEdgeProcess(projectId: string, processId: string): Promise<EdgeProject> {
  return request(`/api/edge-projects/${encodeURIComponent(projectId)}/processes/${encodeURIComponent(processId)}/restart`, { method: 'POST' })
}

export function getEdgeProjectParameters(id: string): Promise<ProjectParameterValues> {
  return request(`/api/edge-projects/${encodeURIComponent(id)}/parameters`)
}

export function updateEdgeProjectParameters(id: string, values: ProjectParameterValues, restart = false): Promise<{ project: EdgeProject; affectedProcesses: string[] }> {
  return request(`/api/edge-projects/${encodeURIComponent(id)}/parameters`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...values, restart }) })
}

export function getEdgeProjectLogs(projectId: string, processId: string, stream: 'stdout' | 'stderr', lines = 200): Promise<{ content: string }> {
  const params = new URLSearchParams({ processId, stream, lines: String(lines) })
  return request(`/api/edge-projects/${encodeURIComponent(projectId)}/logs?${params}`)
}

export function createEdgeProjectImport(file: File): Promise<ImportTask> {
  return request('/api/edge-project-imports', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fileName: file.name, fileSize: file.size, lastModified: file.lastModified }) })
}

export function uploadEdgeProjectChunk(taskId: string, chunk: Blob, start: number, total: number): Promise<ImportTask> {
  const end = start + chunk.size - 1
  return request(`/api/edge-project-imports/${encodeURIComponent(taskId)}/chunks`, { method: 'PUT', headers: { 'Content-Range': `bytes ${start}-${end}/${total}`, 'Content-Type': 'application/octet-stream' }, body: chunk })
}

export function completeEdgeProjectImport(taskId: string): Promise<ImportTask> {
  return request(`/api/edge-project-imports/${encodeURIComponent(taskId)}/complete`, { method: 'POST' })
}

export function cancelEdgeProjectImport(taskId: string): Promise<{ status: string }> {
  return request(`/api/edge-project-imports/${encodeURIComponent(taskId)}`, { method: 'DELETE' })
}
