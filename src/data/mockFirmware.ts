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


/** @brief 生成只包含浏览器校验所需信息的 CT16 演示包。 */
export function CreateMockFirmware(): File {
    const headerSize = 102;
    const indexSize = 252;
    const content = new TextEncoder().encode(JSON.stringify({ product: 'ct16', version: 'v2.1.5-demo', buildDate: '2026-11-26' }));
    const buffer = new Uint8Array(headerSize + indexSize + content.length);
    const text = new TextEncoder();
    const view = new DataView(buffer.buffer);
    buffer.set(text.encode('RKFW'));
    view.setUint16(4, headerSize, true);
    view.setUint32(33, headerSize, true);
    view.setUint32(37, indexSize + content.length, true);
    buffer.set(text.encode('RKAF'), headerSize);
    view.setInt32(headerSize + 136, 1, true);
    buffer.set(text.encode('ota-flag'), headerSize + 140);
    view.setUint32(headerSize + 236, indexSize, true);
    view.setUint32(headerSize + 248, content.length, true);
    buffer.set(content, headerSize + indexSize);
    return new File([buffer], 'ct16-demo.img', { lastModified: 0 });
}
