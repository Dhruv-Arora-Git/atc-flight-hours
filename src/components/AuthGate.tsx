import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Lock,
  Mail,
  Radar,
  ShieldCheck,
} from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../lib/supabaseClient';

export const AuthGate: React.FC = () => {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [needsConfirmation, setNeedsConfirmation] = useState(false);

  if (!isSupabaseConfigured || !supabase) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#07090d] px-4 text-slate-100">
        <div className="surface-card max-w-lg space-y-4 p-7">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-xl font-semibold text-slate-50">
                Supabase Configuration Required
              </h1>
              <p className="text-xs text-slate-400">
                Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY
              </p>
            </div>
          </div>
          <p className="text-xs leading-relaxed text-slate-300">
            This application stores all sessions, reports, subjects, and
            milestones directly in Supabase PostgreSQL (no browser database). Add
            your public Supabase URL and publishable/anon key to{' '}
            <code className="font-mono-timer rounded bg-white/10 px-1.5 py-0.5 text-[11px]">
              .env
            </code>{' '}
            (or GitHub Actions secrets/variables for GitHub Pages) and reload.
          </p>
          <pre className="font-mono-timer overflow-x-auto rounded-xl border border-white/10 bg-black/40 p-3.5 text-[11px] text-slate-300">
{`VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-publishable-anon-key`}
          </pre>
        </div>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    setNeedsConfirmation(false);
    setLoading(true);
    try {
      if (mode === 'signin') {
        const { error: signInErr } = await supabase!.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInErr) throw signInErr;
      } else {
        const { data, error: signUpErr } = await supabase!.auth.signUp({
          email: email.trim(),
          password,
        });
        if (signUpErr) throw signUpErr;
        if (!data.session) {
          setNeedsConfirmation(true);
          setInfoMessage(
            'Account created. Check your email inbox/spam for the confirmation link, or confirm the user in Supabase Dashboard → Authentication → Users.'
          );
          setMode('signin');
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Authentication failed.';
      if (msg.toLowerCase().includes('email not confirmed')) {
        setNeedsConfirmation(true);
      }
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleResendConfirmation = async () => {
    if (!supabase || !email.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const { error: resendErr } = await supabase.auth.resend({
        type: 'signup',
        email: email.trim(),
      });
      if (resendErr) throw resendErr;
      setInfoMessage('Confirmation email resent. Check your inbox or spam folder.');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to resend confirmation email.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="atc-radar-grid flex min-h-screen items-center justify-center bg-[#07090d] px-4 py-10 text-slate-100">
      <div className="surface-card w-full max-w-md p-7 sm:p-8">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--accent)]/35 bg-[var(--accent-soft)] text-[var(--accent)]">
            <Radar className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-50">
              FlightHours · ATC
            </h1>
            <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-slate-400">
              AAI Study Timer · Cloud Sync
            </p>
          </div>
        </div>

        <div className="mb-5 flex rounded-xl border border-white/10 bg-[#07090d] p-1 text-xs">
          <button
            type="button"
            onClick={() => {
              setMode('signin');
              setError(null);
            }}
            className={`flex-1 rounded-lg py-2 font-medium transition ${
              mode === 'signin'
                ? 'bg-[var(--accent)] text-slate-950'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('signup');
              setError(null);
            }}
            className={`flex-1 rounded-lg py-2 font-medium transition ${
              mode === 'signup'
                ? 'bg-[var(--accent)] text-slate-950'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Create Account
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs text-slate-400">
              Email Address
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl border border-white/10 bg-[#07090d] py-2.5 pl-10 pr-3 text-sm text-slate-100 placeholder:text-slate-600 focus:border-[var(--accent)] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs text-slate-400">
              Password
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 6 characters"
                className="w-full rounded-xl border border-white/10 bg-[#07090d] py-2.5 pl-10 pr-3 text-sm text-slate-100 placeholder:text-slate-600 focus:border-[var(--accent)] focus:outline-none"
              />
            </div>
          </div>

          {error && (
            <div className="space-y-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200">
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-400" />
                <span>{error}</span>
              </div>
              {needsConfirmation && (
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleResendConfirmation}
                  className="font-semibold text-amber-300 underline hover:text-amber-200"
                >
                  Resend confirmation email
                </button>
              )}
            </div>
          )}

          {infoMessage && (
            <div className="flex items-start gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
              <span>{infoMessage}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            {loading
              ? 'Connecting to Supabase...'
              : mode === 'signin'
                ? 'Sign In to Flight Deck'
                : 'Create Cloud Account'}
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>

        <div className="mt-6 flex items-center gap-2 border-t border-white/[0.06] pt-4 text-[11px] text-slate-500">
          <ShieldCheck className="h-4 w-4 shrink-0 text-[var(--accent)]" />
          <span>
            Backed by Supabase PostgreSQL with Row Level Security (RLS). No
            local browser database is used.
          </span>
        </div>
      </div>
    </div>
  );
};
