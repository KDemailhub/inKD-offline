/** A picture of a 3D model on a clear background, trimmed to the model. */
export async function modelStill(url: string, name: string, patience = 12_000): Promise<Blob | null> {
  const [THREE, { loadModel }] = await Promise.all([import('three'), import('@/components/space/visuals')]);
  const [W, H] = [960, 720];
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  try {
    renderer.setSize(W, H, false);
    const object = await Promise.race([
      loadModel(url, name, renderer),
      new Promise<null>((done) => { window.setTimeout(() => done(null), patience); }),
    ]);
    if (!object) return null;
    const scene = new THREE.Scene();
    scene.add(object, new THREE.HemisphereLight(0xffffff, 0x8090a8, 1.9));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(2, 3, 4);
    scene.add(sun);
    const ball = new THREE.Box3().setFromObject(object).getBoundingSphere(new THREE.Sphere());
    const camera = new THREE.PerspectiveCamera(28, W / H, 0.01, 100);
    const far = ball.radius / Math.sin((14 * Math.PI) / 180);
    camera.position.copy(ball.center).add(new THREE.Vector3(0.45, 0.3, 1).normalize().multiplyScalar(far));
    camera.lookAt(ball.center);
    renderer.render(scene, camera);
    const all = document.createElement('canvas');
    all.width = W; all.height = H;
    const g = all.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(renderer.domElement, 0, 0);
    const px = g.getImageData(0, 0, W, H).data;
    let [l, t, r, b] = [W, H, 0, 0];
    for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) if (px[(y * W + x) * 4 + 3] > 8) { l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); }
    if (r <= l || b <= t) return null;
    [l, t, r, b] = [Math.max(0, l - 8), Math.max(0, t - 8), Math.min(W, r + 10), Math.min(H, b + 10)];
    const out = document.createElement('canvas');
    out.width = r - l; out.height = b - t;
    out.getContext('2d')!.drawImage(all, -l, -t);
    return await new Promise<Blob | null>((done) => { out.toBlob(done, 'image/png'); });
  } catch {
    return null;
  } finally {
    renderer.dispose();
    renderer.forceContextLoss();
  }
}
