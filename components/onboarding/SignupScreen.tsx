"use client";

import { useEffect, useRef, useState } from "react";
import { TalosAvatar } from "@/components/TalosAvatar";
import { authErrorText } from "@/lib/onboarding/authErrorText";
import { afterSignIn } from "@/lib/onboarding/afterSignIn";
import { onboardingStore } from "@/lib/onboarding/onboardingStore";
import { savedInviteCode } from "@/lib/onboarding/savedInviteCode";
import { createClient } from "@/utils/supabase/client";
import { LoginBack } from "./LoginBack";

// Supabase lets one address ask for a new code once a minute by default.
const RESEND_SECONDS = 60;
// Must match the hosted project's Email OTP length (Authentication > Providers > Email), which is 8.
const CODE_DIGITS = 8;

/**
 * Signup and sign-in, one screen: an email gets an 8-digit code, or Continue with Google.
 * The code comes first on iPhone, where it fills from Mail above the keyboard; Google comes
 * first elsewhere (`googleFirst`). `next` is where to go once signed in. Sign in and sign up are the
 * same code flow, so `onSwitch` only changes which one the screen says it is. `inviteCode`, from a
 * personal invite link, opens the invite code field already filled in, so any email passes.
 */
export function SignupScreen({ googleFirst, next, initialError, inviteCode, signIn, onInstall, onSwitch, onBack }: {
  googleFirst: boolean;
  next: string;
  initialError: string | null;
  inviteCode?: string | null;
  signIn?: boolean;
  onInstall?: () => void;
  onSwitch: () => void;
  onBack?: () => void;
}) {
  const [email, setEmail] = useState("");
  const [invite, setInvite] = useState<string | null>(inviteCode ?? null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(initialError);
  const [notInvited, setNotInvited] = useState(false);
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const codeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (resendAt <= now) return;
    const t = setTimeout(() => setNow(Date.now()), 1000);
    return () => clearTimeout(t);
  }, [resendAt, now]);

  const sendCode = async (to: string) => {
    setBusy(true);
    setError(null);
    const { error } = await createClient().auth.signInWithOtp({ email: to });
    setBusy(false);
    if (error) {
      setError(authErrorText(error));
      return false;
    }
    setSentTo(to);
    setCode("");
    setNow(Date.now());
    setResendAt(Date.now() + RESEND_SECONDS * 1000);
    setTimeout(() => codeRef.current?.focus(), 0);
    return true;
  };

  const submitEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    const to = email.trim().toLowerCase();
    if (!to) return;
    setBusy(true);
    setError(null);
    setNotInvited(false);
    const invited = await onboardingStore.checkInvite(to, invite?.trim() || undefined);
    setBusy(false);
    if (invited === "not_invited") return setNotInvited(true);
    if (invited === "failed") return setError("Couldn't check your invite. Try again.");
    await sendCode(to);
  };

  const verify = async (token: string) => {
    if (!sentTo || busy) return;
    setBusy(true);
    setError(null);
    const { error } = await createClient().auth.verifyOtp({ email: sentTo, token, type: "email" });
    if (error) {
      setBusy(false);
      setError(authErrorText(error));
      return;
    }
    savedInviteCode.clear();
    await onboardingStore.logEvent("signed_up", { method: "email" });
    location.replace(await afterSignIn(next, onboardingStore.getState));
  };

  const google = async () => {
    setBusy(true);
    setError(null);
    const { error } = await createClient().auth.signInWithOAuth({
      provider: "google",
      options: { scopes: "email profile", redirectTo: `${location.origin}/login?next=${encodeURIComponent(next)}` },
    });
    // On success the browser is already leaving for Google.
    if (error) {
      setBusy(false);
      setError(authErrorText(error));
    }
  };

  const wait = Math.max(0, Math.ceil((resendAt - now) / 1000));

  if (sentTo) {
    return (
      <main className="screen ob">
        <div className="ob-hero">
          <TalosAvatar size={56} />
          <h1>Check your email</h1>
          <p>
            We sent a {CODE_DIGITS}-digit code to <b>{sentTo}</b>. It can take a minute.
          </p>
        </div>
        <form
          className="card ob-card"
          onSubmit={(e) => {
            e.preventDefault();
            if (code.length === CODE_DIGITS) verify(code);
          }}
        >
          <input
            ref={codeRef}
            className="input ob-code"
            aria-label={`${CODE_DIGITS}-digit code`}
            autoComplete="one-time-code"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={CODE_DIGITS}
            value={code}
            onChange={(e) => {
              const digits = e.target.value.replace(/\D/g, "").slice(0, CODE_DIGITS);
              setCode(digits);
              if (digits.length === CODE_DIGITS) verify(digits);
            }}
          />
          {error && <p className="ob-error" role="alert">{error}</p>}
          <button type="submit" className="btn btn-primary btn-block" disabled={busy || code.length !== CODE_DIGITS}>
            {busy ? "Checking…" : "Continue"}
          </button>
          <div className="ob-actions">
            <button type="button" className="ob-link" disabled={busy || wait > 0} onClick={() => sendCode(sentTo)}>
              {wait > 0 ? `Send a new code in ${wait}s` : "Send a new code"}
            </button>
            <button
              type="button"
              className="ob-link"
              onClick={() => {
                setSentTo(null);
                setError(null);
              }}
            >
              Use a different email
            </button>
            {onInstall && (
              <button type="button" className="ob-link" onClick={onInstall}>
                Add to your home screen
              </button>
            )}
          </div>
        </form>
      </main>
    );
  }

  const googleButton = (
    <button type="button" className={`btn btn-block${googleFirst ? " btn-primary" : ""}`} onClick={google} disabled={busy}>
      Continue with Google
    </button>
  );

  return (
    <main className="screen ob">
      <div className="ob-hero">
        {onBack && <LoginBack onBack={onBack} />}
        <TalosAvatar size={56} />
        <h1>{signIn ? "Sign in" : "Sign up for Talos"}</h1>
        {!signIn && <p>Log anything in a sentence. It takes about three minutes to set up.</p>}
      </div>
      <section className="card ob-card">
        {googleFirst && (
          <>
            {googleButton}
            <div className="ob-divider">or</div>
          </>
        )}
        <form className="ob-actions" onSubmit={submitEmail}>
          <label className="field">
            <span className="label">Email</span>
            <input className="input" type="email" autoComplete="email" inputMode="email" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          {invite === null ? (
            <button type="button" className="ob-link" style={{ textAlign: "left" }} onClick={() => setInvite("")}>
              Have a code?
            </button>
          ) : (
            <label className="field">
              <span className="label">Invite code</span>
              <input className="input" autoCapitalize="characters" autoComplete="off" value={invite} onChange={(e) => setInvite(e.target.value)} />
            </label>
          )}
          {notInvited && (
            <p className="ob-error" role="alert">
              Talos is invite-only for now. If someone invited you, use the email they invited, or enter your invite code.
            </p>
          )}
          {error && <p className="ob-error" role="alert">{error}</p>}
          <button type="submit" className={`btn btn-block${googleFirst ? "" : " btn-primary"}`} disabled={busy || !email.trim()}>
            {busy ? "Sending…" : "Email me a code"}
          </button>
        </form>
        {!googleFirst && (
          <>
            <div className="ob-divider">or</div>
            {googleButton}
          </>
        )}
      </section>
      <div className="ob-actions">
        <p className="ob-switch">
          {signIn ? "New to Talos? " : "Already have an account? "}
          <button type="button" className="ob-link" onClick={() => { setError(null); setNotInvited(false); onSwitch(); }}>
            {signIn ? "Sign up" : "Sign in"}
          </button>
        </p>
        {onInstall && (
          <button type="button" className="ob-link" onClick={onInstall}>
            Add to your home screen
          </button>
        )}
      </div>
    </main>
  );
}
