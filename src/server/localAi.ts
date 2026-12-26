/**
 * Offline AI: a Qwen3 language model running on this laptop through llama.cpp.
 *
 * Requests run one at a time. The model is loaded on first use and unloaded
 * after a quiet period so it does not hold graphics memory while presenting.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { Llama, LlamaContext, LlamaModel } from 'node-llama-cpp';
import { BUNDLED_MODEL_DIR, DATA_DIR } from './localEnv.ts';

const IDLE_UNLOAD_MS = 10 * 60 * 1000;
const MIN_CONTEXT = 8192;
const MAX_CONTEXT = 32768;
const DEFAULT_OUTPUT_TOKENS = 3000;

const MISSING_MODEL =
  'The offline AI model is not installed. Copy a .gguf model file into the "models" folder inside your inKD data folder and try again.';

function findModelFile(): string | null {
  const dirs = [DATA_DIR ? path.join(DATA_DIR, 'models') : null, BUNDLED_MODEL_DIR];
  for (const dir of dirs) {
    if (!dir) continue;
    try {
      const file = fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.gguf')).sort()[0];
      if (file) return path.join(dir, file);
    } catch {
      /* folder does not exist */
    }
  }
  return null;
}

let llama: Llama | null = null;
let model: LlamaModel | null = null;
let context: LlamaContext | null = null;
let idleTimer: ReturnType<typeof setTimeout> | null = null;

export function aiStatus(): { installed: boolean; model: string | null; loaded: boolean; processor: string | null } {
  const file = findModelFile();
  return {
    installed: Boolean(file),
    model: file ? path.basename(file, '.gguf') : null,
    loaded: Boolean(model),
    processor: llama ? (llama.gpu ? 'graphics card' : 'processor') : null,
  };
}

async function unload(): Promise<void> {
  const ctx = context;
  const mdl = model;
  context = null;
  model = null;
  await ctx?.dispose();
  await mdl?.dispose();
}

export async function disposeAi(): Promise<void> {
  if (idleTimer) clearTimeout(idleTimer);
  await unload();
  await llama?.dispose();
  llama = null;
}

// --- One request at a time --------------------------------------------------
let queue: Promise<unknown> = Promise.resolve();

function enqueue<T>(job: () => Promise<T>): Promise<T> {
  const run = queue.then(async () => {
    if (idleTimer) clearTimeout(idleTimer);
    try {
      return await job();
    } finally {
      idleTimer = setTimeout(() => void enqueue(unload).catch(() => {}), IDLE_UNLOAD_MS);
      idleTimer.unref?.();
    }
  });
  queue = run.catch(() => {});
  return run;
}

interface GenerateOptions {
  systemInstruction?: string;
  input: string;
  temperature?: number;
  maxOutputTokens?: number;
  schema?: object;
  onDelta?: (delta: string) => void;
  signal?: AbortSignal;
}

async function loadModelIfNeeded(): Promise<LlamaModel> {
  if (model) return model;
  const modelPath = findModelFile();
  if (!modelPath) throw new Error(MISSING_MODEL);
  const { getLlama } = await import('node-llama-cpp');
  // 'never': use only the engine shipped with the app, never fetch or compile one.
  llama ??= await getLlama({ build: 'never', skipDownload: true });
  model = await llama.loadModel({ modelPath, gpuLayers: { fitContext: { contextSize: MIN_CONTEXT } } });
  return model;
}

async function contextFor(mdl: LlamaModel, tokensNeeded: number): Promise<LlamaContext> {
  if (tokensNeeded > MAX_CONTEXT) {
    throw new Error('This text is too long for the offline AI. Split it into smaller parts and try again.');
  }
  if (context && context.contextSize >= tokensNeeded) return context;
  await context?.dispose();
  context = null;
  const contextSize = Math.min(MAX_CONTEXT, Math.max(MIN_CONTEXT, Math.ceil(tokensNeeded / 4096) * 4096));
  context = await mdl.createContext({ contextSize });
  return context;
}

function generate(opts: GenerateOptions): Promise<string> {
  return enqueue(async () => {
    opts.signal?.throwIfAborted();
    const { LlamaChatSession, QwenChatWrapper } = await import('node-llama-cpp');
    const mdl = await loadModelIfNeeded();
    const maxTokens = opts.maxOutputTokens ?? DEFAULT_OUTPUT_TOKENS;
    const promptTokens = mdl.tokenize(`${opts.systemInstruction ?? ''}\n${opts.input}`).length;
    const ctx = await contextFor(mdl, promptTokens + maxTokens + 256);
    const sequence = ctx.getSequence();
    try {
      const session = new LlamaChatSession({
        contextSequence: sequence,
        systemPrompt: opts.systemInstruction,
        // Answer directly instead of "thinking" first: far quicker on a laptop.
        chatWrapper: new QwenChatWrapper({ thoughts: 'discourage' }),
        autoDisposeSequence: false,
      });
      const grammar = opts.schema
        ? await llama!.createGrammarForJsonSchema(opts.schema as any)
        : undefined;
      const text = await session.prompt(opts.input, {
        temperature: opts.temperature ?? 0.4,
        topP: 0.9,
        maxTokens,
        repeatPenalty: opts.schema ? false : { penalty: 1.05 },
        signal: opts.signal,
        ...(grammar ? { grammar } : {}),
        ...(opts.onDelta ? { onTextChunk: opts.onDelta } : {}),
      } as any);
      session.dispose();
      return text.trim();
    } finally {
      sequence.dispose();
    }
  });
}

export function generateText(opts: Omit<GenerateOptions, 'schema' | 'onDelta'>): Promise<string> {
  return generate(opts);
}

/** The grammar forces the model to produce exactly this shape. */
export async function generateJson<T>(opts: Omit<GenerateOptions, 'onDelta'> & { schema: object }): Promise<T> {
  const text = await generate({ temperature: 0.2, ...opts });
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error('The offline AI ran out of room before finishing. Try again with a shorter text.');
  }
}

export async function streamText(
  opts: Omit<GenerateOptions, 'schema'> & { onDelta: (delta: string) => void },
): Promise<void> {
  await generate(opts);
}

// --- Fitting library content into a laptop-sized model ------------------------

export function htmlToPlainText(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/<\/(p|div|h[1-6]|li|tr|blockquote)>|<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim();
}

// --- Translation ------------------------------------------------------------

const LANGUAGE_NAMES = { fr: 'French', ru: 'Russian', hi: 'Hindi (Devanagari script)' } as const;

/** English words copied through unchanged mean the model did not translate. */
function looksUntranslated(source: string, result: string, target: keyof typeof LANGUAGE_NAMES): boolean {
  if (!result) return true;
  if (!/[a-z]{3,}/i.test(source)) return false; // numbers or abbreviations only
  if (target === 'ru') return !/\p{Script=Cyrillic}/u.test(result);
  if (target === 'hi') return !/\p{Script=Devanagari}/u.test(result);
  return source.split(/\s+/).length > 3 && result.toLowerCase() === source.trim().toLowerCase();
}

export async function translateSentence(text: string, target: keyof typeof LANGUAGE_NAMES): Promise<string> {
  if (!text.trim()) return text;
  const language = LANGUAGE_NAMES[target];
  for (const temperature of [0, 0.4, 0.8]) {
    const out = await generateJson<Record<string, string>>({
      systemInstruction: `You are a professional medical translator. Translate English narration into natural, accurate ${language} for a spoken lecture. Every clause of the English must appear in the translation: never shorten it or leave out a condition, timing, warning or number. Keep drug and product names. Never answer or explain the text.`,
      input: `Translate this English text into ${language}:\n\n${text}`,
      schema: { type: 'object', properties: { [`${target}_translation`]: { type: 'string' } } },
      temperature,
      maxOutputTokens: Math.min(2000, 200 + text.length * 2),
    });
    const result = (out[`${target}_translation`] ?? '').trim();
    if (!looksUntranslated(text, result, target)) return result;
  }
  throw new Error('The offline AI could not translate this line. Please translate it by hand.');
}

// --- Diagrams ---------------------------------------------------------------

interface DiagramPlan {
  title: string;
  items: Array<{ label: string; detail: string }>;
  takeaway: string;
}

const xml = (s: string) =>
  s.replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]!);

function wrapLines(text: string, perLine: number, maxLines: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.trim().split(/\s+/)) {
    if (line && line.length + word.length + 1 > perLine) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    lines.length = maxLines;
    lines[maxLines - 1] = `${lines[maxLines - 1].slice(0, perLine - 1)}…`;
  }
  return lines;
}

function textBlock(lines: string[], x: number, y: number, size: number, attrs: string): string {
  return lines
    .map((l, i) => `<text x="${x}" y="${y + i * size * 1.3}" font-size="${size}" ${attrs}>${xml(l)}</text>`)
    .join('');
}

/** Drawn by code, not by the model, so text always fits and nothing overlaps. */
export function renderDiagramSvg(plan: DiagramPlan, layout: 'steps' | 'hub'): string {
  const items = plan.items.slice(0, 6);
  const cols = items.length <= 4 ? 2 : 3;
  const rows = Math.ceil(items.length / cols);
  const hub = layout === 'hub';
  const top = hub ? 200 : 120;
  const gap = 28;
  const w = (1200 - 80 - gap * (cols - 1)) / cols;
  const h = (590 - top - gap * (rows - 1)) / rows;
  const colours = ['#0f8ea0', '#1372d6'];
  const body: string[] = [];

  items.forEach((item, i) => {
    const inRow = i >= (rows - 1) * cols ? items.length - (rows - 1) * cols : cols;
    const offset = ((cols - inRow) * (w + gap)) / 2;
    const x = 40 + offset + (i % cols) * (w + gap);
    const y = top + Math.floor(i / cols) * (h + gap);
    const colour = colours[i % 2];
    if (hub && i < cols) {
      body.push(`<path d="M600 158 L${x + w / 2} ${y}" stroke="#9fc9d2" stroke-width="3" fill="none"/>`);
    }
    const perLabel = Math.floor((w - 100) / 13);
    const perDetail = Math.floor((w - 48) / 9.6);
    const label = wrapLines(item.label, perLabel, 2);
    const detailTop = y + 48 + label.length * 30;
    const room = Math.max(1, Math.floor((y + h - 12 - detailTop) / 23));
    body.push(
      `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="16" fill="#ffffff" stroke="#cfe3e9" stroke-width="2"/>`,
      `<rect x="${x}" y="${y + 18}" width="6" height="${h - 36}" rx="3" fill="${colour}"/>`,
      `<circle cx="${x + 42}" cy="${y + 38}" r="18" fill="${colour}"/>`,
      `<text x="${x + 42}" y="${y + 45}" font-size="19" font-weight="700" fill="#ffffff" text-anchor="middle">${hub ? '•' : i + 1}</text>`,
      textBlock(label, x + 74, y + 45, 23, 'font-weight="700" fill="#142634"'),
      textBlock(wrapLines(item.detail, perDetail, room), x + 24, detailTop, 18, 'fill="#41586a"'),
    );
    if (!hub && i < items.length - 1 && (i + 1) % cols !== 0) {
      const ax = x + w + 4;
      const ay = y + h / 2;
      body.push(`<path d="M${ax} ${ay - 9} L${ax + 18} ${ay} L${ax} ${ay + 9} Z" fill="#9fc9d2"/>`);
    }
  });

  const title = xml(wrapLines(plan.title, hub ? 48 : 62, 1)[0] ?? '');
  const heading = hub
    ? `<rect x="210" y="66" width="780" height="92" rx="46" fill="#0f8ea0"/><text x="600" y="123" font-size="30" font-weight="700" fill="#ffffff" text-anchor="middle">${title}</text>`
    : `<text x="40" y="72" font-size="36" font-weight="700" fill="#142634">${title}</text><rect x="40" y="90" width="90" height="5" rx="2.5" fill="#0f8ea0"/>`;

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 675" font-family="'Segoe UI', system-ui, sans-serif">` +
    `<rect width="1200" height="675" fill="#f8fbfc"/>${body.join('')}${heading}` +
    `<rect x="40" y="610" width="1120" height="44" rx="10" fill="#e2eff3"/>` +
    `<text x="60" y="638" font-size="18" fill="#142634">${xml(wrapLines(plan.takeaway, 112, 1)[0] ?? '')}</text></svg>`
  );
}

export async function generateEducationalDiagramDataUrl(opts: {
  topicTitle: string;
  courseTitle?: string;
  variation?: boolean;
}): Promise<string> {
  const plan = await generateJson<DiagramPlan>({
    systemInstruction:
      'You plan clear teaching diagrams for clinical and educational topics. Give 4 to 6 accurate key steps or components in logical order. Each label has at most 5 words; each detail is one short sentence of at most 16 words. The takeaway is one sentence of at most 16 words.',
    input: `Plan a teaching diagram for "${opts.topicTitle}"${opts.courseTitle ? ` from the course "${opts.courseTitle}"` : ''}.${
      opts.variation ? ' Take a different angle from the usual step-by-step overview.' : ''
    }`,
    temperature: opts.variation ? 0.8 : 0.4,
    maxOutputTokens: 900,
    schema: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        items: {
          type: 'array',
          minItems: 4,
          maxItems: 6,
          items: { type: 'object', properties: { label: { type: 'string' }, detail: { type: 'string' } } },
        },
        takeaway: { type: 'string' },
      },
    },
  });
  const svg = renderDiagramSvg(plan, opts.variation ? 'hub' : 'steps');
  return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
}
