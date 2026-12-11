import { useState } from "react";
import {
  NavLink,
  Outlet,
  useNavigate,
  Link,
  useLocation,
} from "react-router-dom";
import {
  LayoutDashboard,
  Store,
  FileText,
  Images,
  MapPin,
  Clock,
  ScrollText,
  ListOrdered,
  Scissors,
  Tag,
  Users,
  CreditCard,
  Wallet,
  Star,
  Bell,
  Settings,
  LogOut,
  Menu,
  X,
  User,
  MessageSquareWarning,
  CalendarClock,
  ChevronDown,
} from "lucide-react";
import { useAuth } from "../hooks/useAuth";
import { useOwner } from "../hooks/useOwnerStore";
import { StatusBadge, Empty } from "../components/common/ui";
import { hasPermission } from "../utils/coOwnerPermissions";

const groupsWithPermissions = [
  {
    id: "overview",
    label: "Overview",
    Icon: LayoutDashboard,
    items: [
      ["/shop", "Dashboard", LayoutDashboard, true, null],
      ["/shop/shop", "Shop Overview", Store, true, "manage_profile"],
    ],
  },
  {
    id: "shop-profile",
    label: "Shop profile",
    Icon: Store,
    items: [
      ["/shop/shop/details", "Shop Details", FileText, false, "manage_profile"],
      ["/shop/shop/photos", "Photos", Images, false, "manage_profile"],
      ["/shop/shop/location", "Location", MapPin, false, "manage_profile"],
      ["/shop/shop/hours", "Opening Hours", Clock, false, "manage_hours"],
      ["/shop/shop/policies", "Policies", ScrollText, false, "manage_profile"],
    ],
  },
  {
    id: "operations",
    label: "Operations",
    Icon: ListOrdered,
    items: [
      ["/shop/queue", "Queue", ListOrdered, false, "manage_queue"],
      ["/shop/prebookings", "Prebookings", CalendarClock, false, "manage_queue"],
      ["/shop/barbers", "Barbers", Scissors, false, "manage_barbers"],
      ["/shop/services", "Services", Tag, false, "manage_services"],
    ],
  },
  {
    id: "business",
    label: "Business",
    Icon: Wallet,
    items: [
      ["/shop/customers", "Customers", Users, false, "view_analytics"],
      ["/shop/payments", "Payments", CreditCard, false, "view_analytics"],
      ["/shop/earnings", "Earnings", Wallet, false, "view_analytics"],
      ["/shop/reviews", "Reviews", Star, false, "view_analytics"],
      ["/shop/complaints", "Complaints", MessageSquareWarning, false, null],
    ],
  },
  {
    id: "support-settings",
    label: "Support & settings",
    Icon: Bell,
    items: [
      ["/shop/notifications", "Notifications", Bell, false, null],
      ["/shop/settings", "Settings", Settings, false, null, "manage_upi"],
    ],
  },
];

export default function ShopLayout() {
  const [drawer, setDrawer] = useState(false);
  const nav = useNavigate();
  const { pathname } = useLocation();
  const { logout, user } = useAuth();
  const { shop, notifications } = useOwner();
  const isCoOwner = user?.role === "co_owner";

  const allowedGroups = groupsWithPermissions
    .map((group) => ({
      ...group,
      items: group.items.filter(([, , , , perm, gate]) => {
        if (perm && !hasPermission(user, perm)) return false;
        if (gate === "manage_upi" && isCoOwner && !hasPermission(user, gate))
          return false;
        return true;
      }),
    }))
    .filter((group) => group.items.length > 0);
  const activeGroupId = allowedGroups.find((group) =>
    group.items.some(([to, , , end]) =>
      end
        ? pathname === to
        : pathname === to || pathname.startsWith(`${to}/`),
    ),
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
    <div className="shop-sidebar flex flex-col h-full py-6 overflow-y-auto">
      <div className="sidebar-brand-lockup px-6 mb-1">
        <img
          src="/assets/barber-queue-logo-inverse.svg"
          alt="Barber Queue"
          className="sidebar-brand-logo"
        />
      </div>
      <div className="label !text-brass px-6 mb-6">
        {isCoOwner ? `${user?.title || "Co-Owner"}` : "Shop dashboard"}
      </div>
      <nav className="shop-sidebar-nav flex-1" aria-label="Shop dashboard">
        {allowedGroups.map(({ id, label, Icon, items }) => {
          const isOpen = expandedGroup === id;
          const isActive = activeGroupId === id;
          const submenuId = `shop-nav-${id}`;
          return (
            <div key={id} className="shop-nav-group">
              <button
                type="button"
                className={`shop-nav-trigger ${isActive ? "is-active" : ""}`}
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
                  className={`shop-nav-chevron ${isOpen ? "is-open" : ""}`}
                  size={15}
                  aria-hidden="true"
                />
              </button>
              <div
                id={submenuId}
                className={`shop-nav-submenu ${isOpen ? "is-open" : ""}`}
                aria-hidden={!isOpen}
                inert={!isOpen}
              >
                <div className="shop-nav-submenu-inner">
                  {items.map(([to, itemLabel, ItemIcon, end]) => (
                    <NavLink
                      key={to}
                      to={to}
                      end={end}
                      onClick={() => setDrawer(false)}
                      className={({ isActive: itemIsActive }) =>
                        `shop-nav-link ${itemIsActive ? "is-active" : ""}`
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
      <button
        onClick={out}
        className="flex items-center gap-3 px-6 py-2 text-sm text-cream/80 hover:bg-sidehover hover:text-cream"
      >
        <LogOut size={16} />
        Logout
      </button>
    </div>
  );
  if (!shop)
    return (
      <Empty
        title="Shop session not found"
        text="Please sign in again with this shop or co-owner's credentials."
        action={
          <Link to="/shop-sign-in" className="btn mt-4">
            Shop sign in
          </Link>
        }
      />
    );
  const label =
    {
      pending: "Pending",
      approved: "Approved",
      rejected: "Rejected",
      suspended: "Suspended",
    }[shop.status] || shop.status;
  const blocked = shop.status !== "approved";
  return (
    <div className="md:flex min-h-screen">
      <aside className="hidden md:block w-64 bg-side sticky top-0 h-screen shrink-0">
        {side}
      </aside>
      {drawer && (
        <div className="md:hidden fixed inset-0 z-40 flex">
          <div className="w-72 bg-side">{side}</div>
          <div
            className="flex-1 bg-black/70"
            onClick={() => setDrawer(false)}
          />
        </div>
      )}
      <div className="flex-1 min-w-0">
        <header className="flex items-center justify-between gap-3 px-5 md:px-8 py-4 border-b border-khaki sticky top-0 bg-mist z-30">
          <div className="flex items-center gap-3">
            <button
              className="md:hidden"
              onClick={() => setDrawer(!drawer)}
              aria-label="Menu"
            >
              {drawer ? <X /> : <Menu />}
            </button>
            <div>
              <div className="label">
                {isCoOwner
                  ? `Signed in as ${user?.title || "Co-Owner"}`
                  : "Signed in as shop"}
              </div>
              <div className="font-serif text-xl leading-tight">
                {shop.name}
              </div>
            </div>
            {isCoOwner && (
              <span className="text-xs font-medium uppercase px-2 py-0.5 rounded bg-brass/20 text-brass border border-brass/40">
                {user?.name}
              </span>
            )}
            <StatusBadge s={label} />
          </div>
          <div className="flex items-center gap-4">
            <Link
              to="/shop/notifications"
              className="relative"
              aria-label="Notifications"
            >
              <Bell size={20} />
              <span className="absolute -top-1 -right-1 bg-brass text-[10px] text-[#1C1713] rounded-full w-4 h-4 grid place-items-center">
                {notifications.length}
              </span>
            </Link>
            <span className="w-8 h-8 rounded-full bg-side text-cream grid place-items-center">
              <User size={16} />
            </span>
          </div>
        </header>
        {shop.status === "pending" && (
          <div className="bg-brass/15 text-sm px-5 md:px-8 py-2">
            This shop is pending admin approval. Operational dashboard access
            will remain locked.
          </div>
        )}
        {shop.status === "suspended" && (
          <div className="bg-rose/15 text-rose text-sm px-5 md:px-8 py-2">
            This shop is suspended and operational access is locked.
          </div>
        )}
        <main className="px-5 md:px-8 py-8 pb-16 max-w-6xl fade">
          {blocked ? (
            <Empty
              title={`Shop ${label.toLowerCase()}`}
              text="This shop dashboard is unavailable until the shop is approved and active."
              action={
                <button className="btn mt-4" onClick={out}>
                  Sign out
                </button>
              }
            />
          ) : (
            <Outlet />
          )}
        </main>
      </div>
    </div>
  );
}
