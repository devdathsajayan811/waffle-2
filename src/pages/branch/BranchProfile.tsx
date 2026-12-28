import React, { useState } from 'react';
import { LogOut, MapPin, Phone, Mail, Key, CheckCircle2 } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/services/api';
import { BrandIllustration } from '@/components/BrandIllustration';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PageTransition } from '@/components/MotionPrimitives';

export const BranchProfile: React.FC = () => {
  const { user, logout } = useAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    setSaving(true);
    try {
      const res = await api.changePassword({ currentPassword, newPassword, confirmPassword });
      setMsg(res.message);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (error: any) {
      setErr(error.message || 'Could not update password');
    } finally {
      setSaving(false);
    }
  };

  return (
    <PageTransition className="space-y-6 max-w-3xl mx-auto">
      <div>
        <h1 className="font-display font-bold text-2xl text-dark-chocolate">Branch Profile</h1>
        <p className="text-xs text-chocolate-500 mt-0.5">Your Waffle &amp; Whisk cart account details.</p>
      </div>

      <section className="bg-milk-white rounded-[22px] border border-vanilla-300/80 p-6 shadow-soft flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center space-x-4">
          <div className="w-20 h-20 rounded-2xl bg-vanilla-100 border border-vanilla-200 p-1.5 shrink-0 overflow-hidden">
            <BrandIllustration name="food-cart" alt={user?.branch_name || 'Cart'} className="w-full h-full rounded-xl" />
          </div>
          <div className="space-y-1">
            <div className="flex items-center space-x-2">
              <span className="px-2.5 py-0.5 rounded-full bg-waffle-100 text-caramel-brown text-[11px] font-extrabold">
                {user?.branch_code}
              </span>
              <Badge tone="green">{user?.branch_status || 'Active'}</Badge>
            </div>
            <h2 className="font-display font-bold text-xl text-dark-chocolate">{user?.branch_name}</h2>
            <div className="text-xs text-chocolate-500 space-y-0.5">
              <p className="flex items-center"><MapPin className="w-3.5 h-3.5 mr-1.5" />{user?.branch_location}</p>
              <p className="flex items-center"><Mail className="w-3.5 h-3.5 mr-1.5" />{user?.email}</p>
              {user?.branch_phone && <p className="flex items-center"><Phone className="w-3.5 h-3.5 mr-1.5" />{user?.branch_phone}</p>}
            </div>
          </div>
        </div>

        <Button variant="danger" onClick={logout}>
          <LogOut className="w-4 h-4" />
          <span>Sign Out</span>
        </Button>
      </section>

      {/* Update Password */}
      <form onSubmit={handlePasswordChange} className="bg-milk-white rounded-[22px] border border-vanilla-300/80 p-6 shadow-soft space-y-4">
        <h3 className="font-display font-bold text-base text-dark-chocolate flex items-center space-x-2">
          <Key className="w-4 h-4 text-caramel-brown" />
          <span>Update Password</span>
        </h3>

        {msg && (
          <div className="p-3 rounded-xl bg-pistachio-green/60 text-emerald-950 text-xs font-bold flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4" />
            <span>{msg}</span>
          </div>
        )}
        {err && <div className="p-3 rounded-xl bg-strawberry-pink/70 text-rose-950 text-xs font-semibold">{err}</div>}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-bold text-chocolate-700 mb-1">Current Password</label>
            <input type="password" required value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} className="w-full px-3 py-2 text-xs rounded-btn border border-vanilla-300" />
          </div>
          <div>
            <label className="block text-xs font-bold text-chocolate-700 mb-1">New Password</label>
            <input type="password" required minLength={6} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="w-full px-3 py-2 text-xs rounded-btn border border-vanilla-300" />
          </div>
          <div>
            <label className="block text-xs font-bold text-chocolate-700 mb-1">Confirm New Password</label>
            <input type="password" required minLength={6} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} className="w-full px-3 py-2 text-xs rounded-btn border border-vanilla-300" />
          </div>
        </div>

        <div className="flex justify-end">
          <Button type="submit" disabled={saving}>{saving ? 'Updating...' : 'Update Password'}</Button>
        </div>
      </form>
    </PageTransition>
  );
};

export default BranchProfile;
