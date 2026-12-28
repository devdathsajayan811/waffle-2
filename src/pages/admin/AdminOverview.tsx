import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Store, Boxes, ClipboardList, AlertTriangle, Plus, ArrowRight } from 'lucide-react';
import { api } from '@/services/api';
import { useRealtime } from '@/hooks/useRealtime';
import { BrandIllustration } from '@/components/BrandIllustration';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { AnimatedCounter, PageTransition, SkeletonCard } from '@/components/MotionPrimitives';

function orderTone(status: string): 'green' | 'orange' | 'red' | 'blue' | 'neutral' {
  if (status === 'Delivered') return 'green';
  if (status === 'Dispatched') return 'blue';
  if (status === 'Order Placed' || status === 'Approved' || status === 'Preparing') return 'orange';
  if (status === 'Cancelled' || status === 'Rejected') return 'red';
  return 'neutral';
}

export const AdminOverview: React.FC = () => {
  const navigate = useNavigate();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const loadOverview = async () => {
    try {
      const res = await api.hqGetOverview();
      setData(res);
    } catch (err) {
      console.error('Failed to load overview:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, []);

  useRealtime((evt) => {
    if (['inventory:updated', 'order:updated', 'branch:updated', 'focus:revalidate'].includes(evt)) {
      loadOverview();
    }
  });

  if (loading && !data) {
    return (
      <div className="space-y-5 max-w-7xl mx-auto">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
        <SkeletonCard className="h-64" />
      </div>
    );
  }

  const m = data?.metrics || {};
  const recentOrders = data?.recentOrders || [];
  const alerts = data?.alerts || [];
  const branches = data?.branches || [];

  const cards = [
    { label: 'Active branches', value: m.activeBranches || 0, sub: `${m.totalBranches || 0} total carts`, icon: Store, bg: 'bg-waffle-100 text-caramel-brown' },
    { label: 'Raw material types', value: m.totalMaterials || 0, sub: 'Shared warehouse catalog', icon: Boxes, bg: 'bg-pistachio-green text-emerald-950' },
    { label: 'Pending orders', value: m.pendingOrders || 0, sub: 'Need approval or dispatch', icon: ClipboardList, bg: 'bg-ice-blue text-sky-950' },
    { label: 'Low-stock materials', value: m.lowStockCount || 0, sub: m.lowStockCount > 0 ? 'Attention needed' : 'All stocked up', icon: AlertTriangle, bg: 'bg-strawberry-pink text-rose-950' },
  ];

  return (
    <PageTransition className="space-y-6 max-w-7xl mx-auto">
      {/* 4 Primary Overview Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <div key={c.label} className="bg-milk-white rounded-[20px] border border-vanilla-300/80 p-5 shadow-soft">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-bold text-chocolate-500">{c.label}</span>
                <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${c.bg}`}>
                  <Icon className="w-4 h-4" />
                </div>
              </div>
              <div className="font-display font-bold text-3xl text-dark-chocolate">
                <AnimatedCounter value={c.value} />
              </div>
              <p className="text-xs text-chocolate-500 mt-1">{c.sub}</p>
            </div>
          );
        })}
      </section>

      {/* Quick Actions */}
      <section className="bg-milk-white rounded-[20px] border border-vanilla-300/80 p-4 flex flex-wrap items-center justify-between gap-3 shadow-soft">
        <span className="text-xs font-bold text-chocolate-600 px-1">Quick Actions</span>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => navigate('/admin/inventory?action=add-stock')}>
            <Plus className="w-3.5 h-3.5" />
            <span>Add Stock</span>
          </Button>
          <Button variant="outline" onClick={() => navigate('/admin/inventory?action=new-material')}>
            <Boxes className="w-3.5 h-3.5 text-caramel-brown" />
            <span>Add Ingredient</span>
          </Button>
          <Button variant="outline" onClick={() => navigate('/admin/branches?action=new')}>
            <Store className="w-3.5 h-3.5 text-caramel-brown" />
            <span>Create Branch</span>
          </Button>
          <Button variant="outline" onClick={() => navigate('/admin/orders')}>
            <ClipboardList className="w-3.5 h-3.5 text-caramel-brown" />
            <span>Review Orders</span>
          </Button>
        </div>
      </section>

      {/* Bento Main Row: Recent Orders + Inventory Alerts */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Recent Orders Table */}
        <section className="xl:col-span-8 bg-milk-white rounded-[20px] border border-vanilla-300/80 shadow-soft overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-vanilla-200 flex items-center justify-between">
            <div>
              <h2 className="font-display font-bold text-base text-dark-chocolate">Recent Branch Orders</h2>
              <p className="text-xs text-chocolate-500">Incoming orders reserve central stock automatically</p>
            </div>
            <button
              onClick={() => navigate('/admin/orders')}
              className="text-xs font-bold text-caramel-brown hover:underline flex items-center space-x-1"
            >
              <span>All orders</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-vanilla-100 text-chocolate-600 font-bold">
                <tr>
                  <th className="px-4 py-3">Order ID</th>
                  <th className="px-4 py-3">Branch</th>
                  <th className="px-4 py-3">Ordered Materials</th>
                  <th className="px-4 py-3">Date &amp; Time</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-vanilla-200">
                {recentOrders.map((o: any) => (
                  <tr key={o.id} className="hover:bg-vanilla-100/40">
                    <td className="px-4 py-3 font-bold text-dark-chocolate whitespace-nowrap">
                      <span>{o.order_number}</span>
                      {o.status === 'Order Placed' && (
                        <span className="ml-1.5 px-1.5 py-0.5 rounded bg-waffle-yellow text-dark-chocolate text-[10px] font-extrabold">
                          NEW
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-semibold text-dark-chocolate block">{o.branch_name}</span>
                      <span className="text-[10px] text-chocolate-400">{o.branch_code}</span>
                    </td>
                    <td className="px-4 py-3 text-chocolate-600 max-w-[230px] truncate">
                      {o.items.map((it: any) => `${it.material_name_snapshot} (${it.quantity} ${it.unit_snapshot})`).join(', ')}
                    </td>
                    <td className="px-4 py-3 text-chocolate-500 whitespace-nowrap">
                      {new Date(o.created_at).toLocaleString()}
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={orderTone(o.status)}>{o.status}</Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button size="sm" variant="outline" onClick={() => navigate(`/admin/orders?orderId=${o.id}`)}>
                        View Order
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Inventory Alerts */}
        <section className="xl:col-span-4 bg-milk-white rounded-[20px] border border-vanilla-300/80 p-5 shadow-soft flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="font-display font-bold text-base text-dark-chocolate">Inventory Alerts</h2>
              <p className="text-xs text-chocolate-500">Low or out-of-stock materials</p>
            </div>
            <Badge tone={alerts.length > 0 ? 'red' : 'green'}>{alerts.length}</Badge>
          </div>

          {alerts.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-8 text-center space-y-2">
              <div className="w-20 h-20 rounded-2xl overflow-hidden bg-vanilla-100 p-1.5">
                <BrandIllustration name="delivery-success" className="w-full h-full" />
              </div>
              <p className="text-xs font-bold text-dark-chocolate">All stocked up.</p>
              <p className="text-[11px] text-chocolate-500">Every ingredient is above its minimum threshold.</p>
            </div>
          ) : (
            <div className="space-y-2.5 overflow-y-auto max-h-[360px] pr-1">
              {alerts.map((a: any) => (
                <div key={a.id} className="p-3 rounded-2xl bg-vanilla-100/70 border border-vanilla-200 flex items-center justify-between gap-2.5">
                  <div className="flex items-center space-x-2.5 min-w-0">
                    <div className="w-11 h-11 rounded-xl bg-milk-white border border-vanilla-200 p-1 shrink-0 overflow-hidden">
                      <BrandIllustration name={a.image_path} alt={a.name} className="w-full h-full rounded-lg" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-dark-chocolate truncate">{a.name}</p>
                      <p className={`text-[11px] font-extrabold tabular-nums ${a.available_quantity <= 0 ? 'text-rose-700' : 'text-caramel-brown'}`}>
                        {a.available_quantity <= 0 ? 'Out of Stock' : `${a.available_quantity} ${a.unit} left`}
                      </p>
                      <p className="text-[10px] text-chocolate-400">Threshold: {a.low_stock_threshold} {a.unit}</p>
                    </div>
                  </div>
                  <Button size="sm" onClick={() => navigate(`/admin/inventory?addStockId=${a.id}`)}>
                    Add Stock
                  </Button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Branch Overview */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display font-bold text-lg text-dark-chocolate">Branch Overview</h2>
            <p className="text-xs text-chocolate-500">All Waffle &amp; Whisk carts connected to central inventory</p>
          </div>
          <button
            onClick={() => navigate('/admin/branches')}
            className="text-xs font-bold text-caramel-brown hover:underline flex items-center space-x-1"
          >
            <span>Manage branches</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {branches.map((b: any) => (
            <div key={b.id} className="bg-milk-white rounded-[20px] border border-vanilla-300/80 p-4 shadow-soft space-y-3 flex flex-col justify-between">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center space-x-2.5 min-w-0">
                  <div className="w-12 h-12 rounded-2xl bg-vanilla-100 border border-vanilla-200 p-1 shrink-0 overflow-hidden">
                    <BrandIllustration name="food-cart" alt={b.name} className="w-full h-full rounded-xl" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[10px] font-extrabold text-caramel-brown">{b.branch_code}</span>
                    <h3 className="font-bold text-sm text-dark-chocolate truncate">{b.name}</h3>
                    <p className="text-[11px] text-chocolate-400 truncate">{b.location}</p>
                  </div>
                </div>
                <Badge tone={b.status === 'Active' ? 'green' : 'red'}>{b.status}</Badge>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs bg-vanilla-100/70 rounded-xl p-2.5">
                <div>
                  <span className="text-[10px] text-chocolate-400 block">Pending orders</span>
                  <span className="font-extrabold text-dark-chocolate tabular-nums">{b.pending_orders || 0}</span>
                </div>
                <div>
                  <span className="text-[10px] text-chocolate-400 block">Last order</span>
                  <span className="font-bold text-chocolate-700 truncate block">
                    {b.last_order_date ? new Date(b.last_order_date).toLocaleDateString() : 'None yet'}
                  </span>
                </div>
              </div>

              <Button variant="outline" size="sm" className="w-full" onClick={() => navigate(`/admin/branches/${b.id}`)}>
                View Branch
              </Button>
            </div>
          ))}
        </div>
      </section>
    </PageTransition>
  );
};

export default AdminOverview;
