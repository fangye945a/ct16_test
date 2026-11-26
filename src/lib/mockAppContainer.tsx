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

import type { PropsWithChildren } from 'react';

/** @brief 保留模板入口的 Provider 契约，加载演示所需的本地内容。 */
export function AppContainer({ children }: PropsWithChildren) {
    return <>{children}</>;
}

/** @brief 显示静态站点的页面错误，并保留重试入口。 */
export function ErrorRender({ resetErrorBoundary }: { error: unknown; resetErrorBoundary: () => void }) {
    return (
        <div role="alert" className="mx-auto mt-12 max-w-md space-y-4 rounded-xl border bg-card p-6 text-center">
            <p>页面加载失败，请重试。</p>
            <button type="button" className="rounded-md bg-primary px-4 py-2 text-primary-foreground" onClick={resetErrorBoundary}>重试</button>
        </div>
    );
}

export const logger = console;
