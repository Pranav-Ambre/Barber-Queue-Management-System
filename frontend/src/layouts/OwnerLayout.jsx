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
  FolderOpen,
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
  Layers3,
  MessageSquareWarning,
  RotateCcw,
  Sparkles,
  CalendarClock,
  ChevronDown,
} from "lucide-react";
import { useAuth } from "../hooks/useAuth";
import { useOwner } from "../hooks/useOwnerStore";
import { StatusBadge, Empty } from "../components/common/ui";
const groups = [
  {
    id: "dashboard",
    label: "Dashboard",
    Icon: LayoutDashboard,
    items: [["/owner", "Dashboard", LayoutDashboard, true]],
  },
  {
    id: "shop-management",
    label: "Shop Management",
    Icon: Store,
    items: [
      ["/owner/shops", "My Shops", FolderOpen],
      ["/owner/shop", "Shop Overview", Store, true],
      ["/owner/shop/details", "Shop Details", FileText],
      ["/owner/shop/photos", "Photos", Images],
      ["/owner/shop/location", "Location", MapPin],
      ["/owner/shop/hours", "Opening Hours", Clock],
      ["/owner/shop/policies", "Policies", ScrollText],
    ],
  },
  {
    id: "team-management",
    label: "Team Management",
    Icon: Users,
    items: [
      ["/owner/shop/co-owners", "Co-Owners & Staff", Users],
      ["/owner/barbers", "Barbers", Scissors],
    ],
  },
  {
    id: "operations",
    label: "Operations",
    Icon: ListOrdered,
    items: [
      ["/owner/queue", "Queue", ListOrdered],
      ["/owner/prebookings", "Prebookings", CalendarClock],
      ["/owner/services", "Services", Tag],
      ["/owner/all-services", "All Shop Services", Layers3],
    ],
  },
  {
    id: "business",
    label: "Business",
    Icon: Wallet,
    items: [
      ["/owner/customers", "Customers", Users],
      ["/owner/payments", "Payments", CreditCard],
      ["/owner/earnings", "Earnings", Wallet],
      ["/owner/reviews", "Reviews", Star],
      ["/owner/complaints", "Complaints", MessageSquareWarning],
      ["/owner/closure-resolutions", "Closure resolutions", RotateCcw],
    ],
  },
  {
    id: "more",
    label: "More",
    Icon: Sparkles,
    items: [
      ["/owner/schemes", "Schemes & Offers", Sparkles],
      ["/owner/notifications", "Notifications", Bell],
      ["/owner/settings", "Settings", Settings],
    ],
  },
];
const open_ok = [
  "/owner",
  "/owner/shops",
  "/owner/create-shop",
  "/owner/notifications",
  "/owner/settings",
  "/owner/profile",
  "/owner/all-services",
  "/owner/schemes",
];
export default function OwnerLayout() {
  const [drawer, setDrawer] = useState(false);
  const nav = useNavigate();
  const { pathname } = useLocation();
  const { logout } = useAuth();
  const { shop, owner, notifications, shops, currentShopId, selectShop } =
    useOwner();
  const activeGroupId = groups.find((group) =>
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
  const label = shop
    ? {
        pending: "Pending",
        approved: "Approved",
        rejected: "Rejected",
        suspended: "Suspended",
      }[shop.status] || null
    : null;
  const side = (
    <div className="owner-sidebar flex flex-col h-full py-6">
      <div className="sidebar-brand-lockup px-6 mb-1">
        <img
          src="/assets/barber-queue-logo-inverse.svg"
          alt="Barber Queue"
          className="sidebar-brand-logo"
        />
      </div>
      <div className="label !text-brass px-6 mb-6">Owner</div>
      <nav className="owner-sidebar-nav" aria-label="Owner dashboard">
        {groups.map(({ id, label, Icon, items }) => {
          const isOpen = expandedGroup === id;
          const isActive = activeGroupId === id;
          const submenuId = `owner-nav-${id}`;
          return (
            <div key={id} className="owner-nav-group">
              <button
                type="button"
                className={`owner-nav-trigger ${isActive ? "is-active" : ""}`}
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
                  className={`owner-nav-chevron ${isOpen ? "is-open" : ""}`}
                  size={15}
                  aria-hidden="true"
                />
              </button>
              <div
                id={submenuId}
                className={`owner-nav-submenu ${isOpen ? "is-open" : ""}`}
                aria-hidden={!isOpen}
                inert={!isOpen}
              >
                <div className="owner-nav-submenu-inner">
                  {items.map(([to, itemLabel, ItemIcon, end]) => (
                    <NavLink
                      key={to}
                      to={to}
                      end={end}
                      onClick={() => setDrawer(false)}
                      className={({ isActive: itemIsActive }) =>
                        `owner-nav-link ${itemIsActive ? "is-active" : ""}`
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
      <div className="owner-sidebar-footer">
        <button type="button" className="owner-sidebar-logout" onClick={out}>
          <LogOut size={16} />
          Logout
        </button>
      </div>
    </div>
  );
  const blocked = !shop && !open_ok.includes(pathname);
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
              <div className="label">Current shop</div>
              {shops.filter((s) => s.ownerId === owner?.id).length > 0 ? (
                <select name="currentShopId" aria-label="Current shop id"
                  className="bg-transparent border-0 p-0 pr-8 font-serif text-xl leading-tight focus:ring-0"
                  value={currentShopId}
                  onChange={(e) => selectShop(e.target.value)}
                >
                  {shops
                    .filter((s) => s.ownerId === owner?.id)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                </select>
              ) : (
                <div className="font-serif text-xl leading-tight">
                  No shop yet
                </div>
              )}
            </div>
            {label && <StatusBadge s={label} />}
          </div>
          <div className="flex items-center gap-4">
            <Link
              to="/owner/notifications"
              className="relative"
              aria-label="Notifications"
            >
              <Bell size={20} />
              <span className="absolute -top-1 -right-1 bg-brass text-[10px] text-[#1C1713] rounded-full w-4 h-4 grid place-items-center">
                {notifications.length}
              </span>
            </Link>
            <Link
              to="/owner/profile"
              className="flex items-center gap-2 text-sm"
            >
              <span className="w-8 h-8 rounded-full bg-side text-cream grid place-items-center">
                <User size={16} />
              </span>
              <span className="hidden md:inline">{owner?.name || "Owner"}</span>
            </Link>
          </div>
        </header>
        {shop?.status === "pending" && (
          <div className="bg-brass/15 text-sm px-5 md:px-8 py-2">
            Your shop is pending admin approval and is not visible to customers
            yet.
          </div>
        )}
        {shop?.status === "rejected" && (
          <div className="bg-rose/15 text-rose text-sm px-5 md:px-8 py-2">
            Your shop was rejected. Open My Shops to review the Admin feedback
            and resubmit.
          </div>
        )}
        {shop?.status === "suspended" && (
          <div className="bg-rose/15 text-rose text-sm px-5 md:px-8 py-2">
            Your shop is suspended and hidden from customers. Contact support.
          </div>
        )}
        <main className="px-5 md:px-8 py-8 pb-16 max-w-6xl fade">
          {blocked ? (
            <Empty
              title="No shop created"
              text="Create your shop to use this section."
              action={
                <Link to="/owner/create-shop" className="btn mt-4">
                  Create your shop
                </Link>
              }
            />
          ) : (
            <>
            {shop?.suspension && (
              <div className="border border-rose p-4 mb-6 text-sm" role="alert">
                <b>This shop is suspended by the administrators.</b>{" "}
                {shop.suspension.permanent
                  ? "Only an administrator can lift this suspension."
                  : `It reopens automatically on ${new Date(shop.suspension.until).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}.`}
                {shop.suspension.reason ? ` Reason: ${shop.suspension.reason}` : ""}
              </div>
            )}
            <Outlet />
            </>
          )}
        </main>
      </div>
    </div>
  );
}
