/** Reads PDF text on this laptop; scanned pages go through Windows' own OCR. */
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const MIN_CHARS_PER_PAGE = 25;

async function readPages(bytes: Buffer): Promise<string[]> {
  const require = createRequire(import.meta.url);
  const pkgDir = path.dirname(require.resolve('pdfjs-dist/package.json'));
  // PDF.js treats any Electron process other than "browser" as a web page and
  // then looks for DOM features. This one is plain Node.
  const proc = process as any;
  if (proc.versions.electron && proc.type !== 'browser') {
    Object.defineProperty(proc, 'type', { value: 'browser', configurable: true });
  }
  const pdfjs: any = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const asDirUrl = (name: string) => `${pathToFileURL(path.join(pkgDir, name)).href}/`;
  const task = pdfjs.getDocument({
    data: new Uint8Array(bytes),
    cMapUrl: asDirUrl('cmaps'),
    cMapPacked: true,
    standardFontDataUrl: asDirUrl('standard_fonts'),
    isEvalSupported: false,
    verbosity: 0,
  });
  const doc = await task.promise;
  try {
    const pages: string[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const { items } = await page.getTextContent();
      let text = '';
      let lastY: number | null = null;
      let lastHeight = 0;
      for (const item of items as any[]) {
        if (typeof item.str !== 'string') continue;
        const y = item.transform[5];
        if (lastY !== null && Math.abs(y - lastY) > Math.max(2, lastHeight * 0.4)) {
          if (!text.endsWith('\n')) text += '\n';
          // A larger gap than normal line spacing marks a new paragraph.
          if (lastHeight && Math.abs(y - lastY) > lastHeight * 1.9) text += '\n';
        }
        text += item.str;
        if (item.hasEOL && !text.endsWith('\n')) text += '\n';
        if (item.str.trim()) {
          lastY = y;
          lastHeight = item.height || lastHeight;
        }
      }
      pages.push(joinWrappedLines(text));
      page.cleanup();
    }
    return pages;
  } finally {
    await task.destroy();
  }
}

/** Undo line wrapping inside paragraphs, keeping headings and lists separate. */
export function joinWrappedLines(text: string): string {
  const out: string[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    const prev = out[out.length - 1];
    const continues =
      prev && line && prev.length > 55 && !/[.!?:;]$/.test(prev) && !/^[•●▪◦‣–*#-]/.test(line) && !/^\d+[.)]\s/.test(line);
    if (continues) {
      out[out.length - 1] = /[a-z]-$/.test(prev) && /^[a-z]/.test(line) ? prev.slice(0, -1) + line : `${prev} ${line}`;
    } else {
      out.push(line);
    }
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

// Windows.Data.Pdf renders the page and Windows.Media.Ocr reads it. Both ship
// with Windows. The PDF path and page list are passed as parameters.
const OCR_SCRIPT = String.raw`
param([string]$Pdf, [string]$Pages)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
$null = [Windows.Data.Pdf.PdfDocument, Windows.Data.Pdf, ContentType = WindowsRuntime]
$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.InMemoryRandomAccessStream, Windows.Storage.Streams, ContentType = WindowsRuntime]
$ext = [System.WindowsRuntimeSystemExtensions].GetMethods()
$asOp = ($ext | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation${'`'}1' })[0]
$asAct = ($ext | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction' })[0]
function Wait-Op($op, $type) { $t = $asOp.MakeGenericMethod($type).Invoke($null, @($op)); $t.Wait(); $t.Result }
function Wait-Act($act) { $asAct.Invoke($null, @($act)).Wait() }
$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
if ($null -eq $engine) { throw 'NO_OCR_LANGUAGE' }
$file = Wait-Op ([Windows.Storage.StorageFile]::GetFileFromPathAsync($Pdf)) ([Windows.Storage.StorageFile])
$doc = Wait-Op ([Windows.Data.Pdf.PdfDocument]::LoadFromFileAsync($file)) ([Windows.Data.Pdf.PdfDocument])
$result = @{}
foreach ($p in $Pages.Split(',')) {
  $page = $doc.GetPage([uint32]([int]$p))
  $stream = New-Object Windows.Storage.Streams.InMemoryRandomAccessStream
  $opts = New-Object Windows.Data.Pdf.PdfPageRenderOptions
  $scale = [Math]::Min(2.5, 2500 / [Math]::Max($page.Size.Width, $page.Size.Height))
  $opts.DestinationWidth = [uint32]($page.Size.Width * $scale)
  Wait-Act ($page.RenderToStreamAsync($stream, $opts))
  $dec = Wait-Op ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
  $bmp = Wait-Op ($dec.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
  $ocr = Wait-Op ($engine.RecognizeAsync($bmp)) ([Windows.Media.Ocr.OcrResult])
  $result[$p] = (($ocr.Lines | ForEach-Object { $_.Text }) -join [char]10)
  $page.Dispose(); $stream.Dispose()
}
$result | ConvertTo-Json -Compress
`;

async function ocrPages(bytes: Buffer, pageIndexes: number[]): Promise<Map<number, string>> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'inkd-ocr-'));
  try {
    const pdf = path.join(dir, 'scan.pdf');
    const script = path.join(dir, 'ocr.ps1');
    await fs.writeFile(pdf, bytes);
    await fs.writeFile(script, OCR_SCRIPT);
    const powershell = path.join(
      process.env['SystemRoot'] || 'C:\\Windows',
      'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe',
    );
    const stdout = await new Promise<string>((resolve, reject) => {
      execFile(
        powershell,
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, '-Pdf', pdf, '-Pages', pageIndexes.join(',')],
        { windowsHide: true, maxBuffer: 64 * 1024 * 1024, timeout: 30_000 + pageIndexes.length * 10_000 },
        (err, out, stderr) => (err ? reject(new Error(stderr || err.message)) : resolve(out)),
      );
    });
    return new Map(Object.entries(JSON.parse(stdout)).map(([k, v]) => [Number(k), String(v)]));
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

export async function extractPdfText(bytes: Buffer): Promise<string> {
  let pages: string[];
  try {
    pages = await readPages(bytes);
  } catch (err: any) {
    if (err?.name === 'PasswordException') throw new Error('This PDF is password protected. Remove the password and try again.');
    console.error('[pdf] could not read:', err);
    throw new Error('This PDF could not be read. It may be damaged.');
  }
  const scanned = pages.flatMap((t, i) => (t.replace(/\s/g, '').length < MIN_CHARS_PER_PAGE ? [i] : []));
  if (scanned.length > 0 && process.platform === 'win32') {
    try {
      for (const [i, text] of await ocrPages(bytes, scanned)) {
        if (text.trim()) pages[i] = joinWrappedLines(text);
      }
    } catch (err: any) {
      console.error('[pdf] OCR failed:', err);
      if (scanned.length === pages.length) {
        throw new Error(
          String(err?.message).includes('NO_OCR_LANGUAGE')
            ? 'This is a scanned PDF, and Windows has no text-recognition language installed. Add one in Windows Settings > Time & language.'
            : 'This is a scanned PDF and its text could not be recognised.',
        );
      }
    }
  }
  return pages.join('\n\n');
}
