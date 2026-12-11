import { useState } from "react";
import {
  NavLink,
  Outlet,
  useLocation,
  useNavigate,
  Link,
} from "react-router-dom";
import {
  LayoutDashboard,
  Store,
  Users,
  Scissors,
  CreditCard,
  RotateCcw,
  MessageSquareWarning,
  Star,
  Bell,
  ShieldCheck,
  Settings,
  LogOut,
  Menu,
  X,
  UserCheck,
  ChevronDown,
} from "lucide-react";
import { useAuth } from "../hooks/useAuth";

const groups = [
  {
    id: "shop-management",
    label: "Shop Management",
    Icon: Store,
    items: [
      ["/admin/approvals", "Shop Approvals", UserCheck],
      ["/admin/shops", "All Shops", Store],
    ],
  },
  {
    id: "people",
    label: "People",
    Icon: Users,
    items: [
      ["/admin/owners", "Owners", Users],
      ["/admin/customers", "Customers", Users],
      ["/admin/barbers", "Barbers", Scissors],
    ],
  },
  {
    id: "commerce",
    label: "Commerce",
    Icon: CreditCard,
    items: [
      ["/admin/payments", "Payments", CreditCard],
      ["/admin/refunds", "Refunds", RotateCcw],
    ],
  },
  {
    id: "trust-engagement",
    label: "Trust & Engagement",
    Icon: MessageSquareWarning,
    items: [
      ["/admin/complaints", "Complaints", MessageSquareWarning],
      ["/admin/reviews", "Reviews", Star],
      ["/admin/notifications", "Messages", Bell],
    ],
  },
  {
    id: "system",
    label: "System",
    Icon: Settings,
    items: [
      ["/admin/security", "Security", ShieldCheck],
      ["/admin/settings", "Settings", Settings],
    ],
  },
];

export default function AdminLayout() {
  const [drawer, setDrawer] = useState(false);
  const nav = useNavigate();
  const { pathname } = useLocation();
  const { logout } = useAuth();
  const activeGroupId = groups.find((group) =>
    group.items.some(([to]) => pathname === to || pathname.startsWith(`${to}/`)),
  )?.id;
  const [navExpansion, setNavExpansion] = useState(() => ({
    pathname,
    groupId: activeGroupId,
  }));
  const expandedGroup =
    navExpansion.pathname === pathname ? navExpansion.groupId : activeGroupId;
  const out = () => {
    logout();
    nav("/");
  };
  const side = (
    <div className="admin-sidebar flex flex-col h-full py-6">
      <div className="sidebar-brand-lockup px-6 mb-1">
        <img
          src="/assets/barber-queue-logo-inverse.svg"
          alt="Barber Queue"
          className="sidebar-brand-logo"
        />
      </div>
      <div className="label !text-brass px-6 mb-6">Administrator</div>
      <nav className="admin-sidebar-nav" aria-label="Admin dashboard">
        <NavLink
          to="/admin"
          end
          onClick={() => setDrawer(false)}
          className={({ isActive }) =>
            `admin-dashboard-link ${isActive ? "is-active" : ""}`
          }
        >
          <LayoutDashboard size={17} aria-hidden="true" />
          <span>Dashboard</span>
        </NavLink>
        {groups.map(({ id, label, Icon, items }) => {
          const isOpen = expandedGroup === id;
          const isActive = activeGroupId === id;
          const submenuId = `admin-nav-${id}`;
          return (
            <div key={id} className="admin-nav-group">
              <button
                type="button"
                className={`admin-nav-trigger ${isActive ? "is-active" : ""}`}
                aria-expanded={isOpen}
                aria-controls={submenuId}
                onClick={() =>
                  setNavExpansion({
                    pathname,
                    groupId: isOpen ? null : id,
                  })
                }
              >
                <Icon size={17} aria-hidden="true" />
                <span>{label}</span>
                <ChevronDown
                  className={`admin-nav-chevron ${isOpen ? "is-open" : ""}`}
                  size={15}
                  aria-hidden="true"
                />
              </button>
              <div
                id={submenuId}
                className={`admin-nav-submenu ${isOpen ? "is-open" : ""}`}
                aria-hidden={!isOpen}
                inert={!isOpen}
              >
                <div className="admin-nav-submenu-inner">
                  {items.map(([to, itemLabel, ItemIcon, end]) => (
                    <NavLink
                      key={to}
                      to={to}
                      end={end}
                      onClick={() => setDrawer(false)}
                      className={({ isActive: itemIsActive }) =>
                        `admin-nav-link ${itemIsActive ? "is-active" : ""}`
                      }
                    >
                      <ItemIcon size={15} aria-hidden="true" />
                      <span>{itemLabel}</span>
                    </NavLink>
                  ))}
                </div>
              </div>
            </div>
          );
        })}
      </nav>
      <div className="admin-sidebar-footer">
        <button type="button" className="admin-sidebar-logout" onClick={out}>
          <LogOut size={16} aria-hidden="true" />
          Logout
        </button>
      </div>
    </div>
  );
  return (
    <div className="md:flex min-h-screen">
      <aside className="hidden md:block w-64 bg-side sticky top-0 h-screen shrink-0">
        {side}
      </aside>
      {drawer && (
        <div className="md:hidden fixed inset-0 z-40 flex">
          <div className="w-72 h-full bg-side">{side}</div>
          <div
            className="flex-1 bg-black/70"
            onClick={() => setDrawer(false)}
          />
        </div>
      )}
      <div className="flex-1 min-w-0">
        <header className="flex items-center justify-between px-5 md:px-8 py-4 border-b border-khaki sticky top-0 bg-mist z-30">
          <div className="flex items-center gap-3">
            <button
              className="md:hidden"
              onClick={() => setDrawer(!drawer)}
              aria-label="Menu"
            >
              {drawer ? <X /> : <Menu />}
            </button>
            <div>
              <div className="label">Platform administration</div>
              <div className="font-serif text-xl">Control Center</div>
            </div>
          </div>
          <div className="flex items-center gap-2 text-sm">
            <span className="w-8 h-8 rounded-full bg-side text-cream grid place-items-center">
              <ShieldCheck size={16} />
            </span>
            <span className="hidden md:inline">Admin</span>
          </div>
        </header>
        <main className="px-5 md:px-8 py-8 pb-16 max-w-7xl fade">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
