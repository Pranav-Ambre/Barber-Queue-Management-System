import { useMemo, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Trash2 } from "lucide-react";
import {
  annualSchedulesOf,
  formatDateDisplay,
  toLocalDateString,
} from "../../utils/closedDays";
import { notifyError, notifySuccess } from "../../utils/toast";

const pad = (n) => String(n).padStart(2, "0");
const dateKey = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
const todayKey = () => toLocalDateString(new Date());
const typeLabel = {
  closed: "Closed",
  half_day: "Half Day",
  special_hours: "Special Hours",
};

export default function AnnualSchedule({ shop, shops = [], onSave }) {
  const [month, setMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selected, setSelected] = useState([]);
  const [kind, setKind] = useState("closed");
  const [open, setOpen] = useState("09:00");
  const [close, setClose] = useState("14:00");
  const [note, setNote] = useState("");
  const [applyMode, setApplyMode] = useState("current");
  const [targetIds, setTargetIds] = useState([]);
  const schedules = annualSchedulesOf(shop);
  const [today] = useState(todayKey);
  const otherShops = shops.filter((s) => s.ownerId === shop.ownerId && s.id !== shop.id);
  const upcomingExceptions = Object.entries(schedules)
    .filter(([date]) => date >= today)
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(0, 12);
  const grid = useMemo(() => {
    const y = month.getFullYear();
    const m = month.getMonth();
    const first = new Date(y, m, 1).getDay();
    const days = new Date(y, m + 1, 0).getDate();
    return [
      ...Array.from({ length: first }, () => null),
      ...Array.from({ length: days }, (_, i) => dateKey(y, m, i + 1)),
    ];
  }, [month]);
  const affectedIds =
    applyMode === "all"
      ? otherShops.map((s) => s.id)
      : applyMode === "custom"
        ? targetIds
        : [];
  const toggle = (key) => {
    if (!key || key < today) return;
    setSelected((p) =>
      p.includes(key) ? p.filter((x) => x !== key) : [...p, key].sort(),
    );
  };
  const apply = () => {
    if (!selected.length) return notifyError("Select at least one future date.");
    if (kind !== "closed" && close <= open)
      return notifyError("Closing time must be after opening time.");
    const entry = {
      type: kind,
      open,
      close,
      note: note.trim(),
    };
    const ids = [shop.id, ...affectedIds];
    ids.forEach((id) => onSave(id, selected, entry));
    notifySuccess(
      `${selected.length} date${selected.length === 1 ? "" : "s"} updated for ${ids.length} shop${ids.length === 1 ? "" : "s"}.`,
    );
    setSelected([]);
  };
  const remove = (date) => {
    if (date < today) return;
    onSave(shop.id, [date], null);
    notifySuccess(`${formatDateDisplay(date, true)} schedule removed.`);
  };

  return (
    <div className="annual-schedule">
      <div className="annual-schedule-layout">
        <section className="annual-calendar-panel">
          <div className="annual-calendar-heading">
            <div>
              <p className="label"><CalendarDays size={14} /> Special dates</p>
              <h3>
                {month.toLocaleDateString("en-IN", {
                  month: "long",
                  year: "numeric",
                })}
              </h3>
            </div>
            <div className="annual-month-controls">
              <button
                type="button"
                onClick={() =>
                  setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))
                }
                aria-label="Previous month"
                title="Previous month"
              >
                <ChevronLeft size={17} />
              </button>
              <button
                type="button"
                onClick={() =>
                  setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))
                }
                aria-label="Next month"
                title="Next month"
              >
                <ChevronRight size={17} />
              </button>
            </div>
          </div>
          <div className="annual-weekdays">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => (
              <span key={day}>{day}</span>
            ))}
          </div>
          <div className="annual-calendar-grid">
            {grid.map((key, i) => {
              const item = key ? schedules[key] : null;
              const past = key && key < today;
              const picked = selected.includes(key);
              return (
                <button
                  key={key || `blank-${i}`}
                  type="button"
                  disabled={!key || past}
                  onClick={() => toggle(key)}
                  title={item?.note || typeLabel[item?.type] || ""}
                  aria-pressed={Boolean(picked)}
                  className={`annual-calendar-day ${picked ? "is-selected" : ""} ${past ? "is-past" : ""} ${item ? "has-exception" : ""}`}
                >
                  {key && (
                    <>
                      <span>{Number(key.slice(-2))}</span>
                      {item && (
                        <small>
                          {typeLabel[item.type]}
                          {item.type !== "closed"
                            ? ` ${item.open}-${item.close}`
                            : ""}
                        </small>
                      )}
                    </>
                  )}
                </button>
              );
            })}
          </div>
          <p className="annual-calendar-note">
            Select one or more future dates. Removing an exception restores the
            regular weekly schedule for that date.
          </p>
        </section>

        <section className="annual-exception-editor">
          <div className="annual-editor-heading">
            <div>
              <p className="label">Schedule exception</p>
              <h3>{selected.length ? `${selected.length} date${selected.length === 1 ? "" : "s"} selected` : "Choose calendar dates"}</h3>
            </div>
          </div>
          <div className="annual-fields-grid">
            <label>
              Schedule type
              <select
                className="input"
                value={kind}
                onChange={(e) => setKind(e.target.value)}
              >
                <option value="closed">Closed</option>
                <option value="half_day">Half Day</option>
                <option value="special_hours">Special Hours</option>
              </select>
            </label>
            <label>
              Opens
              <input
                className="input"
                type="time"
                value={open}
                disabled={kind === "closed"}
                onChange={(e) => setOpen(e.target.value)}
              />
            </label>
            <label>
              Closes
              <input
                className="input"
                type="time"
                value={close}
                disabled={kind === "closed"}
                onChange={(e) => setClose(e.target.value)}
              />
            </label>
            <label className="annual-reason-field">
              Reason or note
              <input
                className="input"
                value={note}
                maxLength={200}
                onChange={(e) => setNote(e.target.value)}
              />
            </label>
          </div>
          {otherShops.length > 0 && (
            <div className="annual-apply-shops">
              <label>
                Apply schedule to
                <select
                  className="input"
                  value={applyMode}
                  onChange={(e) => setApplyMode(e.target.value)}
                >
                  <option value="current">Only {shop.name}</option>
                  <option value="all">All other shops</option>
                  <option value="custom">Choose shops</option>
                </select>
              </label>
              {applyMode === "custom" && (
                <div className="annual-target-shops">
                  {otherShops.map((s) => (
                    <label key={s.id}>
                      <input
                        type="checkbox"
                        checked={targetIds.includes(s.id)}
                        onChange={(e) =>
                          setTargetIds((p) =>
                            e.target.checked
                              ? [...p, s.id]
                              : p.filter((id) => id !== s.id),
                          )
                        }
                      />
                      {s.name}
                    </label>
                  ))}
                </div>
              )}
              <p className="annual-affected-shops">
                Affected shops:{" "}
                {[shop, ...otherShops.filter((s) => affectedIds.includes(s.id))]
                  .map((s) => s.name)
                  .join(", ")}
              </p>
            </div>
          )}
          <div className="annual-editor-actions">
            <button className="btn" type="button" onClick={apply}>
              Save selected dates
            </button>
            <button
              className="btn-ghost"
              type="button"
              onClick={() => setSelected([])}
            >
              Clear selection
            </button>
          </div>
        </section>
      </div>

      {upcomingExceptions.length > 0 && (
        <details className="annual-saved-exceptions">
          <summary>
            Upcoming saved exceptions <span>{upcomingExceptions.length}</span>
          </summary>
          <div>
            {upcomingExceptions.map(([date, item]) => (
              <div key={date} className="annual-saved-exception">
                <span>
                  {formatDateDisplay(date, true)}: {typeLabel[item.type]}
                  {item.type !== "closed" ? ` ${item.open}-${item.close}` : ""}
                  {item.note ? ` - ${item.note}` : ""}
                </span>
                <button
                  className="btn-ghost text-rose"
                  type="button"
                  onClick={() => remove(date)}
                  aria-label={`Open shop and cancel schedule for ${formatDateDisplay(date, true)}`}
                >
                  <Trash2 size={14} />
                  <span>Open / cancel exception</span>
                </button>
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}
