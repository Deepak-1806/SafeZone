import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  MapPin,
  Shield,
  User,
  Users,
} from 'lucide-react';
import { useSafeZone } from '../context/SafeZoneContext';
import { HERO_CITYSCAPE_URL } from '../lib/constants';
import {
  AUTH_LIMITS,
  SCHEMA_LIMITS,
  validateEmailInput,
  validateSignInInput,
  validateSignUpInput,
} from '../lib/validation';

export type AuthMode = 'signin' | 'signup' | 'forgot';

interface AuthViewProps {
  mode: AuthMode;
  onChangeMode: (mode: AuthMode) => void;
  onSuccess: () => void;
  onBack: () => void;
}

function GoogleMark() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

export function AuthView({ mode, onChangeMode, onSuccess, onBack }: AuthViewProps) {
  const {
    authBusy,
    syncError,
    clearSyncError,
    enterGuestMode,
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    sendPasswordReset,
  } = useSafeZone();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [resetSentTo, setResetSentTo] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);

  useEffect(() => {
    setError(null);
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setShowConfirmPassword(false);
    if (mode !== 'forgot') {
      setResetSentTo(null);
    }
  }, [mode]);

  const busy = submitting || googleSubmitting || authBusy;

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    const validationError = validateSignInInput({ email, password });
    if (validationError) {
      setError(validationError);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await signInWithEmail(email, password);
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    const validationError = validateSignUpInput({
      fullName,
      email,
      password,
      confirmPassword,
    });
    if (validationError) {
      setError(validationError);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await signUpWithEmail(fullName, email, password);
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create your account. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    const validationError = validateEmailInput(email);
    if (validationError) {
      setError(validationError);
      return;
    }
    setSubmitting(true);
    setError(null);
    setResetSentTo(null);
    try {
      await sendPasswordReset(email);
      setResetSentTo(email.trim());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send reset email. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogle = async () => {
    setGoogleSubmitting(true);
    setError(null);
    clearSyncError();
    try {
      const ok = await signInWithGoogle();
      if (ok) {
        onSuccess();
      }
    } finally {
      setGoogleSubmitting(false);
    }
  };

  const handleContinueAsGuest = () => {
    setError(null);
    clearSyncError();
    enterGuestMode();
    onBack();
  };

  const displayedError = error || syncError;

  const passwordLongEnough = password.length >= AUTH_LIMITS.PASSWORD_MIN;
  const passwordsMatch = confirmPassword.length > 0 && password === confirmPassword;

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-slate-900 flex flex-col">
      {/* Compact top navigation bar matching SafeZone header */}
      <header className="sticky top-0 z-30 h-14 md:h-16 bg-white/95 backdrop-blur-md border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto h-full px-4 md:px-8 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onBack}
            className="font-display text-lg md:text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            SafeZone
          </button>
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors min-h-[40px] px-2 cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to dashboard
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-8 md:py-12">
        <div className="w-full max-w-5xl bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm grid grid-cols-1 lg:grid-cols-12">
          {/* Left editorial visual panel (desktop) */}
          <aside className="hidden lg:flex lg:col-span-5 relative flex-col justify-between bg-slate-900 text-white p-10 overflow-hidden">
            <img
              src={HERO_CITYSCAPE_URL}
              alt="Warmly lit modern city promenade at twilight"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover object-center opacity-45"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-b from-slate-950/85 via-slate-950/75 to-slate-950/90"
            />

            <div className="relative z-10 space-y-4">
              <p className="text-xs font-semibold uppercase tracking-widest text-teal-300">
                Personal Safety Network
              </p>
              <h2 className="font-display text-3xl font-bold leading-tight tracking-tight text-white">
                Calm, ready protection whenever you need it.
              </h2>
              <p className="text-sm text-slate-300 leading-relaxed">
                Sign in to sync your trusted emergency contacts, review alert history, and share revocable live location links across devices.
              </p>
            </div>

            <div className="relative z-10 space-y-5 pt-8 border-t border-white/15">
              <div className="flex items-start gap-3">
                <Shield className="w-5 h-5 text-teal-300 shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-semibold text-white">One-hold SOS alerts</p>
                  <p className="text-xs text-slate-300 mt-0.5">
                    Prepare emergency messages with your GPS coordinates in seconds.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <MapPin className="w-5 h-5 text-teal-300 shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-semibold text-white">Revocable live location</p>
                  <p className="text-xs text-slate-300 mt-0.5">
                    Share an unguessable tracking link only when you choose to turn it on.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Users className="w-5 h-5 text-teal-300 shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-semibold text-white">Synced trusted circle</p>
                  <p className="text-xs text-slate-300 mt-0.5">
                    Your contacts and notes stay private to your SafeZone account.
                  </p>
                </div>
              </div>
            </div>
          </aside>

          {/* Right auth form panel */}
          <section className="lg:col-span-7 p-6 sm:p-10 md:p-12 flex flex-col justify-center">
            <div className="w-full max-w-md mx-auto">
              {/* Mobile/tablet calm header */}
              {mode === 'signin' && (
                <>
                  <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
                    Sign in to SafeZone
                  </h1>
                  <p className="text-sm text-slate-600 mt-2">
                    Welcome back. Enter your details to access your account.
                  </p>
                </>
              )}

              {mode === 'signup' && (
                <>
                  <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
                    Create your account
                  </h1>
                  <p className="text-sm text-slate-600 mt-2">
                    Set up your SafeZone profile to back up contacts and share live links.
                  </p>
                </>
              )}

              {mode === 'forgot' && (
                <>
                  <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
                    Reset your password
                  </h1>
                  <p className="text-sm text-slate-600 mt-2">
                    Enter your account email and we will send you a link to choose a new password.
                  </p>
                </>
              )}

              {/* Error banner */}
              {displayedError && (
                <div
                  role="alert"
                  className="mt-6 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
                >
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <span className="leading-snug">{displayedError}</span>
                </div>
              )}

              {/* Password reset success confirmation */}
              {mode === 'forgot' && resetSentTo && (
                <div
                  role="status"
                  className="mt-6 flex items-start gap-2.5 rounded-lg border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-950"
                >
                  <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
                  <span className="leading-snug">
                    If an account exists for <strong className="font-semibold">{resetSentTo}</strong>, a password reset link has been sent. Check your inbox and spam folder.
                  </span>
                </div>
              )}

              {/* SIGN IN FORM */}
              {mode === 'signin' && (
                <div className="mt-7 space-y-5">
                  <form onSubmit={(e) => void handleSignIn(e)} noValidate className="space-y-4">
                    <div>
                      <label htmlFor="signin-email" className="block text-sm font-medium text-slate-700 mb-1.5">
                        Email address
                      </label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="signin-email"
                          name="email"
                          type="email"
                          autoComplete="email"
                          required
                          maxLength={SCHEMA_LIMITS.EMAIL_MAX}
                          value={email}
                          onChange={(e) => {
                            setEmail(e.target.value);
                            if (error) setError(null);
                          }}
                          placeholder="you@example.com"
                          className="w-full min-h-[44px] pl-10 pr-3.5 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label htmlFor="signin-password" className="block text-sm font-medium text-slate-700">
                          Password
                        </label>
                        <button
                          type="button"
                          onClick={() => onChangeMode('forgot')}
                          className="text-xs font-semibold text-teal-700 hover:text-teal-900 cursor-pointer"
                        >
                          Forgot password?
                        </button>
                      </div>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="signin-password"
                          name="password"
                          type={showPassword ? 'text' : 'password'}
                          autoComplete="current-password"
                          required
                          value={password}
                          onChange={(e) => {
                            setPassword(e.target.value);
                            if (error) setError(null);
                          }}
                          placeholder="Enter your password"
                          className="w-full min-h-[44px] pl-10 pr-11 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-slate-800 rounded-md cursor-pointer"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full min-h-[44px] mt-1 inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-60 transition-colors cursor-pointer"
                    >
                      {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                      {submitting ? 'Signing In...' : 'Sign In'}
                    </button>
                  </form>

                  <div className="relative flex items-center py-1">
                    <div className="flex-1 border-t border-slate-200" />
                    <span className="px-3 text-xs font-medium text-slate-500 uppercase tracking-wider">
                      or
                    </span>
                    <div className="flex-1 border-t border-slate-200" />
                  </div>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleGoogle()}
                    className="w-full min-h-[44px] inline-flex items-center justify-center gap-2.5 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    {googleSubmitting ? (
                      <Loader2 className="w-4 h-4 animate-spin text-slate-600" />
                    ) : (
                      <GoogleMark />
                    )}
                    Sign in with Google
                  </button>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleContinueAsGuest}
                    className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg border border-teal-200 bg-teal-50/70 text-sm font-semibold text-teal-900 hover:bg-teal-100/70 disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    Continue as Guest
                  </button>
                  <p className="text-[11px] text-slate-500 text-center -mt-3">
                    Use SOS, GPS location, and emergency contacts without an account. Guest contacts stay saved on this device.
                  </p>

                  <p className="text-center text-sm text-slate-600 pt-2">
                    New to SafeZone?{' '}
                    <button
                      type="button"
                      onClick={() => onChangeMode('signup')}
                      className="font-semibold text-teal-700 hover:text-teal-900 underline-offset-2 hover:underline cursor-pointer"
                    >
                      Create Account
                    </button>
                  </p>
                </div>
              )}

              {/* SIGN UP FORM */}
              {mode === 'signup' && (
                <div className="mt-7 space-y-5">
                  <form onSubmit={(e) => void handleSignUp(e)} noValidate className="space-y-4">
                    <div>
                      <label htmlFor="signup-name" className="block text-sm font-medium text-slate-700 mb-1.5">
                        Full name
                      </label>
                      <div className="relative">
                        <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="signup-name"
                          name="name"
                          type="text"
                          autoComplete="name"
                          required
                          maxLength={SCHEMA_LIMITS.DISPLAY_NAME_MAX}
                          value={fullName}
                          onChange={(e) => {
                            setFullName(e.target.value);
                            if (error) setError(null);
                          }}
                          placeholder="Enter your full name"
                          className="w-full min-h-[44px] pl-10 pr-3.5 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                        />
                      </div>
                    </div>

                    <div>
                      <label htmlFor="signup-email" className="block text-sm font-medium text-slate-700 mb-1.5">
                        Email address
                      </label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="signup-email"
                          name="email"
                          type="email"
                          autoComplete="email"
                          required
                          maxLength={SCHEMA_LIMITS.EMAIL_MAX}
                          value={email}
                          onChange={(e) => {
                            setEmail(e.target.value);
                            if (error) setError(null);
                          }}
                          placeholder="you@example.com"
                          className="w-full min-h-[44px] pl-10 pr-3.5 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                        />
                      </div>
                    </div>

                    <div>
                      <label htmlFor="signup-password" className="block text-sm font-medium text-slate-700 mb-1.5">
                        Password
                      </label>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="signup-password"
                          name="new-password"
                          type={showPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          required
                          minLength={AUTH_LIMITS.PASSWORD_MIN}
                          maxLength={AUTH_LIMITS.PASSWORD_MAX}
                          value={password}
                          onChange={(e) => {
                            setPassword(e.target.value);
                            if (error) setError(null);
                          }}
                          placeholder="At least 8 characters"
                          className="w-full min-h-[44px] pl-10 pr-11 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-slate-800 rounded-md cursor-pointer"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                      <p className={`text-xs mt-1.5 ${password.length > 0 && passwordLongEnough ? 'text-teal-700' : 'text-slate-500'}`}>
                        {password.length > 0 && passwordLongEnough
                          ? 'Password length looks good.'
                          : `Use at least ${AUTH_LIMITS.PASSWORD_MIN} characters.`}
                      </p>
                    </div>

                    <div>
                      <label htmlFor="signup-confirm" className="block text-sm font-medium text-slate-700 mb-1.5">
                        Confirm password
                      </label>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="signup-confirm"
                          name="confirm-password"
                          type={showConfirmPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          required
                          maxLength={AUTH_LIMITS.PASSWORD_MAX}
                          value={confirmPassword}
                          onChange={(e) => {
                            setConfirmPassword(e.target.value);
                            if (error) setError(null);
                          }}
                          placeholder="Re-enter your password"
                          className="w-full min-h-[44px] pl-10 pr-11 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfirmPassword((prev) => !prev)}
                          aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                          className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-slate-800 rounded-md cursor-pointer"
                        >
                          {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                      {confirmPassword.length > 0 && (
                        <p className={`text-xs mt-1.5 ${passwordsMatch ? 'text-teal-700' : 'text-red-600'}`}>
                          {passwordsMatch ? 'Passwords match.' : 'Passwords do not match.'}
                        </p>
                      )}
                    </div>

                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full min-h-[44px] mt-1 inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-60 transition-colors cursor-pointer"
                    >
                      {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                      {submitting ? 'Creating Account...' : 'Create Account'}
                    </button>
                  </form>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleContinueAsGuest}
                    className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg border border-teal-200 bg-teal-50/70 text-sm font-semibold text-teal-900 hover:bg-teal-100/70 disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    Continue as Guest
                  </button>
                  <p className="text-[11px] text-slate-500 text-center -mt-3">
                    Guest contacts are stored only on this device and can be transferred later if you create an account.
                  </p>

                  <p className="text-center text-sm text-slate-600 pt-2">
                    Already have an account?{' '}
                    <button
                      type="button"
                      onClick={() => onChangeMode('signin')}
                      className="font-semibold text-teal-700 hover:text-teal-900 underline-offset-2 hover:underline cursor-pointer"
                    >
                      Sign In
                    </button>
                  </p>
                </div>
              )}

              {/* FORGOT PASSWORD FORM */}
              {mode === 'forgot' && (
                <div className="mt-7 space-y-5">
                  <form onSubmit={(e) => void handleForgotPassword(e)} noValidate className="space-y-4">
                    <div>
                      <label htmlFor="forgot-email" className="block text-sm font-medium text-slate-700 mb-1.5">
                        Email address
                      </label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="forgot-email"
                          name="email"
                          type="email"
                          autoComplete="email"
                          required
                          maxLength={SCHEMA_LIMITS.EMAIL_MAX}
                          value={email}
                          onChange={(e) => {
                            setEmail(e.target.value);
                            if (error) setError(null);
                          }}
                          placeholder="you@example.com"
                          className="w-full min-h-[44px] pl-10 pr-3.5 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-60 transition-colors cursor-pointer"
                    >
                      {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                      {submitting ? 'Sending Link...' : 'Send Reset Link'}
                    </button>
                  </form>

                  <p className="text-center text-sm text-slate-600 pt-2">
                    Remembered your password?{' '}
                    <button
                      type="button"
                      onClick={() => onChangeMode('signin')}
                      className="font-semibold text-teal-700 hover:text-teal-900 underline-offset-2 hover:underline cursor-pointer"
                    >
                      Sign In
                    </button>
                  </p>
                </div>
              )}

              <p className="mt-8 text-xs text-slate-500 leading-relaxed text-center">
                In an immediate emergency, you can always return to the dashboard to dial local emergency services without signing in.
              </p>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
