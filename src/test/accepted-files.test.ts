import { describe, expect, it } from 'vitest';
import { File as NodeFile } from 'node:buffer';
import { ACCEPTED_FILES, MAX_FILE_BYTES, classifyFile } from '@/lib/media/acceptedFiles';
import { sniffModelFile } from '@/lib/media/modelSniff';

const file = (name: string, type = '', body = 'x') => new File([body], name, { type });
// jsdom files cannot be read back; Node's can.
const gltf = (body: string) => new NodeFile([body], 'a.gltf') as unknown as File;
const typeOf = (name: string, type = '') => { const r = classifyFile(file(name, type)); return r.ok === true ? r.type : r.error; };

describe('files the library takes', () => {
  it('sorts each kind by its name, even without a browser type', () => {
    expect(['a.JPG', 'a.gif', 'a.svg'].map((n) => typeOf(n))).toEqual(['image', 'image', 'image']);
    expect(['a.mp4', 'a.MOV', 'a.mkv'].map((n) => typeOf(n))).toEqual(['video', 'video', 'video']);
    expect(['a.mp3', 'a.wav', 'a.m4a', 'a.flac'].map((n) => typeOf(n))).toEqual(['audio', 'audio', 'audio', 'audio']);
    expect(['a.pdf', 'a.docx', 'a.glb', 'a.stl', 'a.zip', 'a.html'].map((n) => typeOf(n))).toEqual(['document', 'document', 'model', 'model', 'lesson', 'lesson']);
  });
  it('gives the file a proper type so it can be played back', () => {
    const r = classifyFile(file('voice.m4a', 'audio/x-m4a'));
    expect(r.ok === true && r.file.type).toBe('audio/mp4');
    expect(r.ok === true && r.file.name).toBe('voice.m4a');
  });
  it('takes a pasted picture that has no ending', () => {
    expect(typeOf('image', 'image/png')).toBe('image');
  });
  it('refuses the rest and says what to do', () => {
    expect(typeOf('talk.pptx')).toMatch(/PDF/);
    expect(typeOf('old.doc', 'application/msword')).toMatch(/\.docx/);
    expect(typeOf('IMG_1.HEIC', 'image/heic')).toMatch(/JPG/);
    expect(typeOf('clip.avi', 'video/x-msvideo')).toMatch(/MP4/);
    expect(typeOf('scan.dcm')).toMatch(/STL/);
    expect(typeOf('skull.obj')).toMatch(/GLB/);
    expect(typeOf('App.jsx')).toMatch(/offline HTML/);
    expect(typeOf('x.constructor')).toMatch(/cannot be shown/);
    expect(typeOf('noending')).toMatch(/cannot be shown/);
  });
  it('refuses empty and oversized files', () => {
    expect(classifyFile(new File([], 'a.mp4')).ok).toBe(false);
    const big = file('a.mp4');
    Object.defineProperty(big, 'size', { value: MAX_FILE_BYTES + 1, configurable: true });
    expect(classifyFile(big)).toMatchObject({ ok: false, error: expect.stringMatching(/limit is 2 GB/) });
    Object.defineProperty(big, 'size', { value: 800 * 1024 * 1024 });
    expect(classifyFile(big).ok).toBe(true);
  });
  it('offers the same list in the file picker', () => {
    expect(ACCEPTED_FILES.split(',')).toEqual(expect.arrayContaining(['.mp3', '.docx', '.glb', '.zip', '.mp4', '.png']));
    expect(ACCEPTED_FILES).not.toMatch(/pptx|obj|heic/);
  });
  it('refuses a glTF that needs files beside it', async () => {
    expect((await sniffModelFile(gltf('{"buffers":[{"uri":"a.bin"}]}'))).error).toMatch(/one GLB/);
    expect((await sniffModelFile(gltf('{"buffers":[{"uri":"data:,x"}]}'))).ok).toBe(true);
    expect((await sniffModelFile(gltf('{oops'))).error).toMatch(/damaged/);
  });
});
