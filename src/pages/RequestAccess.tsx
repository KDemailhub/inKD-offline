import { useRef, useState } from 'react';
import { z } from 'zod';
import { Link } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';

const formSchema = z.object({
  first_name: z.string().trim().min(1, 'First name is required').max(80),
  last_name: z.string().trim().min(1, 'Last name is required').max(80),
  designation: z.string().trim().min(1, 'Designation is required').max(120),
  address: z.string().trim().min(1, 'Address is required').max(500),
  pin_code: z.string().trim().min(3, 'Pin code is required').max(20),
  mobile: z.string().trim().min(6, 'Mobile is required').max(20),
  email: z.string().trim().email('Valid email required').max(255),
});

type Stage = 'form' | 'done';

export default function RequestAccess() {
  const [stage, setStage] = useState<Stage>('form');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [honeypot, setHoneypot] = useState('');
  const formLoadedAtRef = useRef<number>(Date.now());

  const [form, setForm] = useState({
    first_name: '',
    last_name: '',
    designation: '',
    address: '',
    pin_code: '',
    mobile: '',
    email: '',
  });

  const update = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const submitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsed = formSchema.safeParse(form);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Please fix the highlighted fields');
      return;
    }

    setBusy(true);
    const { data, error: err } = await supabase.functions.invoke('access-request-submit', {
      body: {
        ...parsed.data,
        website_honeypot: honeypot,
        form_loaded_at: formLoadedAtRef.current,
      },
    });
    setBusy(false);

    if (err || !data?.ok) {
      setError((err as any)?.message || data?.error || 'Something went wrong. Please try again.');
      return;
    }

    setStage('done');
  };

  return (
    <div className="min-h-screen w-full bg-gradient-to-br from-background via-background to-primary/10 flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-lg space-y-6">
        <div className="text-center space-y-3">
          <BrandLogo className="mx-auto h-14" />
          <p className="text-xs uppercase tracking-widest text-muted-foreground">by Dr. Kartik Dholakia</p>
        </div>

        <div className="squircle-xl border border-border/60 bg-card/85 backdrop-blur-xl p-6 shadow-2xl">
          {stage === 'form' && (
            <form onSubmit={submitForm} className="space-y-4 relative">
              <div className="space-y-1">
                <h1 className="text-xl font-semibold">Request Access</h1>
                <p className="text-sm text-muted-foreground">
                  Fill in your details on this laptop. The owner reviews requests under Administration and gives you an access code.
                </p>
              </div>

              {/* Honeypot field — invisible to humans and screen readers, catches automated form bots */}
              <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden opacity-0 pointer-events-none">
                <input
                  id="website_honeypot"
                  name="website_honeypot"
                  type="text"
                  aria-hidden="true"
                  tabIndex={-1}
                  autoComplete="off"
                  value={honeypot}
                  onChange={(e) => setHoneypot(e.target.value)}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="fn">First name</Label>
                  <Input id="fn" value={form.first_name} onChange={update('first_name')} required maxLength={80} />
                </div>
                <div>
                  <Label htmlFor="ln">Last name</Label>
                  <Input id="ln" value={form.last_name} onChange={update('last_name')} required maxLength={80} />
                </div>
              </div>

              <div>
                <Label htmlFor="dsg">Designation / Role</Label>
                <Input
                  id="dsg"
                  value={form.designation}
                  onChange={update('designation')}
                  placeholder="e.g. Orthodontist, Resident, Faculty"
                  required
                  maxLength={120}
                />
              </div>

              <div>
                <Label htmlFor="addr">Clinic / Institution Address</Label>
                <Textarea id="addr" value={form.address} onChange={update('address')} required maxLength={500} rows={2} />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="pin">Pin / Postal code</Label>
                  <Input id="pin" value={form.pin_code} onChange={update('pin_code')} required maxLength={20} />
                </div>
                <div>
                  <Label htmlFor="mob">Mobile</Label>
                  <Input id="mob" value={form.mobile} onChange={update('mobile')} required maxLength={20} inputMode="tel" />
                </div>
              </div>

              <div>
                <Label htmlFor="em">Email</Label>
                <Input
                  id="em"
                  type="email"
                  value={form.email}
                  onChange={update('email')}
                  required
                  maxLength={255}
                  placeholder="doctor@clinic.com or name@outlook.com"
                />
              </div>

              {error && (
                <div
                  className="flex items-start gap-2 text-sm text-destructive bg-destructive/10 border border-destructive/30 rounded-lg p-3"
                  role="alert"
                >
                  <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <Button type="submit" className="w-full min-h-[44px]" disabled={busy}>
                {busy && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                Submit Access Request
              </Button>

              <p className="text-xs text-muted-foreground text-center">
                Already have an account or access code?{' '}
                <Link to="/" className="text-primary hover:underline font-medium">
                  Sign in
                </Link>
              </p>
            </form>
          )}

          {stage === 'done' && (
            <div className="text-center space-y-4 py-4">
              <CheckCircle2 className="w-14 h-14 text-emerald-500 mx-auto" />
              <div className="space-y-1">
                <h1 className="text-xl font-semibold">Request Submitted</h1>
              </div>
              <p className="text-sm text-muted-foreground leading-relaxed">
                Thank you, {form.first_name}. Your request is now in the administrator review queue. Once approved, your administrator will share your personal Access Code and assigned modules.
              </p>
              <Link
                to="/"
                className="inline-flex items-center justify-center px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-medium hover:opacity-90"
              >
                Back to sign-in
              </Link>
            </div>
          )}
        </div>

        <p className="text-center text-xs text-muted-foreground">
          © {new Date().getFullYear()} Kartik Dholakia
        </p>
      </div>
    </div>
  );
}
