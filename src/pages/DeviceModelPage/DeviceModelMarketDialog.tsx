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

import { useEffect, useState, type CSSProperties } from "react";
import { ChevronLeft, ChevronRight, Database, Download, Eye, Loader2, Search, Settings2 } from "lucide-react";
import { toast } from "sonner";

import {
  downloadDeviceModelMarketModels,
  getDeviceModelMarketConfig,
  getDeviceModelMarketFacets,
  getDeviceModelMarketDetail,
  queryDeviceModelMarket,
  updateDeviceModelMarketConfig,
  type Ct16DeviceModelMarketPageDto,
  type Ct16DeviceModelMarketRecordDto,
  type Ct16DeviceModelMarketDetailDto,
  type Ct16DeviceModelMarketScenarioDto,
  type Ct16DeviceModelMarketDownloadResultDto,
} from "@/api/deviceModelMarket";
import type { Ct16DeviceModelDto } from "@/api/deviceModels";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ScrollArea } from "@/components/ui/scroll-area";
import { BrandLogo } from "@/components/BrandLogo";
import { CT16_APPEARANCE_EVENT, getCt16Appearance } from "@/lib/appearance";

const ALL_VALUE = "__all__";

function DateText({ value }: { value: string }) {
  return <span>{value ? value.replace("T", " ").replace(/(Z|[+-]\d{2}:\d{2})$/, "") : "-"}</span>;
}

function MarketIcon({ model }: { model: Ct16DeviceModelMarketRecordDto }) {
  const [failed, setFailed] = useState(false);
  if (!model.iconUrl || failed) return <Database className="size-7 text-primary" />;
  return <img src={model.iconUrl} alt="模型图标" className="size-9 object-cover" onError={() => setFailed(true)} />;
}

function interfaceSummary(interfaces: unknown[] = []): string {
  const counts = new Map<string, number>();
  interfaces.forEach((item) => {
    const type = typeof item === "object" && item !== null && "type" in item && typeof item.type === "string" ? item.type : "";
    if (type) counts.set(type, (counts.get(type) || 0) + 1);
  });
  return [...counts.entries()].map(([type, count]) => `${count > 1 ? count : ""}${type}`).join("·") || "-";
}

function snapshotObject(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === "object") return value as Record<string, unknown>;
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value) as unknown;
      return parsed && typeof parsed === "object" ? parsed as Record<string, unknown> : null;
    } catch {
      return null;
    }
  }
  return null;
}

function detailCreatedAt(detail: Ct16DeviceModelMarketDetailDto): string {
  if (detail.createdAt || detail.createTime) return detail.createdAt || detail.createTime;
  const snapshot = snapshotObject(detail.modelSnapshotJson);
  return typeof snapshot?.createdAt === "string" ? snapshot.createdAt : "-";
}

function detailArray(detail: Ct16DeviceModelMarketDetailDto, key: "interfaces" | "statuses" | "controls"): unknown[] {
  if (Array.isArray(detail[key]) && detail[key].length) return detail[key];
  const snapshot = snapshotObject(detail.modelSnapshotJson);
  return Array.isArray(snapshot?.[key]) ? snapshot[key] as unknown[] : [];
}

function recordCreatedAt(model: Ct16DeviceModelMarketRecordDto): string {
  if (model.createdAt || model.createTime) return model.createdAt || model.createTime;
  const snapshot = snapshotObject(model.modelSnapshotJson);
  return typeof snapshot?.createdAt === "string" ? snapshot.createdAt : "-";
}

function recordInterfaces(model: Ct16DeviceModelMarketRecordDto): unknown[] {
  if (Array.isArray(model.interfaces) && model.interfaces.length) return model.interfaces;
  const snapshot = snapshotObject(model.modelSnapshotJson);
  return Array.isArray(snapshot?.interfaces) ? snapshot.interfaces as unknown[] : [];
}

function propertyName(item: unknown): string {
  if (!item || typeof item !== "object") return "未命名属性";
  const value = item as Record<string, unknown>;
  return String(value.name || value.id || "未命名属性");
}

function propertyDescription(item: unknown): string {
  if (!item || typeof item !== "object") return "";
  const value = item as Record<string, unknown>;
  return typeof value.description === "string" ? value.description : "";
}

function propertyRange(item: unknown): string {
  if (!item || typeof item !== "object") return "-";
  const value = item as Record<string, unknown>;
  if (typeof value.range === "string" && value.range.trim()) return value.range;
  const dataType = String(value.dataType || value.type || "").toLowerCase();
  if (dataType === "boolean" || dataType === "bool") return "true、false";
  const isEnum = value.isEnum === true || dataType === "string" || dataType === "text";
  if (isEnum && Array.isArray(value.values) && value.values.length) {
    const values = value.values.map((option) => {
      if (!option || typeof option !== "object") return String(option);
      const entry = option as Record<string, unknown>;
      const rawValue = entry.valueJSON ?? entry.value ?? "";
      let displayValue = String(rawValue);
      if (typeof rawValue === "string") {
        try {
          const parsed = JSON.parse(rawValue) as unknown;
          if (typeof parsed === "string" || typeof parsed === "number" || typeof parsed === "boolean") displayValue = String(parsed);
        } catch {
          displayValue = rawValue;
        }
      }
      const meaning = typeof entry.meaning === "string" ? entry.meaning.trim() : "";
      return (dataType === "string" || dataType === "text") && meaning ? `${meaning}(${displayValue})` : displayValue;
    }).filter(Boolean);
    if (values.length) return values.join("\n");
  }
  const rangeObject = value.range && typeof value.range === "object" && !Array.isArray(value.range) ? value.range as Record<string, unknown> : null;
  const rangeArray = Array.isArray(value.range) ? value.range : Array.isArray(value.valueRange) ? value.valueRange : !isEnum && Array.isArray(value.values) ? value.values : null;
  const minimum = value.minimum ?? value.min ?? value.minValue ?? value.rangeMin ?? value.lower ?? rangeObject?.minimum ?? rangeObject?.min ?? rangeObject?.lower ?? rangeArray?.[0];
  const maximum = value.maximum ?? value.max ?? value.maxValue ?? value.rangeMax ?? value.upper ?? rangeObject?.maximum ?? rangeObject?.max ?? rangeObject?.upper ?? rangeArray?.[1];
  if (minimum !== undefined && maximum !== undefined && String(minimum) !== "" && String(maximum) !== "") return `${minimum} ~ ${maximum}`;
  if (minimum !== undefined && String(minimum) !== "") return `>=${minimum}`;
  if (maximum !== undefined && String(maximum) !== "") return `<=${maximum}`;
  if (dataType === "string" || dataType === "text") return "任意字符串";
  if (dataType === "array") return "任意数组";
  if (dataType === "object" || dataType === "json") return "JSON 对象";
  return "无范围限制";
}

function PropertyCards({ title, items, emptyText, columnStyle }: { title: string; items: unknown[]; emptyText: string; columnStyle: CSSProperties }) {
  return <section className="space-y-2"><div className="flex items-start justify-between gap-3"><div className="text-sm font-semibold">{title}</div>{items.length > 0 && <Badge variant="outline" className="mt-0.5 shrink-0">{items.length} 个数据点</Badge>}</div>{items.length ? <div className="overflow-x-auto rounded-xl border border-border/40"><div className="grid min-w-[42rem] gap-x-5" style={columnStyle}><div className="contents bg-muted/20 text-left text-sm font-medium text-muted-foreground"><div className="border-b border-border/40 bg-muted/20 px-3 py-2">数据点</div><div className="border-b border-border/40 bg-muted/20 px-3 py-2">类型</div><div className="border-b border-border/40 bg-muted/20 px-3 py-2">取值范围</div><div className="border-b border-border/40 bg-muted/20 px-3 py-2">说明</div></div>{items.map((item, index) => { const value = (item && typeof item === "object" ? item : {}) as Record<string, unknown>; return <div key={`${propertyName(item)}-${index}`} className="contents"><div className="min-w-0 whitespace-normal break-words border-b border-border/30 px-3 py-3 [overflow-wrap:anywhere]"><div className="font-medium">{propertyName(item)}</div><div className="font-mono text-xs text-muted-foreground [overflow-wrap:anywhere]">{String(value.id || "-")}</div></div><div className="min-w-0 whitespace-normal break-words border-b border-border/30 px-3 py-3 text-sm [overflow-wrap:anywhere]">{String(value.dataType || value.type || "-")}</div><div className="min-w-0 whitespace-pre-line break-words border-b border-border/30 px-3 py-3 text-sm text-muted-foreground [overflow-wrap:anywhere]">{propertyRange(item)}</div><div className="min-w-0 whitespace-normal break-words border-b border-border/30 px-3 py-3 text-sm text-muted-foreground [overflow-wrap:anywhere]">{propertyDescription(item) || "-"}</div></div>; })}</div></div> : <div className="rounded-md border border-dashed border-border/60 px-3 py-4 text-sm text-muted-foreground">{emptyText}</div>}</section>;
}

function propertyColumnStyle(items: unknown[]): CSSProperties {
  const lengths = (getValue: (item: unknown) => string, minimum: number, maximum: number) => {
    const longest = items.reduce<number>((result, item) => Math.max(result, ...getValue(item).split("\n").map((line) => line.length)), 0);
    return `${Math.min(maximum, Math.max(minimum, longest + 2))}ch`;
  };
  return { gridTemplateColumns: `${lengths((item) => `${propertyName(item)} ${(item as Record<string, unknown>)?.id || "-"}`, 14, 26)} ${lengths((item) => String((item as Record<string, unknown>)?.dataType || (item as Record<string, unknown>)?.type || "-"), 8, 16)} ${lengths(propertyRange, 12, 32)} minmax(0, 1fr)` };
}

interface DeviceModelMarketDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDownloaded: (models: Ct16DeviceModelDto[]) => void;
}

export default function DeviceModelMarketDialog({ open, onOpenChange, onDownloaded }: DeviceModelMarketDialogProps) {
  const [keyword, setKeyword] = useState("");
  const [scenarioId, setScenarioId] = useState(ALL_VALUE);
  const [scenarios, setScenarios] = useState<Ct16DeviceModelMarketScenarioDto[]>([]);
  const [page, setPage] = useState<Ct16DeviceModelMarketPageDto>({ current: 1, size: 10, total: 0, records: [] });
  const [selected, setSelected] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [initialLoaded, setInitialLoaded] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState({ total: 0, completed: 0, succeeded: 0, failed: 0, modelName: "" });
  const [serverConfigOpen, setServerConfigOpen] = useState(false);
  const [serverConfig, setServerConfig] = useState({ baseUrl: "", clientId: "", clientSecret: "", secretConfigured: false });
  const [savingServerConfig, setSavingServerConfig] = useState(false);
  const [detail, setDetail] = useState<Ct16DeviceModelMarketDetailDto | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [appearance, setAppearance] = useState(getCt16Appearance);
  const [downloadResult, setDownloadResult] = useState<{ successCount: number; failures: Array<{ resourceId: string; modelName: string; error?: string }> } | null>(null);

  useEffect(() => {
    const handleAppearanceChange = () => setAppearance(getCt16Appearance());
    window.addEventListener(CT16_APPEARANCE_EVENT, handleAppearanceChange);
    return () => window.removeEventListener(CT16_APPEARANCE_EVENT, handleAppearanceChange);
  }, []);

  const totalPages = Math.max(1, Math.ceil(page.total / page.size));
  const filters = () => ({ keyword: keyword.trim(), industryId: "", scenarioId: scenarioId === ALL_VALUE ? "" : scenarioId });

  const search = async (current = 1) => {
    setLoading(true);
    try {
      const nextPage = await queryDeviceModelMarket({ current, ...filters() });
      setPage({ ...nextPage, records: Array.isArray(nextPage.records) ? nextPage.records : [] });
      setSelected([]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "查询模型市场失败");
    } finally {
      if (current === 1) setInitialLoaded(true);
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    setInitialLoaded(false);
    setPage((current) => ({ ...current, current: 1, records: [] }));
    setSelected([]);
    void (async () => {
      try {
        const facets = await getDeviceModelMarketFacets();
        setScenarios(facets.scenarios || []);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "加载模型类型失败");
      }
      await search(1);
    })();
  }, [open]);

  const toggleAll = (checked: boolean) => setSelected(checked ? page.records.map((item) => item.resourceId) : []);
  const toggleOne = (resourceId: string, checked: boolean) => setSelected((current) => checked ? [...new Set([...current, resourceId])] : current.filter((item) => item !== resourceId));

  const download = async () => {
    if (downloading || !selected.length) return;
    setDownloading(true);
    const resourceIds = [...selected];
    const modelNames = new Map(page.records.map((item) => [item.resourceId, item.modelName]));
    setDownloadProgress({ total: resourceIds.length, completed: 0, succeeded: 0, failed: 0, modelName: "" });
    try {
      const results: Ct16DeviceModelMarketDownloadResultDto[] = [];
      for (const resourceId of resourceIds) {
        setDownloadProgress((current) => ({ ...current, modelName: modelNames.get(resourceId) || resourceId }));
        let result: Ct16DeviceModelMarketDownloadResultDto;
        try {
          const response = await downloadDeviceModelMarketModels([resourceId]);
          const item = response.find((entry) => entry.resourceId === resourceId);
          result = item?.model || item?.error ? item : { resourceId, error: "未收到模型同步结果" };
        } catch (error) {
          result = { resourceId, error: error instanceof Error ? error.message : "下载模型失败" };
        }
        results.push(result);
        setDownloadProgress((current) => ({
          ...current,
          completed: current.completed + 1,
          succeeded: current.succeeded + (result.model && !result.error ? 1 : 0),
          failed: current.failed + (result.error ? 1 : 0),
        }));
      }
      const models = results.flatMap((item) => item.model ? [item.model] : []);
      const failures = results.filter((item) => item.error);
      if (models.length) onDownloaded(models);
      setDownloadResult({
        successCount: models.length,
        failures: failures.map((item) => ({ ...item, modelName: modelNames.get(item.resourceId) || "" })),
      });
      setSelected(failures.map((item) => item.resourceId));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "下载模型失败");
    } finally {
      setDownloading(false);
    }
  };

  const openDetail = async (resourceId: string, createdAt: string) => {
    setDetailOpen(true);
    setDetail(null);
    setDetailLoading(true);
    try {
      const nextDetail = await getDeviceModelMarketDetail(resourceId);
      if (!nextDetail.createdAt && !nextDetail.createTime && createdAt) nextDetail.createdAt = createdAt;
      setDetail(nextDetail);
    }
    catch (error) { toast.error(error instanceof Error ? error.message : "加载模型详情失败"); }
    finally { setDetailLoading(false); }
  };

  const openServerConfig = async () => {
    setServerConfigOpen(true);
    try {
      const config = await getDeviceModelMarketConfig();
      setServerConfig({
        baseUrl: config.baseUrl,
        clientId: config.clientId,
        clientSecret: "",
        secretConfigured: config.clientSecretConfigured,
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "读取服务器配置失败");
    }
  };

  const saveServerConfig = async () => {
    setSavingServerConfig(true);
    try {
      const config = await updateDeviceModelMarketConfig(serverConfig);
      setServerConfig((current) => ({ ...current, clientSecret: "", secretConfigured: config.clientSecretConfigured }));
      setServerConfigOpen(false);
      toast.success("模型市场服务器配置已保存");
      await search(1);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "保存服务器配置失败");
    } finally {
      setSavingServerConfig(false);
    }
  };

  const statusItems = detail ? detailArray(detail, "statuses") : [];
  const controlItems = detail ? detailArray(detail, "controls") : [];
  const propertyColumns = propertyColumnStyle([...statusItems, ...controlItems]);

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => { if (!downloading) onOpenChange(nextOpen); }}>
      <DialogContent className="flex h-[88vh] w-[calc(100%-2rem)] max-w-7xl flex-col overflow-hidden border-border/40 bg-card/95 p-0">
        <DialogHeader className="shrink-0 border-b border-border/40 px-6 py-5">
          <DialogTitle className="flex items-center gap-2"><span className="flex size-5 shrink-0 items-center justify-center overflow-hidden"><BrandLogo logoType={appearance.logoType} logoImage={appearance.logoImage} className="size-5 max-h-5 max-w-5 text-primary" /></span>模型市场</DialogTitle>
          <DialogDescription>从云端模型市场检索并下载设备模型。</DialogDescription>
        </DialogHeader>
        <fieldset disabled={downloading} className="flex min-h-0 min-w-0 flex-1 flex-col gap-4 overflow-auto px-6 py-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative w-full md:w-[300px]"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input value={keyword} onChange={(event) => setKeyword(event.target.value)} onKeyDown={(event) => event.key === "Enter" && void search(1)} className="h-9 border-foreground/45 bg-background pl-9 shadow-inner" placeholder="设备名称、厂商、型号或模型类型" /></div>
            <Select value={scenarioId} onValueChange={setScenarioId}><SelectTrigger className="h-9 w-[180px] border-foreground/45 bg-background shadow-inner"><SelectValue placeholder="适用场景" /></SelectTrigger><SelectContent><SelectItem value={ALL_VALUE}>全部适用场景</SelectItem>{scenarios.map((item) => <SelectItem key={item.scenarioId} value={item.scenarioId}>{item.scenarioName}</SelectItem>)}</SelectContent></Select>
            <Button className="h-9 min-w-[72px] disabled:pointer-events-none disabled:opacity-100" onClick={() => void search(1)} disabled={loading} aria-busy={loading}><Search className="mr-1 size-4" />查询</Button>
            <div className="hidden min-w-4 flex-1 md:block" />
            <Button variant="outline" className="h-9 border-foreground/45 bg-background" onClick={() => void openServerConfig()}><Settings2 className="mr-1 size-4" />服务器配置</Button>
          </div>
          <div className="min-h-0 flex-1 overflow-auto rounded-md border border-border/50">
          <Table className="min-w-[980px] table-fixed"><TableHeader className="sticky top-0 bg-card"><TableRow><TableHead className="w-10"><Checkbox className="border-foreground/70 bg-background" checked={page.records.length > 0 && selected.length === page.records.length} onCheckedChange={(value) => toggleAll(value === true)} aria-label="选择当前页全部模型" /></TableHead><TableHead className="w-[18%]">模型名称</TableHead><TableHead className="w-[15%]">模型类型</TableHead><TableHead className="w-[16%]">模型厂商</TableHead><TableHead className="w-[16%]">模型型号</TableHead><TableHead className="w-[14%]">模型版本</TableHead><TableHead className="w-[14%]">通信接口</TableHead><TableHead className="w-14">详情</TableHead></TableRow></TableHeader>
              <TableBody>{loading || !initialLoaded ? <TableRow><TableCell colSpan={8} className="h-48 text-center text-sm"><Loader2 className="mr-2 inline size-4 animate-spin" />加载模型市场中...</TableCell></TableRow> : page.records.length === 0 ? <TableRow><TableCell colSpan={8} className="h-48 text-center text-sm">没有找到匹配的模型</TableCell></TableRow> : page.records.map((model) => <TableRow key={model.resourceId} className="text-sm"><TableCell><Checkbox className="border-foreground/70 bg-background" checked={selected.includes(model.resourceId)} onCheckedChange={(value) => toggleOne(model.resourceId, value === true)} aria-label={`选择 ${model.modelName}`} /></TableCell><TableCell className="max-w-0"><div className="flex min-w-0 items-center gap-3"><div className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-md bg-primary/10"><MarketIcon model={model} /></div><div className="min-w-0 truncate font-medium" title={model.modelName}>{model.modelName || "-"}</div></div></TableCell><TableCell className="max-w-0 truncate font-mono text-sm" title={model.deviceType}>{model.deviceType || "-"}</TableCell><TableCell className="max-w-0 truncate font-mono text-sm" title={model.deviceVendor}>{model.deviceVendor || "-"}</TableCell><TableCell className="max-w-0 truncate font-mono text-sm" title={model.deviceModel}>{model.deviceModel || "-"}</TableCell><TableCell className="max-w-0 truncate font-mono text-sm" title={model.modelVersion}>{model.modelVersion || "-"}</TableCell><TableCell className="max-w-0 truncate font-mono text-sm" title={interfaceSummary(recordInterfaces(model))}>{interfaceSummary(recordInterfaces(model))}</TableCell><TableCell><Button variant="ghost" size="icon" className="size-8" onClick={() => void openDetail(model.resourceId, recordCreatedAt(model))} disabled={detailLoading} title="查看模型详情" aria-label={`查看模型详情 ${model.modelName}`}><Eye className="size-4" /></Button></TableCell></TableRow>)}</TableBody>
            </Table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground"><span>共 {page.total} 个模型，第 {page.current} / {totalPages} 页，每页 {page.size} 个</span><div className="flex items-center gap-2"><Button variant="outline" size="icon" className="size-8" disabled={loading || page.current <= 1} onClick={() => void search(page.current - 1)} title="上一页"><ChevronLeft className="size-4" /></Button><Button variant="outline" size="icon" className="size-8" disabled={loading || page.current >= totalPages} onClick={() => void search(page.current + 1)} title="下一页"><ChevronRight className="size-4" /></Button></div></div>
        </fieldset>
        {downloading && (
          <div className="shrink-0 space-y-2 border-t border-border/40 bg-primary/5 px-6 py-4" role="status" aria-live="polite">
            <div className="flex items-center gap-2 text-sm font-medium">
              <Loader2 className="size-4 shrink-0 animate-spin text-primary" />
              <span className="min-w-0 break-all">
                正在下载并同步第 {Math.min(downloadProgress.completed + 1, downloadProgress.total)} / {downloadProgress.total} 个模型：{downloadProgress.modelName}
              </span>
            </div>
            <Progress value={downloadProgress.total ? downloadProgress.completed / downloadProgress.total * 100 : 0} aria-label="模型下载同步总进度" />
            <div className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
              <span>已处理 {downloadProgress.completed} / {downloadProgress.total} 个</span>
              <span>成功 {downloadProgress.succeeded} 个，失败 {downloadProgress.failed} 个</span>
            </div>
          </div>
        )}
        <DialogFooter className="shrink-0 border-t border-border/40 px-6 py-4"><Button variant="outline" onClick={() => onOpenChange(false)} disabled={downloading}>关闭</Button><Button onClick={() => void download()} disabled={downloading || !selected.length}>{downloading ? <Loader2 className="mr-1 size-4 animate-spin" /> : <Download className="mr-1 size-4" />}下载并同步{selected.length ? `（${selected.length}）` : ""}</Button></DialogFooter>
      </DialogContent>
      <Dialog open={serverConfigOpen} onOpenChange={setServerConfigOpen}>
        <DialogContent className="border-border/40 bg-card/95 sm:max-w-lg">
          <DialogHeader><DialogTitle>模型市场服务器配置</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2"><Label htmlFor="market-server-url">服务器地址</Label><Input id="market-server-url" value={serverConfig.baseUrl} onChange={(event) => setServerConfig((current) => ({ ...current, baseUrl: event.target.value }))} placeholder="https://zaihcs-dev.openvalley.net/gateway" className="border-foreground/65 bg-background shadow-inner focus-visible:border-primary" /></div>
            <div className="space-y-2"><Label htmlFor="market-client-id">客户端 ID</Label><Input id="market-client-id" value={serverConfig.clientId} onChange={(event) => setServerConfig((current) => ({ ...current, clientId: event.target.value }))} className="border-foreground/65 bg-background shadow-inner focus-visible:border-primary" /></div>
            <div className="space-y-2"><Label htmlFor="market-client-secret">客户端密钥</Label><Input id="market-client-secret" type="password" value={serverConfig.clientSecret} onChange={(event) => setServerConfig((current) => ({ ...current, clientSecret: event.target.value }))} placeholder={serverConfig.secretConfigured ? "****************" : "请输入客户端密钥"} className="border-foreground/65 bg-background shadow-inner focus-visible:border-primary" /></div>
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setServerConfigOpen(false)} disabled={savingServerConfig}>取消</Button><Button onClick={() => void saveServerConfig()} disabled={savingServerConfig}>{savingServerConfig && <Loader2 className="mr-1 size-4 animate-spin" />}保存配置</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={detailOpen} onOpenChange={(open) => { setDetailOpen(open); if (!open) setDetail(null); }}>
        <DialogContent className="flex h-[88vh] max-h-[88vh] flex-col overflow-hidden border-border/40 bg-card/95 sm:max-w-4xl">
          <DialogHeader className="shrink-0">
            <DialogTitle className="flex flex-wrap items-center gap-2 break-all whitespace-normal"><div className="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-md bg-primary/10"><MarketIcon model={detail || ({ iconUrl: "" } as Ct16DeviceModelMarketDetailDto)} /></div><span className="min-w-0 break-all">{detail?.modelName || "模型详情"}</span></DialogTitle>
            <DialogDescription>{detail ? `${detail.modelName || "-"} · ${detail.modelVersion || "-"}` : "查看模型市场中的完整模型定义"}</DialogDescription>
          </DialogHeader>
          {detailLoading && <div className="flex min-h-0 flex-1 items-center justify-center text-sm text-muted-foreground"><Loader2 className="mr-2 size-5 animate-spin" />正在加载模型详情...</div>}
          {detail && !detailLoading && <ScrollArea type="always" className="min-h-0 flex-1 overflow-hidden"><div className="space-y-5 px-1 pb-6 pr-5 text-sm">
            <section className="space-y-2"><h3 className="text-sm font-semibold">基本信息</h3><div className="grid grid-cols-1 gap-x-6 gap-y-4 rounded-md border border-border/40 bg-card/60 p-4 sm:grid-cols-2">
              {[['模型类型', detail.deviceType], ['模型厂商', detail.deviceVendor], ['模型型号', detail.deviceModel], ['创建时间', detailCreatedAt(detail)]].map(([label, value]) => <div key={label}><div className="text-xs text-muted-foreground">{label}</div><div className="mt-1 break-all font-medium">{value || '-'}</div></div>)}
              <div><div className="text-xs text-muted-foreground">通信接口</div><div className="mt-1 break-all font-medium">{interfaceSummary(detailArray(detail, "interfaces"))}</div></div>
            </div></section>
            <section className="space-y-2"><h3 className="text-sm font-semibold">模型描述</h3><p className="whitespace-pre-wrap leading-6 text-muted-foreground">{detail.description || "暂无描述"}</p></section>
            <PropertyCards title="状态模型" items={statusItems} emptyText="暂无状态模型" columnStyle={propertyColumns} />
            <PropertyCards title="控制模型" items={controlItems} emptyText="暂不支持" columnStyle={propertyColumns} />
            <section className="space-y-3"><h3 className="text-sm font-semibold">标签</h3><div className="flex flex-wrap gap-2">{(Array.isArray(snapshotObject(detail.modelSnapshotJson)?.tags) ? snapshotObject(detail.modelSnapshotJson)?.tags as unknown[] : []).length ? (snapshotObject(detail.modelSnapshotJson)?.tags as unknown[]).map((tag, index) => <Badge key={`${String(tag)}-${index}`} variant="outline">{String(tag)}</Badge>) : <span className="text-sm text-muted-foreground">暂无标签</span>}</div></section>
            <section className="space-y-3"><h3 className="text-sm font-semibold">适用场景</h3><div className="flex flex-wrap gap-2">{detail.scenarios?.length ? detail.scenarios.map((item) => <Badge key={item.scenarioId} variant="secondary">{item.scenarioName}</Badge>) : <span className="text-sm text-muted-foreground">暂无适用场景</span>}</div></section>
          </div></ScrollArea>}
          <DialogFooter className="shrink-0 border-t border-border/40 pt-4">
            <Button variant="outline" onClick={() => { setDetailOpen(false); setDetail(null); }}>关闭</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={Boolean(downloadResult)} onOpenChange={(open) => !open && setDownloadResult(null)}>
        <DialogContent className="max-h-[80vh] border-border/40 bg-card/95 sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>模型同步结果</DialogTitle>
            <DialogDescription>
              成功同步 {downloadResult?.successCount ?? 0} 个，失败 {downloadResult?.failures.length ?? 0} 个。
            </DialogDescription>
          </DialogHeader>
          {downloadResult?.failures.length ? <div className="max-h-64 space-y-2 overflow-y-auto rounded-md border border-border/50 bg-muted/20 p-3 text-sm">
            {downloadResult.failures.map((item) => <div key={item.resourceId} className="break-words"><span className="font-medium">{item.modelName || item.resourceId}</span><span className="text-muted-foreground">：{item.error || "未知原因"}</span></div>)}
          </div> : <div className="rounded-md border border-border/50 bg-muted/20 px-3 py-4 text-sm text-muted-foreground">所有选中的模型均已成功同步。</div>}
          <DialogFooter><Button onClick={() => setDownloadResult(null)}>确定</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </Dialog>
  );
}
