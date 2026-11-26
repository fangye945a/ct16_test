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

import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { Radio } from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import { exportDeviceModelConfigPackage, type Ct16DeviceModelDto } from "@/api/deviceModels";
import { LTEncoder } from "@/services/decimen/fountain";
import {
  fnv1a,
  packFile,
  packFrame,
  type FrameHeader,
} from "@/services/decimen/protocol";

const SETTINGS_KEY = "ct16:model-optical-transfer-settings";
const DEFAULT_SETTINGS = {
  frameRate: 24,
  frameBytes: 1465,
  ecc: "L" as const,
  layout: 1,
  displaySize: 640,
};
const FRAME_BYTE_OPTIONS = [500, 1000, 1465, 1850, 2331, 2953];
const FRAME_RATE_OPTIONS = [10, 15, 20, 24, 30, 55, 60];
const LAYOUT_OPTIONS = [1, 2, 4, 6];
const DISPLAY_MIN = 300;
const DISPLAY_MAX = 1200;
const QUIET_ZONE = 4;

type TransferSettings = typeof DEFAULT_SETTINGS;

function loadSettings(): TransferSettings {
  try {
    const parsed = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "") as Partial<TransferSettings>;
    return {
      frameRate: FRAME_RATE_OPTIONS.includes(parsed.frameRate ?? 0) ? parsed.frameRate! : DEFAULT_SETTINGS.frameRate,
      frameBytes: FRAME_BYTE_OPTIONS.includes(parsed.frameBytes ?? 0) ? parsed.frameBytes! : DEFAULT_SETTINGS.frameBytes,
      ecc: ["L", "M", "Q", "H"].includes(parsed.ecc ?? "") ? parsed.ecc as TransferSettings["ecc"] : DEFAULT_SETTINGS.ecc,
      layout: LAYOUT_OPTIONS.includes(parsed.layout ?? 0) ? parsed.layout! : DEFAULT_SETTINGS.layout,
      displaySize: typeof parsed.displaySize === "number" && parsed.displaySize >= DISPLAY_MIN && parsed.displaySize <= DISPLAY_MAX
        ? parsed.displaySize : DEFAULT_SETTINGS.displaySize,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function saveSettings(settings: TransferSettings): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

function gridShape(layout: number): { columns: number; rows: number } {
  if (layout === 2) return { columns: 1, rows: 2 };
  if (layout === 4) return { columns: 2, rows: 2 };
  if (layout === 6) return { columns: 2, rows: 3 };
  return { columns: 1, rows: 1 };
}

function drawFrame(canvas: HTMLCanvasElement, frames: Uint8Array[], settings: TransferSettings): number {
  const matrices = frames.map((frame) => QRCode.create([{ data: frame, mode: "byte" }] as never, {
    errorCorrectionLevel: settings.ecc,
    maskPattern: 4,
  }).modules);
  const modules = Math.max(...matrices.map((matrix) => matrix.size));
  const { columns, rows } = gridShape(settings.layout);
  const cellModules = modules + QUIET_ZONE * 2;
  const canvasSize = settings.displaySize;
  const moduleSize = Math.max(1, Math.floor(canvasSize / (cellModules * Math.max(columns, rows))));
  const cellSize = moduleSize * cellModules;
  const totalWidth = cellSize * columns;
  const totalHeight = cellSize * rows;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("无法创建二维码画布");
  canvas.width = totalWidth;
  canvas.height = totalHeight;
  context.imageSmoothingEnabled = false;
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, totalWidth, totalHeight);
  context.fillStyle = "#000000";
  matrices.forEach((matrix, index) => {
    const offsetX = (index % columns) * cellSize + QUIET_ZONE * moduleSize;
    const offsetY = Math.floor(index / columns) * cellSize + QUIET_ZONE * moduleSize;
    for (let row = 0; row < matrix.size; row += 1) {
      for (let column = 0; column < matrix.size; column += 1) {
        if (!matrix.data[row * matrix.size + column]) continue;
        context.fillRect(offsetX + column * moduleSize, offsetY + row * moduleSize, moduleSize, moduleSize);
      }
    }
  });
  return modules;
}

interface DeviceModelOpticalTransferDialogProps {
  model: Ct16DeviceModelDto | null;
  open: boolean;
  onClose: () => void;
}

export default function DeviceModelOpticalTransferDialog({
  model,
  open,
  onClose,
}: DeviceModelOpticalTransferDialogProps) {
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
  const [settings, setSettings] = useState<TransferSettings>(loadSettings);
  const timerRef = useRef<number | null>(null);
  const settingsRef = useRef<HTMLDetailsElement | null>(null);
  const [error, setError] = useState("");
  const [frameInfo, setFrameInfo] = useState("-");

  useEffect(() => {
    if (!open || !model || !canvas) return;
    let cancelled = false;
    setError("");
    setFrameInfo("-");

    const stop = () => {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };

    const start = async () => {
      try {
        const blob = await exportDeviceModelConfigPackage(model.id);
        if (cancelled) return;
        const bytes = new Uint8Array(await blob.arrayBuffer());
        const packed = await packFile(
          `${model.pluginFile.replace(/\.so$/i, "") || model.modelName}.zip`,
          "application/zip",
          bytes,
        );
        if (cancelled) return;

        const sessionId = (Math.floor(Math.random() * 0xffff) + 1) & 0xffff;
        const blockLen = settings.frameBytes - 22;
        const encoder = new LTEncoder(packed.container, blockLen, sessionId);
        const header: FrameHeader = {
          sessionId,
          seq: 0,
          k: encoder.k,
          blockLen,
          totalLen: packed.container.length,
          payloadFnv: fnv1a(packed.container),
          flags: 0,
        };
        let sequence = 0;
        const render = () => {
          if (cancelled) return;
          const frames = Array.from({ length: settings.layout }, () => {
            const frame = packFrame({ ...header, seq: sequence }, encoder.encode(sequence));
            sequence += 1;
            return frame;
          });
          try {
            const modules = drawFrame(canvas, frames, settings);
            setFrameInfo(`${modules}×${modules} · ${encoder.k} 个数据块`);
          } catch (renderError) {
            stop();
            setError(renderError instanceof Error ? renderError.message : "二维码生成失败");
          }
        };
        render();
        timerRef.current = window.setInterval(render, 1000 / settings.frameRate);
      } catch (requestError) {
        if (cancelled) return;
        setError(requestError instanceof Error ? requestError.message : "模型配置文件准备失败");
      }
    };

    void start();
    return () => {
      cancelled = true;
      stop();
    };
  }, [canvas, model, open, settings]);

  const updateSetting = <K extends keyof TransferSettings>(key: K, value: TransferSettings[K]) => {
    const next = { ...settings, [key]: value };
    setSettings(next);
    saveSettings(next);
  };

  const close = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => !nextOpen && close()}>
      <DialogContent className="flex h-[88vh] w-[calc(100%-2rem)] max-w-3xl flex-col overflow-hidden border-border/40 bg-card/95 p-0">
        <DialogHeader className="shrink-0 px-6 pt-6">
          <DialogTitle className="flex items-center gap-2">
            <Radio className="size-5 text-primary" />
            闪码分享模型
          </DialogTitle>
          <DialogDescription>
            {model ? `正在分享「${model.modelName}」的模型配置文件` : "模型配置文件分享"}
          </DialogDescription>
        </DialogHeader>
        <ScrollArea type="always" className="min-h-0 flex-1 overflow-hidden">
          <div className="space-y-4 px-6 py-4 pr-8">
            <div className="flex flex-col items-center gap-4">
              <div className="flex max-w-full justify-center overflow-hidden rounded-2xl border border-border/60 bg-white p-3 shadow-sm">
                <canvas ref={setCanvas} className="block h-auto max-w-full" aria-label="动态闪码二维码" />
              </div>
              <div className="w-full rounded-lg border border-border/50 bg-muted/30 px-3 py-2 text-center text-xs text-muted-foreground">
                {error || `传输内容：模型配置与图标 ZIP · ${settings.frameBytes} 字节/帧 · ${settings.frameRate} 帧/秒 · ${frameInfo}`}
              </div>
            </div>

            <details
              ref={settingsRef}
              onToggle={(event) => {
                if (!event.currentTarget.open) return;
                window.requestAnimationFrame(() => settingsRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
              }}
              className="rounded-lg border border-border/50 bg-muted/20 text-sm"
            >
              <summary className="cursor-pointer select-none px-3 py-2 font-medium text-foreground">传输设置</summary>
              <div className="overflow-x-auto border-t border-border/40 px-3 py-3">
                <div className="grid min-w-[720px] grid-cols-5 gap-3">
                  <label className="space-y-1"><span className="text-xs text-muted-foreground">发送帧率</span><select className="h-9 w-full rounded-md border border-border bg-background px-2 text-foreground" value={settings.frameRate} onChange={(event) => updateSetting("frameRate", Number(event.target.value))}>{FRAME_RATE_OPTIONS.map((value) => <option key={value} value={value}>{value} 帧/秒</option>)}</select></label>
                  <label className="space-y-1"><span className="text-xs text-muted-foreground">每帧字节数</span><select className="h-9 w-full rounded-md border border-border bg-background px-2 text-foreground" value={settings.frameBytes} onChange={(event) => updateSetting("frameBytes", Number(event.target.value))}>{FRAME_BYTE_OPTIONS.map((value) => <option key={value} value={value}>{value} 字节</option>)}</select></label>
                  <label className="space-y-1"><span className="text-xs text-muted-foreground">纠错级别</span><select className="h-9 w-full rounded-md border border-border bg-background px-2 text-foreground" value={settings.ecc} onChange={(event) => updateSetting("ecc", event.target.value as TransferSettings["ecc"])}>{["L", "M", "Q", "H"].map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
                  <label className="space-y-1"><span className="text-xs text-muted-foreground">布局</span><select className="h-9 w-full rounded-md border border-border bg-background px-2 text-foreground" value={settings.layout} onChange={(event) => updateSetting("layout", Number(event.target.value))}>{LAYOUT_OPTIONS.map((value) => <option key={value} value={value}>{value} 个二维码</option>)}</select></label>
                  <label className="space-y-1"><span className="flex justify-between text-xs text-muted-foreground"><span>显示尺寸</span><span>{settings.displaySize}px</span></span><input className="w-full accent-primary" type="range" min={DISPLAY_MIN} max={DISPLAY_MAX} step="10" value={settings.displaySize} onChange={(event) => updateSetting("displaySize", Number(event.target.value))} /></label>
                </div>
              </div>
            </details>
          </div>
        </ScrollArea>
        <DialogFooter className="shrink-0 border-t border-border/40 px-6 py-4">
          <Button type="button" variant="outline" onClick={close}>关闭</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
