/**
 * Opens GLB and glTF models, including compressed ones (Draco and Meshopt
 * shapes, KTX2 pictures). The unpackers ship inside inKD, so nothing is
 * fetched from the internet.
 */
import type { WebGLRenderer } from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';

async function makeUnpackers() {
  const [{ DRACOLoader }, { KTX2Loader }, { MeshoptDecoder }] = await Promise.all([
    import('three/examples/jsm/loaders/DRACOLoader.js'),
    import('three/examples/jsm/loaders/KTX2Loader.js'),
    import('three/examples/jsm/libs/meshopt_decoder.module.js'),
  ]);
  // One worker each is plenty for one model at a time.
  return { draco: new DRACOLoader().setWorkerLimit(1), ktx2: new KTX2Loader().setWorkerLimit(1), meshopt: MeshoptDecoder };
}
let unpackers: ReturnType<typeof makeUnpackers> | null = null;

export async function loadGltf(url: string, renderer: WebGLRenderer, onProgress?: (e: ProgressEvent) => void): Promise<GLTF> {
  const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
  unpackers ??= makeUnpackers();
  const { draco, ktx2, meshopt } = await unpackers.catch((err) => { unpackers = null; throw err; });
  const loader = new GLTFLoader();
  loader.setDRACOLoader(draco);
  loader.setKTX2Loader(ktx2.detectSupport(renderer));
  loader.setMeshoptDecoder(meshopt);
  return loader.loadAsync(url, onProgress);
}
