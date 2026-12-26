/** First launch of the offline app: create the owner account on this laptop. */
import { useState } from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { createOwner } from '@/lib/firebase';

export function OwnerSetup({ onDone }: { onDone: () => void }) {
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [confirm, setConfirm] = useState('');
  const [reviewing, setReviewing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (code.trim().length < 6) return setError('Use at least 6 characters for the access code.');
    if (code.trim() !== confirm.trim()) return setError('The two access codes do not match.');
    setError('');
    // A mistyped email would lock the owner out at the next launch.
    if (!reviewing) return setReviewing(true);
    setBusy(true);
    const { error: err } = await createOwner({ displayName, email, accessCode: code });
    setBusy(false);
    if (err) {
      setReviewing(false);
      setError(err);
    }
    else onDone();
  };

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4 sm:p-6">
      <form
        onSubmit={submit}
        autoComplete="off"
        className="w-full max-w-md bg-card border border-border/50 squircle-xl p-6 sm:p-8 shadow-2xl space-y-4"
      >
        <div className="text-center mb-2">
          <BrandLogo className="mx-auto h-11 sm:h-12" />
          <h1 className="text-xl font-semibold mt-4">Set up inKD on this laptop</h1>
          <p className="text-sm text-muted-foreground mt-1.5">
            Create the owner account. It has full control, and can add other people later.
          </p>
        </div>

        {error && (
          <div className="flex items-start gap-2 text-sm text-destructive bg-destructive/10 border border-destructive/30 squircle-sm p-3" role="alert">
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {reviewing ? (
          <div className="rounded-lg border border-border/60 bg-muted/40 p-4 text-sm space-y-1">
            <p className="text-muted-foreground">You will sign in with this email:</p>
            <p className="font-semibold break-all">{email.trim().toLowerCase()}</p>
            <p className="text-muted-foreground pt-1">and the access code you just chose. Is the email correct?</p>
          </div>
        ) : (
          <>
        <div>
          <Label htmlFor="owner-name">Your name</Label>
          <Input id="owner-name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} required maxLength={80} autoFocus />
        </div>
        <div>
          <Label htmlFor="owner-email">Email</Label>
          <Input id="owner-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={255} />
          <p className="text-xs text-muted-foreground mt-1">You will type this each time you sign in, so check it carefully. No email is sent.</p>
        </div>
        <div>
          <Label htmlFor="owner-code">Access code</Label>
          <Input id="owner-code" type="password" autoComplete="new-password" value={code} onChange={(e) => setCode(e.target.value)} required maxLength={128} />
        </div>
        <div>
          <Label htmlFor="owner-confirm">Repeat access code</Label>
          <Input id="owner-confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required maxLength={128} />
        </div>
          </>
        )}

        <button
          type="submit"
          disabled={busy}
          className="w-full py-3 squircle tap-press bg-primary text-primary-foreground hover:opacity-90 font-medium disabled:opacity-50 flex items-center justify-center gap-2 min-h-[44px]"
        >
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          {reviewing ? 'Yes, create owner account' : 'Continue'}
        </button>
        {reviewing && !busy && (
          <button type="button" onClick={() => setReviewing(false)} className="w-full py-2 text-sm text-muted-foreground hover:text-foreground">
            Go back and change it
          </button>
        )}
      </form>
    </div>
  );
}
