import * as THREE from 'three';
import type {
  CustomPinataData,
  EvasionDifficulty,
  HitOutcome,
  PinataPresetId,
} from '../../../shared/types';
import { CelebrationFX } from './CelebrationFX';
import { createPinataModel, type BuiltPinata } from './PinataFactory';
import { PhysicsRig, type SwingCheckResult } from './PhysicsRig';

export interface SceneCallbacks {
  onStrikeZoneChange?: (inZone: boolean, isDodging: boolean) => void;
}

export class PinataScene {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private clock = new THREE.Clock();
  private rafId: number | null = null;

  private physics = new PhysicsRig();
  private fx: CelebrationFX;
  private pinata: BuiltPinata | null = null;
  private ropeMesh: THREE.Mesh;
  private targetRing: THREE.Mesh;
  private targetRingMat: THREE.MeshBasicMaterial;
  private buntingFlags: THREE.Mesh[] = [];
  private bulbLights: Array<{ mesh: THREE.Mesh; phase: number }> = [];

  // Visual stick swoosh trail
  private swooshMesh: THREE.Mesh;
  private swooshLife = 0;

  // Camera micro-shake
  private shakeIntensity = 0;
  private baseCameraPos = new THREE.Vector3(0, 0.55, 7.6);
  private lastInZone = true;
  private lastDodging = false;
  private lastDamageStage: 0 | 1 | 2 | 3 | 4 = 0;
  private callbacks: SceneCallbacks;

  private resizeObserver: ResizeObserver;

  constructor(container: HTMLElement, callbacks: SceneCallbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2('#120a21', 0.036);

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;

    this.camera = new THREE.PerspectiveCamera(44, w / h, 0.1, 60);
    this.camera.position.copy(this.baseCameraPos);
    this.camera.lookAt(0, 0.45, 0);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    container.appendChild(this.renderer.domElement);

    this.setupLighting();
    this.setupFestivePatioEnvironment();

    // Dynamic rope connecting anchor to piñata knot
    const ropeGeom = new THREE.CylinderGeometry(0.028, 0.028, 1, 10);
    const ropeMat = new THREE.MeshStandardMaterial({ color: '#f3eadb', roughness: 0.92 });
    this.ropeMesh = new THREE.Mesh(ropeGeom, ropeMat);
    this.scene.add(this.ropeMesh);

    // Subtle strike-zone indicator ring behind the piñata
    this.targetRingMat = new THREE.MeshBasicMaterial({
      color: '#0ACF83',
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
    });
    this.targetRing = new THREE.Mesh(new THREE.RingGeometry(1.72, 1.84, 48), this.targetRingMat);
    this.targetRing.position.set(0, 0.65, -1.35);
    this.scene.add(this.targetRing);

    // Swing swoosh arc visual
    const swooshGeom = new THREE.RingGeometry(1.3, 1.65, 24, 1, -0.7, 1.4);
    const swooshMat = new THREE.MeshBasicMaterial({
      color: '#FFF4CC',
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
    });
    this.swooshMesh = new THREE.Mesh(swooshGeom, swooshMat);
    this.swooshMesh.position.set(0, 0.6, 1.5);
    this.scene.add(this.swooshMesh);

    this.fx = new CelebrationFX(this.scene);

    this.loadPinata('figma', null);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.animate();
  }

  private setupLighting(): void {
    // Warm night patio ambiance + strong key light to accentuate crepe paper texture
    const hemi = new THREE.HemisphereLight('#ffe7c7', '#261442', 0.92);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#fff1d6', 2.15);
    keyLight.position.set(2.8, 5.2, 5.8);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 22;
    this.scene.add(keyLight);

    // Cool magenta-violet rim light from behind-left for depth
    const rimLeft = new THREE.PointLight('#a259ff', 14, 16);
    rimLeft.position.set(-4.5, 2.8, -2.5);
    this.scene.add(rimLeft);

    // Warm golden patio bulb glow from right
    const rimRight = new THREE.PointLight('#ffaa44', 14, 16);
    rimRight.position.set(4.5, 2.2, -2.2);
    this.scene.add(rimRight);
  }

  private setupFestivePatioEnvironment(): void {
    // Patio floor where candies bounce and rest
    const floorGeom = new THREE.CircleGeometry(14, 40);
    const floorMat = new THREE.MeshStandardMaterial({
      color: '#1b112d',
      roughness: 0.9,
      metalness: 0.05,
    });
    const floor = new THREE.Mesh(floorGeom, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -2.95;
    floor.receiveShadow = true;
    this.scene.add(floor);

    // Soft circular floor spotlight pool
    const pool = new THREE.Mesh(
      new THREE.CircleGeometry(3.4, 36),
      new THREE.MeshBasicMaterial({
        color: '#432568',
        transparent: true,
        opacity: 0.32,
      }),
    );
    pool.rotation.x = -Math.PI / 2;
    pool.position.y = -2.94;
    this.scene.add(pool);

    // Two catenary string-light garlands across the evening background (inspired by Figma photo)
    const addStringLightRow = (yHeight: number, sag: number, zDepth: number, bulbCount: number) => {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 24; i++) {
        const t = i / 24;
        const x = (t - 0.5) * 14;
        const y = yHeight - Math.sin(t * Math.PI) * sag;
        pts.push(new THREE.Vector3(x, y, zDepth));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const wireGeom = new THREE.TubeGeometry(curve, 32, 0.015, 6, false);
      const wireMat = new THREE.MeshBasicMaterial({ color: '#1b1429' });
      this.scene.add(new THREE.Mesh(wireGeom, wireMat));

      const bulbGeom = new THREE.SphereGeometry(0.11, 12, 12);
      const haloGeom = new THREE.SphereGeometry(0.24, 10, 10);
      for (let i = 1; i < bulbCount; i++) {
        const t = i / bulbCount;
        const p = curve.getPoint(t);
        const bulbMat = new THREE.MeshBasicMaterial({ color: '#ffdf9e' });
        const bulb = new THREE.Mesh(bulbGeom, bulbMat);
        bulb.position.set(p.x, p.y - 0.12, p.z);
        this.scene.add(bulb);

        const halo = new THREE.Mesh(
          haloGeom,
          new THREE.MeshBasicMaterial({
            color: '#ffae42',
            transparent: true,
            opacity: 0.22,
          }),
        );
        halo.position.copy(bulb.position);
        this.scene.add(halo);

        this.bulbLights.push({ mesh: halo, phase: i * 0.9 + yHeight });
      }
    };

    addStringLightRow(3.4, 1.1, -4.2, 11);
    addStringLightRow(1.4, 0.85, -5.6, 13);

    // Festive colorful bunting / papel picado triangles across upper patio
    const flagColors = ['#F24E1E', '#FACC15', '#0ACF83', '#1ABCFE', '#A259FF', '#EC4899'];
    const triShape = new THREE.Shape();
    triShape.moveTo(-0.26, 0);
    triShape.lineTo(0.26, 0);
    triShape.lineTo(0, -0.52);
    triShape.closePath();
    const flagGeom = new THREE.ShapeGeometry(triShape);

    const flagCount = 15;
    for (let i = 0; i < flagCount; i++) {
      const t = i / (flagCount - 1);
      const x = (t - 0.5) * 11.5;
      const y = 3.95 - Math.sin(t * Math.PI) * 0.72;
      const mat = new THREE.MeshStandardMaterial({
        color: flagColors[i % flagColors.length],
        roughness: 0.75,
        side: THREE.DoubleSide,
      });
      const flag = new THREE.Mesh(flagGeom, mat);
      flag.position.set(x, y, -3.2);
      this.scene.add(flag);
      this.buntingFlags.push(flag);
    }

    // Subtle starry night sky particles in the far back
    const starPositions = new Float32Array(90 * 3);
    for (let i = 0; i < 90; i++) {
      starPositions[i * 3] = (Math.random() - 0.5) * 28;
      starPositions[i * 3 + 1] = -1 + Math.random() * 12;
      starPositions[i * 3 + 2] = -10 - Math.random() * 8;
    }
    const starGeom = new THREE.BufferGeometry();
    starGeom.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    const starMat = new THREE.PointsMaterial({
      color: '#ffe6b8',
      size: 0.08,
      transparent: true,
      opacity: 0.6,
    });
    this.scene.add(new THREE.Points(starGeom, starMat));
  }

  loadPinata(presetId: PinataPresetId, customData?: CustomPinataData | null): void {
    if (this.pinata) {
      this.scene.remove(this.pinata.root);
      this.pinata.dispose();
    }
    this.fx.clear();
    this.pinata = createPinataModel(presetId, customData);
    this.scene.add(this.pinata.root);
    this.ropeMesh.visible = true;
    this.targetRing.visible = true;
    this.lastDamageStage = 0;
    this.physics.reset();
  }

  setEvasionDifficulty(difficulty: EvasionDifficulty): void {
    this.physics.setDifficulty(difficulty);
  }

  setDamageStage(stage: 0 | 1 | 2 | 3 | 4): void {
    this.lastDamageStage = stage;
    this.pinata?.setDamageStage(stage);
    if (stage === 4) {
      this.ropeMesh.visible = false;
      this.targetRing.visible = false;
    }
  }

  evaluateSwing(dirX: number, dirY: number, power: number): SwingCheckResult {
    return this.physics.evaluateSwing(dirX, dirY, power);
  }

  triggerVisualSwing(
    outcome: HitOutcome,
    power: number,
    dirX: number,
    dirY: number,
    damageStage: 0 | 1 | 2 | 3 | 4,
    stickColor: string,
  ): void {
    // Animate stick swoosh arc
    const mat = this.swooshMesh.material as THREE.MeshBasicMaterial;
    mat.color.set(outcome === 'miss' ? '#94a3b8' : stickColor || '#FACC15');
    this.swooshMesh.rotation.z = dirX >= 0 ? -0.45 : Math.PI - 0.45;
    this.swooshMesh.scale.setScalar(0.85 + power * 0.45);
    this.swooshLife = 1.0;

    if (!this.pinata) return;
    const worldPos = this.pinata.root.position.clone();

    if (outcome === 'miss') {
      // Trigger a playful dodge pull if it wasn't already up
      return;
    }

    const critical = outcome === 'critical';
    this.physics.applyHitImpulse(dirX, dirY, power, critical);
    this.shakeIntensity = Math.min(0.42, (critical ? 0.28 : 0.16) * (0.5 + power * 0.7));

    if (outcome === 'break') {
      this.shakeIntensity = 0.48;
      this.lastDamageStage = 4;
      this.pinata.setDamageStage(4);
      this.ropeMesh.visible = false;
      this.targetRing.visible = false;
      this.fx.spawnBreakExplosion(worldPos, this.pinata.palette);
    } else {
      const stageJustIncreased = damageStage > this.lastDamageStage;
      this.lastDamageStage = damageStage;
      this.pinata.setDamageStage(damageStage);
      this.fx.spawnHitBurst(worldPos, this.pinata.palette, power, critical);
      if (damageStage >= 1 || stageJustIncreased) {
        this.fx.spawnDetachedPieces(worldPos, this.pinata.palette, damageStage, stageJustIncreased);
      }
    }
  }

  private handleResize(): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private animate = (): void => {
    this.rafId = requestAnimationFrame(this.animate);
    const dt = this.clock.getDelta();
    const elapsed = this.clock.elapsedTime;

    const pose = this.physics.step(dt);

    if (this.pinata && this.pinata.root.visible) {
      this.pinata.root.position.set(pose.x, pose.y, pose.z);
      this.pinata.root.rotation.set(pose.rotX, pose.rotY, pose.rotZ);
      this.pinata.bodyGroup.scale.set(pose.scaleX, pose.scaleY, pose.scaleZ);

      // Update rope geometry between top anchor and piñata harness knot
      const knotWorld = new THREE.Vector3(0, this.pinata.ropeAttachY, 0);
      this.pinata.root.localToWorld(knotWorld);
      const anchorWorld = new THREE.Vector3(pose.anchorX, pose.anchorY + 2.4, 0);
      const ropeVec = new THREE.Vector3().subVectors(anchorWorld, knotWorld);
      const ropeLen = Math.max(0.1, ropeVec.length());
      this.ropeMesh.scale.set(1, ropeLen, 1);
      this.ropeMesh.position.copy(knotWorld).addScaledVector(ropeVec, 0.5);
      this.ropeMesh.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        ropeVec.normalize(),
      );

      // Animate hanging crepe streamers with secondary flutter physics
      const flutterAmp = 0.08 + pose.motionEnergy * 0.14;
      for (const ribbon of this.pinata.streamers) {
        const pos = ribbon.mesh.geometry.attributes.position as THREE.BufferAttribute;
        const base = ribbon.basePositions;
        for (let i = 0; i < pos.count; i++) {
          const bx = base[i * 3];
          const by = base[i * 3 + 1];
          const bz = base[i * 3 + 2];
          // Normalized distance down from top anchor (0 at top -> 1 at bottom tip)
          const t = Math.min(1, Math.abs(by) / ribbon.length);
          const wave = Math.sin(elapsed * 5.2 + ribbon.phase - t * 4.2) * flutterAmp * t * t;
          const waveZ = Math.cos(elapsed * 3.8 + ribbon.phase - t * 3.4) * flutterAmp * 0.6 * t * t;
          pos.setXYZ(i, bx + wave, by, bz + waveZ);
        }
        pos.needsUpdate = true;
      }

      // Target ring color feedback
      this.targetRingMat.color.set(pose.inStrikeZone ? '#0ACF83' : '#F24E1E');
      this.targetRingMat.opacity = pose.inStrikeZone ? 0.17 : 0.07;

      if (pose.inStrikeZone !== this.lastInZone || pose.isDodging !== this.lastDodging) {
        this.lastInZone = pose.inStrikeZone;
        this.lastDodging = pose.isDodging;
        this.callbacks.onStrikeZoneChange?.(pose.inStrikeZone, pose.isDodging);
      }
    }

    // Animate bunting flags gently in evening breeze
    for (let i = 0; i < this.buntingFlags.length; i++) {
      this.buntingFlags[i].rotation.x = Math.sin(elapsed * 2.1 + i * 0.5) * 0.18;
    }

    // Subtle warm twinkle on patio string lights
    for (const b of this.bulbLights) {
      const pulse = 0.88 + Math.sin(elapsed * 2.4 + b.phase) * 0.12;
      b.mesh.scale.setScalar(pulse);
    }

    // Fade swing swoosh trail
    if (this.swooshLife > 0) {
      this.swooshLife = Math.max(0, this.swooshLife - dt * 4.5);
      const mat = this.swooshMesh.material as THREE.MeshBasicMaterial;
      mat.opacity = this.swooshLife * 0.65;
      this.swooshMesh.rotation.z += dt * 7.5;
    }

    // Camera micro-shake decay
    if (this.shakeIntensity > 0.002) {
      this.camera.position.set(
        this.baseCameraPos.x + (Math.random() - 0.5) * this.shakeIntensity,
        this.baseCameraPos.y + (Math.random() - 0.5) * this.shakeIntensity,
        this.baseCameraPos.z,
      );
      this.shakeIntensity *= Math.pow(0.06, dt);
    } else {
      this.camera.position.copy(this.baseCameraPos);
    }

    this.fx.update(dt);
    this.renderer.render(this.scene, this.camera);
  };

  dispose(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    this.pinata?.dispose();
    this.fx.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
