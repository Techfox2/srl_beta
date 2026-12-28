/** Ultra on a PC: the paint and the glass of your own car mirror what really stands round it. One side of a cube is drawn with each picture, so a whole look round takes six. */
import * as THREE from "three";

export class Mirrored {
  private readonly to = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  /* What is closer than this is the car itself: its wheels would fill the picture. */ private readonly eye = new THREE.CubeCamera(2.4, 900, this.to);
  private gen: THREE.PMREMGenerator | null = null; private out: THREE.WebGLRenderTarget | null = null; private face = 0;
  /** `car` is left out of its own reflection. `strength` follows the light of the day. */
  step(r: THREE.WebGLRenderer, scene: THREE.Scene, car: THREE.Object3D, strength: number): void {
    const e = this.eye; if (e.coordinateSystem !== r.coordinateSystem) { e.coordinateSystem = r.coordinateSystem; e.updateCoordinateSystem(); }
    car.getWorldPosition(e.position); e.updateMatrixWorld();
    const was = r.getRenderTarget(), shadows = r.shadowMap.autoUpdate, seen = car.visible; car.visible = false; r.shadowMap.autoUpdate = false;
    r.setRenderTarget(this.to, this.face); r.render(scene, e.children[this.face] as THREE.Camera); r.setRenderTarget(was); car.visible = seen; r.shadowMap.autoUpdate = shadows;
    if (++this.face === 6) { this.face = 0; this.out = (this.gen ??= new THREE.PMREMGenerator(r)).fromCubemap(this.to.texture, this.out as THREE.WebGLCubeRenderTarget | null); }
    if (this.out) this.lay(car, this.out.texture, strength);
  }
  private lay(car: THREE.Object3D, map: THREE.Texture, strength: number): void {
    car.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (!m?.userData?.mirrors) return;
      if (m.envMap !== map) { m.envMap = map; m.needsUpdate = true; }
      m.envMapIntensity = (m.userData.mirrors as number) * strength;
    });
  }
  dispose(): void { this.to.dispose(); this.out?.dispose(); this.gen?.dispose(); }
}
