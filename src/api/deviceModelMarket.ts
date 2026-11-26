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

import { ct16AuthGet, ct16AuthPost, ct16AuthPut } from "./client";
import type { Ct16DeviceModelDto } from "./deviceModels";

export interface Ct16DeviceModelMarketIndustryDto {
  industryId: string;
  industryName: string;
  childs: Ct16DeviceModelMarketIndustryDto[];
}

export interface Ct16DeviceModelMarketScenarioDto {
  industryId: string;
  industryName: string;
  scenarioId: string;
  scenarioName: string;
}
export interface Ct16DeviceModelMarketFacetsDto {
  deviceTypes: string[];
  scenarios: Ct16DeviceModelMarketScenarioDto[];
}
export function getDeviceModelMarketFacets(): Promise<Ct16DeviceModelMarketFacetsDto> {
  return ct16AuthGet<Ct16DeviceModelMarketFacetsDto>("/api/device-model-market/facets");
}

export interface Ct16DeviceModelMarketRecordDto {
  resourceId: string;
  protocolCode: string;
  modelName: string;
  deviceType: string;
  deviceVendor: string;
  deviceModel: string;
  modelVersion: string;
  iconUrl: string;
  description: string;
  updatedAt: string;
  updateTime: string;
  createdAt: string;
  createTime: string;
  interfaces?: unknown[];
  modelSnapshotJson?: { createdAt?: string };
  scenarios: Ct16DeviceModelMarketScenarioDto[];
}
export interface Ct16DeviceModelMarketDetailDto extends Ct16DeviceModelMarketRecordDto {
  shelveStatus: string;
  interfaces: unknown[];
  statuses: unknown[];
  controls: unknown[];
  modelSnapshotJson?: unknown;
}
export function getDeviceModelMarketDetail(resourceId: string): Promise<Ct16DeviceModelMarketDetailDto> {
  return ct16AuthGet<Ct16DeviceModelMarketDetailDto>(`/api/device-model-market/${encodeURIComponent(resourceId)}`);
}

export interface Ct16DeviceModelMarketPageDto {
  current: number;
  size: number;
  total: number;
  records: Ct16DeviceModelMarketRecordDto[];
}

export interface Ct16DeviceModelMarketConfigDto {
  baseUrl: string;
  clientId: string;
  clientSecretConfigured: boolean;
}

export function getDeviceModelMarketConfig(): Promise<Ct16DeviceModelMarketConfigDto> {
  return ct16AuthGet<Ct16DeviceModelMarketConfigDto>("/api/device-model-market/config");
}

export function updateDeviceModelMarketConfig(request: {
  baseUrl: string;
  clientId: string;
  clientSecret: string;
}): Promise<Ct16DeviceModelMarketConfigDto> {
  return ct16AuthPut<Ct16DeviceModelMarketConfigDto>(
    "/api/device-model-market/config",
    request,
  );
}

export async function getDeviceModelMarketIndustries(): Promise<
  Ct16DeviceModelMarketIndustryDto[]
> {
  const response = await ct16AuthGet<{
    industries: Ct16DeviceModelMarketIndustryDto[];
  }>("/api/device-model-market/industries");
  return Array.isArray(response.industries) ? response.industries : [];
}

export async function getDeviceModelMarketScenarios(
  industryId: string,
): Promise<Ct16DeviceModelMarketScenarioDto[]> {
  const response = await ct16AuthGet<{
    scenarios: Ct16DeviceModelMarketScenarioDto[];
  }>(`/api/device-model-market/scenarios?industryId=${encodeURIComponent(industryId)}`);
  return Array.isArray(response.scenarios) ? response.scenarios : [];
}

export function queryDeviceModelMarket(request: {
  current: number;
  size?: number;
  modelCodes?: string[];
  keyword: string;
  industryId: string;
  scenarioId: string;
}): Promise<Ct16DeviceModelMarketPageDto> {
  return ct16AuthPost<Ct16DeviceModelMarketPageDto>(
    "/api/device-model-market/query",
    request,
  );
}

export function syncDeviceModelMarketStatuses(): Promise<Ct16DeviceModelDto[]> {
  return ct16AuthPost<{ models: Ct16DeviceModelDto[] }>(
    "/api/device-model-market/sync-status",
    {},
  ).then((response) => (Array.isArray(response.models) ? response.models : []));
}

export interface Ct16DeviceModelMarketDownloadResultDto {
  resourceId: string;
  model?: Ct16DeviceModelDto;
  error?: string;
}

export async function downloadDeviceModelMarketModels(
  resourceIds: string[],
): Promise<Ct16DeviceModelMarketDownloadResultDto[]> {
  const response = await ct16AuthPost<{
    results: Ct16DeviceModelMarketDownloadResultDto[];
  }>("/api/device-model-market/download", { resourceIds });
  return Array.isArray(response.results) ? response.results : [];
}

export async function publishDeviceModelMarketModel(pluginFile: string): Promise<{ message?: string; releaseId?: string }> {
  return ct16AuthPost<{ success: boolean; message?: string; releaseId?: string }>(
    "/api/device-model-market/publish",
    { pluginFile },
  );
}
