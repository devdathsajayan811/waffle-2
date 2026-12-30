import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Lock, User, AlertCircle } from 'lucide-react';
import { useAuth, getCanonicalRole } from '@/context/AuthContext';
import { api } from '@/services/api';
import { BrandIllustration, BrandLogo } from '@/components/BrandIllustration';
import { Button } from '@/components/ui/button';

export const Login: React.FC = () => {
  const navigate = useNavigate();
  const { login } = useAuth();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!identifier.trim() || !password) {
      setError('Please enter your account ID or email and password.');
      return;
    }

    setLoading(true);
    try {
      const data = await api.login(identifier.trim(), password);
      login(data.token, data.user, data.settings);
      const role = getCanonicalRole(data.user.role);
      navigate(role === 'ADMIN' ? '/admin/overview' : '/branch/home', { replace: true });
    } catch (err: any) {
      setError(err.message || 'Sign-in failed. Please verify your credentials.');
    } finally {
      setLoading(false);
    }
  };

  const quickFill = (id: string, pass: string) => {
    setIdentifier(id);
    setPassword(pass);
    setError(null);
  };

  return (
    <div className="min-h-screen bg-vanilla-100 flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-4xl bg-milk-white rounded-[24px] shadow-soft-lg border border-vanilla-300/90 overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        {/* Left Brand Panel (Warm Waffle Yellow) */}
        <div className="lg:col-span-5 bg-waffle-yellow p-7 sm:p-9 flex flex-col justify-between">
          <div className="flex items-center space-x-3">
            <div className="w-11 h-11 rounded-xl bg-milk-white p-1 flex items-center justify-center shadow-sm">
              <BrandLogo className="w-full h-full" />
            </div>
            <div>
              <span className="font-display font-bold text-lg text-dark-chocolate block leading-tight">
                Waffle HQ
              </span>
              <span className="text-[11px] font-bold text-caramel-brown">Waffle &amp; Whisk</span>
            </div>
          </div>

          <div className="my-8 flex flex-col items-center text-center">
            <div className="flex items-center justify-center gap-3">
              <div className="w-32 h-32 rounded-3xl bg-vanilla-100 p-2 shadow-soft overflow-hidden animate-float-slow">
                <BrandIllustration name="golden-waffle" alt="Golden Belgian Waffle" className="w-full h-full rounded-2xl" />
              </div>
              <div className="w-24 h-24 rounded-3xl bg-vanilla-100 p-2 shadow-soft overflow-hidden hidden sm:block">
                <BrandIllustration name="food-cart" alt="Waffle & Whisk Cart" className="w-full h-full rounded-2xl" />
              </div>
            </div>

            <h1 className="font-display font-bold text-2xl sm:text-3xl text-dark-chocolate mt-6 leading-tight">
              Fresh stock. Happy carts.
            </h1>
            <p className="text-xs font-medium text-chocolate-800/85 mt-2 max-w-xs leading-relaxed">
              Shared central inventory and effortless raw material ordering for every Waffle &amp; Whisk cart.
            </p>
          </div>

          <div className="text-[11px] font-bold text-caramel-brown bg-vanilla-100/85 rounded-xl px-3.5 py-2.5 text-center">
            Internal Operations Portal
          </div>
        </div>

        {/* Right Form Panel */}
        <div className="lg:col-span-7 p-7 sm:p-10 flex flex-col justify-center">
          <div className="mb-6">
            <h2 className="font-display font-bold text-2xl text-dark-chocolate">Welcome back</h2>
            <p className="text-xs text-chocolate-500 mt-1">
              Sign in with your Waffle HQ account ID or email.
            </p>
          </div>

          {error && (
            <div className="mb-5 p-3.5 bg-strawberry-pink/70 border border-rose-300 text-rose-950 text-xs font-semibold rounded-xl flex items-center space-x-2 animate-shake">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-700" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-chocolate-700 mb-1.5">
                Account ID or Email
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-chocolate-400 absolute left-3.5 top-3" />
                <input
                  type="text"
                  required
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="e.g., admin, WW-001, or cart01@waffleandwhisk.com"
                  className="w-full pl-10 pr-4 py-2.5 text-sm rounded-[12px] border border-vanilla-300 bg-vanilla-100/40 focus:bg-milk-white focus:outline-none focus:ring-2 focus:ring-waffle-yellow"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-chocolate-700 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-chocolate-400 absolute left-3.5 top-3" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-10 pr-10 py-2.5 text-sm rounded-[12px] border border-vanilla-300 bg-vanilla-100/40 focus:bg-milk-white focus:outline-none focus:ring-2 focus:ring-waffle-yellow"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-2.5 text-chocolate-400 hover:text-chocolate-800 p-0.5"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <Button type="submit" size="lg" disabled={loading} className="w-full mt-2">
              {loading ? 'Signing in...' : 'Sign In to Waffle HQ'}
            </Button>
          </form>

          {/* Compact Demo Credential Shortcuts */}
          <div className="mt-7 pt-5 border-t border-vanilla-200">
            <p className="text-[11px] font-bold text-chocolate-400 mb-2">Quick Demo Access</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => quickFill('admin', 'admin123')}
                className="p-2.5 rounded-xl bg-waffle-50 hover:bg-waffle-100 border border-waffle-200 text-left transition-colors"
              >
                <span className="block text-[11px] font-extrabold text-caramel-brown">Main Admin</span>
                <span className="text-[10px] text-chocolate-500">admin / admin123</span>
              </button>
              <button
                type="button"
                onClick={() => quickFill('WW-001', 'cart123')}
                className="p-2.5 rounded-xl bg-pistachio-green/45 hover:bg-pistachio-green/75 border border-emerald-200 text-left transition-colors"
              >
                <span className="block text-[11px] font-extrabold text-emerald-950">Cart 01 (WW-001)</span>
                <span className="text-[10px] text-chocolate-500">ww001 / cart123</span>
              </button>
              <button
                type="button"
                onClick={() => quickFill('WW-002', 'cart123')}
                className="p-2.5 rounded-xl bg-ice-blue/50 hover:bg-ice-blue border border-sky-200 text-left transition-colors"
              >
                <span className="block text-[11px] font-extrabold text-sky-950">Cart 02 (WW-002)</span>
                <span className="text-[10px] text-chocolate-500">ww002 / cart123</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Login;
