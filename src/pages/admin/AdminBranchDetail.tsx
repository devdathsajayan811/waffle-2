import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Key, MapPin, Phone, Power, User } from 'lucide-react';
import { api } from '@/services/api';
import { BrandIllustration } from '@/components/BrandIllustration';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/Modal';
import { PageTransition, SkeletonCard } from '@/components/MotionPrimitives';

export const AdminBranchDetail: React.FC = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [detail, setDetail] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [orderTab, setOrderTab] = useState<'active' | 'completed' | 'cancelled'>('active');

  const [resetOpen, setResetOpen] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [resetSaving, setResetSaving] = useState(false);

  const loadDetail = async () => {
    if (!id) return;
    try {
      setDetail(await api.hqGetBranch(Number(id)));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDetail();
  }, [id]);

  const handleToggleActive = async () => {
    if (!detail) return;
    const next = detail.branch.status === 'Active' ? 'Inactive' : 'Active';
    await api.hqUpdateBranch(detail.branch.id, { status: next });
    loadDetail();
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setResetSaving(true);
    try {
      await api.hqResetBranchPassword(detail.branch.id, newPassword);
      setResetOpen(false);
      setNewPassword('');
      alert('Branch password updated successfully.');
    } catch (err: any) {
      alert(err.message || 'Failed to reset password');
    } finally {
      setResetSaving(false);
    }
  };

  if (loading && !detail) return <SkeletonCard className="h-64 max-w-6xl mx-auto" />;
  if (!detail) return null;

  const { branch, orders, unitSummaries, ingredientTotals } = detail;
  const activeOrders = orders.filter((o: any) => ['Order Placed', 'Approved', 'Preparing', 'Dispatched'].includes(o.status));
  const completedOrders = orders.filter((o: any) => o.status === 'Delivered');
  const cancelledOrders = orders.filter((o: any) => ['Cancelled', 'Rejected'].includes(o.status));
  const visibleOrders = orderTab === 'active' ? activeOrders : orderTab === 'completed' ? completedOrders : cancelledOrders;

  return (
    <PageTransition className="space-y-6 max-w-6xl mx-auto">
      <button onClick={() => navigate('/admin/branches')} className="text-xs font-bold text-chocolate-600 hover:text-dark-chocolate flex items-center space-x-1">
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>Back to Branches</span>
      </button>

      {/* Branch Header */}
      <section className="bg-milk-white rounded-[22px] border border-vanilla-300/80 p-6 shadow-soft flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center space-x-4">
          <div className="w-20 h-20 rounded-2xl bg-vanilla-100 border border-vanilla-200 p-1.5 shrink-0 overflow-hidden">
            <BrandIllustration name="food-cart" alt={branch.name} className="w-full h-full rounded-xl" />
          </div>
          <div className="space-y-1">
            <div className="flex items-center space-x-2">
              <span className="px-2.5 py-0.5 rounded-full bg-waffle-100 text-caramel-brown text-[11px] font-extrabold">{branch.branch_code}</span>
              <Badge tone={branch.status === 'Active' ? 'green' : 'red'}>{branch.status}</Badge>
            </div>
            <h2 className="font-display font-bold text-2xl text-dark-chocolate">{branch.name}</h2>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-chocolate-500">
              <span className="flex items-center"><MapPin className="w-3.5 h-3.5 mr-1" />{branch.location}</span>
              <span className="flex items-center"><User className="w-3.5 h-3.5 mr-1" />{branch.contact_person} (@{branch.login_username})</span>
              {branch.phone && <span className="flex items-center"><Phone className="w-3.5 h-3.5 mr-1" />{branch.phone}</span>}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setResetOpen(true)}>
            <Key className="w-3.5 h-3.5" />
            <span>Reset Access</span>
          </Button>
          <Button variant={branch.status === 'Active' ? 'danger' : 'success'} onClick={handleToggleActive}>
            <Power className="w-3.5 h-3.5" />
            <span>{branch.status === 'Active' ? 'Deactivate' : 'Activate'}</span>
          </Button>
        </div>
      </section>

      {/* Ingredient Quantity Summaries Grouped by Unit (No cross-unit addition!) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 bg-milk-white rounded-[20px] border border-vanilla-300/80 p-5 shadow-soft space-y-3">
          <h3 className="font-display font-bold text-base text-dark-chocolate">Ordered Totals by Unit</h3>
          {unitSummaries.length === 0 ? (
            <p className="text-xs text-chocolate-400">No completed or active orders yet.</p>
          ) : (
            <div className="grid grid-cols-2 gap-2.5">
              {unitSummaries.map((u: any) => (
                <div key={u.unit} className="p-3 rounded-xl bg-vanilla-100/80 border border-vanilla-200">
                  <span className="text-[11px] font-bold text-chocolate-500 block">{u.unit}</span>
                  <span className="font-display font-bold text-2xl text-dark-chocolate tabular-nums">{u.total_quantity}</span>
                  <span className="text-[10px] text-chocolate-400 block">{u.distinct_materials} material(s)</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-7 bg-milk-white rounded-[20px] border border-vanilla-300/80 p-5 shadow-soft space-y-3">
          <h3 className="font-display font-bold text-base text-dark-chocolate">Materials Ordered by Branch</h3>
          {ingredientTotals.length === 0 ? (
            <p className="text-xs text-chocolate-400">No material quantities recorded yet.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-60 overflow-y-auto">
              {ingredientTotals.map((it: any, idx: number) => (
                <div key={idx} className="p-2.5 rounded-xl bg-vanilla-100/60 border border-vanilla-200 flex items-center justify-between text-xs">
                  <div className="flex items-center space-x-2 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-milk-white p-0.5 shrink-0 overflow-hidden">
                      <BrandIllustration name={it.image_path} className="w-full h-full rounded" />
                    </div>
                    <span className="font-bold text-dark-chocolate truncate">{it.material_name}</span>
                  </div>
                  <span className="font-extrabold text-caramel-brown tabular-nums ml-2 shrink-0">
                    {it.total_quantity} {it.unit}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Branch Order History */}
      <section className="bg-milk-white rounded-[20px] border border-vanilla-300/80 p-5 shadow-soft space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-display font-bold text-base text-dark-chocolate">Branch Order History</h3>
          <div className="flex space-x-1 bg-vanilla-100 p-1 rounded-btn">
            {[
              { k: 'active', l: `Active (${activeOrders.length})` },
              { k: 'completed', l: `Completed (${completedOrders.length})` },
              { k: 'cancelled', l: `Cancelled (${cancelledOrders.length})` },
            ].map((t) => (
              <button
                key={t.k}
                onClick={() => setOrderTab(t.k as any)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold ${orderTab === t.k ? 'bg-waffle-yellow text-dark-chocolate' : 'text-chocolate-500'}`}
              >
                {t.l}
              </button>
            ))}
          </div>
        </div>

        {visibleOrders.length === 0 ? (
          <p className="text-xs text-chocolate-400 text-center py-6">No orders in this section.</p>
        ) : (
          <div className="space-y-2.5">
            {visibleOrders.map((o: any) => (
              <div
                key={o.id}
                onClick={() => navigate(`/admin/orders?orderId=${o.id}`)}
                className="cursor-pointer p-3.5 rounded-2xl bg-vanilla-100/60 hover:bg-vanilla-100 border border-vanilla-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div>
                  <span className="font-bold text-dark-chocolate">{o.order_number}</span>
                  <span className="ml-2 font-semibold text-caramel-brown">{o.status}</span>
                  <p className="text-chocolate-500 mt-0.5">
                    {o.items.map((i: any) => `${i.material_name_snapshot} (${i.quantity} ${i.unit_snapshot})`).join(' • ')}
                  </p>
                </div>
                <span className="text-chocolate-400 text-[11px]">{new Date(o.created_at).toLocaleString()}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <Modal isOpen={resetOpen} onClose={() => setResetOpen(false)} title={`Reset Password: ${branch.branch_code}`} maxWidth="sm">
        <form onSubmit={handleResetPassword} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-chocolate-700 mb-1">New Password *</label>
            <input type="password" required minLength={6} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="Min 6 characters" className="w-full px-3 py-2 text-xs rounded-btn border border-vanilla-300" />
          </div>
          <div className="flex justify-end space-x-2">
            <Button type="button" variant="secondary" onClick={() => setResetOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={resetSaving}>{resetSaving ? 'Updating...' : 'Save Password'}</Button>
          </div>
        </form>
      </Modal>
    </PageTransition>
  );
};

export default AdminBranchDetail;
