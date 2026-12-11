import { useState } from "react";
import { Link } from "react-router-dom";
import {
  Users,
  Phone,
  Mail,
  Plus,
  Trash2,
  Edit3,
  Eye,
  EyeOff,
  ShieldCheck,
  Crown,
  Store,
  Settings2,
  Power,
} from "lucide-react";
import { useOwner } from "../../hooks/useOwnerStore";
import { PageHead, Empty, Modal } from "../../components/common/ui";
import useConfirmDialog from "../../components/common/useConfirmDialog";
import { notifyError, notifySuccess } from "../../utils/toast";
import {
  isValidName,
  isValidEmail,
  isValidPhone,
  isStrongPassword,
} from "../../utils/validators";
import {
  CO_OWNER_PERMISSIONS,
  PERMISSION_PRESETS,
  DEFAULT_PERMISSIONS,
} from "../../utils/coOwnerPermissions";

export default function CoOwners() {
  const { shop, coOwners, addCoOwner, updateCoOwner, deleteCoOwner } =
    useOwner();
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCoOwner, setEditingCoOwner] = useState(null);
  const [modalTab, setModalTab] = useState("details");
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const { confirm, dialog: confirmationDialog } = useConfirmDialog();

  const [form, setForm] = useState({
    name: "",
    email: "",
    phone: "",
    title: "Co-Owner",
    password: "",
    status: "active",
    permissions: { ...DEFAULT_PERMISSIONS },
  });

  const openAddModal = () => {
    setEditingCoOwner(null);
    setModalTab("details");
    setForm({
      name: "",
      email: "",
      phone: "",
      title: "Co-Owner",
      password: "",
      status: "active",
      permissions: { ...DEFAULT_PERMISSIONS },
    });
    setShowPassword(false);
    setModalOpen(true);
  };

  const openEditModal = (co, tab = "details") => {
    setEditingCoOwner(co);
    setModalTab(tab);
    setForm({
      name: co.name || "",
      email: co.email || "",
      phone: co.phone || "",
      title: co.title || "Co-Owner",
      password: "",
      status: co.status || "active",
      permissions: {
        ...DEFAULT_PERMISSIONS,
        ...(co.permissions || {}),
      },
    });
    setShowPassword(false);
    setModalOpen(true);
  };

  const handleApplyPreset = (preset) => {
    if (preset.id === "custom") return;
    setForm((prev) => ({
      ...prev,
      permissions: { ...preset.permissions },
    }));
  };

  const handleTogglePermission = (key) => {
    setForm((prev) => ({
      ...prev,
      permissions: {
        ...prev.permissions,
        [key]: !prev.permissions[key],
      },
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!shop) return;

    if (!form.name.trim() || !isValidName(form.name)) {
      notifyError("Please enter a valid full name (2 to 60 alphabetic characters).");
      return;
    }
    if (!isValidEmail(form.email)) {
      notifyError("Please enter a valid email address.");
      return;
    }
    if (!isValidPhone(form.phone)) {
      notifyError("Please enter a valid 10-digit mobile number.");
      return;
    }
    if (!editingCoOwner && !isStrongPassword(form.password)) {
      notifyError("Use 12-128 characters with uppercase, lowercase, a number and a symbol.");
      return;
    }
    if (editingCoOwner && form.password && !isStrongPassword(form.password)) {
      notifyError("Use 12-128 characters with uppercase, lowercase, a number and a symbol.");
      return;
    }

    setSaving(true);
    try {
      if (editingCoOwner) {
        const payload = {
          name: form.name.trim(),
          email: form.email.trim().toLowerCase(),
          phone: form.phone.trim(),
          title: form.title.trim() || "Co-Owner",
          status: form.status,
          permissions: form.permissions,
        };
        if (form.password) {
          payload.password = form.password;
        }
        await updateCoOwner(shop.id, editingCoOwner.id, payload);
        notifySuccess(`Updated permissions for ${form.name}.`);
      } else {
        await addCoOwner(shop.id, {
          name: form.name.trim(),
          email: form.email.trim().toLowerCase(),
          phone: form.phone.trim(),
          title: form.title.trim() || "Co-Owner",
          password: form.password,
          status: "active",
          permissions: form.permissions,
        });
        notifySuccess(`Co-owner ${form.name} added successfully.`);
      }
      setModalOpen(false);
    } catch {
      // Failures surface through the global API error toast.
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (co) => {
    const nextStatus = co.status === "active" ? "inactive" : "active";
    try {
      await updateCoOwner(shop.id, co.id, { status: nextStatus });
      notifySuccess(
        `${co.name} is now ${nextStatus}.`,
      );
    } catch {
      // Failures surface through the global API error toast.
    }
  };

  const handleDelete = async (co) => {
    const ok = await confirm(
      `Remove ${co.name} (${co.title}) as co-owner for ${shop.name}? They will immediately lose access to this shop dashboard.`,
      { title: "Remove co-owner?", confirmLabel: "Remove access" },
    );
    if (!ok) return;
    try {
      await deleteCoOwner(shop.id, co.id);
      notifySuccess(`Removed ${co.name} from ${shop.name}.`);
    } catch {
      // Failures surface through the global API error toast.
    }
  };

  if (!shop) {
    return (
      <Empty
        title="No shop selected"
        text="Please create or select a shop first to configure co-owners."
        action={
          <Link to="/owner/create-shop" className="btn mt-4">
            Create Shop
          </Link>
        }
      />
    );
  }

  const shopCoOwners = shop.coOwners || coOwners || [];
  const activeCount = shopCoOwners.filter((c) => c.status === "active").length;
  const stats = [
    {
      label: "Assigned Co-Owners",
      value: shopCoOwners.length,
      detail: "Team members for this shop",
      icon: <Users size={19} />,
      tone: "gold",
    },
    {
      label: "Active Access",
      value: activeCount,
      detail: "Currently able to sign in",
      icon: <ShieldCheck size={19} />,
      tone: "green",
    },
    {
      label: "Primary Owner",
      value: "Full Control",
      detail: "Shop administrator",
      icon: <Crown size={19} />,
      tone: "brown",
    },
    {
      label: "Current Shop",
      value: shop.name,
      detail: "Access is limited to this shop",
      icon: <Store size={19} />,
      tone: "gold",
    },
  ];

  return (
    <>
      {confirmationDialog}
      <PageHead
        title="Co-Owners & Staff Access"
        sub={`Manage team access and permissions for ${shop.name}.`}
        action={
          <button className="btn owner-access-add" onClick={openAddModal}>
            <Plus size={17} />
            Add Co-Owner
          </button>
        }
      />

      <div className="owner-access-stats">
        {stats.map((stat) => (
          <article className="owner-access-stat" key={stat.label}>
            <div className={`owner-access-stat-icon is-${stat.tone}`}>
              {stat.icon}
            </div>
            <div className="owner-access-stat-copy">
              <p>{stat.label}</p>
              <strong title={String(stat.value)}>{stat.value}</strong>
              <span>{stat.detail}</span>
            </div>
          </article>
        ))}
      </div>

      {!shopCoOwners.length ? (
        <section className="owner-access-empty">
          <div className="owner-access-empty-icon">
            <Users size={25} />
          </div>
          <div>
            <p className="owner-access-eyebrow">TEAM ACCESS</p>
            <h2>No co-owners yet</h2>
            <p className="owner-access-empty-copy">
              Invite a trusted manager to help run {shop.name}. You can control
              exactly which parts of the shop they can manage.
            </p>
          </div>
          <div className="owner-access-empty-actions">
            <button className="btn" onClick={openAddModal}>
              <Plus size={16} />
              Invite a Co-Owner
            </button>
            <Link to="/owner/shops" className="owner-access-back-link">
              Return to My Shops
            </Link>
          </div>
        </section>
      ) : (
        <div className="owner-access-list">
          {shopCoOwners.map((co) => {
            const perms = co.permissions || {};
            const grantedPermissions = CO_OWNER_PERMISSIONS.filter(
              (permission) => Boolean(perms[permission.key]),
            );
            const activePermCount = grantedPermissions.length;
            const isFull = activePermCount === CO_OWNER_PERMISSIONS.length;

            return (
              <article
                key={co.id}
                className={`owner-access-card ${
                  co.status === "active"
                    ? "is-active"
                    : "is-inactive"
                }`}
              >
                <div>
                  <div className="owner-access-card-head">
                    <div className="owner-access-person">
                      <div className="owner-access-avatar">
                        {co.name.charAt(0).toUpperCase()}
                      </div>
                      <div className="owner-access-person-copy">
                        <h3>{co.name}</h3>
                        <span className="owner-access-role">
                          {co.title || "Co-Owner"}
                        </span>
                      </div>
                    </div>
                    <span
                      className={`owner-access-status ${
                        co.status === "active" ? "is-active" : "is-inactive"
                      }`}
                    >
                      <span />
                      {co.status === "active" ? "Active access" : "Access paused"}
                    </span>
                  </div>

                  <div className="owner-access-contact">
                    <div>
                      <Mail size={15} />
                      <a
                        href={`mailto:${co.email}`}
                        title={co.email}
                      >
                        {co.email}
                      </a>
                    </div>
                    <div>
                      <Phone size={15} />
                      <a href={`tel:${co.phone || ""}`}>
                        {co.phone || "No phone provided"}
                      </a>
                    </div>
                  </div>

                  <div className="owner-access-permissions">
                    <div className="owner-access-permissions-head">
                      <div>
                        <p>Permission summary</p>
                        <span>
                          {isFull
                            ? "Full manager access"
                            : `${activePermCount} of ${CO_OWNER_PERMISSIONS.length} permissions granted`}
                        </span>
                      </div>
                      <ShieldCheck size={18} />
                    </div>
                    <div className="owner-access-permission-chips">
                      {grantedPermissions.length ? (
                        <>
                          {grantedPermissions.slice(0, 3).map((permission) => (
                            <span key={permission.key}>{permission.label}</span>
                          ))}
                          {grantedPermissions.length > 3 && (
                            <span className="is-more">
                              +{grantedPermissions.length - 3} more
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="is-empty">No permissions assigned</span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="owner-access-actions">
                  <div className="owner-access-primary-actions">
                    <button
                      className="owner-access-action"
                      onClick={() => openEditModal(co)}
                    >
                      <Edit3 size={13} />
                      Edit
                    </button>
                    <button
                      className="owner-access-action is-manage"
                      onClick={() => openEditModal(co, "permissions")}
                    >
                      <Settings2 size={14} />
                      Manage Permissions
                    </button>
                  </div>
                  <div className="owner-access-secondary-actions">
                    <button
                      className={`owner-access-revoke ${
                        co.status !== "active" ? "is-restoring" : ""
                      }`}
                      onClick={() => handleToggleActive(co)}
                    >
                      {co.status === "active" ? (
                        <Power size={14} />
                      ) : (
                        <ShieldCheck size={14} />
                      )}
                      {co.status === "active" ? "Revoke Access" : "Restore Access"}
                    </button>
                    <button
                      className="owner-access-remove"
                      onClick={() => handleDelete(co)}
                      title={`Remove ${co.name} from this shop`}
                      aria-label={`Remove ${co.name} from this shop`}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Add / Edit Co-Owner Modal */}
      {modalOpen && (
        <Modal
          title={
            editingCoOwner
              ? `Edit Co-Owner: ${editingCoOwner.name}`
              : `Add Co-Owner for ${shop.name}`
          }
          subtitle="Manage account details and shop-specific permissions."
          size="large"
          closeLabel="Cancel"
          onClose={() => !saving && setModalOpen(false)}
          actions={
            <button type="submit" form="co-owner-form" className="btn" disabled={saving}>
              {saving
                ? "Saving..."
                : editingCoOwner
                  ? modalTab === "permissions" ? "Save Permissions" : "Save Changes"
                  : "Add Co-Owner"}
            </button>
          }
        >
          <form id="co-owner-form" onSubmit={handleSubmit} className="space-y-4">
            <div className="owner-access-modal-tabs" role="tablist" aria-label="Co-owner settings">
              <button
                type="button"
                role="tab"
                aria-selected={modalTab === "details"}
                className={modalTab === "details" ? "is-active" : ""}
                onClick={() => setModalTab("details")}
              >
                Account Details
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={modalTab === "permissions"}
                className={modalTab === "permissions" ? "is-active" : ""}
                onClick={() => setModalTab("permissions")}
              >
                Permissions
              </button>
            </div>
            {modalTab === "details" ? (
              <section className="owner-access-modal-panel" role="tabpanel">
            <div className="grid md:grid-cols-2 gap-3">
              <div>
                <label className="label mb-1">Full Name *</label>
                <input name="eGRahulSharma" aria-label="e.g. Rahul Sharma"
                  className="input"
                  placeholder="e.g. Rahul Sharma"
                  value={form.name}
                  onChange={(e) =>
                    setForm({ ...form, name: e.target.value })
                  }
                  required
                />
              </div>
              <div>
                <label className="label mb-1">Role Title</label>
                <input name="eGCoOwnerBranchManager" aria-label="e.g. Co-Owner, Branch Manager"
                  className="input"
                  placeholder="e.g. Co-Owner, Branch Manager"
                  value={form.title}
                  onChange={(e) =>
                    setForm({ ...form, title: e.target.value })
                  }
                />
              </div>
            </div>

            <div className="grid md:grid-cols-2 gap-3">
              <div>
                <label className="label mb-1">Email Address *</label>
                <input name="managerBarbershopCom" aria-label="manager@barbershop.com"
                  type="email"
                  className="input"
                  placeholder="manager@barbershop.com"
                  value={form.email}
                  onChange={(e) =>
                    setForm({ ...form, email: e.target.value })
                  }
                  required
                />
                <p className="text-[11px] text-coffee/60 mt-1">
                  Used for sign-in and shop notifications.
                </p>
              </div>
              <div>
                <label className="label mb-1">Contact Phone *</label>
                <input name="919876543210" aria-label="+91 98765 43210"
                  type="tel"
                  className="input"
                  placeholder="+91 98765 43210"
                  value={form.phone}
                  onChange={(e) =>
                    setForm({ ...form, phone: e.target.value })
                  }
                  required
                />
              </div>
            </div>

            <div>
              <label className="label mb-1">
                {editingCoOwner ? "New Password (Leave blank to keep existing)" : "Sign In Password *"}
              </label>
              <div className="relative">
                <input name="password" aria-label="Password"
                  type={showPassword ? "text" : "password"}
                  className="input pr-10"
                  minLength={12}
                  maxLength={128}
                  placeholder={
                    editingCoOwner
                      ? "Enter new password"
                      : "12+ characters with a number and symbol"
                  }
                  value={form.password}
                  onChange={(e) =>
                    setForm({ ...form, password: e.target.value })
                  }
                />
                <button
                  type="button"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-coffee/60 hover:text-coffee"
                  onClick={() => setShowPassword(!showPassword)}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            {editingCoOwner && (
              <div>
                <label className="label mb-1">Account Status</label>
                <select name="status" aria-label="Status"
                  className="input"
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value })}
                >
                  <option value="active">Active (Can sign in & manage shop)</option>
                  <option value="inactive">Inactive (Temporarily suspended)</option>
                </select>
              </div>
            )}
              </section>
            ) : (
              <section className="owner-access-modal-panel" role="tabpanel">
            <div className="owner-access-permission-section">
              <label className="label mb-2 flex items-center justify-between">
                <span>Access Presets</span>
                <span className="text-xs text-coffee/60 font-normal">
                  Click to quickly populate permissions
                </span>
              </label>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mb-4">
                {PERMISSION_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleApplyPreset(p)}
                    className="p-2.5 rounded border border-khaki text-left hover:border-gold hover:bg-gold/5 transition-all flex flex-col justify-between"
                  >
                    <div>
                      <p className="text-xs font-semibold">{p.name}</p>
                      <span className="text-[10px] text-coffee/60">
                        {p.badge}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div className="owner-access-permission-section">
              <label className="label mb-2">
                Granular Permissions ({Object.values(form.permissions).filter(Boolean).length} granted)
              </label>
              <div className="space-y-2">
                {CO_OWNER_PERMISSIONS.map((perm) => {
                  const checked = Boolean(form.permissions[perm.key]);
                  return (
                    <label
                      key={perm.key}
                      className={`flex items-start gap-3 p-3 rounded border cursor-pointer transition-all ${
                        checked
                          ? "bg-brass/10 border-brass/40"
                          : "border-khaki/60 hover:bg-black/5"
                      }`}
                    >
                      <input name="checked"
                        type="checkbox"
                        checked={checked}
                        onChange={() => handleTogglePermission(perm.key)}
                        className="mt-0.5 rounded text-gold focus:ring-gold"
                      />
                      <div className="flex-1">
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-medium">
                            {perm.label}
                          </span>
                          <span className="text-[10px] text-coffee/50 uppercase tracking-wider">
                            {perm.category}
                          </span>
                        </div>
                        <p className="text-xs text-coffee/70 mt-0.5">
                          {perm.description}
                        </p>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
              </section>
            )}
          </form>
        </Modal>
      )}
    </>
  );
}
