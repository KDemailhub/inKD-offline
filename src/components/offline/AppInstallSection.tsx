import { useEffect, useState } from 'react';
import { HardDrive } from 'lucide-react';
import { authFetch } from '@/lib/firebase';

interface LocalInfo {
  dataDir: string;
  ai: { installed: boolean; model: string | null; loaded: boolean; processor: string | null };
}

/** Settings block: where the data lives and whether the offline AI is ready. */
export function AppInstallSection() {
  const [info, setInfo] = useState<LocalInfo | null>(null);

  useEffect(() => {
    let cancelled = false;
    authFetch('/api/local/info')
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => { if (!cancelled) setInfo(json); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  return (
    <section>
      <div className="flex items-center gap-2 mb-3 text-sm font-medium text-muted-foreground">
        <HardDrive className="h-4 w-4" /> This laptop
      </div>
      <div className="space-y-2 text-sm text-muted-foreground">
        <p>Courses, media and accounts are stored only on this laptop. Use File &gt; Back up all data to keep a copy somewhere safe.</p>
        {info && (
          <dl className="rounded-lg border border-border/50 bg-muted/40 p-3.5 space-y-2 text-xs">
            <div>
              <dt>Data folder</dt>
              <dd className="font-medium text-foreground break-all">{info.dataDir}</dd>
            </div>
            <div>
              <dt>Offline AI</dt>
              <dd className="font-medium text-foreground break-all">
                {info.ai.installed
                  ? `${info.ai.model}${info.ai.processor ? `, running on the ${info.ai.processor}` : ''}`
                  : 'Not installed. Add a .gguf model to the "models" folder inside the data folder.'}
              </dd>
            </div>
          </dl>
        )}
      </div>
    </section>
  );
}
