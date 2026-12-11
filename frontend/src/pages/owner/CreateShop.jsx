import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Plus,
  Trash2,
  Upload,
  Users,
  Eye,
  EyeOff,
  ShieldCheck,
  Check,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { useOwner } from "../../hooks/useOwnerStore";
import { PageHead } from "../../components/common/ui";
import PhotoUploader from "../../components/owner/PhotoUploader";
import LocationPicker from "../../components/owner/LocationPicker";
import WeeklyHours from "../../components/owner/WeeklyHours";
import AnnualSchedule from "../../components/owner/AnnualSchedule";
import {
  defaultSchedule,
  withSchedule,
  hoursFromSchedule,
  scheduleError,
} from "../../utils/closedDays";
import { ACCEPTED, MAX_MB, uploadImages } from "../../services/upload";
import { api } from "../../services/api";
import { errorMessage, notifyError, notifySuccess } from "../../utils/toast";
import {
  isValidShopName,
  isValidPhone,
  isValidName,
  isValidEmail,
  isStrongPassword,
  isValidAge,
  isValidServiceName,
  isValidPrice,
  isValidDuration,
} from "../../utils/validators";
import {
  CO_OWNER_PERMISSIONS,
  PERMISSION_PRESETS,
  DEFAULT_PERMISSIONS,
} from "../../utils/coOwnerPermissions";

const POLICIES = [
  "Cancellation",
  "No-show",
  "Grace period",
  "Late arrival",
  "Refund",
  "Queue",
];
const WIZARD_STEPS = [
  { title: "Basic Details", summary: "Profile, location & photos" },
  { title: "Hours & Calendar", summary: "Weekly hours & closures" },
  { title: "Barbers", summary: "Profiles & availability" },
  { title: "Services", summary: "Offerings & pricing" },
  { title: "Payments & Policies", summary: "Payment setup & terms" },
  { title: "Team & Review", summary: "Manager & final review" },
];
const stepForError = (key) => {
  if (["name", "contact", "address", "loc", "photos"].includes(key)) return 1;
  if (key === "hours") return 2;
  if (
    ["barbers", "barberServices", "queueLimit", "barberPhone", "barberEmail", "barberAge"].includes(key) ||
    key.startsWith("barber-")
  ) return 3;
  if (key === "svc") return 4;
  if (key === "pol") return 5;
  return 6;
};
const ReviewItem = ({ label, children }) => (
  <div className="create-wizard-review-item">
    <dt>{label}</dt>
    <dd>{children}</dd>
  </div>
);
const newBarber = () => ({
  id: crypto.randomUUID(),
  name: "",
  gender: "Prefer not to say",
  age: "",
  phone: "",
  email: "",
  experience: 0,
  specialization: "",
  services: [],
  workingDays: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
  status: "Available",
  queueLimit: 10,
  photo: "",
});

export default function CreateShop() {
  const nav = useNavigate();
  const { submitShop, owner } = useOwner();
  const [errs, setErrs] = useState({});
  const [saving, setSaving] = useState(false);
  const [step, setStep] = useState(1);
  const [f, setF] = useState({
    name: "",
    contact: "",
    address: "",
    open: "09:00",
    openPeriod: "AM",
    close: "09:00",
    closePeriod: "PM",
    description: "",
  });
  const [loc, setLoc] = useState(null);
  const [photos, setPhotos] = useState([]);
  const [svc, setSvc] = useState([
    { id: crypto.randomUUID(), name: "Haircut", price: 150, duration: 20 },
  ]);
  const [barbers, setBarbers] = useState([newBarber()]);
  const [schedule, setSchedule] = useState(() => ({
    Mon: {
      open: "09:00",
      close: "21:00",
      closed: false,
      shifts: [{ open: "09:00", close: "21:00" }],
    },
    Tue: {
      open: "09:00",
      close: "21:00",
      closed: true,
      shifts: [{ open: "09:00", close: "21:00" }],
    },
    Wed: {
      open: "09:00",
      close: "21:00",
      closed: true,
      shifts: [{ open: "09:00", close: "21:00" }],
    },
    Thu: {
      open: "09:00",
      close: "21:00",
      closed: true,
      shifts: [{ open: "09:00", close: "21:00" }],
    },
    Fri: {
      open: "09:00",
      close: "21:00",
      closed: true,
      shifts: [{ open: "09:00", close: "21:00" }],
    },
    Sat: {
      open: "09:00",
      close: "21:00",
      closed: true,
      shifts: [{ open: "09:00", close: "21:00" }],
    },
    Sun: {
      open: "09:00",
      close: "21:00",
      closed: true,
      shifts: [{ open: "09:00", close: "21:00" }],
    },
  }));
  const [annualSchedules, setAnnualSchedules] = useState({});
  const [pol, setPol] = useState(
    Object.fromEntries(POLICIES.map((p) => [p, ""])),
  );
  const [hasCoOwner, setHasCoOwner] = useState(false);
  const [showCoOwnerPassword, setShowCoOwnerPassword] = useState(false);
  const [coOwner, setCoOwner] = useState({
    name: "",
    email: "",
    phone: "",
    title: "Co-Owner",
    password: "",
    permissions: { ...DEFAULT_PERMISSIONS },
  });
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }));

  const updateBarber = (id, patch) =>
    setBarbers((list) =>
      list.map((b) => (b.id === id ? { ...b, ...patch } : b)),
    );
  const addBarberPhoto = (id, file) => {
    if (!file) return;
    if (!ACCEPTED.includes(file.type))
      return setErrs((p) => ({
        ...p,
        [`barber-${id}`]: "Only JPG, PNG and WEBP images are allowed.",
      }));
    if (file.size > MAX_MB * 1048576)
      return setErrs((p) => ({
        ...p,
        [`barber-${id}`]: `Image must be smaller than ${MAX_MB} MB.`,
      }));
    updateBarber(id, {
      photo: URL.createObjectURL(file),
      photoFile: file,
    });
    setErrs((p) => ({ ...p, [`barber-${id}`]: "" }));
  };

  const submit = async (e) => {
    e.preventDefault();
    if (saving) return;
    const x = {};
    if (!f.name.trim() || !isValidShopName(f.name))
      x.name = "Enter a valid shop name (2 to 100 characters).";
    if (!f.address.trim()) x.address = "Address is required.";
    if (!isValidPhone(f.contact))
      x.contact = "Enter a valid 10-digit Indian mobile number.";
    if (!loc?.confirmed) x.loc = "Find and confirm the exact shop location.";
    if (!photos.length) x.photos = "At least one shop photo is required.";
    {
      const he = scheduleError(schedule);
      if (he) x.hours = he;
    }
    if (
      !barbers.length ||
      barbers.some((b) => !b.name.trim() || !isValidName(b.name))
    )
      x.barbers =
        "Add a valid name (2 to 60 alphabetic characters) for every barber.";
    if (barbers.some((b) => !b.services.length))
      x.barberServices = "Assign at least one service to every barber.";
    if (
      barbers.some(
        (b) =>
          !Number.isInteger(Number(b.queueLimit)) || Number(b.queueLimit) <= 0,
      )
    )
      x.queueLimit =
        "Queue capacity must be a positive whole number for every barber.";
    if (barbers.some((b) => b.phone && !isValidPhone(b.phone)))
      x.barberPhone =
        "Each barber phone must be a valid 10-digit mobile number.";
    if (barbers.some((b) => b.email && !isValidEmail(b.email)))
      x.barberEmail = "Each barber email must be a valid email address.";
    if (
      barbers.some(
        (b) => b.age !== "" && b.age !== undefined && !isValidAge(b.age),
      )
    )
      x.barberAge = "Barber age must be between 18 and 70.";
    if (
      !svc.length ||
      svc.some(
        (s) =>
          !s.name.trim() ||
          !isValidServiceName(s.name) ||
          !isValidPrice(s.price) ||
          !isValidDuration(s.duration),
      )
    )
      x.svc =
        "Add at least one service with a valid name, positive price and duration.";
    if (POLICIES.some((p) => !pol[p].trim()))
      x.pol = "Fill in all six shop policies.";

    if (hasCoOwner) {
      if (!coOwner.name.trim() || !isValidName(coOwner.name))
        x.coOwnerName =
          "Enter co-owner full name (2 to 60 alphabetic characters).";

      if (!coOwner.email.trim() || !isValidEmail(coOwner.email))
        x.coOwnerEmail = "Enter a valid email address for co-owner.";

      if (!coOwner.phone.trim() || !isValidPhone(coOwner.phone))
        x.coOwnerPhone = "Enter a valid 10-digit contact phone for co-owner.";

      if (!isStrongPassword(coOwner.password))
        x.coOwnerPassword =
          "Use 12-128 characters with uppercase, lowercase, a number and a symbol.";
    }
    setErrs(x);
    if (Object.keys(x).length) {
      setStep(stepForError(Object.keys(x)[0]));
      notifyError(
        Object.values(x)[0] || "Please correct the highlighted fields.",
      );
      return;
    }
    setSaving(true);
    const services = svc.map((s) => ({
      id: s.id,
      name: s.name,
      price: +s.price,
      duration: +s.duration,
      enabled: true,
    }));
    try {
      const uploadItems = [
        ...photos.map((photo) => ({
          file: photo.file,
          folder: "barber-queue/shops",
        })),
        ...barbers
          .filter((barber) => barber.photoFile)
          .map((barber) => ({
            file: barber.photoFile,
            folder: "barber-queue/barbers",
          })),
      ];
      const uploaded = await uploadImages(uploadItems, api);
      const uploadedShopPhotos = uploaded
        .slice(0, photos.length)
        .map((image, index) => ({
          ...image,
          primary: photos[index].primary,
        }));
      let barberUploadIndex = photos.length;
      const uploadedBarbers = barbers.map((barber) => {
        if (!barber.photoFile) return { ...barber, photoFile: undefined };
        const image = uploaded[barberUploadIndex++];
        return { ...barber, photo: image.url, photoFile: undefined };
      });
      await submitShop({
        name: f.name,
        description: f.description,
        contact: f.contact,
        address: f.address,
        location: loc,
        hours: hoursFromSchedule(schedule),
        photos: uploadedShopPhotos,
        policy: pol,
        barberCount: barbers.length,
        barbers: uploadedBarbers.map(({ id, photoFile, ...b }) => b),
        services,
        coOwners: hasCoOwner
          ? [
              {
                name: coOwner.name.trim(),
                email: coOwner.email.trim().toLowerCase(),
                phone: coOwner.phone.trim(),
                title: coOwner.title.trim() || "Co-Owner",
                password: coOwner.password,
                permissions: coOwner.permissions,
              },
            ]
          : [],
        availability: {
          ...withSchedule(
            { mode: "queue", note: "Walk-in queue during opening hours." },
            schedule,
          ),
          annualSchedules,
          payment: { upi: true, cash: true },
        },
      });
      notifySuccess("Shop submitted for approval.");
      nav("/owner/shops");
    } catch (error) {
      notifyError(
        errorMessage(error, "Could not submit the shop for approval."),
      );
    } finally {
      setSaving(false);
    }
  };
  const handleWizardSubmit = (e) => {
    if (step < WIZARD_STEPS.length) {
      e.preventDefault();
      setStep((current) => Math.min(current + 1, WIZARD_STEPS.length));
      return;
    }
    submit(e);
  };
  const Err = ({ k }) =>
    errs[k] ? <p className="text-sm text-rose mt-1">{errs[k]}</p> : null;
  const H = ({ n, t, id }) => (
    <h2 id={id} className="create-wizard-heading">
      <span className="text-gold">{n}</span> {t}
    </h2>
  );
  return (
    <form
      onSubmit={handleWizardSubmit}
      noValidate
      className="create-shop-form create-shop-wizard"
    >
      <PageHead
        title="Create your shop"
        sub="Everything marked required must be filled before you can submit."
      />
      <div className="create-intro">
        <p className="label">OWNER WORKSPACE</p>
        <p className="text-sm text-coffee/70 mt-2">
          Build your shop profile once. Admin will review the complete
          submission before it becomes visible to customers.
        </p>
        <PageHead
          title="Create your shop"
          sub="Everything marked required must be filled before you can submit."
        />
      </div>
      <div className="create-intro">
        <span className="create-intro-icon">
          <ShieldCheck size={21} />
        </span>
        <div>
          <p className="label">A polished profile, ready for review</p>
          <p className="text-sm text-coffee/70 mt-2">
            Build your shop profile once. Admin will review the complete
            submission before it becomes visible to customers.
          </p>
        </div>
      </div>
      <nav className="create-wizard-progress" aria-label="Shop setup progress">
        {WIZARD_STEPS.map((item, index) => {
          const number = index + 1;
          const completed = number < step;
          return (
            <button
              key={item.title}
              type="button"
              className={`create-wizard-progress-step ${number === step ? "is-current" : ""} ${completed ? "is-complete" : ""}`}
              disabled={number >= step}
              aria-current={number === step ? "step" : undefined}
              onClick={() => setStep(number)}
            >
              <span className="create-wizard-step-marker">
                {completed ? <Check size={15} /> : `0${number}`}
              </span>
              <span className="create-wizard-step-copy">
                <small>STEP 0{number}</small>
                <strong>{item.title}</strong>
              </span>
              {index < WIZARD_STEPS.length - 1 && (
                <span className="create-wizard-step-connector" />
              )}
            </button>
          );
        })}
      </nav>
      <section
        className="create-wizard-panel"
        hidden={step !== 1}
        aria-labelledby="create-step-basic"
      >
      <H n="01" t="Basic Details" id="create-step-basic" />
      <div className="create-card space-y-3">
        <div className="create-wizard-field-grid">
          <div>
          <input
            name="shopName"
            aria-label="Shop name"
            className="input"
            placeholder="e.g. The Modern Barber"
            value={f.name}
            onChange={(e) => set("name", e.target.value)}
          />
          <Err k="name" />
          </div>
          <div>
          <input
            id="shop-contact"
            className="input"
            placeholder="e.g. 98765 43210"
            value={f.contact}
            inputMode="numeric"
            maxLength={10}
            onChange={(e) => set("contact", e.target.value.replace(/\D/g, ""))}
          />
          <Err k="contact" />
          </div>
        </div>
        <div className="md:col-span-2">
          <label className="create-field-label" htmlFor="shop-description">
            Short description <span>Optional</span>
          </label>
          <textarea
            id="shop-description"
            className="input"
            rows={3}
            placeholder="Tell customers what makes your shop special"
            value={f.description}
            onChange={(e) => set("description", e.target.value)}
          />
        </div>
      </div>
      <h3 className="create-wizard-subheading">Shop location</h3>
      <div className="create-card">
        <LocationPicker
          address={f.address}
          onAddress={(v) => set("address", v)}
          location={loc}
          onLocation={setLoc}
          error={errs.address || errs.loc}
        />
      </div>
      <h3 className="create-wizard-subheading">Shop photos</h3>
      <div className="create-card">
        <PhotoUploader
          photos={photos}
          onChange={setPhotos}
          error={errs.photos}
        />
      </div>
      </section>
      <section
        className="create-wizard-panel"
        hidden={step !== 2}
        aria-labelledby="create-step-hours"
      >
      <H n="02" t="Hours & Calendar" id="create-step-hours" />
      <div className="create-card">
        <WeeklyHours
          schedule={schedule}
          onChange={setSchedule}
          error={errs.hours}
        />
        <AnnualSchedule
          shop={{
            id: "new-shop",
            name: f.name || "this shop",
            ownerId: owner?.id,
            availability: { annualSchedules },
          }}
          shops={[]}
          onSave={(_shopId, dates, entry) =>
            setAnnualSchedules((p) => {
              const next = { ...p };
              dates.forEach((date) => {
                if (entry) next[date] = entry;
                else delete next[date];
              });
              return next;
            })
          }
        />
      </div>
      </section>
      <section
        className="create-wizard-panel"
        hidden={step !== 3}
        aria-labelledby="create-step-barbers"
      >
      <H n="03" t="Barbers" id="create-step-barbers" />
      <div className="create-card">
        <p className="create-wizard-hint">
          You can return here after adding services in Step 4 to update each
          barber's service assignments.
        </p>
        <div className="mt-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="label">Barber profiles</p>
              <p className="text-sm text-coffee/70">
                Add the real barber details that will be submitted to Admin for
                approval.
              </p>
            </div>
            <button
              type="button"
              className="btn-ghost"
              onClick={() => setBarbers([...barbers, newBarber()])}
            >
              <Plus size={16} />
              Add barber
            </button>
          </div>
          {barbers.map((b, i) => (
            <div
              key={b.id}
              className="create-card border border-khaki p-5 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-xl">Barber {i + 1}</h3>
                {barbers.length > 1 && (
                  <button
                    type="button"
                    className="text-rose"
                    aria-label="Remove barber"
                    onClick={() =>
                      setBarbers(barbers.filter((x) => x.id !== b.id))
                    }
                  >
                    <Trash2 size={16} />
                  </button>
                )}
              </div>
              <div className="flex items-center gap-4">
                <div className="w-16 h-16 rounded-full bg-olive text-cream grid place-items-center font-serif text-2xl overflow-hidden">
                  {b.photo ? (
                    <img
                      src={b.photo}
                      alt="Barber"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    b.name?.[0] || "B"
                  )}
                </div>
                <label className="btn-ghost cursor-pointer">
                  <Upload size={16} />
                  {b.photo ? "Replace photo" : "Upload photo"}
                  <input
                    name="fileField"
                    type="file"
                    hidden
                    accept={ACCEPTED.join(",")}
                    onChange={(e) => {
                      addBarberPhoto(b.id, e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                </label>
              </div>
              <div className="grid md:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-medium text-coffee/70 mb-1 block">
                    Full Name
                  </label>
                  <input
                    name="fullName"
                    aria-label="Full name"
                    className="input"
                    placeholder="Full name"
                    value={b.name}
                    onChange={(e) =>
                      updateBarber(b.id, { name: e.target.value })
                    }
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-coffee/70 mb-1 block">
                    Gender
                  </label>
                  <select
                    name="gender"
                    aria-label="Gender"
                    className="input"
                    value={b.gender}
                    onChange={(e) =>
                      updateBarber(b.id, { gender: e.target.value })
                    }
                  >
                    {["Male", "Female", "Prefer not to say"].map((g) => (
                      <option key={g}>{g}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-medium text-coffee/70 mb-1 block">
                    Age
                  </label>
                  <input
                    name="age1870"
                    step="1"
                    aria-label="Age (18-70)"
                    className="input"
                    type="number"
                    min={18}
                    max={70}
                    placeholder="Age (18-70)"
                    value={b.age}
                    onChange={(e) =>
                      updateBarber(b.id, {
                        age:
                          e.target.value === ""
                            ? ""
                            : Math.max(0, +e.target.value),
                      })
                    }
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-coffee/70 mb-1 block">
                    Phone Number
                  </label>
                  <input
                    name="phoneNumber10Digits"
                    aria-label="Phone number (10 digits)"
                    className="input"
                    inputMode="numeric"
                    maxLength={10}
                    placeholder="Phone number (10 digits)"
                    value={b.phone}
                    onChange={(e) =>
                      updateBarber(b.id, {
                        phone: e.target.value.replace(/\D/g, ""),
                      })
                    }
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-coffee/70 mb-1 block">
                    Experience (years)
                  </label>
                  <input
                    name="yearsOfExperience"
                    step="1"
                    aria-label="Years of experience"
                    className="input"
                    type="number"
                    min={0}
                    max={60}
                    placeholder="Years of experience"
                    value={b.experience}
                    onChange={(e) =>
                      updateBarber(b.id, {
                        experience: Math.max(0, +e.target.value),
                      })
                    }
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-coffee/70 mb-1 block">
                    Queue capacity
                  </label>
                  <input
                    name="customers"
                    max={200}
                    aria-label="Customers"
                    className="input"
                    type="number"
                    min={1}
                    step={1}
                    placeholder="Customers"
                    value={b.queueLimit}
                    onChange={(e) =>
                      updateBarber(b.id, {
                        queueLimit:
                          e.target.value === ""
                            ? ""
                            : Math.max(1, Math.floor(Number(e.target.value))),
                      })
                    }
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-coffee/70 mb-1 block">
                    Specialization
                  </label>
                  <input
                    name="eGFadeBeardStyling"
                    aria-label="e.g. Fade, Beard styling"
                    className="input"
                    placeholder="e.g. Fade, Beard styling"
                    value={b.specialization}
                    onChange={(e) =>
                      updateBarber(b.id, { specialization: e.target.value })
                    }
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="text-[11px] font-medium text-coffee/70 mb-1 block">
                    Email Address (optional)
                  </label>
                  <input
                    name="barberExampleCom"
                    aria-label="barber@example.com"
                    className="input"
                    type="email"
                    placeholder="barber@example.com"
                    value={b.email}
                    onChange={(e) =>
                      updateBarber(b.id, { email: e.target.value })
                    }
                  />
                </div>
              </div>
              <div>
                <div className="label mb-1">Working days</div>
                <div className="flex flex-wrap gap-2">
                  {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(
                    (day) => (
                      <label
                        key={day}
                        className="flex items-center gap-1 text-sm cursor-pointer"
                      >
                        <input
                          name="day"
                          type="checkbox"
                          className="accent-[#B39A6A]"
                          checked={(b.workingDays || []).includes(day)}
                          onChange={(e) =>
                            updateBarber(b.id, {
                              workingDays: e.target.checked
                                ? [...(b.workingDays || []), day]
                                : (b.workingDays || []).filter(
                                    (d) => d !== day,
                                  ),
                            })
                          }
                        />
                        {day}
                      </label>
                    ),
                  )}
                </div>
              </div>
              <div>
                <div className="label mb-1">Services this barber provides</div>
                <div className="flex flex-wrap gap-3">
                  {svc.map((s) => (
                    <label
                      key={s.id}
                      className="flex items-center gap-2 text-sm"
                    >
                      <input
                        name="id"
                        type="checkbox"
                        className="accent-[#B39A6A]"
                        checked={b.services.includes(s.id)}
                        onChange={(e) =>
                          updateBarber(b.id, {
                            services: e.target.checked
                              ? [...b.services, s.id]
                              : b.services.filter((x) => x !== s.id),
                          })
                        }
                      />
                      {s.name || "Unnamed service"}
                    </label>
                  ))}
                </div>
              </div>
              {errs[`barber-${b.id}`] && (
                <p className="text-sm text-rose">{errs[`barber-${b.id}`]}</p>
              )}
            </div>
          ))}
          <Err k="barbers" />
          <Err k="barberServices" />
          <Err k="queueLimit" />
        </div>
      </div>
      </section>
      <section
        className="create-wizard-panel"
        hidden={step !== 4}
        aria-labelledby="create-step-services"
      >
      <H n="04" t="Services" id="create-step-services" />
      <div className="create-card space-y-3">
        <div className="space-y-2">
          {svc.map((s, i) => (
            <div key={s.id} className="service-row">
              <div className="min-w-0">
                <span className="mb-1 block text-xs text-coffee/70">
                  Service
                </span>
                <input
                  className="input"
                  aria-label="Service name"
                  placeholder=""
                  value={s.name}
                  onChange={(e) => {
                    const next = svc.map((x, j) =>
                      j === i ? { ...x, name: e.target.value } : x,
                    );
                    setSvc(next);
                  }}
                />
              </div>
              <div className="relative min-w-0">
                <span className="mb-1 block text-xs text-coffee/70">
                  Price (₹)
                </span>
                <input
                  className="input"
                  type="number"
                  min="0"
                  step="1"
                  aria-label="Price in rupees"
                  placeholder=""
                  value={s.price}
                  onChange={(e) =>
                    setSvc(
                      svc.map((x, j) =>
                        j === i
                          ? {
                              ...x,
                              price:
                                e.target.value === ""
                                  ? ""
                                  : Math.max(0, Number(e.target.value)),
                            }
                          : x,
                      ),
                    )
                  }
                />
              </div>
              <div className="relative min-w-0">
                <span className="mb-1 block text-xs text-coffee/70">
                  Duration (min)
                </span>
                <input
                  className="input"
                  type="number"
                  min="1"
                  step="1"
                  aria-label="Duration in minutes"
                  placeholder=""
                  value={s.duration}
                  onChange={(e) =>
                    setSvc(
                      svc.map((x, j) =>
                        j === i
                          ? {
                              ...x,
                              duration:
                                e.target.value === ""
                                  ? ""
                                  : Math.max(1, Number(e.target.value)),
                            }
                          : x,
                      ),
                    )
                  }
                />
              </div>
              <button
                type="button"
                aria-label="Remove service"
                onClick={() => {
                  const next = svc.filter((_, j) => j !== i);
                  setSvc(next);
                  setBarbers(
                    barbers.map((b) => ({
                      ...b,
                      services: b.services.filter((id) => id !== s.id),
                    })),
                  );
                }}
              >
                <Trash2 size={16} />
              </button>
            </div>
          ))}
          <button
            type="button"
            className="btn-ghost"
            onClick={() =>
              setSvc([
                ...svc,
                { id: crypto.randomUUID(), name: "", price: "", duration: "" },
              ])
            }
          >
            <Plus size={16} />
            Add service
          </button>
          <Err k="svc" />
        </div>
      </div>
      </section>
      <section
        className="create-wizard-panel"
        hidden={step !== 5}
        aria-labelledby="create-step-payment"
      >
      <H n="05" t="Payments & Policies" id="create-step-payment" />
      <div className="create-card space-y-3">
        <h3 className="create-wizard-subheading">Payment setup</h3>
        <p className="text-sm text-coffee/70">
          After your shop is approved, upload your original UPI QR image from
          the Payments section. Customers will see that exact QR image before
          submitting a payment.
        </p>
      </div>
      <h3 className="create-wizard-subheading">Shop policies</h3>
      <div className="create-card space-y-3">
        {POLICIES.map((p) => (
          <label key={p} className="block text-sm">
            {p} policy
            <textarea
              name="pol"
              rows={2}
              className="input"
              value={pol[p]}
              onChange={(e) => setPol({ ...pol, [p]: e.target.value })}
            />
          </label>
        ))}
        <div className="md:col-span-2">
          <Err k="pol" />
        </div>
      </div>
      </section>
      <section
        className="create-wizard-panel"
        hidden={step !== 6}
        aria-labelledby="create-step-team"
      >
      <H n="06" t="Team & Review" id="create-step-team" />
      <div className="create-card space-y-4">
        <div className="flex items-start justify-between gap-4 p-4 rounded-md border border-khaki bg-card/40">
          <div>
            <h3 className="font-medium text-base flex items-center gap-2">
              <Users size={18} className="text-brass" />
              Assign Co-Owner to this Shop
            </h3>
            <p className="text-xs text-coffee/70 mt-1 max-w-lg">
              Delegate day-to-day chair management, customer queues, and staff
              shifts to a co-owner or branch manager while you retain complete
              primary owner control.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setHasCoOwner(!hasCoOwner)}
            className={`px-3 py-1.5 text-xs rounded border transition-all font-medium ${
              hasCoOwner
                ? "bg-brass text-side border-brass font-semibold"
                : "bg-transparent text-coffee border-khaki hover:border-gold"
            }`}
          >
            {hasCoOwner ? "Enabled" : "+ Add Co-Owner"}
          </button>
        </div>

        {hasCoOwner && (
          <div className="space-y-4 pt-2 border-t border-khaki/50">
            <div className="grid md:grid-cols-2 gap-3">
              <div>
                <label className="label mb-1">Full Name *</label>
                <input
                  name="eGRahulSharma"
                  aria-label="e.g. Rahul Sharma"
                  className="input"
                  placeholder="e.g. Rahul Sharma"
                  value={coOwner.name}
                  onChange={(e) =>
                    setCoOwner({ ...coOwner, name: e.target.value })
                  }
                />
                <Err k="coOwnerName" />
              </div>
              <div>
                <label className="label mb-1">Role Title</label>
                <input
                  name="eGCoOwnerStoreManager"
                  aria-label="e.g. Co-Owner, Store Manager"
                  className="input"
                  placeholder="e.g. Co-Owner, Store Manager"
                  value={coOwner.title}
                  onChange={(e) =>
                    setCoOwner({ ...coOwner, title: e.target.value })
                  }
                />
              </div>
            </div>

            <div className="grid md:grid-cols-2 gap-3">
              <div>
                <label className="label mb-1">Email Address *</label>
                <input
                  name="managerBarbershopCom"
                  aria-label="manager@barbershop.com"
                  type="email"
                  className="input"
                  placeholder="manager@barbershop.com"
                  value={coOwner.email}
                  onChange={(e) =>
                    setCoOwner({ ...coOwner, email: e.target.value })
                  }
                />
                <p className="text-[11px] text-coffee/60 mt-1">
                  Used by co-owner to sign in to this shop's dashboard.
                </p>
                <Err k="coOwnerEmail" />
              </div>
              <div>
                <label className="label mb-1">Phone Number *</label>
                <input
                  name="919876543210"
                  aria-label="+91 98765 43210"
                  type="tel"
                  className="input"
                  placeholder="+91 98765 43210"
                  value={coOwner.phone}
                  onChange={(e) =>
                    setCoOwner({ ...coOwner, phone: e.target.value })
                  }
                />
                <Err k="coOwnerPhone" />
              </div>
            </div>

            <div>
              <label className="label mb-1">Shop Sign-In Password *</label>
              <div className="relative">
                <input
                  name="12CharactersWithANumberAndSymbol"
                  aria-label="12+ characters with a number and symbol"
                  type={showCoOwnerPassword ? "text" : "password"}
                  className="input pr-10"
                  minLength={12}
                  maxLength={128}
                  placeholder="12+ characters with a number and symbol"
                  value={coOwner.password}
                  onChange={(e) =>
                    setCoOwner({ ...coOwner, password: e.target.value })
                  }
                />
                <button
                  type="button"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-coffee/60 hover:text-coffee"
                  onClick={() => setShowCoOwnerPassword(!showCoOwnerPassword)}
                >
                  {showCoOwnerPassword ? (
                    <EyeOff size={16} />
                  ) : (
                    <Eye size={16} />
                  )}
                </button>
              </div>
              <Err k="coOwnerPassword" />
            </div>

            <div>
              <label className="label mb-2 flex items-center justify-between">
                <span>Access Presets</span>
                <span className="text-xs text-coffee/60 font-normal">
                  Click to quickly populate permissions
                </span>
              </label>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mb-3">
                {PERMISSION_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      if (p.id !== "custom") {
                        setCoOwner({
                          ...coOwner,
                          permissions: { ...p.permissions },
                        });
                      }
                    }}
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

              <label className="label mb-2">
                Granular Permissions (
                {Object.values(coOwner.permissions).filter(Boolean).length}{" "}
                granted)
              </label>
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {CO_OWNER_PERMISSIONS.map((perm) => {
                  const checked = Boolean(coOwner.permissions[perm.key]);
                  return (
                    <label
                      key={perm.key}
                      className={`flex items-start gap-3 p-2.5 rounded border cursor-pointer transition-all ${
                        checked
                          ? "bg-brass/10 border-brass/40"
                          : "border-khaki/60 hover:bg-black/5"
                      }`}
                    >
                      <input
                        name="checked"
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setCoOwner({
                            ...coOwner,
                            permissions: {
                              ...coOwner.permissions,
                              [perm.key]: !coOwner.permissions[perm.key],
                            },
                          })
                        }
                        className="mt-0.5 rounded text-gold focus:ring-gold"
                      />
                      <div className="flex-1">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-medium">
                            {perm.label}
                          </span>
                          <span className="text-[10px] text-coffee/50 uppercase">
                            {perm.category}
                          </span>
                        </div>
                        <p className="text-[11px] text-coffee/70 mt-0.5">
                          {perm.description}
                        </p>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
      <div className="create-wizard-review">
        <div className="create-wizard-review-heading">
          <span><ShieldCheck size={19} /></span>
          <div>
            <p className="label">FINAL CHECK</p>
            <h3>Review your shop setup</h3>
            <p>Confirm the information below before sending your shop for approval.</p>
          </div>
        </div>
        <dl className="create-wizard-review-grid">
          <ReviewItem label="Shop">{f.name || "Not provided"}</ReviewItem>
          <ReviewItem label="Contact">{f.contact || "Not provided"}</ReviewItem>
          <ReviewItem label="Address">{f.address || "Not provided"}</ReviewItem>
          <ReviewItem label="Description">
            {f.description || "No description"}
          </ReviewItem>
          <ReviewItem label="Location">
            {loc?.confirmed ? "Confirmed" : "Needs confirmation"}
          </ReviewItem>
          <ReviewItem label="Photos">{photos.length} uploaded</ReviewItem>
          <ReviewItem label="Weekly schedule">
            {Object.entries(schedule)
              .map(([day, entry]) => {
                if (entry.closed) return `${day}: closed`;
                const shifts =
                  entry.shifts?.length > 0
                    ? entry.shifts
                    : [{ open: entry.open, close: entry.close }];
                return `${day}: ${shifts
                  .map((shift) => `${shift.open}–${shift.close}`)
                  .join(", ")}`;
              })
              .join(" · ")}
          </ReviewItem>
          <ReviewItem label="Special dates">
            {Object.entries(annualSchedules)
              .map(([date, entry]) => `${date}: ${entry.type}`)
              .join(" · ") || "None configured"}
          </ReviewItem>
          <ReviewItem label="Barbers">
            {barbers
              .map(
                (barber) =>
                  `${barber.name || "Unnamed"} (${(barber.workingDays || []).join(", ")})`,
              )
              .join(" · ") || "None"}
          </ReviewItem>
          <ReviewItem label="Services">
            {svc
              .map(
                (service) =>
                  `${service.name || "Unnamed"} · ₹${service.price} · ${service.duration} min`,
              )
              .join(" · ") || "None"}
          </ReviewItem>
          <ReviewItem label="Payments">
            UPI QR setup is available after approval
          </ReviewItem>
          <ReviewItem label="Team">
            {hasCoOwner
              ? `${coOwner.name || "Co-Owner"}${coOwner.title ? ` · ${coOwner.title}` : ""}`
              : "No co-owner or manager added"}
          </ReviewItem>
        </dl>
        <div className="create-wizard-review-policies">
          <h4>Shop policies</h4>
          <ul>
            {POLICIES.map((policy) => (
              <li key={policy}>
                <strong>{policy}</strong>
                <span>{pol[policy] || "Not provided"}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
      </section>
      <div className="create-wizard-actions">
        {step > 1 ? (
          <button
            type="button"
            className="btn-ghost"
            onClick={() => setStep((current) => current - 1)}
          >
            <ChevronLeft size={17} />
            Back
          </button>
        ) : (
          <span />
        )}
        <span className="create-wizard-step-count">
          Step {step} of {WIZARD_STEPS.length}
          <small>{WIZARD_STEPS[step - 1].summary}</small>
        </span>
        {step < WIZARD_STEPS.length ? (
          <button
            type="button"
            className="btn"
            onClick={() => setStep((current) => current + 1)}
          >
            Continue
            <ChevronRight size={17} />
          </button>
        ) : (
          <button type="submit" className="btn" disabled={saving}>
            {saving ? "Submitting..." : "Submit for approval"}
          </button>
        )}
      </div>
    </form>
  );
}
