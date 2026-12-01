import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Shield, Eye, EyeOff, LogIn } from 'lucide-react';
import { toast } from 'sonner';
import { AuthRateLimitError, login } from '@/api/auth';
import { clearSessionToken } from '@/api/client';
import { BrandLogo } from '@/components/BrandLogo';
import { CT16_APPEARANCE_EVENT, getCt16Appearance } from '@/lib/appearance';
import ct16Image from '@/assets/device-images/CT16.png';

export default function LoginPage() {
  const navigate = useNavigate();
  const [username, setUsername] = useState(() => localStorage.getItem('ct16:rememberedUser') || '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(() => Boolean(localStorage.getItem('ct16:rememberedUser')));
  const [loading, setLoading] = useState(false);
  const [retryAfterSeconds, setRetryAfterSeconds] = useState(0);
  const [appearance, setAppearance] = useState(getCt16Appearance);

  useEffect(() => {
    const syncAppearance = () => setAppearance(getCt16Appearance());
    window.addEventListener(CT16_APPEARANCE_EVENT, syncAppearance);
    return () => window.removeEventListener(CT16_APPEARANCE_EVENT, syncAppearance);
  }, []);

  useEffect(() => {
    if (retryAfterSeconds <= 0) {
      return;
    }
    const timer = window.setInterval(() => {
      setRetryAfterSeconds((current) => Math.max(0, current - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [retryAfterSeconds]);

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password.trim()) {
      toast.error('请输入用户名和密码');
      return;
    }

    setLoading(true);
    setRetryAfterSeconds(0);

    try {
      await login(username.trim(), password, rememberMe);
      if (rememberMe) {
        localStorage.setItem('ct16:rememberedUser', username.trim());
      } else {
        localStorage.removeItem('ct16:rememberedUser');
      }
      // 清除旧版 localStorage 凭据（迁移清理）
      localStorage.removeItem('zaihong:credentials');
      localStorage.removeItem('zaihong:isAccountSetup');
      localStorage.removeItem('zaihong:isLoggedIn');
      toast.success('登录成功');
      navigate('/');
    } catch (err: unknown) {
      clearSessionToken();
      if (err instanceof AuthRateLimitError) {
        setRetryAfterSeconds(err.retryAfterSeconds);
      }
      const msg = err instanceof Error ? err.message : '登录失败';
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="ct16-login">
      <div className="ct16-login-grid">
        <section className="ct16-glass-hero ct16-login-hero" aria-labelledby="ct16-login-brand">
          <div className="ct16-glass-lens" aria-hidden="true" />
          <div className="ct16-login-brand">
            <div className="ct16-brand-mark">
              <BrandLogo logoType={appearance.logoType} logoImage={appearance.logoImage} className="size-6 text-primary" />
            </div>
            <p className="ct16-hero-kicker">CT16 · OpenHarmony</p>
            <h1 id="ct16-login-brand">{appearance.systemName}</h1>
          </div>
          <img className="ct16-hero-device" src={ct16Image} width="512" height="512" alt="" />
        </section>

        <Card className="ct16-login-card">
          <CardHeader className="p-0 pb-7">
            <div className="ct16-brand-mark mb-3">
              <Shield className="size-5 text-primary" />
            </div>
            <CardTitle>
              <h2 className="text-2xl font-bold">管理员登录</h2>
            </CardTitle>
            <CardDescription>模拟演示账号 admin / Demo1234</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <form onSubmit={handleLogin} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="username" className="text-sm">用户名</Label>
                <Input
                  id="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="请输入用户名"
                  className="h-11"
                  autoComplete="username"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="password" className="text-sm">密码</Label>
                <div className="relative">
                  <Input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="请输入密码"
                    className="h-11 pr-10"
                    autoComplete="current-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-md text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                    aria-label={showPassword ? '隐藏密码' : '显示密码'}
                  >
                    {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Checkbox
                  id="remember"
                  checked={rememberMe}
                  onCheckedChange={(v) => setRememberMe(v === true)}
                  className="border-2 border-slate-400 bg-background shadow-sm hover:border-primary dark:border-slate-500"
                />
                <Label htmlFor="remember" className="text-sm text-muted-foreground cursor-pointer">
                  记住我
                </Label>
              </div>

              <Button type="submit" className="ct16-login-submit h-11 w-full" disabled={loading || retryAfterSeconds > 0}>
                {loading ? (
                  <span className="flex items-center gap-2">
                    <span className="size-4 border-2 border-primary-foreground/30 border-t-primary-foreground rounded-full animate-spin" />
                    验证中...
                  </span>
                ) : retryAfterSeconds > 0 ? (
                  `请等待 ${retryAfterSeconds} 秒`
                ) : (
                  <>
                    <LogIn className="size-4 mr-2" />
                    登录
                  </>
                )}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
