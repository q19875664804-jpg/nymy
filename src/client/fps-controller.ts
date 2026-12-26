import * as THREE from 'three';

// Smooth First-Person Controller with Pointer Lock + Simultaneous Multi-Touch Look + Virtual Joystick + Bird's-Eye Overview [M]
export class FirstPersonController {
  camera: THREE.PerspectiveCamera;
  domElement: HTMLElement;
  enabled = true;
  isLocked = false;
  overviewMode = false;

  yaw = 0; // looking toward -Z (straight at the main crop fields!)
  pitch = -0.14;
  position = new THREE.Vector3(0, 1.72, 16.5);
  velocity = new THREE.Vector3();
  private onGround = true;
  private keys = new Set<string>();
  private lookPointerId: number | null = null;
  private lookPointerType = 'mouse';
  private lastDragX = 0;
  private lastDragY = 0;
  private bobTime = 0;
  private baseEyeHeight = 1.72;
  private touchMove = { x: 0, z: 0 };
  private touchSprint = false;
  public onMoveStep?: (sprint: boolean) => void;
  public onLockChange?: (locked: boolean) => void;

  // Overview camera target
  private overviewTarget = new THREE.Vector3(0, 0, -2);
  private overviewZoom = 34;

  // World bounds
  public bounds = { minX: -54, maxX: 54, minZ: -44, maxZ: 44 };

  constructor(camera: THREE.PerspectiveCamera, domElement: HTMLElement) {
    this.camera = camera;
    this.domElement = domElement;
    this._bindEvents();
    this.applyCamera(0, false);
  }

  private _bindEvents(): void {
    document.addEventListener('pointerlockchange', () => {
      this.isLocked = document.pointerLockElement === this.domElement;
      this.onLockChange?.(this.isLocked);
    });

    window.addEventListener('keydown', e => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', e => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.resetInputs());

    // Multi-touch safe drag-to-look (keyed by pointerId so left joystick & right look work simultaneously)
    this.domElement.addEventListener('pointerdown', e => {
      if (!this.enabled || this.lookPointerId !== null) return;
      if (e.pointerType === 'touch' || e.button === 0 || e.button === 2) {
        this.lookPointerId = e.pointerId;
        this.lookPointerType = e.pointerType || 'mouse';
        this.lastDragX = e.clientX;
        this.lastDragY = e.clientY;
      }
    });
    const endLook = (e: PointerEvent) => {
      if (e.pointerId === this.lookPointerId) {
        this.lookPointerId = null;
      }
    };
    window.addEventListener('pointerup', endLook);
    window.addEventListener('pointercancel', endLook);
    window.addEventListener('pointermove', e => {
      if (!this.enabled) return;
      const sens = 0.0024;
      if (this.isLocked) {
        this.yaw -= e.movementX * sens;
        this.pitch = THREE.MathUtils.clamp(this.pitch - e.movementY * sens, -1.35, 1.15);
      } else if (this.lookPointerId === e.pointerId) {
        const dx = e.clientX - this.lastDragX;
        const dy = e.clientY - this.lastDragY;
        this.lastDragX = e.clientX;
        this.lastDragY = e.clientY;
        if (this.overviewMode) {
          this.overviewTarget.x = THREE.MathUtils.clamp(this.overviewTarget.x - dx * 0.08, -40, 40);
          this.overviewTarget.z = THREE.MathUtils.clamp(this.overviewTarget.z - dy * 0.08, -32, 32);
        } else {
          const dragSens = this.lookPointerType === 'touch' ? 0.0052 : 0.0045;
          this.yaw -= dx * dragSens;
          this.pitch = THREE.MathUtils.clamp(this.pitch - dy * dragSens, -1.35, 1.15);
        }
      }
    });
  }

  requestLock(): void {
    try {
      this.domElement.requestPointerLock?.();
    } catch {}
  }

  unlock(): void {
    try {
      if (document.pointerLockElement) document.exitPointerLock?.();
    } catch {}
  }

  setTouchVector(x: number, z: number): void {
    this.touchMove.x = x;
    this.touchMove.z = z;
  }

  setTouchSprint(active: boolean): void {
    this.touchSprint = active;
  }

  triggerJump(): void {
    if (this.onGround && !this.overviewMode) {
      this.velocity.y = 5.4;
      this.onGround = false;
    }
  }

  resetInputs(): void {
    this.keys.clear();
    this.touchMove.x = 0;
    this.touchMove.z = 0;
    this.touchSprint = false;
    this.lookPointerId = null;
  }

  toggleOverview(): boolean {
    this.overviewMode = !this.overviewMode;
    if (this.overviewMode) this.unlock();
    return this.overviewMode;
  }

  teleportTo(x: number, z: number, lookYaw = 0, lookPitch = -0.16): void {
    this.position.set(x, this.baseEyeHeight, z);
    this.yaw = lookYaw;
    this.pitch = lookPitch;
    this.velocity.set(0, 0, 0);
    this.overviewMode = false;
  }

  update(dt: number): { moving: boolean; speed: number; bobOffset: number } {
    if (!this.enabled) return { moving: false, speed: 0, bobOffset: 0 };

    if (this.overviewMode) {
      let mx = 0, mz = 0;
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) mz -= 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) mz += 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) mx -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) mx += 1;
      mx += this.touchMove.x;
      mz += this.touchMove.z;
      this.overviewTarget.x = THREE.MathUtils.clamp(this.overviewTarget.x + mx * dt * 20, -40, 40);
      this.overviewTarget.z = THREE.MathUtils.clamp(this.overviewTarget.z + mz * dt * 20, -32, 32);
      this.camera.position.lerp(
        new THREE.Vector3(this.overviewTarget.x, this.overviewZoom, this.overviewTarget.z + 20),
        Math.min(1, dt * 7)
      );
      this.camera.lookAt(this.overviewTarget.x, 0, this.overviewTarget.z - 2);
      return { moving: false, speed: 0, bobOffset: 0 };
    }

    let fwd = 0, right = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) fwd += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) fwd -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) right += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) right -= 1;
    fwd += -this.touchMove.z;
    right += this.touchMove.x;

    const sprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchSprint;
    const maxSpeed = sprint ? 11.2 : 6.4;
    const forwardDir = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const rightDir = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const wish = new THREE.Vector3();
    wish.addScaledVector(forwardDir, fwd);
    wish.addScaledVector(rightDir, right);
    if (wish.lengthSq() > 1) wish.normalize();

    const damping = Math.min(1, dt * 10);
    this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, wish.x * maxSpeed, damping);
    this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, wish.z * maxSpeed, damping);

    if (this.keys.has('Space')) this.triggerJump();
    this.velocity.y -= 14.5 * dt;

    this.position.x = THREE.MathUtils.clamp(this.position.x + this.velocity.x * dt, this.bounds.minX, this.bounds.maxX);
    this.position.z = THREE.MathUtils.clamp(this.position.z + this.velocity.z * dt, this.bounds.minZ, this.bounds.maxZ);
    this.position.y += this.velocity.y * dt;

    if (this.position.y <= this.baseEyeHeight) {
      this.position.y = this.baseEyeHeight;
      this.velocity.y = 0;
      this.onGround = true;
    }

    const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    const moving = horizSpeed > 0.35 && this.onGround;
    if (moving) {
      this.bobTime += dt * (sprint ? 12.5 : 8.5);
      this.onMoveStep?.(sprint);
    } else {
      this.bobTime = THREE.MathUtils.lerp(this.bobTime, 0, dt * 4);
    }
    const bobOffset = moving ? Math.sin(this.bobTime) * (sprint ? 0.055 : 0.032) : 0;
    this.applyCamera(bobOffset, moving);
    return { moving, speed: horizSpeed, bobOffset };
  }

  applyCamera(bobOffset: number, _moving: boolean): void {
    this.camera.position.set(this.position.x, this.position.y + bobOffset, this.position.z);
    const euler = new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ');
    this.camera.quaternion.setFromEuler(euler);
  }
}
