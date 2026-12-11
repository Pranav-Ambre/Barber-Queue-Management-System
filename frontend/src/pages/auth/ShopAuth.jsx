import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Eye, EyeOff, UserRound } from "lucide-react";
import { useAuth } from "../../hooks/useAuth";
import { notifyError, notifySuccess } from "../../utils/toast";
import { isValidEmail } from "../../utils/validators";

export default function ShopAuth() {
  const nav = useNavigate();
  const { loginWithShop } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPwd, setShowPwd] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    if (!isValidEmail(email)) {
      notifyError("Enter a valid email address.");
      return;
    }
    if (!password) {
      notifyError("Enter your password.");
      return;
    }
    setBusy(true);
    try {
      await loginWithShop({ email, password });
      notifySuccess("Signed in to the shop dashboard.");
      nav("/shop");
    } catch (error) {
      notifyError(error.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="auth-shell auth-shell-shop">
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
            <span className="auth-kicker">Built for better business</span>
            <p className="auth-visual-title">Your shop.<br />In good hands.</p>
            <p className="auth-visual-caption">
              Keep your team in sync and your day running smoothly, all from one place.
            </p>
          </div>
          <span className="auth-visual-footer">MADE FOR THE PEOPLE BEHIND THE CHAIR</span>
        </div>
      </aside>
      <main className="auth-main">
        <div className="auth-card fade">
          <div className="auth-heading">
            <span className="auth-kicker">Shop &amp; manager access</span>
            <h1>Shop Sign In</h1>
            <p className="auth-intro">
            Sign in as a shop manager, assigned co-owner, or using shop credentials to manage this branch's operations.
            </p>
          </div>
          <form onSubmit={submit} className="auth-form">
            <input
              className="input"
              type="email"
              required
              placeholder="Shop or Co-Owner email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <div className="relative">
              <input name="password" aria-label="Password"
                className="input pr-10"
                type={showPwd ? "text" : "password"}
                required
                placeholder="Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type="button"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-coffee/50 hover:text-coffee transition-colors"
                onClick={() => setShowPwd((v) => !v)}
                tabIndex={-1}
                aria-label={showPwd ? "Hide password" : "Show password"}
              >
                {showPwd ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
            <button className="btn w-full" disabled={busy}>
              {busy ? "Signing in..." : "Sign in to shop dashboard"}
            </button>
          </form>
          <nav className="auth-role-links" aria-label="Other sign-in options">
            <Link to="/sign-in">
              <UserRound className="auth-link-icon" aria-hidden="true" />
              Owner/customer sign in
            </Link>
          </nav>
        </div>
      </main>
    </div>
  );
}
