import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { saveAs } from 'file-saver';
import { AlertTriangle, CheckCircle2, CloudDownload, CloudUpload, Download, FileArchive, Loader2, Upload } from 'lucide-react';
import { useToastContext } from '@/hooks/useToast.tsx';
import { useWorkspaceUserId } from '@/hooks/useWorkspaceUserId';
import { useAuth } from '@/hooks/useAuth';
import { useCourses } from '@/hooks/useCourses';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Progress } from '@/components/ui/progress';
import { getAdminName, getLicenseFromSession } from '@/lib/license';
import { collectCourses, fileFinder, importCourses, isGone, mediaUsedBy, packCourses, readSources, type ImportReport, type ImportSource } from '@/lib/transfer/courseTransfer';
import { cn } from '@/lib/utils';

const menuItem = 'flex items-center gap-2 px-3 py-2 text-sm rounded-lg hover:bg-muted transition-colors w-full';
const mainButton = 'flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-2.5 text-sm font-medium text-primary-foreground transition-colors disabled:opacity-50';
const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong');
const n = (count: number, one: string, many = `${one}s`) => `${count.toLocaleString()} ${count === 1 ? one : many}`;

/** Courses into and out of the app, with their pictures, films and 3D. */
export function DataTransferManager() {
  return (<><ExportCourses /><ImportCourses /></>);
}

function Working({ share, what }: { share: number; what: string }) {
  return (
    <div className="space-y-3 py-4" role="status">
      <p className="flex items-center gap-2 text-sm font-medium"><Loader2 className="h-4 w-4 animate-spin text-primary" />{what}</p>
      <Progress value={share * 100} className="h-2" />
    </div>
  );
}

function CourseTicks({ courses, picked, onChange }: { courses: { id: string; title: string; note: string }[]; picked: Set<string>; onChange: (next: Set<string>) => void }) {
  return (
    <ul className="max-h-60 space-y-1 overflow-y-auto rounded-xl border border-border p-2 scrollbar-thin">
      {courses.map((c) => (
        <li key={c.id}>
          <label className="flex min-h-[40px] cursor-pointer items-center gap-3 rounded-lg px-2 py-1 hover:bg-muted">
            <input type="checkbox" className="h-4 w-4" checked={picked.has(c.id)} onChange={(e) => { const next = new Set(picked); if (e.target.checked) next.add(c.id); else next.delete(c.id); onChange(next); }} />
            <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{c.title}</span><span className="block text-xs text-muted-foreground">{c.note}</span></span>
          </label>
        </li>
      ))}
    </ul>
  );
}

function ExportCourses() {
  const { addToast } = useToastContext();
  const { courses } = useCourses();
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [withFiles, setWithFiles] = useState(true);
  const [rest, setRest] = useState(false);
  const [work, setWork] = useState<{ share: number; what: string } | null>(null);
  const list = useMemo(() => courses.map((c) => ({ id: c.id, title: c.title, note: n(c.topics?.length ?? 0, 'page') })), [courses]);
  useEffect(() => { if (open) setPicked(new Set(courses.map((c) => c.id))); /* only when it opens */ // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const run = async () => {
    setWork({ share: 0, what: 'Collecting your courses' });
    try {
      const all = picked.size === courses.length;
      const data = await collectCourses(all && rest ? null : picked);
      const name = `inkd-${all ? 'all-courses' : data.courses.length === 1 ? String(data.courses[0].title).replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 60) : 'courses'}-${new Date().toISOString().slice(0, 10)}`;
      let missing: string[] = [];
      if (withFiles) {
        const out = await packCourses(data, (share, what) => setWork({ share, what }));
        missing = out.missing;
        saveAs(out.blob, `${name}.zip`);
      } else saveAs(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), `${name}.json`);
      if (missing.length) addToast(`Exported, but ${n(missing.length, 'file')} could not be found: ${missing.slice(0, 3).join(', ')}`, 'info');
      else addToast('Exported', 'success');
      setOpen(false);
    } catch (e) {
      console.error('Export error:', e);
      addToast(`Not exported. ${errorText(e)}`, 'error');
    } finally { setWork(null); }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!work) setOpen(v); }}>
      <DialogTrigger asChild><button className={menuItem}><CloudDownload className="h-4 w-4" />Export Data</button></DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Export courses</DialogTitle>
          <DialogDescription>One file to keep, or to open in inKD on another computer.</DialogDescription>
        </DialogHeader>
        {work ? <Working {...work} /> : (
          <div className="space-y-4">
            <CourseTicks courses={list} picked={picked} onChange={setPicked} />
            <label className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-xl bg-muted/50 px-3 py-2">
              <input type="checkbox" className="h-4 w-4" checked={withFiles} onChange={(e) => setWithFiles(e.target.checked)} />
              <span><span className="block text-sm font-medium">Include pictures, films and 3D</span><span className="block text-xs text-muted-foreground">Without them only the words and the arrangement are saved.</span></span>
            </label>
            {picked.size === courses.length && (
              <label className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-xl bg-muted/50 px-3 py-2">
                <input type="checkbox" className="h-4 w-4" checked={rest} onChange={(e) => setRest(e.target.checked)} />
                <span><span className="block text-sm font-medium">Add the rest of my library</span><span className="block text-xs text-muted-foreground">Also media that no course uses, with albums and folders. Leave this off when the file is for somebody else.</span></span>
              </label>
            )}
            <button onClick={() => void run()} disabled={!picked.size} className={mainButton}><Download className="h-4 w-4" />Export {n(picked.size, 'course')}</button>
            <p className="text-xs text-muted-foreground">For a copy of absolutely everything, including settings, use File → Back up all data.</p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function ImportCourses() {
  const { addToast } = useToastContext();
  const { user } = useAuth();
  const { userId: workspaceUserId } = useWorkspaceUserId();
  const { courses: here } = useCourses();
  const [open, setOpen] = useState(false);
  const [source, setSource] = useState<ImportSource | null>(null);
  const [reading, setReading] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [whole, setWhole] = useState(true);
  const [replace, setReplace] = useState(false);
  const [sure, setSure] = useState(false);
  const [over, setOver] = useState(false);
  const [work, setWork] = useState<{ share: number; what: string } | null>(null);
  const [report, setReport] = useState<ImportReport | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const reset = () => { setSource(null); setReport(null); setReplace(false); setSure(false); setWhole(true); };

  const take = useCallback(async (files: File[]) => {
    if (!files.length) return;
    setReading(true);
    try {
      const got = await readSources(files);
      const data = got.data ?? source?.data ?? null;
      const next = { data, files: [...(source?.files ?? []), ...got.files] };
      if (!data && !next.files.length) throw new Error('Nothing to import was found in there.');
      setSource(next);
      if (got.data) {
        const known = new Set(here.map((c) => c.title.trim().toLowerCase()));
        const live = got.data.courses.filter((c) => !isGone(c));
        const fresh = live.filter((c) => !known.has(String(c.title).trim().toLowerCase()));
        setPicked(new Set((fresh.length ? fresh : []).map((c) => c.id)));
      }
    } catch (e) { addToast(errorText(e), 'error'); } finally { setReading(false); }
  }, [source, here, addToast]);

  const facts = useMemo(() => {
    const data = source?.data;
    if (!data) return null;
    const known = new Set(here.map((c) => c.title.trim().toLowerCase()));
    const courses = data.courses.filter((c) => !isGone(c)).map((c) => {
      const pages = data.topics.filter((t) => t.course_id === c.id && !isGone(t)).length;
      return { id: c.id as string, title: String(c.title), note: `${n(pages, 'page')}${known.has(String(c.title).trim().toLowerCase()) ? ' · you already have a course with this name' : ''}` };
    });
    const used = mediaUsedBy(data, picked);
    const media = data.mediaItems.filter((m) => used.has(m.id) || (whole && !isGone(m)));
    const find = fileFinder(source!.files);
    const withFile = media.filter((m) => m.storage_path && find(m.storage_path)).length;
    const binned = data.topics.filter((t) => picked.has(t.course_id) && isGone(t)).length;
    return { courses, media: media.length, withFile, binned, extra: data.mediaItems.filter((m) => !isGone(m) && !used.has(m.id)).length };
  }, [source, here, picked, whole]);

  const run = async () => {
    if (!source?.data) return;
    if (replace && !sure) { setSure(true); return; }
    setWork({ share: 0, what: 'Starting' });
    try {
      setReport(await importCourses(source, {
        courseIds: picked, wholeLibrary: whole, replace, userId: user?.id ?? workspaceUserId, adminName: getAdminName(getLicenseFromSession()),
        onProgress: (share, what) => setWork({ share, what }),
      }));
    } catch (e) {
      console.error('Import error:', e);
      addToast(`The import stopped. ${errorText(e)}`, 'error');
    } finally { setWork(null); }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { if (work) return; if (!v && report) window.location.reload(); setOpen(v); if (!v) reset(); }}>
      <DialogTrigger asChild><button className={menuItem}><CloudUpload className="h-4 w-4" />Import Data</button></DialogTrigger>
      <DialogContent className="max-w-lg" onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); if (!work && !report) void take(Array.from(e.dataTransfer.files)); }}>
        <DialogHeader>
          <DialogTitle>Import courses</DialogTitle>
          <DialogDescription>From an inKD or Lovable export, with its pictures, GIFs, films and 3D.</DialogDescription>
        </DialogHeader>
        <input ref={input} type="file" multiple accept=".json,.zip,image/*,video/*,audio/*,.glb,.gltf,.stl,.ply,.pdf,.html" className="hidden" aria-label="Choose files to import" onChange={(e) => { void take(Array.from(e.target.files ?? [])); e.target.value = ''; }} />
        {work ? <Working {...work} /> : report ? (
          <div className="space-y-4">
            <p className="flex items-center gap-2 text-sm font-medium"><CheckCircle2 className="h-5 w-5 text-primary" />{n(report.courses, 'course')} with {n(report.pages, 'page')} added</p>
            <p className="text-sm text-muted-foreground">{n(report.media, 'item')} new in the library{report.reused ? `, ${report.reused.toLocaleString()} already there` : ''}.</p>
            {report.missing.length > 0 && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm">
                <p className="font-medium">{n(report.missing.length, 'file')} not found</p>
                <ul className="mt-1 max-h-28 overflow-y-auto text-xs text-muted-foreground scrollbar-thin">{report.missing.map((m) => <li key={m} className="truncate">{m}</li>)}</ul>
              </div>
            )}
            <button onClick={() => window.location.reload()} className={mainButton}>Show my courses</button>
          </div>
        ) : !source?.data ? (
          <div className="space-y-3">
            <button onClick={() => input.current?.click()} disabled={reading} className={cn('flex w-full flex-col items-center gap-2 rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors', over ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/50')}>
              {reading ? <Loader2 className="h-8 w-8 animate-spin text-primary" /> : <Upload className="h-8 w-8 text-muted-foreground" />}
              <span className="text-sm font-medium">{reading ? 'Reading…' : source ? 'Now add the course file (.json)' : 'Drop the files here, or click to choose'}</span>
              <span className="text-xs text-muted-foreground">Take the course file (.json) and the ZIP with its media together. You don’t need to unpack the ZIP.</span>
            </button>
            {source && <p className="text-sm">{n(source.files.length, 'media file')} ready.</p>}
          </div>
        ) : facts && (
          <div className="space-y-4">
            <CourseTicks courses={facts.courses} picked={picked} onChange={setPicked} />
            {facts.extra > 0 && (
              <label className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-xl bg-muted/50 px-3 py-2">
                <input type="checkbox" className="h-4 w-4" checked={whole} onChange={(e) => setWhole(e.target.checked)} />
                <span><span className="block text-sm font-medium">Bring the rest of the library too</span><span className="block text-xs text-muted-foreground">{n(facts.extra, 'more item')} with tags, albums and folders that these courses don’t use.</span></span>
              </label>
            )}
            <div className={cn('flex items-center gap-3 rounded-xl px-3 py-2 text-sm', facts.withFile < facts.media ? 'border border-amber-500/30 bg-amber-500/10' : 'bg-muted/50')}>
              <FileArchive className="h-5 w-5 flex-shrink-0 text-muted-foreground" />
              <span className="flex-1">{facts.media === 0 ? 'No media needed.' : facts.withFile === facts.media ? `All ${facts.media.toLocaleString()} media files are here.` : `${facts.withFile.toLocaleString()} of ${facts.media.toLocaleString()} media files are here.`}</span>
              {facts.withFile < facts.media && <button onClick={() => input.current?.click()} disabled={reading} className="rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-muted">{reading ? 'Reading…' : 'Add the media ZIP'}</button>}
            </div>
            {facts.binned > 0 && <p className="text-xs text-muted-foreground">{n(facts.binned, 'page')} you had deleted {facts.binned === 1 ? 'stays' : 'stay'} out.</p>}
            {here.length > 0 && (
              <label className="flex cursor-pointer items-center gap-3 px-3 text-sm">
                <input type="checkbox" className="h-4 w-4" checked={replace} onChange={(e) => { setReplace(e.target.checked); setSure(false); }} />
                Remove the courses, albums and folders I have now
              </label>
            )}
            {replace && <p className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"><AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" />{n(here.length, 'course')} will be deleted for good. Make a backup first: File → Back up all data.</p>}
            <div className="flex gap-2">
              <button onClick={reset} className="rounded-xl border border-border px-4 text-sm font-medium hover:bg-muted">Back</button>
              <button onClick={() => void run()} disabled={!picked.size && !whole} className={cn(mainButton, replace && 'bg-destructive text-destructive-foreground')}>
                <CloudUpload className="h-4 w-4" />{replace ? (sure ? 'Yes, delete mine and import' : 'Replace and import') : picked.size ? `Import ${n(picked.size, 'course')}` : 'Import the library only'}
              </button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
