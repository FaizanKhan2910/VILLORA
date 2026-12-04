import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Building2,
  FileCheck2,
  History,
  Home,
  Layers,
  LayoutDashboard,
  LogOut,
  MapPin,
  Package,
  RefreshCw,
  ShoppingBag,
  Store,
  Truck,
  Users,
  Wallet,
} from 'lucide-react';
import { HalliSantheLoader } from '../components/HalliSantheLoader';
import {
  fetchAdminAuditLogs,
  fetchAdminCatalogue,
  fetchAdminComplaints,
  fetchAdminDeliveriesSettlements,
  fetchAdminOrders,
  fetchAdminOverview,
  fetchAdminPools,
  fetchAdminShgs,
  fetchAdminSuppliers,
  fetchAdminVillagesVerifiers,
  fetchAdminWalletOversight,
  type AdminAuditLogsResponse,
  type AdminComplaintItem,
  type AdminDeliveriesSettlements,
  type AdminOrderItem,
  type AdminOverviewResponse,
  type AdminPoolItem,
  type AdminProductItem,
  type AdminShgItem,
  type AdminSupplierItem,
  type AdminVillagesVerifiers,
  type AdminWalletOversight,
} from '../lib/adminApi';
import { getAuthUser, logoutSession } from '../lib/onboardingApi';
import {
  AdminAuditLogsSection,
  AdminComplaintsSection,
  AdminDeliveriesSettlementsSection,
  AdminReportsSection,
  AdminVillagesVerifiersSection,
  AdminWalletSection,
} from '../components/admin/AdminFinanceAndGovernanceSections';
import {
  AdminCatalogueSection,
  AdminHouseholdsSection,
  AdminOrdersSection,
  AdminOverviewSection,
  AdminPoolsSection,
  AdminShgsSection,
  AdminSuppliersSection,
  type AdminSectionKey,
} from '../components/admin/AdminOperationsSections';
import { BrandLogo } from '../components/BrandLogo';
import '../styles/admin.css';

interface AdminDashboardPageProps {
  onNavigate: (to: string) => void;
}

const NAV_ITEMS: Array<{ key: AdminSectionKey; label: string; icon: typeof LayoutDashboard }> = [
  { key: 'overview', label: 'Overview', icon: LayoutDashboard },
  { key: 'households', label: 'Households & Villagers', icon: Users },
  { key: 'shgs', label: 'SHG Management', icon: Building2 },
  { key: 'suppliers', label: 'Suppliers', icon: Store },
  { key: 'catalogue', label: 'Product Catalogue', icon: Package },
  { key: 'pools', label: 'Pool Monitoring', icon: Layers },
  { key: 'orders', label: 'Orders', icon: ShoppingBag },
  { key: 'wallet', label: 'Wallet & Transactions', icon: Wallet },
  { key: 'deliveries', label: 'Deliveries & Settlements', icon: Truck },
  { key: 'complaints', label: 'Complaints & Disputes', icon: AlertTriangle },
  { key: 'villages', label: 'Villages & Verifiers', icon: MapPin },
  { key: 'reports', label: 'Reports & Analytics', icon: BarChart3 },
  { key: 'audit', label: 'Audit Logs', icon: History },
];

export function AdminDashboardPage({ onNavigate }: AdminDashboardPageProps) {
  const user = getAuthUser();
  const [section, setSection] = useState<AdminSectionKey>('overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [shgs, setShgs] = useState<AdminShgItem[]>([]);
  const [suppliers, setSuppliers] = useState<AdminSupplierItem[]>([]);
  const [catalogue, setCatalogue] = useState<AdminProductItem[]>([]);
  const [pools, setPools] = useState<AdminPoolItem[]>([]);
  const [orders, setOrders] = useState<AdminOrderItem[]>([]);
  const [walletData, setWalletData] = useState<AdminWalletOversight | null>(null);
  const [delivData, setDelivData] = useState<AdminDeliveriesSettlements | null>(null);
  const [complaints, setComplaints] = useState<AdminComplaintItem[]>([]);
  const [villagesData, setVillagesData] = useState<AdminVillagesVerifiers | null>(null);
  const [auditData, setAuditData] = useState<AdminAuditLogsResponse | null>(null);

  const handleFeedback = useCallback((msg: string, isErr = false) => {
    if (isErr) {
      setError(msg);
      setNotice(null);
    } else {
      setNotice(msg);
      setError(null);
    }
  }, []);

  const loadSection = useCallback(async (target: AdminSectionKey) => {
    setLoading(true);
    setError(null);
    try {
      if (target === 'overview' || target === 'reports') {
        setOverview(await fetchAdminOverview());
      } else if (target === 'shgs') {
        setShgs((await fetchAdminShgs()).shgs);
      } else if (target === 'suppliers') {
        setSuppliers((await fetchAdminSuppliers()).suppliers);
      } else if (target === 'catalogue') {
        setCatalogue((await fetchAdminCatalogue()).products);
      } else if (target === 'pools') {
        setPools((await fetchAdminPools()).pools);
      } else if (target === 'orders') {
        setOrders((await fetchAdminOrders()).orders);
      } else if (target === 'wallet') {
        setWalletData(await fetchAdminWalletOversight());
      } else if (target === 'deliveries') {
        setDelivData(await fetchAdminDeliveriesSettlements());
      } else if (target === 'complaints') {
        setComplaints((await fetchAdminComplaints()).complaints);
      } else if (target === 'villages') {
        setVillagesData(await fetchAdminVillagesVerifiers());
      } else if (target === 'audit') {
        setAuditData(await fetchAdminAuditLogs());
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load admin data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSection(section);
  }, [loadSection, section]);

  const activeNav = NAV_ITEMS.find((n) => n.key === section) || NAV_ITEMS[0];

  const handleLogout = async () => {
    await logoutSession();
    onNavigate('/login');
  };

  return (
    <div className="admin-shell">
      <aside className="admin-sidebar" aria-label="Admin Navigation">
        <div className="admin-brand" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <BrandLogo size={36} />
          <div>
            <div className="admin-brand-title">Halli Santhe Admin</div>
            <div className="admin-brand-sub">Platform Operations &amp; Governance</div>
          </div>
        </div>

        <nav className="admin-nav">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.key}
                type="button"
                className={`admin-nav-btn${section === item.key ? ' active' : ''}`}
                onClick={() => {
                  setNotice(null);
                  setSection(item.key);
                }}
              >
                <Icon size={16} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="admin-sidebar-foot">
          <div style={{ fontWeight: 600 }}>{user?.name || 'Administrator'}</div>
          <div style={{ color: '#cbd5e1', fontSize: '0.75rem', marginBottom: 10 }}>
            {user?.role || 'ADMIN'} · {user?.phone}
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" onClick={() => onNavigate('/')}>
              <Home size={13} /> Home
            </button>
            <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" onClick={() => void handleLogout()}>
              <LogOut size={13} /> Logout
            </button>
          </div>
        </div>
      </aside>

      <div className="admin-main">
        <header className="admin-topbar">
          <div>
            <div style={{ fontSize: '0.76rem', color: '#64748b' }}>Halli Santhe / Admin / {activeNav.label}</div>
            <h1 style={{ margin: '2px 0 0', fontSize: '1.25rem', color: '#143625' }}>{activeNav.label}</h1>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" onClick={() => onNavigate('/verifier')}>
              <FileCheck2 size={14} /> Verification Portal
            </button>
            <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" onClick={() => void loadSection(section)} disabled={loading}>
              <RefreshCw size={14} /> Refresh
            </button>
          </div>
        </header>

        <main className="admin-content">
          {error && (
            <div className="admin-card" style={{ background: '#fef2f2', borderColor: '#fecaca', color: '#991b1b' }} role="alert">
              {error}
            </div>
          )}
          {notice && (
            <div className="admin-card" style={{ background: '#f0fdf4', borderColor: '#bbf7d0', color: '#166534' }} role="status">
              {notice}
            </div>
          )}

          {loading && !overview && section === 'overview' ? (
            <HalliSantheLoader fullScreen={false} subtitle="LOADING PLATFORM OVERVIEW" />
          ) : (
            <>
              {section === 'overview' && overview && (
                <AdminOverviewSection overview={overview} onSelectSection={setSection} />
              )}
              {section === 'households' && <AdminHouseholdsSection onFeedback={handleFeedback} />}
              {section === 'shgs' && (
                <AdminShgsSection shgs={shgs} onReload={() => loadSection('shgs')} onFeedback={handleFeedback} />
              )}
              {section === 'suppliers' && (
                <AdminSuppliersSection suppliers={suppliers} onReload={() => loadSection('suppliers')} onFeedback={handleFeedback} />
              )}
              {section === 'catalogue' && (
                <AdminCatalogueSection products={catalogue} onReload={() => loadSection('catalogue')} onFeedback={handleFeedback} />
              )}
              {section === 'pools' && <AdminPoolsSection pools={pools} onFeedback={handleFeedback} />}
              {section === 'orders' && <AdminOrdersSection orders={orders} />}
              {section === 'wallet' && walletData && <AdminWalletSection data={walletData} />}
              {section === 'deliveries' && delivData && <AdminDeliveriesSettlementsSection data={delivData} />}
              {section === 'complaints' && (
                <AdminComplaintsSection complaints={complaints} onReload={() => loadSection('complaints')} onFeedback={handleFeedback} />
              )}
              {section === 'villages' && villagesData && (
                <AdminVillagesVerifiersSection data={villagesData} onReload={() => loadSection('villages')} onFeedback={handleFeedback} />
              )}
              {section === 'reports' && overview && (
                <AdminReportsSection overview={overview} onFeedback={handleFeedback} />
              )}
              {section === 'audit' && auditData && <AdminAuditLogsSection data={auditData} />}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
