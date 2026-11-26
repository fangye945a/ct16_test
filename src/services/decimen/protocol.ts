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

const FILE_HEADER_LENGTH = 49;
const FRAME_HEADER_LENGTH = 22;
const FILE_MAGIC = [0x44, 0x43, 0x46, 0x32];
const FRAME_MAGIC = [0xd1, 0xc3];
const WIRE_VERSION = 3;
const SHA256_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];
const SHA256_INITIAL = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];

function sha256(bytes: Uint8Array): Uint8Array {
  const bitLength = bytes.length * 8;
  const paddedLength = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLength);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const paddingView = new DataView(padded.buffer);
  paddingView.setUint32(paddedLength - 8, Math.floor(bitLength / 0x100000000), false);
  paddingView.setUint32(paddedLength - 4, bitLength >>> 0, false);
  const state = [...SHA256_INITIAL];
  const schedule = new Uint32Array(64);
  const rotateRight = (value: number, bits: number) => (value >>> bits) | (value << (32 - bits));
  for (let offset = 0; offset < padded.length; offset += 64) {
    for (let i = 0; i < 16; i += 1) schedule[i] = paddingView.getUint32(offset + i * 4, false);
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotateRight(schedule[i - 15], 7) ^ rotateRight(schedule[i - 15], 18) ^ (schedule[i - 15] >>> 3);
      const s1 = rotateRight(schedule[i - 2], 17) ^ rotateRight(schedule[i - 2], 19) ^ (schedule[i - 2] >>> 10);
      schedule[i] = (schedule[i - 16] + s0 + schedule[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = state;
    for (let i = 0; i < 64; i += 1) {
      const s1 = rotateRight(e, 6) ^ rotateRight(e, 11) ^ rotateRight(e, 25);
      const choice = (e & f) ^ (~e & g);
      const temp1 = (h + s1 + choice + SHA256_K[i] + schedule[i]) >>> 0;
      const s0 = rotateRight(a, 2) ^ rotateRight(a, 13) ^ rotateRight(a, 22);
      const majority = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (s0 + majority) >>> 0;
      [h, g, f, e, d, c, b, a] = [g, f, e, (d + temp1) >>> 0, c, b, a, (temp1 + temp2) >>> 0];
    }
    state[0] = (state[0] + a) >>> 0;
    state[1] = (state[1] + b) >>> 0;
    state[2] = (state[2] + c) >>> 0;
    state[3] = (state[3] + d) >>> 0;
    state[4] = (state[4] + e) >>> 0;
    state[5] = (state[5] + f) >>> 0;
    state[6] = (state[6] + g) >>> 0;
    state[7] = (state[7] + h) >>> 0;
  }
  const digest = new Uint8Array(32);
  const digestView = new DataView(digest.buffer);
  state.forEach((value, index) => digestView.setUint32(index * 4, value, false));
  return digest;
}

export interface PackedOpticalFile {
  container: Uint8Array;
}

export interface FrameHeader {
  sessionId: number;
  seq: number;
  k: number;
  blockLen: number;
  totalLen: number;
  payloadFnv: number;
  flags: number;
}

function safeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "device-model.zip";
  const cleaned = base.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return cleaned && cleaned !== "." && cleaned !== ".." ? cleaned : "device-model.zip";
}

/** 按 Decimen DCF2 格式封装 ZIP，ZIP 已压缩，因此不再进行 gzip。 */
export async function packFile(name: string, type: string, bytes: Uint8Array): Promise<PackedOpticalFile> {
  if (bytes.length === 0) throw new Error("模型配置文件为空");
  const nameBytes = new TextEncoder().encode(safeFileName(name));
  const typeBytes = new TextEncoder().encode(type || "application/octet-stream");
  const digest = sha256(bytes);
  const container = new Uint8Array(FILE_HEADER_LENGTH + nameBytes.length + typeBytes.length + bytes.length);
  const view = new DataView(container.buffer);
  container.set(FILE_MAGIC, 0);
  view.setUint8(4, 0);
  view.setUint16(5, nameBytes.length, true);
  view.setUint16(7, typeBytes.length, true);
  view.setUint32(9, bytes.length, true);
  view.setUint32(13, bytes.length, true);
  container.set(digest, 17);
  container.set(nameBytes, FILE_HEADER_LENGTH);
  container.set(typeBytes, FILE_HEADER_LENGTH + nameBytes.length);
  container.set(bytes, FILE_HEADER_LENGTH + nameBytes.length + typeBytes.length);
  return { container };
}

export function fnv1a(bytes: Uint8Array): number {
  let hash = 0x811c9dc5;
  for (const byte of bytes) hash = Math.imul(hash ^ byte, 0x01000193);
  return hash >>> 0;
}

export function packFrame(header: FrameHeader, block: Uint8Array): Uint8Array {
  const output = new Uint8Array(FRAME_HEADER_LENGTH + block.length);
  const view = new DataView(output.buffer);
  output.set(FRAME_MAGIC, 0);
  view.setUint8(2, WIRE_VERSION);
  view.setUint8(3, header.flags);
  view.setUint16(4, header.sessionId, true);
  view.setUint32(6, header.seq, true);
  view.setUint16(10, header.k, true);
  view.setUint16(12, header.blockLen, true);
  view.setUint32(14, header.totalLen, true);
  view.setUint32(18, header.payloadFnv, true);
  output.set(block, FRAME_HEADER_LENGTH);
  return output;
}

export function splitmix32(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value = (value + 0x9e3779b9) >>> 0;
    let result = value;
    result = Math.imul(result ^ (result >>> 16), 0x21f0aaad);
    result = Math.imul(result ^ (result >>> 15), 0x735a2d97);
    return (result ^ (result >>> 15)) >>> 0;
  };
}
