import * as THREE from 'three';
import { CROPS_CONFIG, FARM_PAGE_SIZE } from '../shared/config.js';
import type { PlotState, WorkerRuntimeState } from '../shared/protocol.js';
import { FirstPersonController } from './fps-controller.js';
import { modelLoader } from './model-loader.js';

export interface RayTarget {
  kind: 'plot' | 'building';
  plotId?: number;
  buildingId?: 'warehouse' | 'workshop' | 'market' | 'orders' | 'expansion' | 'cabin';
  label: string;
  hint: string;
}

interface PlotVisual {
  localIdx: number;
  group: THREE.Group;
  soilMesh: THREE.Mesh;
  soilMat: THREE.MeshStandardMaterial;
  frameMesh: THREE.Mesh;
  matureRing: THREE.Mesh;
  cropHolder: THREE.Group;
  weedHolder: THREE.Group;
  pestHolder: THREE.Group;
  currentCropKey: string;
  hasWeed: boolean;
  hasPest: boolean;
  unlocked: boolean;
}

interface Particle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

const COLS = 8; // 8 cols x 6 rows = 48 plots per zone (super walkable & crisp sightlines!)
const ROWS = 6;
const SPACING = 2.35;

export class FarmWorld3D {
  canvas: HTMLCanvasElement;
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  controller: FirstPersonController;
  raycaster = new THREE.Raycaster();
  pointerCenter = new THREE.Vector2(0, 0);

  // Lighting & Atmosphere
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private fog: THREE.Fog;
  private clouds: THREE.Group[] = [];
  private rainLines: THREE.LineSegments | null = null;
  private rainVelocities: number[] = [];
  private windmillBlades: THREE.Object3D | null = null;
  private currentWeather = '晴朗';
  private timeHour = 8;
  private timeMinute = 0;

  // World elements
  private plotVisuals: PlotVisual[] = [];
  private plotPickables: THREE.Object3D[] = [];
  private buildingPickables: THREE.Object3D[] = [];
  private highlightMesh: THREE.Mesh;
  private currentZone = 0;
  private plotsData: PlotState[] = [];
  private coldStorageGroup: THREE.Group | null = null;
  private greenhouseGroup: THREE.Group | null = null;
  private warehouseCrates: THREE.Group[] = [];
  private workshopRunning = false;
  private smokeTimer = 0;

  // Workers
  private workerMeshes = new Map<string, { group: THREE.Group; state: WorkerRuntimeState; pos: THREE.Vector3; phase: number }>();

  // First-person viewmodel (real GLB held in hand!)
  private viewmodelPivot = new THREE.Group();
  private viewmodelContent = new THREE.Group();
  private heldUrl = '';
  private swingTimer = 0;
  private particles: Particle[] = [];
  private particleGeo = new THREE.BoxGeometry(0.08, 0.08, 0.08);
  private particleGroup = new THREE.Group();

  // State callbacks
  public isMobileUi = false;
  public activeTarget: RayTarget | null = null;
  public onTargetChange?: (t: RayTarget | null) => void;
  private clock = new THREE.Clock();
  private rafId = 0;
  private disposed = false;
  private paused = false;
  private canvasHidden = false;
  public renderFrameCount = 0;
  private elapsed = 0;
  private ready = false;
  private _lastHitKey = '';

  public isPaused(): boolean {
    return this.paused;
  }

  public getRenderStats(): { paused: boolean; frames: number; canvasHidden: boolean } {
    return { paused: this.paused, frames: this.renderFrameCount, canvasHidden: this.canvasHidden };
  }

  public setPaused(paused: boolean, hideCanvas = false): void {
    const shouldHide = paused && hideCanvas;
    if (this.canvasHidden !== shouldHide) {
      this.canvasHidden = shouldHide;
      this.canvas.style.visibility = shouldHide ? 'hidden' : 'visible';
    }
    if (this.paused === paused) return;
    this.paused = paused;
    if (paused) {
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = 0;
      }
      this.clock.stop();
      this.controller.unlock();
      this.controller.resetInputs();
    } else if (!this.disposed) {
      this.resize();
      this.clock.start();
      this.start();
    }
  }

  public setMobileMode(isMobile: boolean): void {
    this.isMobileUi = isMobile;
    this.viewmodelPivot.scale.setScalar(isMobile ? 0.84 : 1.0);
    this._lastHitKey = '';
  }

  constructor(canvas: HTMLCanvasElement, startPaused = false) {
    this.canvas = canvas;
    if (startPaused) {
      this.paused = true;
      this.canvasHidden = true;
      this.canvas.style.visibility = 'hidden';
    }
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.camera = new THREE.PerspectiveCamera(64, 16 / 9, 0.08, 220);
    this.scene.add(this.camera);

    this.fog = new THREE.Fog('#b8dcf0', 48, 155);
    this.scene.fog = this.fog;
    this.scene.background = new THREE.Color('#8ec8ea');

    this.hemiLight = new THREE.HemisphereLight('#fff8e8', '#4e7540', 1.15);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff0c8', 2.0);
    this.sunLight.position.set(24, 34, 22);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 4;
    this.sunLight.shadow.camera.far = 110;
    const d = 34;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);

    // Subtle rim light so models pop nicely on shaded sides
    const fill = new THREE.DirectionalLight('#9ed2f5', 0.45);
    fill.position.set(-22, 16, -24);
    this.scene.add(fill);

    // Setup held GLB viewmodel attached to FPS camera
    this.viewmodelPivot.position.set(0.50, -0.17, -0.82);
    this.viewmodelPivot.add(this.viewmodelContent);
    this.camera.add(this.viewmodelPivot);

    // Highlight frame for targeted plot
    const hlGeo = new THREE.RingGeometry(0.96, 1.1, 4);
    hlGeo.rotateZ(Math.PI / 4);
    hlGeo.rotateX(-Math.PI / 2);
    this.highlightMesh = new THREE.Mesh(
      hlGeo,
      new THREE.MeshBasicMaterial({ color: '#ffe066', side: THREE.DoubleSide, transparent: true, opacity: 0.92 })
    );
    this.highlightMesh.position.y = 0.24;
    this.highlightMesh.visible = false;
    this.scene.add(this.highlightMesh);

    this.scene.add(this.particleGroup);

    this.controller = new FirstPersonController(this.camera, canvas);

    this._buildTerrainAndSky();
    this._buildPlotSlots();
    this._buildRainSystem();
    this.resize();
    window.addEventListener('resize', this._onResize);
  }

  async initAssets(): Promise<void> {
    const manifest = await modelLoader.loadManifest();
    // Preload core environment & buildings in parallel!
    const bLoads = [
      this._placeBuilding(manifest.buildings.warehouse, 'warehouse', '立体仓库 / 粮仓', '查看库存与品质', [-17.5, 0, 2.5], Math.PI / 2),
      this._placeBuilding(manifest.buildings.workshop, 'workshop', '深加工工坊', '19种深加工配方', [17.5, 0, 1.5], -Math.PI / 2),
      this._placeBuilding(manifest.buildings.market_terminal, 'market', '现货 / 期货交易所终端', '500档 CLOB 撮合大厅', [0, 0, -14.8], 0),
      this._placeBuilding(manifest.buildings.order_board, 'orders', '商贸直供订单栏', '交付大宗订单', [8.2, 0, -13.0], -0.25),
      this._placeBuilding(manifest.buildings.upgrade_kiosk, 'expansion', '扩建与自动化处', '千亩良田与14名工人', [-8.2, 0, -13.0], 0.25),
      this._placeBuilding(manifest.buildings.sleep_cabin, 'cabin', '农场主木屋', '休息进入下一天 / 财务存档', [-14.0, 0, 16.5], 0.72)
    ];

    // Decorative landmarks & upgrades (cold storage + greenhouse toggle dynamically)
    const decoLoads = [
      modelLoader.clone(manifest.buildings.cold_storage).then(g => {
        g.position.set(-18.2, 0, -6.2);
        g.rotation.y = Math.PI / 2;
        g.visible = false;
        this.coldStorageGroup = g;
        this.scene.add(g);
      }),
      modelLoader.clone(manifest.buildings.greenhouse).then(g => {
        g.position.set(0, 0, -0.4);
        g.scale.set(1.42, 1.15, 0.86);
        g.visible = false;
        this.greenhouseGroup = g;
        this.scene.add(g);
      }),
      modelLoader.clone(manifest.buildings.water_tower).then(g => {
        g.position.set(-21.0, 0, -14.5);
        this.scene.add(g);
      }),
      modelLoader.clone(manifest.env.windmill).then(g => {
        g.position.set(22.5, 0, -15.5);
        g.rotation.y = -0.45;
        this.windmillBlades = g.getObjectByName('windmill_blades') || null;
        this.scene.add(g);
      }),
      modelLoader.load(manifest.env.weed).then(() => {}),
      modelLoader.load(manifest.env.pest).then(() => {}),
      modelLoader.clone(manifest.env.stone_well).then(g => {
        g.position.set(-11.2, 0, 10.6);
        this.scene.add(g);
      }),
      modelLoader.clone(manifest.env.hay_bale).then(g => {
        g.position.set(-12.5, 0, -2.5);
        this.scene.add(g);
        const h2 = g.clone(true);
        h2.position.set(-12.2, 0, -4.1);
        h2.rotation.y = 0.6;
        this.scene.add(h2);
      })
    ];

    // Warehouse dynamic crates
    for (let i = 0; i < 4; i++) {
      decoLoads.push(
        modelLoader.clone(manifest.env.crate_stack).then(g => {
          g.position.set(-13.2, 0, 4.2 + i * 1.45);
          g.rotation.y = (i % 2) * 0.4;
          g.visible = i === 0;
          this.warehouseCrates.push(g);
          this.scene.add(g);
        })
      );
    }

    // Perimeter trees & fences
    const fencePositions: Array<[number, number, number]> = [];
    for (let x = -22; x <= 22; x += 3.1) {
      fencePositions.push([x, -21, 0]);
      if (Math.abs(x) > 3.5) fencePositions.push([x, 21, 0]);
    }
    for (let z = -19; z <= 19; z += 3.1) {
      fencePositions.push([-24, z, Math.PI / 2]);
      fencePositions.push([24, z, Math.PI / 2]);
    }
    decoLoads.push(
      modelLoader.load(manifest.buildings.fence_section).then(proto => {
        for (const [x, z, ry] of fencePositions) {
          const f = proto.clone(true);
          f.position.set(x, 0, z);
          f.rotation.y = ry;
          this.scene.add(f);
        }
      })
    );

    decoLoads.push(
      Promise.all([modelLoader.load(manifest.env.tree_oak), modelLoader.load(manifest.env.tree_pine)]).then(([oak, pine]) => {
        const ring = [
          [-28, -24, 0], [-18, -27, 1], [-8, -29, 0], [6, -28, 1], [18, -26, 0], [30, -24, 1],
          [-32, -8, 1], [-30, 8, 0], [-28, 22, 1], [31, -8, 0], [30, 8, 1], [29, 23, 0],
          [-22, 26, 0], [-8, 29, 1], [10, 28, 0], [20, 27, 1], [-38, 18, 0], [39, -16, 1]
        ];
        ring.forEach(([x, z, t], i) => {
          const tree = (t ? pine : oak).clone(true);
          const sc = 0.9 + (i % 4) * 0.16;
          tree.scale.setScalar(sc);
          tree.position.set(x, 0, z);
          tree.rotation.y = i * 1.1;
          this.scene.add(tree);
        });
      })
    );

    // Preload starter crop GLBs so planting pops in instantly with zero pop-in
    const starterCrops = ['wheat', 'corn', 'tomato', 'strawberry'];
    for (const cid of starterCrops) {
      const stages = manifest.crops[cid];
      if (!stages) continue;
      for (const u of Object.values(stages)) {
        decoLoads.push(modelLoader.load(u).then(() => {}));
      }
    }

    await Promise.all([...bLoads, ...decoLoads]);
    this.ready = true;
    this.refreshZoneVisuals();
    if (!this.paused) this.start();

    // Gently warm remaining 13 crop GLB sets in small background batches
    const remainingUrls: string[] = [];
    for (const [cid, stages] of Object.entries(manifest.crops)) {
      if (starterCrops.includes(cid)) continue;
      for (const u of Object.values(stages)) remainingUrls.push(u);
    }
    (async () => {
      for (let i = 0; i < remainingUrls.length; i += 6) {
        await Promise.allSettled(remainingUrls.slice(i, i + 6).map(u => modelLoader.load(u)));
      }
    })();
  }

  private async _placeBuilding(
    url: string,
    id: RayTarget['buildingId'],
    label: string,
    hint: string,
    pos: [number, number, number],
    rotY: number
  ): Promise<void> {
    const g = await modelLoader.clone(url);
    g.position.set(...pos);
    g.rotation.y = rotY;
    g.traverse(obj => {
      if ((obj as THREE.Mesh).isMesh) {
        obj.userData = { rayKind: 'building', buildingId: id, label, hint };
        this.buildingPickables.push(obj);
      }
    });
    this.scene.add(g);
  }

  private _buildTerrainAndSky(): void {
    // Lush sunlit meadow floor
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(240, 240),
      new THREE.MeshStandardMaterial({ color: '#6ba353', roughness: 0.94 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    // Subtle dirt paths radiating to landmarks
    const pathMat = new THREE.MeshStandardMaterial({ color: '#c4a678', roughness: 0.96 });
    const addPath = (w: number, l: number, x: number, z: number) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, l), pathMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, 0.02, z);
      m.receiveShadow = true;
      this.scene.add(m);
    };
    addPath(3.4, 34, 0, -2);      // north-south spine to trading kiosk
    addPath(34, 2.8, 0, -10.5);   // cross plaza north
    addPath(34, 2.8, 0, 10.2);    // cross path south
    addPath(20, 2.2, -10, 2.2);   // to warehouse
    addPath(20, 2.2, 10, 1.5);    // to workshop

    // Rolling pastoral valley hills around horizon
    const hillMat = new THREE.MeshStandardMaterial({ color: '#588c49', roughness: 0.95 });
    const hillSpots = [
      [-62, -52, 28, 12], [0, -68, 38, 15], [60, -50, 32, 14],
      [-74, 12, 26, 10], [74, 10, 28, 11], [-52, 62, 34, 10], [48, 60, 32, 11]
    ];
    hillSpots.forEach(([x, z, r, h]) => {
      const g = new THREE.SphereGeometry(r, 18, 12);
      g.scale(1.4, h / r, 1.1);
      const m = new THREE.Mesh(g, hillMat);
      m.position.set(x, -2.5, z);
      this.scene.add(m);
    });

    // Fluffy stylized drifting clouds
    const cloudMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, emissive: '#eaf4ff', emissiveIntensity: 0.25 });
    for (let i = 0; i < 12; i++) {
      const c = new THREE.Group();
      for (let p = 0; p < 3; p++) {
        const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(2.2 + p * 0.5, 1), cloudMat);
        puff.position.set((p - 1) * 2.4, p === 1 ? 0.8 : 0, (p % 2) * 0.6);
        puff.scale.set(1.4, 0.72, 1.0);
        c.add(puff);
      }
      c.position.set(-70 + i * 14, 24 + (i % 3) * 4, -55 + (i % 4) * 28);
      this.clouds.push(c);
      this.scene.add(c);
    }
  }

  private _buildPlotSlots(): void {
    const startX = -((COLS - 1) * SPACING) / 2;
    const startZ = -((ROWS - 1) * SPACING) / 2 - 0.5;
    const frameGeo = new THREE.BoxGeometry(2.06, 0.22, 2.06);
    const frameMatUnlocked = new THREE.MeshStandardMaterial({ color: '#8f6239', roughness: 0.85 });
    const soilGeo = new THREE.BoxGeometry(1.82, 0.26, 1.82);
    const ringGeo = new THREE.RingGeometry(0.76, 0.9, 20);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({ color: '#f7d154', side: THREE.DoubleSide, transparent: true, opacity: 0.72 });

    for (let i = 0; i < FARM_PAGE_SIZE; i++) {
      const col = i % COLS;
      const row = Math.floor(i / COLS);
      const group = new THREE.Group();
      group.position.set(startX + col * SPACING, 0, startZ + row * SPACING);

      const frameMesh = new THREE.Mesh(frameGeo, frameMatUnlocked.clone());
      frameMesh.position.y = 0.09;
      frameMesh.castShadow = true;
      frameMesh.receiveShadow = true;
      group.add(frameMesh);

      const soilMat = new THREE.MeshStandardMaterial({ color: '#6e492c', roughness: 0.92 });
      const soilMesh = new THREE.Mesh(soilGeo, soilMat);
      soilMesh.position.y = 0.12;
      soilMesh.receiveShadow = true;
      soilMesh.userData = { rayKind: 'plot', localIdx: i };
      group.add(soilMesh);
      this.plotPickables.push(soilMesh);

      const matureRing = new THREE.Mesh(ringGeo, ringMat);
      matureRing.position.y = 0.27;
      matureRing.visible = false;
      group.add(matureRing);

      const cropHolder = new THREE.Group();
      cropHolder.position.y = 0.25;
      group.add(cropHolder);

      const weedHolder = new THREE.Group();
      weedHolder.position.set(0.55, 0.24, 0.5);
      group.add(weedHolder);

      const pestHolder = new THREE.Group();
      pestHolder.position.set(0, 0.48, 0);
      group.add(pestHolder);

      this.scene.add(group);
      this.plotVisuals.push({
        localIdx: i, group, soilMesh, soilMat, frameMesh, matureRing,
        cropHolder, weedHolder, pestHolder,
        currentCropKey: '', hasWeed: false, hasPest: false, unlocked: false
      });
    }
  }

  private _buildRainSystem(): void {
    const count = 900;
    const positions = new Float32Array(count * 6);
    this.rainVelocities = [];
    for (let i = 0; i < count; i++) {
      const x = (Math.random() - 0.5) * 62;
      const y = Math.random() * 24;
      const z = (Math.random() - 0.5) * 52;
      positions[i * 6] = x;
      positions[i * 6 + 1] = y;
      positions[i * 6 + 2] = z;
      positions[i * 6 + 3] = x + 0.15;
      positions[i * 6 + 4] = y - 0.9;
      positions[i * 6 + 5] = z;
      this.rainVelocities.push(16 + Math.random() * 10);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.LineBasicMaterial({ color: '#cbe8ff', transparent: true, opacity: 0.52 });
    this.rainLines = new THREE.LineSegments(geo, mat);
    this.rainLines.visible = false;
    this.scene.add(this.rainLines);
  }

  // ==========================================
  // Public State Sync Hooks
  // ==========================================
  setZone(zoneIndex: number): void {
    this.currentZone = Math.max(0, Math.min(20, zoneIndex));
    this.refreshZoneVisuals();
  }

  syncState(state: Record<string, any>, workers?: WorkerRuntimeState[]): void {
    if (state.time) {
      this.timeHour = state.time.hour ?? 8;
      this.timeMinute = state.time.minute ?? 0;
    }
    if (state.weather?.name) this.currentWeather = state.weather.name;
    if (Array.isArray(state.plots)) {
      this.plotsData = state.plots;
      this.refreshZoneVisuals();
    }
    if (Array.isArray(state.upgrades)) {
      const hasCold = state.upgrades.some((u: any) => u.id === 'cold_storage' && u.unlocked);
      const hasGH = state.upgrades.some((u: any) => u.id === 'greenhouse' && u.unlocked);
      if (this.coldStorageGroup) this.coldStorageGroup.visible = hasCold;
      if (this.greenhouseGroup) this.greenhouseGroup.visible = hasGH && this.currentZone === 0;
    }
    if (state.warehouse?.items) {
      const totalItems = state.warehouse.items.reduce((s: number, it: any) => s + (it.quantity || 0), 0);
      this.warehouseCrates.forEach((c, i) => {
        c.visible = totalItems >= i * 80;
      });
    }
    if (state.workshop) {
      this.workshopRunning = (state.workshop.runningLines?.length || 0) > 0;
    }
    if (workers) this.syncWorkers(workers);
  }

  patchPlots(plots: PlotState[]): void {
    for (const p of plots) this.plotsData[p.id] = p;
    this.refreshZoneVisuals();
  }

  refreshZoneVisuals(): void {
    if (!this.plotsData.length) return;
    const baseIdx = this.currentZone * FARM_PAGE_SIZE;
    const manifest = modelLoader.getManifest();
    for (let i = 0; i < FARM_PAGE_SIZE; i++) {
      const pv = this.plotVisuals[i];
      const p = this.plotsData[baseIdx + i];
      if (!p) { pv.group.visible = false; continue; }
      pv.group.visible = true;
      pv.unlocked = p.unlocked;

      const fMat = pv.frameMesh.material as THREE.MeshStandardMaterial;
      if (!p.unlocked) {
        pv.soilMat.color.set('#738f59');
        pv.soilMat.roughness = 0.98;
        fMat.color.set('#5e6b54');
        pv.frameMesh.scale.y = 0.45;
        pv.soilMesh.scale.y = 0.45;
      } else {
        // Visibly darken soil based on moisture!
        const w = Math.max(0, Math.min(1, p.soilWater / 100));
        const col = new THREE.Color('#b58958').lerp(new THREE.Color('#3e2615'), w);
        pv.soilMat.color.copy(col);
        pv.soilMat.roughness = 0.96 - w * 0.34;
        fMat.color.set('#8f6239');
        pv.frameMesh.scale.y = 1;
        pv.soilMesh.scale.y = 1;
      }

      pv.matureRing.visible = p.unlocked && p.crop?.stage === 'mature';

      const wantKey = p.unlocked && p.crop ? `${p.crop.cropId}|${p.crop.stage}` : '';
      if (wantKey !== pv.currentCropKey) {
        pv.currentCropKey = wantKey;
        pv.cropHolder.clear();
        if (wantKey && manifest) {
          const [cid, stage] = wantKey.split('|') as [string, 'seed' | 'sprout' | 'fruiting' | 'mature'];
          const url = manifest.crops[cid]?.[stage];
          if (url) {
            modelLoader.clone(url).then(mesh => {
              if (pv.currentCropKey !== wantKey) return;
              mesh.scale.setScalar(1.38);
              pv.cropHolder.add(mesh);
            }).catch(() => {});
          }
        }
      }

      const wantWeed = p.unlocked && p.weeds > 0;
      if (wantWeed !== pv.hasWeed) {
        pv.hasWeed = wantWeed;
        pv.weedHolder.clear();
        if (wantWeed && manifest) {
          modelLoader.clone(manifest.env.weed).then(mesh => {
            if (!pv.hasWeed) return;
            mesh.scale.setScalar(1.25);
            pv.weedHolder.add(mesh);
          }).catch(() => {});
        }
      }

      const wantPest = p.unlocked && p.pests > 0;
      if (wantPest !== pv.hasPest) {
        pv.hasPest = wantPest;
        pv.pestHolder.clear();
        if (wantPest && manifest) {
          modelLoader.clone(manifest.env.pest).then(mesh => {
            if (!pv.hasPest) return;
            mesh.scale.setScalar(1.2);
            pv.pestHolder.add(mesh);
          }).catch(() => {});
        }
      }
    }
    if (this.greenhouseGroup) {
      const gh = this.greenhouseGroup.visible;
      if (this.currentZone !== 0 && gh) this.greenhouseGroup.visible = false;
    }
  }

  plotWorldPos(plotId: number): THREE.Vector3 {
    const localIdx = plotId % FARM_PAGE_SIZE;
    const col = localIdx % COLS;
    const row = Math.floor(localIdx / COLS);
    const startX = -((COLS - 1) * SPACING) / 2;
    const startZ = -((ROWS - 1) * SPACING) / 2 - 0.5;
    return new THREE.Vector3(startX + col * SPACING, 0, startZ + row * SPACING);
  }

  syncWorkers(workers: WorkerRuntimeState[]): void {
    const manifest = modelLoader.getManifest();
    const seen = new Set<string>();
    for (const w of workers) {
      seen.add(w.key);
      let entry = this.workerMeshes.get(w.key);
      if (!entry && manifest) {
        const g = new THREE.Group();
        const url = manifest.workers[w.type];
        if (url) {
          modelLoader.clone(url).then(m => {
            m.scale.setScalar(1.12);
            g.add(m);
          }).catch(() => {});
        }
        const startPos = new THREE.Vector3(w.homePos[0], 0, -10.5);
        g.position.copy(startPos);
        this.scene.add(g);
        entry = { group: g, state: w, pos: startPos, phase: Math.random() * 6 };
        this.workerMeshes.set(w.key, entry);
      } else if (entry) {
        entry.state = w;
      }
    }
    for (const [k, v] of this.workerMeshes.entries()) {
      if (!seen.has(k)) {
        this.scene.remove(v.group);
        this.workerMeshes.delete(k);
      }
    }
  }

  async setHeldItem(itemId: string | null): Promise<void> {
    const url = itemId ? modelLoader.resolveItemUrl(itemId) : null;
    if (url === this.heldUrl) return;
    this.heldUrl = url || '';
    this.viewmodelContent.clear();
    if (!url) return;
    try {
      const m = await modelLoader.clone(url);
      const box = new THREE.Box3().setFromObject(m);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);
      const maxDim = Math.max(0.05, size.x, size.y, size.z);
      const scale = 0.36 / maxDim;
      m.scale.setScalar(scale);
      m.position.set(-center.x * scale, -center.y * scale, -center.z * scale);
      m.rotation.set(0.05, -2.35, -0.06);
      this.viewmodelContent.add(m);
    } catch {}
  }

  triggerToolSwing(kind: 'water' | 'fertilize' | 'weed' | 'pest' | 'plant' | 'harvest', plotId?: number): void {
    this.swingTimer = 0.34;
    if (plotId != null && Math.floor(plotId / FARM_PAGE_SIZE) === this.currentZone) {
      const p = this.plotWorldPos(plotId);
      const colorMap = {
        water: '#4cb5f5',
        fertilize: '#f2c14e',
        weed: '#5ec962',
        pest: '#75e6c0',
        plant: '#b88450',
        harvest: '#ffe066'
      };
      this.spawnBurst(p.x, 0.65, p.z, colorMap[kind], kind === 'harvest' ? 18 : 12);
    }
  }

  spawnBurst(x: number, y: number, z: number, hexColor: string, count = 12): void {
    const mat = new THREE.MeshBasicMaterial({ color: hexColor });
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.particleGeo, mat);
      mesh.position.set(x + (Math.random() - 0.5) * 0.8, y, z + (Math.random() - 0.5) * 0.8);
      const vel = new THREE.Vector3((Math.random() - 0.5) * 3.2, 2.2 + Math.random() * 2.4, (Math.random() - 0.5) * 3.2);
      this.particleGroup.add(mesh);
      this.particles.push({ mesh, vel, life: 0, maxLife: 0.65 + Math.random() * 0.3 });
    }
  }

  private _updateAtmosphere(): void {
    const h = this.timeHour + this.timeMinute / 60;
    const sunAngle = ((h - 6) / 12) * Math.PI;
    const daylight = Math.max(0.08, Math.sin(Math.max(0, Math.min(Math.PI, sunAngle))));
    const sx = Math.cos(sunAngle) * 42;
    const sy = Math.max(4, Math.sin(sunAngle) * 42);
    this.sunLight.position.set(sx, sy, 22);

    let skyColor = new THREE.Color('#7ec0ee');
    if (h < 6 || h > 19.5) {
      skyColor = new THREE.Color('#192845');
    } else if (h < 8 || h > 17.5) {
      skyColor = new THREE.Color('#f0a978');
    }

    if (this.currentWeather === '暴雨') {
      skyColor.lerp(new THREE.Color('#394857'), 0.72);
      this.sunLight.intensity = 0.55;
      if (Math.random() < 0.004) this.sunLight.intensity = 3.2; // distant lightning flash
    } else if (this.currentWeather === '阴雨') {
      skyColor.lerp(new THREE.Color('#6b8091'), 0.55);
      this.sunLight.intensity = 0.85 * daylight + 0.25;
    } else if (this.currentWeather === '多云') {
      skyColor.lerp(new THREE.Color('#a8bcc7'), 0.4);
      this.sunLight.intensity = 1.25 * daylight + 0.3;
    } else if (this.currentWeather === '干旱') {
      skyColor.lerp(new THREE.Color('#e8be84'), 0.45);
      this.sunLight.intensity = 2.15 * daylight + 0.35;
    } else {
      this.sunLight.intensity = 1.95 * daylight + 0.25;
    }

    this.scene.background = skyColor;
    this.fog.color.copy(skyColor);
    this.hemiLight.intensity = 0.45 + daylight * 0.78;
    if (this.rainLines) {
      this.rainLines.visible = this.currentWeather === '阴雨' || this.currentWeather === '暴雨';
    }
  }

  private _updateRaycast(): void {
    if (this.controller.overviewMode) {
      this.highlightMesh.visible = false;
      return;
    }
    this.raycaster.setFromCamera(this.pointerCenter, this.camera);
    const hits = this.raycaster.intersectObjects([...this.plotPickables, ...this.buildingPickables], false);
    const hit = hits.find(h => h.distance <= 15);
    let next: RayTarget | null = null;
    if (hit) {
      const ud = hit.object.userData;
      if (ud.rayKind === 'plot') {
        const plotId = this.currentZone * FARM_PAGE_SIZE + ud.localIdx;
        const p = this.plotsData[plotId];
        if (p) {
          const pv = this.plotVisuals[ud.localIdx];
          this.highlightMesh.visible = true;
          this.highlightMesh.position.set(pv.group.position.x, p.unlocked ? 0.27 : 0.14, pv.group.position.z);
          if (!p.unlocked) {
            next = {
              kind: 'plot',
              plotId,
              label: `未解锁地块 #${plotId + 1}`,
              hint: this.isMobileUi ? '点操作键打开扩建面板' : '按 [E] 打开扩建面板解锁'
            };
          } else if (p.crop?.stage === 'mature') {
            next = {
              kind: 'plot',
              plotId,
              label: `${CROPS_CONFIG[p.crop.cropId]?.name} · 已成熟`,
              hint: this.isMobileUi ? `点操作键收获 · 水${p.soilWater}% 肥${p.soilFertility}%` : '[E] 立即收获  |  [F] 详情'
            };
          } else if (p.crop) {
            next = {
              kind: 'plot',
              plotId,
              label: `${CROPS_CONFIG[p.crop.cropId]?.name} · ${Math.round(p.crop.growth)}%`,
              hint: this.isMobileUi
                ? `水${p.soilWater}% 肥${p.soilFertility}% · 点操作键护理`
                : `水${p.soilWater}% 肥${p.soilFertility}% · [E] 护理 | [F] 详情`
            };
          } else {
            next = {
              kind: 'plot',
              plotId,
              label: `空置良田 #${plotId + 1}`,
              hint: this.isMobileUi
                ? `水${p.soilWater}% 肥${p.soilFertility}% · 点操作键播种/护理`
                : `水${p.soilWater}% 肥${p.soilFertility}% · [E] 播种/护理 | [F] 详情`
            };
          }
        }
      } else if (ud.rayKind === 'building') {
        this.highlightMesh.visible = false;
        next = {
          kind: 'building',
          buildingId: ud.buildingId,
          label: ud.label,
          hint: this.isMobileUi ? `点操作键进入${ud.hint}` : `[E] ${ud.hint}`
        };
      }
    } else {
      this.highlightMesh.visible = false;
    }

    const key = next ? `${next.kind}:${next.plotId ?? next.buildingId}:${next.label}` : '';
    if (key !== this._lastHitKey) {
      this._lastHitKey = key;
      this.activeTarget = next;
      this.onTargetChange?.(next);
    }
  }

  pickPlotByPointer(clientX: number, clientY: number): RayTarget | null {
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const hits = this.raycaster.intersectObjects([...this.plotPickables, ...this.buildingPickables], false);
    if (!hits.length) return null;
    const ud = hits[0].object.userData;
    if (ud.rayKind === 'plot') {
      const plotId = this.currentZone * FARM_PAGE_SIZE + ud.localIdx;
      return { kind: 'plot', plotId, label: `地块 #${plotId + 1}`, hint: '' };
    }
    if (ud.rayKind === 'building') {
      return { kind: 'building', buildingId: ud.buildingId, label: ud.label, hint: ud.hint };
    }
    return null;
  }

  start(): void {
    if (this.rafId || this.paused || this.disposed) return;
    this.clock.start();
    const loop = () => {
      if (this.disposed || this.paused) {
        this.rafId = 0;
        return;
      }
      this.rafId = requestAnimationFrame(loop);
      const dt = Math.min(0.05, this.clock.getDelta());
      this.elapsed += dt;

      const move = this.controller.update(dt);
      this._updateAtmosphere();
      if (this.ready) this._updateRaycast();

      // Spin windmill
      if (this.windmillBlades) this.windmillBlades.rotation.z -= dt * 0.72;

      // Drift clouds
      for (const c of this.clouds) {
        c.position.x += dt * 0.55;
        if (c.position.x > 85) c.position.x = -85;
      }

      // Animate crop wind sway & buzzing pests
      for (let i = 0; i < this.plotVisuals.length; i++) {
        const pv = this.plotVisuals[i];
        if (!pv.group.visible) continue;
        if (pv.currentCropKey && pv.cropHolder.children.length) {
          const sway = Math.sin(this.elapsed * 2.1 + i * 0.6) * (this.currentWeather === '暴雨' ? 0.09 : 0.032);
          pv.cropHolder.rotation.z = sway;
        }
        if (pv.hasPest) {
          pv.pestHolder.position.y = 0.52 + Math.sin(this.elapsed * 6.5 + i) * 0.1;
          pv.pestHolder.rotation.y += dt * 3.0;
        }
        if (pv.matureRing.visible) {
          pv.matureRing.scale.setScalar(0.95 + Math.sin(this.elapsed * 3.2 + i) * 0.06);
        }
      }

      // Animate rain
      if (this.rainLines?.visible) {
        const pos = this.rainLines.geometry.getAttribute('position') as THREE.BufferAttribute;
        const arr = pos.array as Float32Array;
        const mult = this.currentWeather === '暴雨' ? 1.8 : 1.0;
        for (let i = 0; i < this.rainVelocities.length; i++) {
          const fall = this.rainVelocities[i] * dt * mult;
          arr[i * 6 + 1] -= fall;
          arr[i * 6 + 4] -= fall;
          if (arr[i * 6 + 1] < 0) {
            const ny = 22 + Math.random() * 4;
            arr[i * 6 + 1] = ny;
            arr[i * 6 + 4] = ny - 0.9;
          }
        }
        pos.needsUpdate = true;
      }

      // Animate workshop chimney smoke when processing lines are running
      if (this.workshopRunning) {
        this.smokeTimer -= dt;
        if (this.smokeTimer <= 0) {
          this.smokeTimer = 0.35;
          this.spawnBurst(19.1, 7.8, -0.1, '#eef3f5', 1);
        }
      }

      // Animate 3D worker bots smoothly interpolating to targetPlotId
      for (const entry of this.workerMeshes.values()) {
        const tid = entry.state.targetPlotId;
        const inZone = tid != null && Math.floor(tid / FARM_PAGE_SIZE) === this.currentZone;
        entry.group.visible = inZone || entry.state.status === 'idle';
        const target = inZone && tid != null
          ? this.plotWorldPos(tid).add(new THREE.Vector3(0.4, 0, 0.5))
          : new THREE.Vector3(entry.state.homePos[0], 0, -10.5);
        entry.pos.lerp(target, Math.min(1, dt * 3.2));
        entry.phase += dt * (entry.state.status === 'moving' ? 10 : entry.state.status === 'working' ? 14 : 2);
        entry.group.position.set(entry.pos.x, Math.abs(Math.sin(entry.phase)) * (entry.state.status === 'idle' ? 0.02 : 0.1), entry.pos.z);
        if (target.distanceTo(entry.pos) > 0.15) {
          entry.group.lookAt(target.x, entry.group.position.y, target.z);
        }
      }

      // Animate held FPS GLB tool sway & swing/pour
      const swayX = move.moving ? Math.sin(this.elapsed * 7) * 0.018 : Math.sin(this.elapsed * 1.8) * 0.004;
      const swayY = move.moving ? Math.abs(Math.cos(this.elapsed * 7)) * 0.02 : Math.cos(this.elapsed * 1.8) * 0.005;
      let swingRotX = 0, swingRotZ = 0;
      if (this.swingTimer > 0) {
        this.swingTimer = Math.max(0, this.swingTimer - dt);
        const s = Math.sin((1 - this.swingTimer / 0.34) * Math.PI);
        swingRotX = -0.68 * s;
        swingRotZ = -0.35 * s;
      }
      this.viewmodelPivot.visible = !this.controller.overviewMode;
      if (this.isMobileUi) {
        this.viewmodelPivot.position.set(0.34 + swayX, -0.19 + swayY, -0.86);
      } else {
        this.viewmodelPivot.position.set(0.50 + swayX, -0.17 + swayY, -0.82);
      }
      this.viewmodelPivot.rotation.set(swingRotX, 0, swingRotZ);

      // Update particles
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const pt = this.particles[i];
        pt.life += dt;
        pt.vel.y -= 7.5 * dt;
        pt.mesh.position.addScaledVector(pt.vel, dt);
        pt.mesh.scale.setScalar(Math.max(0.01, 1 - pt.life / pt.maxLife));
        if (pt.life >= pt.maxLife) {
          this.particleGroup.remove(pt.mesh);
          this.particles.splice(i, 1);
        }
      }

      this.renderFrameCount++;
      this.renderer.render(this.scene, this.camera);
    };
    loop();
  }

  private _onResize = () => this.resize();
  resize(): void {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this._onResize);
    this.renderer.dispose();
  }
}
