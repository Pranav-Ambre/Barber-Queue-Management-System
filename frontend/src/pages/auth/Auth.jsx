import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import {
  Eye,
  EyeOff,
  Scissors,
  ShieldCheck,
  Store,
  UserRound,
} from "lucide-react";
import { useAuth } from "../../hooks/useAuth";
import { notifyError, notifySuccess } from "../../utils/toast";
import {
  isValidEmail,
  isValidName,
  isValidOtp,
  isStrongPassword,
} from "../../utils/validators";

export default function Auth({ mode }) {
  const nav = useNavigate();
  const location = useLocation();
  const auth = useAuth();
  const [q] = useSearchParams();
  const requestedRole = q.get("role");
  const role = ["owner", "admin"].includes(requestedRole)
    ? requestedRole
    : "customer";
  const isAdmin = role === "admin";

  const [step, setStep] = useState("form");
  const [loginMethod, setLoginMethod] = useState("password");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPwd, setShowPwd] = useState({});
  const togglePwd = (key) => setShowPwd((p) => ({ ...p, [key]: !p[key] }));
  const PwdToggle = ({ name }) => (
    <button
      type="button"
      onClick={() => togglePwd(name)}
      className="absolute right-3 top-1/2 -translate-y-1/2 text-coffee/50 hover:text-coffee transition-colors"
      tabIndex={-1}
      aria-label={showPwd[name] ? "Hide password" : "Show password"}
    >
      {showPwd[name] ? <EyeOff size={16} /> : <Eye size={16} />}
    </button>
  );

  useEffect(() => {
    if (isAdmin && mode === "signin") setLoginMethod("otp");
  }, [isAdmin, mode]);

  useEffect(() => {
    if (mode === "reset" && (!location.state?.email || !location.state?.code))
      nav("/forgot-password", { replace: true });
  }, [location.state, mode, nav]);

  const titles = {
    signin: "Sign in",
    create: "Create your account",
    forgot: "Forgot password",
    reset: "Reset password",
  };
  const otpRequestNotice =
    mode === "create"
      ? "If this email is eligible for a new account, a code will arrive shortly."
      : mode === "forgot"
        ? "If an account exists for this email, a reset code will arrive shortly."
        : "If an account exists for this email, a code will arrive shortly.";

  const sendOtp = async (e) => {
    e?.preventDefault();
    setErr("");
    if (!isValidEmail(email)) {
      setErr("Enter a valid email address.");
      return;
    }
    if (mode === "create") {
      if (!name.trim() || !isValidName(name)) {
        setErr("Enter a valid name (2 to 60 alphabetic characters).");
        return;
      }
      if (!isStrongPassword(password)) {
        setErr("Use 12-128 characters with uppercase, lowercase, a number and a symbol.");
        return;
      }
    }
    setBusy(true);

    try {
      await auth.requestOtp({
        email,
        role,
        name,
        password,
        intent: mode,
      });

      setStep("otp");
      notifySuccess("Request received. Check your email if a code can be sent.");
    } catch (error) {
      notifyError(error.message);
    } finally {
      setBusy(false);
    }
  };

  const loginWithPassword = async (e) => {
    e.preventDefault();
    setErr("");
    if (!isValidEmail(email)) {
      setErr("Enter a valid email address.");
      return;
    }
    if (!password) {
      setErr("Enter your password.");
      return;
    }
    setBusy(true);

    try {
      const account = await auth.loginWithPassword({
        email,
        password,
        role,
      });

      nav(
        account.role === "owner"
          ? "/owner"
          : account.role === "admin"
            ? "/admin"
            : "/app",
      );
    } catch (error) {
      notifyError(error.message);
    } finally {
      setBusy(false);
    }
  };

  const verify = async (e) => {
    e.preventDefault();
    setErr("");
    if (!isValidOtp(otp)) {
      setErr("Enter the valid 6-digit verification code.");
      return;
    }
    setBusy(true);

    try {
      if (mode === "forgot") {
        await auth.verifyOtp({ email, otp, role, intent: "forgot" });
        nav("/reset-password", { state: { email, otp, role } });
        return;
      }

      const account = await auth.verifyOtp({
        email,
        otp,
        role,
        name,
        password,
        intent: mode,
      });

      nav(
        account.role === "owner"
          ? "/owner"
          : account.role === "admin"
            ? "/admin"
            : "/app",
      );
    } catch (error) {
      notifyError(error.message);
    } finally {
      setBusy(false);
    }
  };

  const submitReset = async (e) => {
    e.preventDefault();
    setErr("");
    if (!isStrongPassword(newPassword)) {
      setErr("Use 12-128 characters with uppercase, lowercase, a number and a symbol.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setErr("Passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      await auth.resetPassword({
        email: location.state.email,
        role: location.state.role,
        code: location.state.otp,
        password: newPassword,
      });
      notifySuccess("Password reset successfully. Sign in with your new password.");
      nav(`/sign-in?role=${encodeURIComponent(location.state.role || "customer")}`);
    } catch (error) {
      notifyError(error.message);
    } finally {
      setBusy(false);
    }
  };

  const passwordForm = (
    <form onSubmit={loginWithPassword} className="space-y-4 mt-6">
      <input name="emailAddress" aria-label="Email address"
        type="email"
        required
        pattern="^[A-Za-z0-9.!#$%&'+\/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$"
        value={email}
        onChange={(e) => {
          setEmail(e.target.value);
          setErr("");
        }}
        placeholder="Email address"
        className="input"
      />

      <div className="relative">
        <input name="password" aria-label="Password"
          type={showPwd["signin"] ? "text" : "password"}
          required
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            setErr("");
          }}
          placeholder="Password"
          className="input pr-10"
        />
        <PwdToggle name="signin" />
      </div>

      {err && <p className="text-sm text-rose">{err}</p>}

      <button className="btn w-full" disabled={busy}>
        {busy ? "Signing in..." : "Sign in"}
      </button>

      <button
        type="button"
        onClick={() => {
          setLoginMethod("otp");
          setErr("");
        }}
        className="text-sm underline"
      >
        Sign in with OTP instead
      </button>

      <Link to="/forgot-password" className="block text-sm underline">
        Forgot password?
      </Link>
    </form>
  );

  const otpLoginForm = (
    <form onSubmit={sendOtp} className="space-y-4 mt-6">
      <input name="emailAddress" aria-label="Email address"
        type="email"
        required
        pattern="^[A-Za-z0-9.!#$%&'+\/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$"
        value={email}
        onChange={(e) => {
          setEmail(e.target.value);
          setErr("");
        }}
        placeholder="Email address"
        className="input"
      />

      {err && <p className="text-sm text-rose">{err}</p>}

      <button className="btn w-full" disabled={busy}>
        {busy ? "Sending..." : "Send OTP"}
      </button>

      <button
        type="button"
        onClick={() => {
          setLoginMethod("password");
          setErr("");
        }}
        className="text-sm underline"
      >
        Sign in with password instead
      </button>
    </form>
  );

  const createForm = (
    <form onSubmit={sendOtp} className="space-y-4 mt-6">
      <input name="fullName" aria-label="Full name"
        required
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Full name"
        className="input"
      />

      <input name="emailAddress" aria-label="Email address"
        type="email"
        required
        pattern="^[A-Za-z0-9.!#$%&'+\/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$"
        value={email}
        onChange={(e) => {
          setEmail(e.target.value);
          setErr("");
        }}
        placeholder="Email address"
        className="input"
      />

      <div className="relative">
        <input name="createPassword" aria-label="Create password (12-128 characters)"
          type={showPwd["create"] ? "text" : "password"}
          required
          minLength={12}
          maxLength={128}
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            setErr("");
          }}
          placeholder="Create password (12-128 characters)"
          className="input pr-10"
        />
        <PwdToggle name="create" />
      </div>

      {err && <p className="text-sm text-rose">{err}</p>}

      <button className="btn w-full" disabled={busy}>
        {busy ? "Sending..." : "Send OTP"}
      </button>
    </form>
  );

  return (
    <div className={`auth-shell auth-shell-${role}`}>
      <aside className="auth-visual">
        <img
          src="https://images.unsplash.com/photo-1585747860715-2ba37e788b70?auto=format&fit=crop&w=1000&q=70"
          className="auth-visual-image"
          alt=""
        />
        <div className="auth-visual-shade" />
        <div className="auth-visual-content">
          <Link to="/" className="auth-brand">
          <img
            src="/assets/barber-queue-logo-inverse.svg"
            alt="Barber Queue"
            className="auth-brand-logo"
          />
          </Link>
          <div className="auth-visual-copy">
            <span className="auth-kicker">A better kind of grooming</span>
            <p className="auth-visual-title">Your time.<br />Well spent.</p>
            <p className="auth-visual-caption">
              Thoughtful service, effortless booking, and a sharper way to visit your barber.
            </p>
          </div>
          <span className="auth-visual-footer">GOOD GROOMING, ON YOUR SCHEDULE</span>
        </div>
      </aside>

      <main className="auth-main">
        <div className="auth-card fade">
          <div className="auth-heading">
            <span className="auth-kicker">{role === "admin" ? "Administration" : role === "owner" ? "For shop owners" : "Welcome to Barber Queue"}</span>
            <h1>{titles[mode]}</h1>
            <p className="auth-intro">
              {mode === "create"
                ? "Create an account to make every visit a little easier."
                : mode === "forgot"
                  ? "Enter your email and we’ll help you get back into your account."
                  : mode === "reset"
                    ? "Choose a new password to secure your account."
                    : isAdmin
                      ? "Sign in securely to manage the Barber Queue platform."
                      : role === "owner"
                        ? "Sign in to manage your shop and keep your business moving."
                        : "Sign in to book your next visit and stay on top of your queue."}
            </p>
          </div>

          {(mode === "create" || role !== "customer") && (
            <p className="auth-role-badge">{role} account</p>
          )}

          {mode === "reset" ? (
            <form onSubmit={submitReset} className="space-y-4 mt-6">
              <div className="relative">
                <input name="newPassword" aria-label="New password"
                  type={showPwd["new"] ? "text" : "password"}
                  required
                  minLength={12}
                  maxLength={128}
                  placeholder="New password"
                  className="input pr-10"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
                <PwdToggle name="new" />
              </div>
              <div className="relative">
                <input name="confirmPassword" aria-label="Confirm password"
                  type={showPwd["confirm"] ? "text" : "password"}
                  required
                  placeholder="Confirm password"
                  className="input pr-10"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                />
                <PwdToggle name="confirm" />
              </div>
              {err && <p className="text-sm text-rose">{err}</p>}
              <button className="btn w-full" disabled={busy}>
                {busy ? "Resetting..." : "Reset password"}
              </button>
            </form>
          ) : mode === "create" && step === "form" ? (
            createForm
          ) : mode === "signin" && step === "form" ? (
            <>
              {isAdmin ? (
                otpLoginForm
              ) : (
                <>
                  <div className="auth-tabs">
                    <button
                      type="button"
                      onClick={() => {
                        setLoginMethod("password");
                        setErr("");
                      }}
                      className={`auth-tab ${
                        loginMethod === "password"
                          ? "is-active"
                          : ""
                      }`}
                    >
                      Password
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLoginMethod("otp");
                        setErr("");
                      }}
                      className={`auth-tab ${
                        loginMethod === "otp" ? "is-active" : ""
                      }`}
                    >
                      OTP
                    </button>
                  </div>
                  {loginMethod === "password" ? passwordForm : otpLoginForm}
                </>
              )}
            </>
          ) : step === "form" ? (
            <form onSubmit={sendOtp} className="space-y-4 mt-6">
              <input name="emailAddress" aria-label="Email address"
                type="email"
                required
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setErr("");
                }}
                placeholder="Email address"
                className="input"
              />
              {err && <p className="text-sm text-rose">{err}</p>}
              <button className="btn w-full" disabled={busy}>
                {busy ? "Sending..." : "Send OTP"}
              </button>
            </form>
          ) : (
            <form onSubmit={verify} className="space-y-4 mt-6">
              <p className="text-sm text-coffee/70">{otpRequestNotice}</p>
              {mode === "create" && (
                <p className="text-sm text-coffee/70">
                  Already have an account?{" "}
                  <Link
                    className="underline"
                    to={`/sign-in${role !== "customer" ? `?role=${role}` : ""}`}
                  >
                    Sign in
                  </Link>{" "}
                  or{" "}
                  <Link
                    className="underline"
                    to={`/forgot-password${role !== "customer" ? `?role=${role}` : ""}`}
                  >
                    reset your password
                  </Link>
                  .
                </p>
              )}

              <input name="enterCode" aria-label="Enter code"
                inputMode="numeric"
                maxLength={6}
                value={otp}
                onChange={(e) => {
                  setOtp(e.target.value.replace(/\D/g, ""));
                  setErr("");
                }}
                placeholder="Enter code"
                className={`input tracking-[.5em] text-center text-xl ${
                  err ? "!border-rose" : ""
                }`}
              />

              {err && <p className="text-sm text-rose">{err}</p>}

              <button className="btn w-full" disabled={busy || otp.length < 6}>
                {busy ? "Verifying..." : "Verify"}
              </button>

              <button
                type="button"
                onClick={sendOtp}
                className="text-sm underline"
              >
                Resend OTP
              </button>
            </form>
          )}

          {mode === "signin" && (
            <nav className="auth-role-links" aria-label="Other sign-in options">
              {role === "owner" ? (
                <>
                  <Link to="/sign-in">
                    <UserRound className="auth-link-icon" aria-hidden="true" />
                    Customer sign in
                  </Link>
                  <Link to="/shop-sign-in">
                    <Scissors className="auth-link-icon" aria-hidden="true" />
                    Shop / Co-Owner login
                  </Link>
                </>
              ) : role === "admin" ? (
                <Link to="/sign-in">
                  <UserRound className="auth-link-icon" aria-hidden="true" />
                  Customer sign in
                </Link>
              ) : (
                <>
                  <Link to="/sign-in?role=owner">
                    <Store className="auth-link-icon" aria-hidden="true" />
                    Shop owner? Sign in here
                  </Link>
                  <Link to="/sign-in?role=admin">
                    <ShieldCheck className="auth-link-icon" aria-hidden="true" />
                    Admin
                  </Link>
                  <Link to="/shop-sign-in">
                    <Scissors className="auth-link-icon" aria-hidden="true" />
                    Shop / Co-Owner login
                  </Link>
                </>
              )}
            </nav>
          )}

          <p className="auth-account-prompt">
            {mode === "create" ? (
              <>
                Have an account?{" "}
                <Link
                  to={`/sign-in${role !== "customer" ? `?role=${role}` : ""}`}
                >
                  Sign in
                </Link>
              </>
            ) : (
              <>
                New here?{" "}
                <Link to="/get-started">
                  Create account
                </Link>
              </>
            )}
          </p>
        </div>
      </main>
    </div>
  );
}
