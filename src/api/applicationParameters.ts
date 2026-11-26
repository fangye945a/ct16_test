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

import { ct16AuthRequest } from './client'

export interface ApplicationParameter {
    key: string
    description: string
    value: string
    revision: string
}

function ParameterURL(packageName: string): string {
    return `/api/app-upgrade/apps/${encodeURIComponent(packageName)}/parameters`
}

/** 读取应用独立业务参数，页面关闭时取消请求。 */
export async function getApplicationParameters(packageName: string, signal: AbortSignal): Promise<ApplicationParameter[]> {
    const response = await ct16AuthRequest(ParameterURL(packageName), {
        signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
        cache: 'no-store',
    })
    return response.json() as Promise<ApplicationParameter[]>
}

/** 单项增删改；修改和删除携带读取版本，避免覆盖并发更新。 */
export async function changeApplicationParameter(
    packageName: string, method: 'POST' | 'PUT' | 'DELETE', parameter: Partial<ApplicationParameter>,
): Promise<void> {
    await ct16AuthRequest(ParameterURL(packageName), {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parameter),
        signal: AbortSignal.timeout(15000),
    })
}
