import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, MapPin, Phone, User } from 'lucide-react';
import { api } from '@/services/api';
import { HqBranch } from '@/types';
import { useRealtime } from '@/hooks/useRealtime';
import { BrandIllustration } from '@/components/BrandIllustration';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/Modal';
import { PageTransition, SkeletonCard } from '@/components/MotionPrimitives';

export const AdminBranches: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [branches, setBranches] = useState<HqBranch[]>([]);
  const [loading, setLoading] = useState(true);

  const [createOpen, setCreateOpen] = useState(searchParams.get('action') === 'new');
  const [bName, setBName] = useState('');
  const [bCode, setBCode] = useState('');
  const [bLocation, setBLocation] = useState('');
  const [bContact, setBContact] = useState('');
  const [bPhone, setBPhone] = useState('');
  const [bUsername, setBUsername] = useState('');
  const [bEmail, setBEmail] = useState('');
  const [bPassword, setBPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState<string | null>(null);

  const loadBranches = async () => {
    try {
      const data = await api.hqGetBranches();
      setBranches(data);
      if (searchParams.get('action') === 'new') {
        setCreateOpen(true);
        setSearchParams({});
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBranches();
  }, []);

  useRealtime((evt) => {
    if (['branch:updated', 'order:updated', 'focus:revalidate'].includes(evt)) loadBranches();
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormErr(null);
    setSaving(true);
    try {
      await api.hqCreateBranch({
        name: bName,
        branch_code: bCode,
        location: bLocation,
        contact_person: bContact,
        phone: bPhone,
        username: bUsername,
        email: bEmail,
        password: bPassword,
      });
      setCreateOpen(false);
      setBName('');
      setBCode('');
      setBLocation('');
      setBContact('');
      setBPhone('');
      setBUsername('');
      setBEmail('');
      setBPassword('');
      loadBranches();
    } catch (err: any) {
      setFormErr(err.message || 'Failed to create branch');
    } finally {
      setSaving(false);
    }
  };

  return (
    <PageTransition className="space-y-5 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display font-bold text-2xl text-dark-chocolate">Branches &amp; Carts</h2>
          <p className="text-xs text-chocolate-500 mt-0.5">
            Provision branch accounts with unique IDs, login credentials, and order tracking.
          </p>
        </div>
        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="w-4 h-4" />
          <span>Create Branch</span>
        </Button>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <SkeletonCard className="h-56" />
          <SkeletonCard className="h-56" />
          <SkeletonCard className="h-56" />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {branches.map((b) => (
            <div
              key={b.id}
              onClick={() => navigate(`/admin/branches/${b.id}`)}
              className="cursor-pointer bg-milk-white rounded-[22px] border border-vanilla-300/80 p-5 shadow-soft hover:shadow-elevate transition-all flex flex-col justify-between space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center space-x-3 min-w-0">
                  <div className="w-16 h-16 rounded-2xl bg-vanilla-100 border border-vanilla-200 p-1.5 shrink-0 overflow-hidden">
                    <BrandIllustration name="food-cart" alt={b.name} className="w-full h-full rounded-xl" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-extrabold text-caramel-brown">{b.branch_code}</span>
                    <h3 className="font-display font-bold text-base text-dark-chocolate truncate">{b.name}</h3>
                    <p className="text-xs text-chocolate-500 flex items-center truncate mt-0.5">
                      <MapPin className="w-3 h-3 mr-1 shrink-0" />
                      {b.location}
                    </p>
                  </div>
                </div>
                <Badge tone={b.status === 'Active' ? 'green' : 'red'}>{b.status}</Badge>
              </div>

              <div className="text-xs text-chocolate-600 space-y-1">
                <p className="flex items-center">
                  <User className="w-3.5 h-3.5 mr-1.5 text-chocolate-400" />
                  {b.contact_person} <span className="text-chocolate-400 ml-1">(@{b.login_username})</span>
                </p>
                {b.phone && (
                  <p className="flex items-center">
                    <Phone className="w-3.5 h-3.5 mr-1.5 text-chocolate-400" />
                    {b.phone}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2 text-xs bg-vanilla-100/70 rounded-xl p-3">
                <div>
                  <span className="text-[10px] text-chocolate-400 block">Total orders</span>
                  <span className="font-extrabold text-dark-chocolate tabular-nums">{b.total_orders || 0}</span>
                </div>
                <div>
                  <span className="text-[10px] text-chocolate-400 block">Pending</span>
                  <span className="font-extrabold text-caramel-brown tabular-nums">{b.pending_orders || 0}</span>
                </div>
                <div>
                  <span className="text-[10px] text-chocolate-400 block">Last active</span>
                  <span className="font-bold text-chocolate-700 truncate block">
                    {b.last_order_date ? new Date(b.last_order_date).toLocaleDateString() : '—'}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal isOpen={createOpen} onClose={() => setCreateOpen(false)} title="Create Branch Account" maxWidth="lg">
        <form onSubmit={handleCreate} className="space-y-4">
          {formErr && (
            <div className="p-3 rounded-xl bg-strawberry-pink/70 text-rose-950 text-xs font-semibold">{formErr}</div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-chocolate-700 mb-1">Branch Name *</label>
              <input type="text" required value={bName} onChange={(e) => setBName(e.target.value)} placeholder="Waffle & Whisk — Cart 05" className="w-full px-3 py-2 text-xs rounded-btn border border-vanilla-300" />
            </div>
            <div>
              <label className="block text-xs font-bold text-chocolate-700 mb-1">Unique Branch ID (Auto if blank)</label>
              <input type="text" value={bCode} onChange={(e) => setBCode(e.target.value)} placeholder="WW-005" className="w-full px-3 py-2 text-xs rounded-btn border border-vanilla-300" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold text-chocolate-700 mb-1">Location *</label>
            <input type="text" required value={bLocation} onChange={(e) => setBLocation(e.target.value)} placeholder="Beachfront Walk, Bay 2" className="w-full px-3 py-2 text-xs rounded-btn border border-vanilla-300" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-chocolate-700 mb-1">Contact Person *</label>
              <input type="text" required value={bContact} onChange={(e) => setBContact(e.target.value)} placeholder="Sana Khan" className="w-full px-3 py-2 text-xs rounded-btn border border-vanilla-300" />
            </div>
            <div>
              <label className="block text-xs font-bold text-chocolate-700 mb-1">Phone Number</label>
              <input type="text" value={bPhone} onChange={(e) => setBPhone(e.target.value)} placeholder="+91 98765 00105" className="w-full px-3 py-2 text-xs rounded-btn border border-vanilla-300" />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-chocolate-700 mb-1">Login Username *</label>
              <input type="text" required value={bUsername} onChange={(e) => setBUsername(e.target.value)} placeholder="ww005" className="w-full px-3 py-2 text-xs rounded-btn border border-vanilla-300" />
            </div>
            <div>
              <label className="block text-xs font-bold text-chocolate-700 mb-1">Login Email</label>
              <input type="email" value={bEmail} onChange={(e) => setBEmail(e.target.value)} placeholder="cart05@waffleandwhisk.com" className="w-full px-3 py-2 text-xs rounded-btn border border-vanilla-300" />
            </div>
            <div>
              <label className="block text-xs font-bold text-chocolate-700 mb-1">Initial Password *</label>
              <input type="password" required value={bPassword} onChange={(e) => setBPassword(e.target.value)} placeholder="Min 6 characters" className="w-full px-3 py-2 text-xs rounded-btn border border-vanilla-300" />
            </div>
          </div>

          <div className="pt-3 flex justify-end space-x-2 border-t border-vanilla-200">
            <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? 'Creating...' : 'Create Branch'}</Button>
          </div>
        </form>
      </Modal>
    </PageTransition>
  );
};

export default AdminBranches;
