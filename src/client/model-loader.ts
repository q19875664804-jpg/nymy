import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export interface GlbManifest {
  version: string;
  crops: Record<string, Record<'seed' | 'sprout' | 'fruiting' | 'mature', string>>;
  goods: Record<string, string>;
  tools: Record<string, string>;
  seeds: Record<string, string>;
  buildings: Record<string, string>;
  env: Record<string, string>;
  workers: Record<string, string>;
}

class ModelLoaderService {
  private loader = new GLTFLoader();
  private manifest: GlbManifest | null = null;
  private cache = new Map<string, Promise<THREE.Group>>();
  private resolved = new Map<string, THREE.Group>();

  async loadManifest(): Promise<GlbManifest> {
    if (this.manifest) return this.manifest;
    const res = await fetch('/assets/models/manifest.json');
    if (!res.ok) throw new Error('Failed to load GLB manifest');
    this.manifest = (await res.json()) as GlbManifest;
    return this.manifest;
  }

  getManifest(): GlbManifest | null {
    return this.manifest;
  }

  resolveItemUrl(id: string): string | null {
    const m = this.manifest;
    if (!m) return null;
    if (m.crops[id]) return m.crops[id].mature;
    if (m.goods[id]) return m.goods[id];
    if (m.tools[id]) return m.tools[id];
    if (m.seeds[id]) return m.seeds[id];
    if (m.buildings[id]) return m.buildings[id];
    if (m.env[id]) return m.env[id];
    if (m.workers[id]) return m.workers[id];
    return null;
  }

  load(url: string): Promise<THREE.Group> {
    const existing = this.cache.get(url);
    if (existing) return existing;
    const p = new Promise<THREE.Group>((resolve, reject) => {
      this.loader.load(
        url,
        gltf => {
          const root = gltf.scene;
          root.traverse(obj => {
            if ((obj as THREE.Mesh).isMesh) {
              const mesh = obj as THREE.Mesh;
              mesh.castShadow = true;
              mesh.receiveShadow = true;
            }
          });
          this.resolved.set(url, root);
          resolve(root);
        },
        undefined,
        err => {
          this.cache.delete(url);
          reject(err);
        }
      );
    });
    this.cache.set(url, p);
    return p;
  }

  async clone(url: string): Promise<THREE.Group> {
    const proto = this.resolved.get(url) || (await this.load(url));
    return proto.clone(true);
  }
}

export const modelLoader = new ModelLoaderService();

// Lightweight singleton 3D GLB Turntable Previewer (for inspecting any crop/item/good/tool inside modals!)
export class ModelInspectorModal {
  private renderer: THREE.WebGLRenderer | null = null;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(36, 1, 0.05, 40);
  private pivot = new THREE.Group();
  private rafId = 0;
  private mountedCanvas: HTMLCanvasElement | null = null;
  private dragging = false;
  private lastX = 0;
  private rotY = 0.5;
  private activeUrl = '';

  constructor() {
    this.scene.background = new THREE.Color('#13241d');
    const hemi = new THREE.HemisphereLight('#fff6df', '#3b5c42', 1.4);
    this.scene.add(hemi);
    const key = new THREE.DirectionalLight('#fff2d6', 1.8);
    key.position.set(3, 5, 4);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight('#86d5ff', 0.8);
    rim.position.set(-4, 2, -3);
    this.scene.add(rim);
    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.68, 0.78, 0.08, 24),
      new THREE.MeshStandardMaterial({ color: '#243c32', roughness: 0.75, metalness: 0.15 })
    );
    pedestal.position.y = -0.04;
    this.scene.add(pedestal);
    this.scene.add(this.pivot);
    this.camera.position.set(0, 0.9, 2.2);
    this.camera.lookAt(0, 0.36, 0);
  }

  async showOnCanvas(canvas: HTMLCanvasElement, url: string): Promise<void> {
    if (this.mountedCanvas !== canvas) {
      this.dispose();
      this.mountedCanvas = canvas;
      this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.08;
      canvas.onpointerdown = e => { this.dragging = true; this.lastX = e.clientX; };
      window.addEventListener('pointerup', this._onUp);
      window.addEventListener('pointermove', this._onMove);
    }
    const w = canvas.clientWidth || 260;
    const h = canvas.clientHeight || 220;
    this.renderer?.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();

    if (this.activeUrl !== url) {
      this.activeUrl = url;
      this.pivot.clear();
      try {
        const mesh = await modelLoader.clone(url);
        const box = new THREE.Box3().setFromObject(mesh);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);
        const maxDim = Math.max(0.01, size.x, size.y, size.z);
        const scale = 1.05 / maxDim;
        mesh.scale.setScalar(scale);
        mesh.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
        this.pivot.add(mesh);
      } catch (e) {
        console.warn('Preview load error:', url, e);
      }
    }
    if (!this.rafId) this._loop();
  }

  private _onUp = () => { this.dragging = false; };
  private _onMove = (e: PointerEvent) => {
    if (!this.dragging) return;
    this.rotY += (e.clientX - this.lastX) * 0.012;
    this.lastX = e.clientX;
  };

  private _loop = () => {
    this.rafId = requestAnimationFrame(this._loop);
    if (!this.renderer) return;
    if (!this.dragging) this.rotY += 0.012;
    this.pivot.rotation.y = this.rotY;
    this.renderer.render(this.scene, this.camera);
  };

  dispose(): void {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = 0;
    this.renderer?.dispose();
    this.renderer = null;
    this.mountedCanvas = null;
    window.removeEventListener('pointerup', this._onUp);
    window.removeEventListener('pointermove', this._onMove);
  }
}
