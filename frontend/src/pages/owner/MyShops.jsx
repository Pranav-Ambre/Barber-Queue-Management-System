import { Link, useNavigate } from "react-router-dom";
import { useState } from "react";
import {
  Plus,
  MapPin,
  Clock,
  Trash2,
  MessageSquareText,
  Users,
  CalendarDays,
  Store,
} from "lucide-react";
import { useOwner } from "../../hooks/useOwnerStore";
import {
  PageHead,
  StatusBadge,
  Empty,
  Modal,
} from "../../components/common/ui";
import useConfirmDialog from "../../components/common/useConfirmDialog";

export default function MyShops() {
  const nav = useNavigate();
  const {
    shops,
    owner,
    currentShopId,
    selectShop,
    deleteShop,
    shopsLoading,
    shopLoadError,
  } = useOwner();
  const [reasonShop, setReasonShop] = useState(null);
  const { confirm, dialog: confirmationDialog } = useConfirmDialog();
  const mine = shops.filter((s) => s.ownerId === owner?.id);
  const openShop = (id, path = "/owner/shop") => {
    selectShop(id);
    nav(path);
  };
  const removeShop = async (shop) => {
    const ok = await confirm(
      `Delete "${shop.name}"? This removes the shop and its mock operational data from this Owner account.`,
      { title: "Delete this shop?", confirmLabel: "Delete shop" },
    );
    if (!ok) return;
    deleteShop(shop.id);
    if (currentShopId === shop.id) nav("/owner/shops");
  };
  if (shopsLoading)
    return (
      <>
        <PageHead
          title="My Shops"
          sub="Loading your shops from the database..."
        />
        <div className="border border-khaki p-8">
          <p>Please wait...</p>
        </div>
      </>
    );
  if (shopLoadError)
    return (
      <>
        <PageHead title="My Shops" sub="Could not load shop data." />
        <div className="border border-rose p-8">
          <p className="text-rose">{shopLoadError}</p>
          <button className="btn mt-4" onClick={() => window.location.reload()}>
            Retry
          </button>
        </div>
      </>
    );
  return (
    <div className="my-shops-page">
      {confirmationDialog}
      <header className="my-shops-head">
        <div className="my-shops-heading">
          <span className="my-shops-eyebrow">Shop portfolio</span>
          <h1>My Shops</h1>
          <p>
            Manage the shops you own, their teams, and day-to-day operations.
          </p>
        </div>
        <Link to="/owner/create-shop" className="btn my-shops-add">
          <Plus size={16} />
          Add New Shop
        </Link>
      </header>
      {!mine.length ? (
        <div className="my-shops-empty">
          <Empty
            title="No shops yet"
            text="Add your first shop and submit it for admin approval."
            action={
              <Link to="/owner/create-shop" className="btn mt-4">
                Add New Shop
              </Link>
            }
          />
        </div>
      ) : (
        <div className="my-shops-grid grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {mine.map((s) => (
            <article key={s.id} className="my-shop-card">
              <img
                src={
                  s.image || s.photos?.[0]?.url || "/img/shop-placeholder.svg"
                }
                alt=""
                className="my-shop-image"
              />
              <div className="my-shop-content">
                <div className="my-shop-title-row">
                  <div className="my-shop-title-copy">
                    <h2>{s.name}</h2>
                    <p className="my-shop-description">
                      {s.description || "A neighborhood barbershop"}
                    </p>
                  </div>
                  <span className={`my-shop-status my-shop-status-${s.status || "pending"}`}>
                    <StatusBadge
                      s={
                        {
                          pending: "Pending",
                          approved: "Approved",
                          rejected: "Rejected",
                          suspended: "Suspended",
                        }[s.status] || "Pending"
                      }
                    />
                  </span>
                </div>

                <div className="my-shop-details">
                  <p className="my-shop-detail my-shop-address">
                    <MapPin size={15} aria-hidden="true" />
                    <span>{s.address || "Address not added"}</span>
                  </p>
                  <p className="my-shop-detail">
                    <Clock size={15} aria-hidden="true" />
                    <span>
                      {typeof s.hours === "string"
                        ? s.hours
                        : `${s.hours?.open || ""} - ${s.hours?.close || ""}`}
                    </span>
                  </p>
                  <p className="my-shop-detail">
                    <Users size={15} aria-hidden="true" />
                    <span>
                      {s.coOwners?.length
                        ? `${s.coOwners.length} co-owner${s.coOwners.length === 1 ? "" : "s"} assigned`
                        : "No co-owners assigned"}
                    </span>
                  </p>
                </div>

                <div className="my-shop-actions">
                  {s.status === "rejected" ? (
                    <button
                      className="my-shop-primary"
                      onClick={() => openShop(s.id, "/owner/shop/details")}
                    >
                      Edit &amp; resubmit
                    </button>
                  ) : (
                    <button
                      className="my-shop-primary"
                      onClick={() => openShop(s.id)}
                    >
                      {s.status === "approved"
                        ? "Manage Shop"
                        : "View submission"}
                    </button>
                  )}

                  <div className="my-shop-secondary">
                    {currentShopId === s.id ? (
                      <span className="my-shop-selected">Selected shop</span>
                    ) : (
                      <button
                        className="my-shop-select"
                        onClick={() => openShop(s.id)}
                      >
                        <Store size={14} />
                        {s.status === "approved"
                          ? "Switch to this shop"
                          : "Select this shop"}
                      </button>
                    )}
                    <button
                      onClick={() => openShop(s.id, "/owner/shop/co-owners")}
                    >
                      <Users size={14} />
                      Co-Owners ({s.coOwners?.length || 0})
                    </button>
                    <button
                      onClick={() => openShop(s.id, "/owner/shop/hours")}
                    >
                      <CalendarDays size={14} />
                      Annual schedule
                    </button>
                    {s.status === "rejected" && (
                      <button onClick={() => setReasonShop(s)}>
                        <MessageSquareText size={14} />
                        Rejection reason
                      </button>
                    )}
                    <button
                      type="button"
                      className="my-shop-delete"
                      onClick={() => removeShop(s)}
                    >
                      <Trash2 size={14} />
                      Delete shop
                    </button>
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
      {reasonShop && (
        <Modal
          title="Admin rejection reason"
          subtitle="Feedback from the admin review."
          size="compact"
          onClose={() => setReasonShop(null)}
        >
          <div className="space-y-3">
            <p className="text-sm text-coffee/70">{reasonShop.name}</p>
            <div className="border border-rose/30 bg-rose/10 p-4 rounded-md text-rose whitespace-pre-wrap">
              {reasonShop.rejection ||
                "Admin requested changes before approval."}
            </div>
            <p className="text-sm text-coffee/70">
              Edit the requested details and resubmit the shop for approval.
            </p>
          </div>
        </Modal>
      )}
    </div>
  );
}
