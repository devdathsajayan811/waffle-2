import React, { useEffect, useState } from 'react';
import { Save, CheckCircle2 } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/services/api';
import { BrandLogo } from '@/components/BrandIllustration';
import { Button } from '@/components/ui/button';
import { PageTransition } from '@/components/MotionPrimitives';

export const AdminSettings: React.FC = () => {
  const { settings, updateSettingsState } = useAuth();
  const [businessName, setBusinessName] = useState('Waffle & Whisk');
  const [logoUrl, setLogoUrl] = useState('/waffle_logo.png');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (settings) {
      setBusinessName(settings.business_name || 'Waffle & Whisk');
      setLogoUrl(settings.logo_url || '/waffle_logo.png');
      setAddress(settings.address || '');
      setPhone(settings.phone || '');
      setEmail(settings.email || '');
    }
  }, [settings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    try {
      const updated = await api.updateSettings({
        business_name: businessName,
        logo_url: logoUrl,
        address,
        phone,
        email,
      });
      updateSettingsState(updated);
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } finally {
      setSaving(false);
    }
  };

  return (
    <PageTransition className="max-w-3xl mx-auto space-y-5">
      <div>
        <h2 className="font-display font-bold text-2xl text-dark-chocolate">Settings</h2>
        <p className="text-xs text-chocolate-500 mt-0.5">Waffle HQ central warehouse identity and contact details.</p>
      </div>

      {saved && (
        <div className="p-3.5 rounded-2xl bg-pistachio-green/70 border border-emerald-300 text-emerald-950 text-xs font-bold flex items-center space-x-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>Settings updated!</span>
        </div>
      )}

      <form onSubmit={handleSave} className="bg-milk-white rounded-[22px] border border-vanilla-300/80 p-6 shadow-soft space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-vanilla-200">
          <span className="font-bold text-sm text-dark-chocolate">Brand Identity</span>
          <div className="w-11 h-11 rounded-xl bg-vanilla-100 border border-vanilla-200 p-1">
            <BrandLogo logoUrl={logoUrl} className="w-full h-full" />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold text-chocolate-700 mb-1">Brand Name</label>
            <input type="text" value={businessName} onChange={(e) => setBusinessName(e.target.value)} className="w-full px-3.5 py-2 text-xs rounded-btn border border-vanilla-300" />
          </div>
          <div>
            <label className="block text-xs font-bold text-chocolate-700 mb-1">Logo Path</label>
            <input type="text" value={logoUrl} onChange={(e) => setLogoUrl(e.target.value)} className="w-full px-3.5 py-2 text-xs rounded-btn border border-vanilla-300" />
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold text-chocolate-700 mb-1">Central Warehouse Address</label>
          <input type="text" value={address} onChange={(e) => setAddress(e.target.value)} className="w-full px-3.5 py-2 text-xs rounded-btn border border-vanilla-300" />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold text-chocolate-700 mb-1">Support Phone</label>
            <input type="text" value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full px-3.5 py-2 text-xs rounded-btn border border-vanilla-300" />
          </div>
          <div>
            <label className="block text-xs font-bold text-chocolate-700 mb-1">Operations Email</label>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full px-3.5 py-2 text-xs rounded-btn border border-vanilla-300" />
          </div>
        </div>

        <div className="pt-2 flex justify-end">
          <Button type="submit" disabled={saving}>
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Saving...' : 'Save Settings'}</span>
          </Button>
        </div>
      </form>
    </PageTransition>
  );
};

export default AdminSettings;
