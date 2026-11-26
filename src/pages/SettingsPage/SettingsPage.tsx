import { useState, useEffect, useCallback, useMemo, useRef, type ChangeEvent } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  Clock,
  Shield,
  Save,
  ToggleRight,
  ToggleLeft,
  Palette,
  Key,
  Eye,
  EyeOff,
  Upload,
  Loader2,
  Search,
  Power,
  TriangleAlert,
} from 'lucide-react';
import {
  MOCK_TIME_SETTINGS,
  MOCK_SECURITY_SETTINGS,
  type ITimeSettings,
  type ISecuritySettings,
} from '@/data/settings';
import { toast } from 'sonner';
import {
  CT16_DEFAULT_LOGO_TYPE,
  CT16_DEFAULT_SYSTEM_NAME,
  CT16_LOGO_IMAGE_KEY,
  CT16_LOGO_TYPE_KEY,
  CT16_SYSTEM_NAME_KEY,
  applyCt16Appearance,
  getCt16Appearance,
} from '@/lib/appearance';
import { BrandLogo } from '@/components/BrandLogo';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { Ct16LogoType } from '@/lib/appearance';
import {
  getTimezones,
  getTimeSettings,
  updateTimeSettings,
  updateSystemTime,
  probeSystemHealth,
  requestSystemReboot,
  getConfigBackupDownloadUrl,
  importConfigBackup,
  factoryResetDevice,
} from '@/api';
import { changePassword, clearSessionToken } from '@/api';
import { verifyPassword, startService, stopService, getServicesStatus } from '@/api';
import { updateSystemAppearance, uploadSystemLogo } from '@/api/appearance';
import { useNavigate } from 'react-router-dom';

const PRESET_LOGOS: Array<{ key: Ct16LogoType; label: string }> = [
  { key: 'chip', label: '芯片' },
  { key: 'gear', label: '齿轮' },
  { key: 'shield', label: '盾牌' },
  { key: 'hexagon', label: '六边形' },
];

type RebootPhase =
  | 'idle'
  | 'requesting'
  | 'waiting-offline'
  | 'waiting-online'
  | 'offline-timeout'
  | 'recovery-timeout';

const REBOOT_POLL_INTERVAL_MS = 1500;
const REBOOT_HEALTH_TIMEOUT_MS = 3000;
const REBOOT_OFFLINE_TIMEOUT_MS = 30_000;
const REBOOT_RECOVERY_TIMEOUT_MS = 180_000;

function formatTimezoneOffset(offset?: number): string {
  const hours = offset ?? 0;
  return `${hours >= 0 ? '+' : ''}${hours} 小时`;
}

function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const finish = () => {
      window.clearTimeout(timer);
      signal.removeEventListener('abort', finish);
      resolve();
    };
    const timer = window.setTimeout(finish, ms);
    signal.addEventListener('abort', finish, { once: true });
  });
}

async function probeDeviceHealth(signal: AbortSignal): Promise<boolean> {
  if (signal.aborted) return false;

  const requestController = new AbortController();
  const abortRequest = () => requestController.abort();
  const timer = window.setTimeout(abortRequest, REBOOT_HEALTH_TIMEOUT_MS);
  signal.addEventListener('abort', abortRequest, { once: true });
  try {
    return await probeSystemHealth(requestController.signal);
  } finally {
    window.clearTimeout(timer);
    signal.removeEventListener('abort', abortRequest);
  }
}

async function waitForDeviceState(
  expectedOnline: boolean,
  timeoutMs: number,
  signal: AbortSignal,
): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (!signal.aborted && Date.now() < deadline) {
    const online = await probeDeviceHealth(signal);
    if (!signal.aborted && online === expectedOnline) return true;
    await delay(REBOOT_POLL_INTERVAL_MS, signal);
  }
  return false;
}

export default function SettingsPage() {
  const navigate = useNavigate();
  const [time, setTime] = useState<ITimeSettings>({ ...MOCK_TIME_SETTINGS });
  const [timeLoading, setTimeLoading] = useState(true);
  const [timeSaving, setTimeSaving] = useState(false);
  const [systemTime, setSystemTime] = useState('');
  const [timezoneList, setTimezoneList] = useState<string[]>([]);
  const [timezoneOffsets, setTimezoneOffsets] = useState<Record<string, number>>({});
  const [timezoneSearch, setTimezoneSearch] = useState('');
  const [security, setSecurity] = useState<ISecuritySettings>({ ...MOCK_SECURITY_SETTINGS });
  // 密码验证弹窗状态
  const [showPasswordDialog, setShowPasswordDialog] = useState(false);
  const [pendingService, setPendingService] = useState<string | null>(null);
  const [pendingEnable, setPendingEnable] = useState(false);
  const [passwordInput, setPasswordInput] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [passwordLoading, setPasswordLoading] = useState(false);

  const [systemName, setSystemName] = useState(() => localStorage.getItem(CT16_SYSTEM_NAME_KEY) || CT16_DEFAULT_SYSTEM_NAME);
  const [logoType, setLogoType] = useState<Ct16LogoType>(() => getCt16Appearance().logoType);
  const [logoImage, setLogoImage] = useState(() => localStorage.getItem(CT16_LOGO_IMAGE_KEY) || '');
  const [pendingLogoFile, setPendingLogoFile] = useState<File | null>(null);
  const logoUploadRef = useRef<HTMLInputElement>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showCurrentPwd, setShowCurrentPwd] = useState(false);
  const [showNewPwd, setShowNewPwd] = useState(false);
  const [showRebootConfirm, setShowRebootConfirm] = useState(false);
  const [showFactoryResetConfirm, setShowFactoryResetConfirm] = useState(false);
  const [configAction, setConfigAction] = useState<'backup' | 'import' | 'factory-reset' | null>(null);
  const configImportRef = useRef<HTMLInputElement>(null);
  const [rebootPhase, setRebootPhase] = useState<RebootPhase>('idle');
  const rebootRecoveryRef = useRef<AbortController | null>(null);

  // 从后端加载当前时区
  const fetchTimeSettings = useCallback(async () => {
    try {
      setTimeLoading(true);
      const dto = await getTimeSettings();
      setTime((prev) => ({
        ...prev,
        timezone: dto.timezone,
        ntpServer: dto.ntpServer,
        ntpEnabled: dto.ntpEnabled,
      }));
      if (dto.systemTime) setSystemTime(dto.systemTime);
    } catch {
      // 后端不可用时保持默认值
    } finally {
      setTimeLoading(false);
    }
  }, []);

  // 从后端加载时区列表
  const fetchTimezoneList = useCallback(async () => {
    try {
      const dto = await getTimezones();
      setTimezoneList(dto.timezones ?? []);
      setTimezoneOffsets(dto.offsets ?? {});
    } catch {
      // 加载失败保持空列表
    }
  }, []);

  // 进入页面时获取服务运行状态
  useEffect(() => {
    getServicesStatus()
      .then((status) => {
        setSecurity({ sshEnabled: status.sshd, hdcEnabled: status.hdcd });
      })
      .catch(() => {
        // 获取失败时保持默认值
      });
  }, []);

  useEffect(() => {
    fetchTimeSettings();
    fetchTimezoneList();
  }, [fetchTimeSettings, fetchTimezoneList]);

  useEffect(() => () => rebootRecoveryRef.current?.abort(), []);

  // 按大洲分组的时区列表，支持搜索过滤
  const groupedTimezones = useMemo(() => {
    const search = timezoneSearch.toLowerCase().trim();
    const filtered = search ? timezoneList.filter((tz) => tz.toLowerCase().includes(search)) : timezoneList;

    const groups: Record<string, string[]> = {};
    for (const tz of filtered) {
      const parts = tz.split('/');
      const continent = parts.length >= 2 ? parts[0] : 'Other';
      if (!groups[continent]) groups[continent] = [];
      groups[continent].push(tz);
    }
    return groups;
  }, [timezoneList, timezoneSearch]);

  // 保存时区设置
  const applyTimeSettings = async () => {
    setTimeSaving(true);
    try {
      await updateTimeSettings({
        timezone: time.timezone,
        ntpServer: time.ntpServer,
        ntpEnabled: time.ntpEnabled,
      });
      await updateSystemTime(systemTime);
      toast.success('时间设置已保存并生效');
    } catch (err) {
      const message = err instanceof Error ? err.message : '保存时区失败';
      toast.error(message);
    } finally {
      setTimeSaving(false);
    }
  };

  // 点击服务开关，打开密码弹窗
  const handleToggleService = (serviceName: string, enable: boolean) => {
    setPendingService(serviceName);
    setPendingEnable(enable);
    setPasswordInput('');
    setPasswordError('');
    setShowPasswordDialog(true);
  };

  // 密码确认
  const handlePasswordConfirm = async () => {
    if (!passwordInput) {
      setPasswordError('请输入管理员密码');
      return;
    }
    if (!pendingService) return;

    setPasswordLoading(true);
    setPasswordError('');
    try {
      await verifyPassword(passwordInput);
      // 密码验证通过，执行服务启停
      if (pendingEnable) {
        await startService(pendingService);
        setSecurity((prev) => ({ ...prev, [pendingService === 'sshd' ? 'sshEnabled' : 'hdcEnabled']: true }));
        toast.success(`${pendingService === 'sshd' ? 'SSH' : 'HDC'} 服务已启动`);
      } else {
        await stopService(pendingService);
        setSecurity((prev) => ({ ...prev, [pendingService === 'sshd' ? 'sshEnabled' : 'hdcEnabled']: false }));
        toast.success(`${pendingService === 'sshd' ? 'SSH' : 'HDC'} 服务已停止`);
      }
      setShowPasswordDialog(false);
    } catch (err) {
      const message = err instanceof Error ? err.message : '操作失败';
      setPasswordError(message);
    } finally {
      setPasswordLoading(false);
    }
  };

  // 取消密码弹窗
  const handlePasswordCancel = () => {
    setShowPasswordDialog(false);
    setPendingService(null);
    setPasswordInput('');
    setPasswordError('');
  };

  const handleSaveAppearance = async () => {
    try {
      if (logoType === 'custom' && pendingLogoFile) {
        await uploadSystemLogo(pendingLogoFile);
      } else if (logoType === 'custom' && logoImage.startsWith('data:')) {
        const response = await fetch(logoImage)
        const imageBlob = await response.blob()
        await uploadSystemLogo(new File([imageBlob], 'system-logo', { type: imageBlob.type }))
      }
      const appearance = await updateSystemAppearance({ systemName, logoType });
      applyCt16Appearance(appearance);
      setSystemName(appearance.systemName);
      setLogoType(appearance.logoType);
      setLogoImage(appearance.logoImage);
      setPendingLogoFile(null);
      toast.success('系统外观已更新');
    } catch (err) {
      const message = err instanceof Error ? err.message : '保存系统外观失败';
      toast.error(message);
    }
  };

  const handleLogoUpload = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      toast.error('仅支持 PNG、JPEG 或 WebP 格式的图片');
      return;
    }
    if (file.size > 512 * 1024) {
      toast.error('图标文件不能超过 512 KiB');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        toast.error('读取图标文件失败');
        return;
      }
      setLogoImage(reader.result);
      setLogoType('custom');
      setPendingLogoFile(file);
    };
    reader.onerror = () => toast.error('读取图标文件失败');
    reader.readAsDataURL(file);
  };

  const handleChangePassword = async () => {
    if (!currentPassword) {
      toast.error('请输入当前密码');
      return;
    }
    if (!newPassword || newPassword.length < 4) {
      toast.error('新密码至少 4 个字符');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      toast.error('两次输入的新密码不一致');
      return;
    }

    try {
      await changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      toast.success('密码已修改成功，请重新登录');
      // 清除旧 session，跳转登录页
      clearSessionToken();
      setTimeout(() => navigate('/login'), 1500);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '密码修改失败';
      toast.error(msg);
    }
  };

  const finishRebootRecovery = () => {
    rebootRecoveryRef.current?.abort();
    clearSessionToken();
    navigate('/login', { replace: true });
  };

  const waitForDeviceRecovery = async () => {
    rebootRecoveryRef.current?.abort();
    const controller = new AbortController();
    rebootRecoveryRef.current = controller;
    setRebootPhase('waiting-online');

    const recovered = await waitForDeviceState(true, REBOOT_RECOVERY_TIMEOUT_MS, controller.signal);
    if (controller.signal.aborted) return;
    if (recovered) {
      finishRebootRecovery();
      return;
    }
    setRebootPhase('recovery-timeout');
  };

  const beginRebootRecovery = async () => {
    rebootRecoveryRef.current?.abort();
    const controller = new AbortController();
    rebootRecoveryRef.current = controller;
    setRebootPhase('waiting-offline');

    const wentOffline = await waitForDeviceState(false, REBOOT_OFFLINE_TIMEOUT_MS, controller.signal);
    if (controller.signal.aborted) return;
    if (!wentOffline) {
      setRebootPhase('offline-timeout');
      return;
    }
    await waitForDeviceRecovery();
  };

  const handleRequestReboot = async () => {
    setRebootPhase('requesting');
    try {
      await requestSystemReboot();
      void beginRebootRecovery();
    } catch (err) {
      setRebootPhase('idle');
      const message = err instanceof Error ? err.message : '重启请求失败';
      toast.error(message);
    }
  };

  const closeRebootStatus = () => {
    rebootRecoveryRef.current?.abort();
    rebootRecoveryRef.current = null;
    setRebootPhase('idle');
  };

  const retryReboot = () => {
    closeRebootStatus();
    setShowRebootConfirm(true);
  };

  const handleConfigBackup = async () => {
    setConfigAction('backup');
    try {
      const link = document.createElement('a');
      link.href = await getConfigBackupDownloadUrl();
      link.download = 'ct16-demo-config.json';
      link.rel = 'noopener';
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      document.body.removeChild(link);
      toast.success('正在下载演示配置备份');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '配置备份失败');
    } finally {
      setConfigAction(null);
    }
  };

  const handleConfigImport = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.zip')) {
      toast.error('请选择 ZIP 配置备份文件');
      return;
    }
    setConfigAction('import');
    try {
      const result = await importConfigBackup(file);
      toast.success(result.message || '配置导入成功，请重启设备使配置生效');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '配置导入失败');
    } finally {
      setConfigAction(null);
    }
  };

  const handleFactoryReset = async () => {
    setShowFactoryResetConfirm(false);
    setConfigAction('factory-reset');
    try {
      await factoryResetDevice();
      setConfigAction(null);
      void beginRebootRecovery();
    } catch (err) {
      setConfigAction(null);
      toast.error(err instanceof Error ? err.message : '恢复出厂失败');
    }
  };

  return (
    <div className="space-y-6">
      <Tabs defaultValue="basic" className="space-y-4">
        <TabsList aria-label="系统设置分类" className="h-auto w-full max-w-3xl justify-start gap-1 overflow-x-auto rounded-xl bg-[#F3F4F6] p-1 sm:grid sm:grid-cols-3">
          <TabsTrigger value="basic" className="min-w-[112px] flex-none gap-2 rounded-lg py-2.5 text-xs font-semibold text-[#6B7280] data-[state=active]:bg-white data-[state=active]:text-[#111827] data-[state=active]:shadow-sm sm:min-w-0 sm:flex-1">
            <Clock className="size-3.5" />基础设置
          </TabsTrigger>
          <TabsTrigger value="security" className="min-w-[112px] flex-none gap-2 rounded-lg py-2.5 text-xs font-semibold text-[#6B7280] data-[state=active]:bg-white data-[state=active]:text-[#111827] data-[state=active]:shadow-sm sm:min-w-0 sm:flex-1">
            <Shield className="size-3.5" />安全与账号
          </TabsTrigger>
          <TabsTrigger value="maintenance" className="min-w-[112px] flex-none gap-2 rounded-lg py-2.5 text-xs font-semibold text-[#6B7280] data-[state=active]:bg-white data-[state=active]:text-[#111827] data-[state=active]:shadow-sm sm:min-w-0 sm:flex-1">
            <Power className="size-3.5" />设备维护
          </TabsTrigger>
        </TabsList>

        <TabsContent value="basic" className="mt-0 space-y-6">
      {/* Time Settings */}
      <Card className="border-border/40 bg-card/60">
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Clock className="size-4 text-primary" />
            时间设置
          </CardTitle>

        </CardHeader>
        <CardContent>
          {timeLoading ? (
            <div className="flex items-center justify-center py-6 text-muted-foreground">
              <Loader2 className="size-5 mr-2 animate-spin" />
              正在加载时间设置...
            </div>
          ) : (
            <>
              <div className="space-y-4">
                <div className="w-full space-y-1.5 lg:w-1/4">
                  <Label htmlFor="system-time" className="text-sm">设备时间</Label>
                  <Input
                    id="system-time"
                    type="datetime-local"
                    step="1"
                    value={systemTime}
                    onChange={(event) => setSystemTime(event.target.value)}
                    className="h-9 text-base"
                    disabled={timeSaving}
                  />
                </div>
                <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-end lg:w-1/4">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <Label className="text-sm">时间服务器</Label>
                    <Input
                      value={time.ntpServer}
                      onChange={(e) => setTime((prev) => ({ ...prev, ntpServer: e.target.value }))}
                      className="h-9 text-base"
                      placeholder={MOCK_TIME_SETTINGS.ntpServer}
                      disabled={!time.ntpEnabled || timeSaving}
                    />
                  </div>
                  <label className="flex h-9 shrink-0 items-center gap-2 cursor-pointer">
                    <button
                      type="button"
                      onClick={() => setTime((prev) => ({ ...prev, ntpEnabled: !prev.ntpEnabled }))}
                      disabled={timeSaving}
                      aria-label="启用网络时间同步"
                    >
                      {time.ntpEnabled ? <ToggleRight className="size-5 text-success" /> : <ToggleLeft className="size-5 text-muted-foreground" />}
                    </button>
                    <span className="text-sm">启用网络时间同步</span>
                  </label>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-sm">时区</Label>
                  <Select
                    value={time.timezone}
                    onValueChange={(v) => setTime((prev) => ({ ...prev, timezone: v }))}
                  >
                    <SelectTrigger className="h-9 text-base min-w-[240px]">
                      <SelectValue placeholder="选择时区..." />
                    </SelectTrigger>
                    <SelectContent className="max-h-[340px]">
                      <div className="sticky top-0 z-10 bg-popover px-2 pt-2 pb-1">
                        <div className="relative">
                          <Search className="absolute left-2 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
                          <input
                            className="flex h-8 w-full rounded-md border border-input bg-background px-8 text-sm
                              ring-offset-background placeholder:text-muted-foreground
                              focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
                            placeholder="搜索时区..."
                            value={timezoneSearch}
                            onChange={(e) => setTimezoneSearch(e.target.value)}
                            onKeyDown={(e) => e.stopPropagation()}
                          />
                        </div>
                      </div>
                      {timezoneList.length === 0 ? (
                        <div className="px-2 py-4 text-sm text-muted-foreground text-center">
                          时区列表为空
                        </div>
                      ) : Object.keys(groupedTimezones).length === 0 ? (
                        <div className="px-2 py-4 text-sm text-muted-foreground text-center">
                          无匹配时区
                        </div>
                      ) : (
                        <div className="overflow-auto max-h-[260px]">
                          {Object.entries(groupedTimezones).map(([continent, zones]) => (
                            <div key={continent}>
                              <div className="px-2 py-1.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                                {continent}
                              </div>
                              {zones.map((tz) => (
                                <SelectItem key={tz} value={tz} className="text-sm pl-4">
                                  {tz.replace(/_/g, ' ')} ({formatTimezoneOffset(timezoneOffsets[tz])})
                                </SelectItem>
                              ))}
                            </div>
                          ))}
                        </div>
                      )}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex justify-start border-t border-border/30 pt-4">
                  <Button size="sm" onClick={applyTimeSettings} disabled={!systemTime.trim() || timeSaving}>
                    {timeSaving ? <Loader2 className="size-3.5 mr-1 animate-spin" /> : <Save className="size-3.5 mr-1" />}
                    {timeSaving ? '保存中...' : '保存时间设置'}
                  </Button>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* System Appearance */}
      <Card className="border-border/40 bg-card/60">
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Palette className="size-4 text-primary" />
            系统外观设置
          </CardTitle>
          <CardDescription>自定义系统名称和 Logo 图标</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label className="text-sm">系统名称</Label>
            <Input
              value={systemName}
              onChange={(e) => setSystemName(e.target.value)}
              className="h-9 text-base max-w-md"
              placeholder="在鸿设备管理系统"
            />
          </div>
          <div className="space-y-2">
            <Label className="text-sm">系统 Logo</Label>
            <div className="flex items-center gap-3 flex-wrap">
              {PRESET_LOGOS.map((item) => (
                <button
                  key={item.key}
                  onClick={() => {
                    setLogoType(item.key);
                    setPendingLogoFile(null);
                  }}
                  className={`size-12 rounded-xl flex items-center justify-center border-2 transition-all ${
                    logoType === item.key
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-border/40 bg-card text-muted-foreground hover:border-primary/40'
                  }`}
                  title={item.label}
                >
                  <BrandLogo logoType={item.key} className="size-6" />
                </button>
              ))}
              <button
                className={`size-12 rounded-xl flex flex-col items-center justify-center gap-0.5 border-2 border-dashed transition-all ${
                  logoType === 'custom'
                    ? 'border-primary bg-transparent text-primary'
                    : 'border-border/40 bg-transparent text-muted-foreground hover:border-primary/40'
                }`}
                title="上传自定义图标"
                onClick={() => logoUploadRef.current?.click()}
              >
                {logoType === 'custom' && logoImage ? (
                  <BrandLogo logoType="custom" logoImage={logoImage} className="size-7" />
                ) : (
                  <>
                    <Upload className="size-4" />
                    <span className="text-[8px]">上传</span>
                  </>
                )}
              </button>
              <input
                ref={logoUploadRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={handleLogoUpload}
              />
            </div>
          </div>
          <Button size="sm" onClick={handleSaveAppearance}>
            <Save className="size-3.5 mr-1" />
            保存外观设置
          </Button>
        </CardContent>
      </Card>
        </TabsContent>

        <TabsContent value="security" className="mt-0 space-y-6">
      {/* Security Settings - SSH & HDC */}
      <Card className="border-border/40 bg-card/60">
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Shield className="size-4 text-primary" />
            安全设置
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center gap-6">
            <label className="flex items-center gap-2 cursor-pointer">
              <button
                onClick={() => handleToggleService('sshd', !security.sshEnabled)}
              >
                {security.sshEnabled ? (
                  <ToggleRight className="size-5 text-success" />
                ) : (
                  <ToggleLeft className="size-5 text-muted-foreground" />
                )}
              </button>
              <span className="text-sm">启用 SSH</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <button
                onClick={() => handleToggleService('hdcd', !security.hdcEnabled)}
              >
                {security.hdcEnabled ? (
                  <ToggleRight className="size-5 text-success" />
                ) : (
                  <ToggleLeft className="size-5 text-muted-foreground" />
                )}
              </button>
              <span className="text-sm">启用 HDC</span>
            </label>
          </div>
        </CardContent>
      </Card>

      {/* Account Security */}
      <Card className="border-border/40 bg-card/60">
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Key className="size-4 text-primary" />
            密码设置
          </CardTitle>
          <CardDescription>修改管理员登录密码</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="max-w-md space-y-4">
            <div className="space-y-2">
              <Label className="text-sm">当前密码</Label>
              <div className="relative">
                <Input
                  type={showCurrentPwd ? 'text' : 'password'}
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="输入当前密码"
                  className="h-9 text-base pr-9"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrentPwd(!showCurrentPwd)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  {showCurrentPwd ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                </button>
              </div>
            </div>
            <div className="space-y-4">
              <div className="space-y-2">
                <Label className="text-sm">新密码</Label>
                <div className="relative">
                  <Input
                    type={showNewPwd ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="输入新密码（至少4位）"
                    className="h-9 text-base pr-9"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPwd(!showNewPwd)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    {showNewPwd ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                  </button>
                </div>
              </div>
              <div className="space-y-2">
                <Label className="text-sm">确认新密码</Label>
                <Input
                  type="password"
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  placeholder="再次输入新密码"
                  className="h-9 text-base"
                />
              </div>
              <Button size="sm" onClick={handleChangePassword}>
                <Key className="size-3.5 mr-1" />
                修改密码
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
        </TabsContent>

        <TabsContent value="maintenance" className="mt-0 space-y-6">
      {/* Device Operations */}
      <Card className="border-border/40 bg-card/60">
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Power className="size-4 text-primary" />
            设备操作
          </CardTitle>
          <CardDescription>以下操作会中断设备服务，请确认当前没有关键任务正在运行</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1">
            <div className="text-sm font-medium">重启设备</div>
            <p className="text-sm text-muted-foreground">重启期间 Web、网络连接和设备业务将暂时不可用</p>
          </div>
          <Button
            size="sm"
            disabled={rebootPhase !== 'idle'}
            onClick={() => setShowRebootConfirm(true)}
          >
            <Power className="size-3.5" />
            重启设备
          </Button>
          <div className="border-t border-border/30 pt-4 space-y-4">
            <div>
              <div className="text-sm font-medium">配置管理</div>
              <p className="text-sm text-muted-foreground">备份或恢复设备的持久化配置，导入后建议重启设备。</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => void handleConfigBackup()} disabled={configAction !== null || rebootPhase !== 'idle'}>
                {configAction === 'backup' ? <Loader2 className="mr-1 size-3.5 animate-spin" /> : <Save className="mr-1 size-3.5" />}
                配置备份
              </Button>
              <Button variant="outline" size="sm" onClick={() => configImportRef.current?.click()} disabled={configAction !== null || rebootPhase !== 'idle'}>
                {configAction === 'import' ? <Loader2 className="mr-1 size-3.5 animate-spin" /> : <Upload className="mr-1 size-3.5" />}
                配置导入
              </Button>
              <input ref={configImportRef} type="file" accept=".zip,application/zip" className="hidden" onChange={handleConfigImport} />
              <Button variant="destructive" size="sm" onClick={() => setShowFactoryResetConfirm(true)} disabled={configAction !== null || rebootPhase !== 'idle'}>
                <TriangleAlert className="mr-1 size-3.5" />恢复出厂
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
        </TabsContent>
      </Tabs>

      <AlertDialog open={showFactoryResetConfirm} onOpenChange={setShowFactoryResetConfirm}>
        <AlertDialogContent className="border-destructive/30">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-destructive">
              <TriangleAlert className="size-5" />确认恢复出厂配置
            </AlertDialogTitle>
            <AlertDialogDescription>
              此操作将删除设备全部配置，并立即重启设备，操作不可撤销。请确认已完成必要的配置备份。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={configAction !== null}>取消</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={() => void handleFactoryReset()} disabled={configAction !== null}>
              {configAction === 'factory-reset' ? <Loader2 className="mr-1 size-3.5 animate-spin" /> : null}
              确认恢复出厂
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Reboot Confirmation */}
      <AlertDialog open={showRebootConfirm} onOpenChange={setShowRebootConfirm}>
        <AlertDialogContent className="border-destructive/30">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-destructive">
              <TriangleAlert className="size-5" />
              确认重启设备
            </AlertDialogTitle>
            <AlertDialogDescription className="space-y-2">
              <span className="block">设备将立即重启，当前 Web 会话、网络连接和正在运行的设备业务会暂时中断。</span>
              <span className="block font-medium text-foreground">请确认已保存配置，并且当前没有关键任务正在运行。</span>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={rebootPhase !== 'idle'}>取消</AlertDialogCancel>
            <AlertDialogAction
              className="border-destructive-border bg-destructive text-destructive-foreground"
              disabled={rebootPhase !== 'idle'}
              onClick={() => void handleRequestReboot()}
            >
              确认重启
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Reboot Progress */}
      <Dialog open={rebootPhase !== 'idle'}>
        <DialogContent
          showCloseButton={false}
          className="border-border/40 bg-card/95"
          onEscapeKeyDown={(event) => event.preventDefault()}
          onInteractOutside={(event) => event.preventDefault()}
        >
          {rebootPhase === 'offline-timeout' ? (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-warning">
                  <TriangleAlert className="size-5" />
                  未检测到设备重启
                </DialogTitle>
                <DialogDescription>
                  设备在 30 秒内仍可访问，可能尚未开始重启。请检查设备状态后关闭提示或重新发起重启。
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button variant="outline" onClick={closeRebootStatus}>关闭</Button>
                <Button variant="destructive" onClick={retryReboot}>重新发起重启</Button>
              </DialogFooter>
            </>
          ) : rebootPhase === 'recovery-timeout' ? (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-warning">
                  <TriangleAlert className="size-5" />
                  设备尚未恢复
                </DialogTitle>
                <DialogDescription>
                  设备重启后长时间没有恢复 Web 服务，请检查设备供电和网络连接，也可以继续等待。
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button variant="outline" onClick={closeRebootStatus}>关闭</Button>
                <Button onClick={() => void waitForDeviceRecovery()}>继续等待</Button>
              </DialogFooter>
            </>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <Loader2 className="size-5 animate-spin text-primary" />
                  {rebootPhase === 'requesting' ? '正在提交重启请求' : '设备正在重启'}
                </DialogTitle>
                <DialogDescription>
                  {rebootPhase === 'requesting'
                    ? '正在通知设备执行重启，请勿关闭页面。'
                    : rebootPhase === 'waiting-offline'
                      ? '重启请求已受理，正在等待设备断开连接。'
                      : '已检测到设备离线，正在等待 Web 服务恢复。'}
                </DialogDescription>
              </DialogHeader>
              <div className="rounded-md border border-border/40 bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
                恢复后将自动跳转到登录页面，无需手动刷新。
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Password Verification Dialog */}
      <Dialog open={showPasswordDialog} onOpenChange={(open) => { if (!open) handlePasswordCancel(); }}>
        <DialogContent className="border-border/40 bg-card/95">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Key className="size-5 text-primary" />
              验证管理员密码
            </DialogTitle>
            <DialogDescription>
              修改 {pendingService === 'sshd' ? 'SSH' : 'HDC'} 服务状态需要验证管理员密码
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-2">
              <Label className="text-sm">管理员密码</Label>
              <Input
                type="password"
                value={passwordInput}
                onChange={(e) => { setPasswordInput(e.target.value); setPasswordError(''); }}
                placeholder="请输入管理员密码"
                className="h-9 text-base"
                onKeyDown={(e) => e.key === 'Enter' && handlePasswordConfirm()}
              />
            </div>
            {passwordError && (
              <p className="text-sm text-destructive">{passwordError}</p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={handlePasswordCancel} disabled={passwordLoading}>
              取消
            </Button>
            <Button onClick={handlePasswordConfirm} disabled={passwordLoading}>
              {passwordLoading ? (
                <Loader2 className="size-3.5 mr-1 animate-spin" />
              ) : (
                <Key className="size-3.5 mr-1" />
              )}
              {passwordLoading ? '验证中...' : '确认'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
