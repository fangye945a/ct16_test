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

import { splitmix32 } from "./protocol";

const REPAIR_MIN = 4;
const REPAIR_MAX = 24;

function frameSeed(sessionId: number, sequence: number): number {
  let value = Math.imul(sessionId + 1, 0x9e3779b1) ^ (sequence + 0x85ebca6b);
  value = Math.imul(value ^ (value >>> 13), 0xc2b2ae35);
  return value ^ (value >>> 16);
}

function repairIndices(k: number, sessionId: number, sequence: number): number[] {
  const random = splitmix32(frameSeed(sessionId, sequence));
  const degree = Math.min(k, REPAIR_MIN + (random() % (REPAIR_MAX - REPAIR_MIN + 1)));
  const selected = new Set<number>();
  while (selected.size < degree) selected.add(random() % k);
  return [...selected];
}

function frameComposition(k: number, sessionId: number, sequence: number): number[] {
  const position = sequence % (2 * k);
  return position < k ? [position] : repairIndices(k, sessionId, sequence);
}

/** 与 Decimen 接收端兼容的系统性 + 修复帧 fountain 编码器。 */
export class LTEncoder {
  readonly k: number;
  private readonly words: number;
  private readonly blocks: Uint32Array;

  constructor(
    payload: Uint8Array,
    readonly blockLen: number,
    readonly sessionId: number,
  ) {
    this.k = Math.max(1, Math.ceil(payload.length / blockLen));
    this.words = Math.ceil(blockLen / 4);
    this.blocks = new Uint32Array(this.k * this.words);
    const storage = new Uint8Array(this.blocks.buffer);
    for (let block = 0; block < this.k; block += 1) {
      const start = block * blockLen;
      storage.set(payload.subarray(start, Math.min(start + blockLen, payload.length)), block * this.words * 4);
    }
  }

  encode(sequence: number): Uint8Array {
    const output = new Uint32Array(this.words);
    for (const block of frameComposition(this.k, this.sessionId, sequence)) {
      const offset = block * this.words;
      for (let word = 0; word < this.words; word += 1) {
        output[word] = (output[word] ^ this.blocks[offset + word]) >>> 0;
      }
    }
    return new Uint8Array(output.buffer, 0, this.blockLen);
  }
}
