/**
 * The one list of files the media library takes. Every upload button and drop
 * area asks here, so a file is accepted everywhere or refused everywhere, and
 * a refusal always says what to do instead.
 */
import { MODEL_EXTENSIONS, extensionOf } from './modelSniff';

export type MediaType = 'image' | 'video' | 'audio' | 'document' | 'model' | 'lesson';

/** Same ceiling as the local server (blobFiles.ts). */
export const MAX_FILE_BYTES = 2 * 1024 * 1024 * 1024 - 1;

const MIME: Record<'image' | 'video' | 'audio' | 'document', Record<string, string>> = {
  image: { jpg: 'image/jpeg', jpeg: 'image/jpeg', jfif: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', bmp: 'image/bmp', avif: 'image/avif' },
  video: { mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', mkv: 'video/x-matroska', ogv: 'video/ogg' },
  audio: { mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', flac: 'audio/flac', weba: 'audio/webm' },
  document: { pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
};
const LESSON_EXTENSIONS = ['zip', 'html', 'htm'];

/** A refusal explains what to do, so its notice stays long enough to read. */
export const REFUSAL_MS = 12_000;

/** For `<input type="file" accept>`. */
export const ACCEPTED_FILES = [
  ...Object.values(MIME).flatMap((group) => Object.keys(group)), ...MODEL_EXTENSIONS, ...LESSON_EXTENSIONS,
].map((e) => `.${e}`).join(',');

/** What to do with files people commonly try. */
const INSTEAD: [RegExp, string][] = [
  [/^(pptx?|ppsx?|potx?|key|odp)$/, 'PowerPoint files cannot be shown. In PowerPoint, choose File, Export, PDF (or save the slides as pictures) and add that.'],
  [/^(doc|dot|rtf|odt|pages|txt|md)$/, 'Only newer Word files can be shown. Open it in Word, save it as .docx or PDF, and add that.'],
  [/^(xlsx?|csv|ods|numbers)$/, 'Spreadsheets cannot be shown. Save it as a PDF or a picture and add that.'],
  [/^(heic|heif)$/, 'iPhone HEIC photos cannot be shown. Save it as JPG and add that.'],
  [/^(tiff?|psd|ai|eps|raw|cr2|nef|dng|ico)$/, 'This picture format cannot be shown. Save it as JPG or PNG and add that.'],
  [/^(dcm|dicom)$/, 'DICOM scans cannot be opened. From your scan viewer, save a picture (JPG or PNG), or export the surface as STL.'],
  [/^(avi|wmv|flv|mpe?g|3gp|mts|m2ts|vob)$/, 'This video format cannot be played. Convert it to MP4 and add that.'],
  [/^(wma|aiff?|amr|midi?|caf|ra)$/, 'This sound format cannot be played. Convert it to MP3 and add that.'],
  [/^obj$/, 'OBJ files need their material and texture files too, so the colours would be lost. Please export as GLB.'],
  [/^(fbx|usdz?|usda|blend|3ds|dae|step|stp|iges|igs|3mf|max|c4d|skp)$/, 'This 3D format cannot be opened. Please export the model as GLB (or STL).'],
  [/^(jsx?|tsx?|mjs|css|vue|svelte)$/, 'Program code cannot be opened by itself. In Claude, ask: "Make this one offline HTML file with every library inside it", then add that file.'],
  [/^(rar|7z|tar|gz)$/, 'This archive cannot be opened. Unpack it and add the files inside.'],
];

export type Accepted = { ok: true; type: MediaType; file: File } | { ok: false; error: string };

const sizeOf = (bytes: number) => `${(bytes / 1024 ** 3).toFixed(1)} GB`;

/** Decide from the name (Windows often gives no type), falling back to the browser's type. */
export function classifyFile(file: File): Accepted {
  const ext = extensionOf(file.name);
  let found: { type: MediaType; mime?: string } | null = null;
  if ((MODEL_EXTENSIONS as string[]).includes(ext)) found = { type: 'model' };
  else if (LESSON_EXTENSIONS.includes(ext)) found = { type: 'lesson' };
  else {
    for (const [type, group] of Object.entries(MIME) as [MediaType, Record<string, string>][]) {
      // Pasted pictures may have no ending at all, only a type.
      const mime = Object.keys(group).includes(ext) ? group[ext] : !ext && Object.values(group).includes(file.type) ? file.type : null;
      if (mime) { found = { type, mime }; break; }
    }
  }
  if (!found) {
    const advice = INSTEAD.find(([re]) => re.test(ext))?.[1];
    return { ok: false, error: advice ?? `This kind of file${ext ? ` (.${ext})` : ''} cannot be shown. You can add pictures, videos, sound, PDF, Word, 3D models (GLB) and 3D lessons (HTML or ZIP).` };
  }
  if (file.size === 0) return { ok: false, error: 'This file is empty.' };
  if (file.size > MAX_FILE_BYTES) return { ok: false, error: `This file is ${sizeOf(file.size)}. The limit is 2 GB.` };
  const typed = found.mime && file.type !== found.mime ? new File([file], file.name, { type: found.mime, lastModified: file.lastModified }) : file;
  return { ok: true, type: found.type, file: typed };
}

export type Opens = { ok: true; seconds: number | null } | { ok: false; error: string };

/**
 * Try the file once before it is stored: the name says MP4 or JPG, but only
 * opening it shows whether this computer can play or draw what is inside.
 * When there is no clear answer in time, the file gets the benefit of the doubt.
 */
export function tryOpening(file: File, type: MediaType, patience = 12_000): Promise<Opens> {
  if (type !== 'image' && type !== 'video' && type !== 'audio') return Promise.resolve({ ok: true, seconds: null });
  return new Promise((resolve) => {
    let url = '';
    let el: HTMLImageElement | HTMLMediaElement;
    let timer = 0;
    const done = (r: Opens) => {
      window.clearTimeout(timer);
      if (el instanceof HTMLMediaElement) { el.onloadeddata = el.onerror = null; el.removeAttribute('src'); el.load(); }
      URL.revokeObjectURL(url);
      resolve(r);
    };
    try {
      url = URL.createObjectURL(file);
      timer = window.setTimeout(() => done({ ok: true, seconds: null }), patience);
      if (type === 'image') {
        const img = new Image();
        el = img;
        img.onload = () => done({ ok: true, seconds: null });
        img.onerror = () => done({ ok: false, error: 'This picture could not be opened. It may be damaged, or an iPhone HEIC photo renamed to JPG. Save it again as JPG or PNG.' });
        img.src = url;
        return;
      }
      const media = document.createElement(type);
      el = media;
      media.preload = 'auto';
      media.muted = true;
      const bad = type === 'video'
        ? 'This video could not be played on this computer. Convert it to MP4 (H.264) and add that.'
        : 'This sound could not be played. It may be damaged. Save it again as MP3 and add that.';
      media.onerror = () => done({ ok: false, error: bad });
      media.onloadeddata = () => {
        if (media instanceof HTMLVideoElement && !media.videoWidth) { done({ ok: false, error: 'No picture could be shown from this video. Convert it to MP4 (H.264) and add that. If it only holds sound, save it as MP3.' }); return; }
        done({ ok: true, seconds: Number.isFinite(media.duration) ? media.duration : null });
      };
      media.src = url;
    } catch {
      window.clearTimeout(timer);
      resolve({ ok: true, seconds: null });
    }
  });
}

export const isWordName = (name?: string | null) => /\.docx?$/i.test(name || '');
