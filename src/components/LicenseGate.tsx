/**
 * LicenseGate — sign-in for the offline app.
 *
 * First launch shows the owner setup form. After that, everyone signs in with
 * their email and access code, checked on this laptop.
 */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLicense } from '@/contexts/LicenseContext';
import { needsFirstRunSetup, signInWithAccessCode } from '@/lib/firebase';
import { BrandLogo } from '@/components/BrandLogo';
import { OwnerSetup } from '@/components/OwnerSetup';
import {
  Loader2,
  Mail,
  KeyRound,
  Eye,
  EyeOff,
  AlertCircle,
  ArrowRight,
  ArrowLeft,
} from 'lucide-react';

interface Props {
  children: React.ReactNode;
}

export function LicenseGate({ children }: Props) {
  const { isLicenseValid, user } = useLicense();

  // Two-step Email -> Access Code state
  const [codeStep, setCodeStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState('');
  const [accessCode, setAccessCode] = useState('');
  const [showCode, setShowCode] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [needsSetup, setNeedsSetup] = useState<boolean | null>(null);

  useEffect(() => {
    if (user) return;
    needsFirstRunSetup()
      .then(setNeedsSetup)
      .catch((err) => {
        setNeedsSetup(false);
        setError(err.message);
      });
  }, [user]);

  if (isLicenseValid && user) return <>{children}</>;

  // Signed in but the profile is still loading, or first-run check in progress.
  if (user || needsSetup === null) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (needsSetup) return <OwnerSetup onDone={() => setNeedsSetup(false)} />;

  const submitEmailStep = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const trimmed = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setError('Please enter a valid email address.');
      return;
    }
    setEmail(trimmed);
    setAccessCode('');
    setCodeStep('code');
  };

  const submitAccessCodeSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!accessCode.trim()) {
      setError('Please enter your access code.');
      return;
    }
    setLoading(true);
    const res = await signInWithAccessCode(email.trim(), accessCode.trim());
    if (res.error) {
      setError(res.error);
    }
    setLoading(false);
  };

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-card border border-border/50 squircle-xl p-6 sm:p-8 shadow-2xl">
        <div className="text-center mb-7">
          <BrandLogo className="mx-auto h-11 sm:h-12" />
          <p className="text-sm text-muted-foreground mt-1.5">Sign in to continue</p>
        </div>

        {error && (
          <div
            className="mb-4 flex items-start gap-2 text-sm text-destructive bg-destructive/10 border border-destructive/30 squircle-sm p-3"
            role="alert"
          >
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {codeStep === 'email' ? (
          <form onSubmit={submitEmailStep} className="space-y-4">
            <div className="relative">
              <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                placeholder="you@example.com"
                aria-label="Email address"
                autoComplete="email"
                maxLength={120}
                className="w-full pl-10 pr-4 py-3 squircle-sm bg-muted border border-border/50 text-sm focus:outline-none focus:ring-2 focus:ring-primary/50 min-h-[44px]"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 squircle tap-press border border-border bg-background hover:bg-muted text-foreground font-medium disabled:opacity-50 flex items-center justify-center gap-2 min-h-[44px]"
            >
              <span>Continue</span>
              <ArrowRight className="h-4 w-4" />
            </button>
            <p className="text-xs text-muted-foreground text-center leading-relaxed">
              Enter your registered email first, then enter the access code issued by your administrator.
            </p>
          </form>
        ) : (
          <form onSubmit={submitAccessCodeSignIn} className="space-y-4" autoComplete="off">
            <div className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg bg-muted/60 border border-border/50 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <Mail className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                <span className="font-medium truncate">{email}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCodeStep('email');
                  setAccessCode('');
                  setError('');
                }}
                className="text-primary hover:underline inline-flex items-center gap-1 shrink-0 font-medium py-1"
              >
                <ArrowLeft className="h-3 w-3" /> Change
              </button>
            </div>

            <div className="relative">
              <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <input
                type={showCode ? 'text' : 'password'}
                name="inkd-access-code"
                autoComplete="one-time-code"
                data-lpignore="true"
                data-1p-ignore="true"
                spellCheck={false}
                autoFocus
                required
                value={accessCode}
                onChange={(e) => setAccessCode(e.target.value)}
                placeholder="Enter access code"
                aria-label="Access code"
                maxLength={128}
                className="w-full pl-10 pr-12 py-3 squircle-sm bg-muted border border-border/50 text-sm focus:outline-none focus:ring-2 focus:ring-primary/50 min-h-[44px]"
              />
              <button
                type="button"
                onClick={() => setShowCode((s) => !s)}
                aria-label={showCode ? 'Hide access code' : 'Show access code'}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 p-2 hover:bg-muted-foreground/20 rounded min-h-[44px] min-w-[44px] flex items-center justify-center"
              >
                {showCode ? (
                  <EyeOff className="h-4 w-4 text-muted-foreground" />
                ) : (
                  <Eye className="h-4 w-4 text-muted-foreground" />
                )}
              </button>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 squircle tap-press border border-border bg-background hover:bg-muted text-foreground font-medium disabled:opacity-50 flex items-center justify-center gap-2 min-h-[44px]"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              Sign in with Access Code
            </button>
            <p className="text-xs text-muted-foreground text-center leading-relaxed">
              Forgot or need a new code? Ask your administrator to rotate your access code.
            </p>
          </form>
        )}

        <p className="mt-6 text-center text-xs text-muted-foreground">
          Need workspace access?{' '}
          <Link to="/request-access" className="text-primary hover:underline font-medium">
            Request access
          </Link>
        </p>
      </div>
    </div>
  );
}

// Preferred name going forward.
export { LicenseGate as AuthGate };
