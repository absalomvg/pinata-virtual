import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type {
  CustomPinataData,
  EvasionDifficulty,
  HitOutcome,
  PinataPoseSync,
  PinataPresetId,
  StrikeZoneMode,
} from '../../../shared/types';
import { CelebrationFX } from './CelebrationFX';
import { PatioEnvironment } from './PatioEnvironment';
import { createPinataModel, type BuiltPinata } from './PinataFactory';
import {
  PhysicsRig,
  type PinataPose,
  type StrikeZoneCircle,
  type SwingCheckResult,
} from './PhysicsRig';
import { VirtualStick3D } from './VirtualStick3D';
import type { VirtualStickFrame } from '../vision/stickKinematics';

interface TargetRingVisual {
  group: THREE.Group;
  ringMat: THREE.MeshBasicMaterial;
  fillMat: THREE.MeshBasicMaterial;
  dotMat: THREE.MeshBasicMaterial;
  initialized: boolean;
  curX: number;
  curY: number;
  curScale: number;
}

const TARGET_RING_Z = -0.85;
const TARGET_RING_CAMERA_Y = 0.52;
const TARGET_RING_DEPTH_SCALE = (7.65 - TARGET_RING_Z) / 7.65;

export interface SceneCallbacks {
  onStrikeZoneChange?: (inZone: boolean, isDodging: boolean) => void;
  onPoseSample?: (pose: PinataPose) => void;
  remoteControlled?: boolean;
}

export class PinataScene {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;
  private highQuality = true;

  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private pmremGenerator: THREE.PMREMGenerator;
  private envRT: THREE.WebGLRenderTarget;
  private patio: PatioEnvironment;

  private clock = new THREE.Clock();
  private rafId: number | null = null;

  private physics = new PhysicsRig();
  private fx: CelebrationFX;
  private pinata: BuiltPinata | null = null;
  private ropeMesh: THREE.Mesh;
  private strikeZonesGroup: THREE.Group;
  private targetRings: TargetRingVisual[] = [];
  private strikeZonesEnabled = true;
  private pinataVisible = true;
  private defaultFog = new THREE.FogExp2('#150c22', 0.032);
  private transparentBackground = false;
  private virtualStick: VirtualStick3D;
  private latestStickFrame: VirtualStickFrame | null = null;
  private stickMinSwingSpeed = 3.6;

  // Visual stick swoosh trail
  private swooshMesh: THREE.Mesh;
  private swooshLife = 0;

  // Camera micro-shake
  private shakeIntensity = 0;
  private baseCameraPos = new THREE.Vector3(0, 0.52, 7.65);
  private lastInZone = true;
  private lastDodging = false;
  private lastDamageStage: 0 | 1 | 2 | 3 | 4 = 0;
  private callbacks: SceneCallbacks;
  private remoteControlled: boolean;
  private remotePoseTarget: PinataPoseSync | null = null;
  private remotePoseCurrent: PinataPoseSync | null = null;
  private lastPoseSampleAt = 0;

  private resizeObserver: ResizeObserver;

  constructor(container: HTMLElement, callbacks: SceneCallbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;
    this.remoteControlled = Boolean(callbacks.remoteControlled);

    this.scene = new THREE.Scene();
    this.scene.fog = this.defaultFog;

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;

    this.camera = new THREE.PerspectiveCamera(44, w / h, 0.1, 60);
    this.camera.position.copy(this.baseCameraPos);
    this.camera.lookAt(0, 0.42, 0);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setClearColor('#150c22', 1);
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    container.appendChild(this.renderer.domElement);

    // Subtle Image-Based Lighting (IBL) for realistic metallic candy wrappers & crepe paper depth
    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.envRT = this.pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.36;

    // Post-processing pipeline with selective nocturnal bloom for Edison bulbs & impact sparks
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.35, 0.55, 0.86);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    this.setupLighting();
    this.patio = new PatioEnvironment(this.scene);

    // Dynamic braided hemp rope connecting overhead pulley to piñata harness
    const ropeGeom = new THREE.CylinderGeometry(0.028, 0.028, 1, 10);
    const ropeMat = new THREE.MeshStandardMaterial({ color: '#ede0c8', roughness: 0.94 });
    this.ropeMesh = new THREE.Mesh(ropeGeom, ropeMat);
    this.ropeMesh.castShadow = true;
    this.scene.add(this.ropeMesh);

    // Strike-zone indicator ring pool (1 big, 1 small, or 3 dynamic small rings)
    this.strikeZonesGroup = new THREE.Group();
    const ringUnitGeom = new THREE.RingGeometry(0.91, 1.0, 48);
    const fillUnitGeom = new THREE.CircleGeometry(0.91, 48);
    const dotUnitGeom = new THREE.CircleGeometry(0.075, 20);

    for (let i = 0; i < 3; i++) {
      const group = new THREE.Group();
      const ringMat = new THREE.MeshBasicMaterial({
        color: '#0ACF83',
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const fillMat = new THREE.MeshBasicMaterial({
        color: '#0ACF83',
        transparent: true,
        opacity: 0.04,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const dotMat = new THREE.MeshBasicMaterial({
        color: '#6EE7B7',
        transparent: true,
        opacity: 0.18,
        side: THREE.DoubleSide,
        depthWrite: false,
      });

      group.add(new THREE.Mesh(ringUnitGeom, ringMat));
      group.add(new THREE.Mesh(fillUnitGeom, fillMat));
      group.add(new THREE.Mesh(dotUnitGeom, dotMat));
      group.position.set(0, 0.78, TARGET_RING_Z);
      group.visible = false;

      this.strikeZonesGroup.add(group);
      this.targetRings.push({
        group,
        ringMat,
        fillMat,
        dotMat,
        initialized: false,
        curX: 0,
        curY: 0.78,
        curScale: 1,
      });
    }
    this.scene.add(this.strikeZonesGroup);

    // Swing swoosh arc visual
    const swooshGeom = new THREE.RingGeometry(1.3, 1.68, 24, 1, -0.7, 1.4);
    const swooshMat = new THREE.MeshBasicMaterial({
      color: '#FFF4CC',
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
    });
    this.swooshMesh = new THREE.Mesh(swooshGeom, swooshMat);
    this.swooshMesh.position.set(0, 0.6, 1.55);
    this.scene.add(this.swooshMesh);

    this.fx = new CelebrationFX(this.scene);
    this.virtualStick = new VirtualStick3D();
    this.scene.add(this.virtualStick.group);
    this.loadPinata('burrito', null);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.animate();
  }

  private setupLighting(): void {
    // Warm night fiesta ambiance + cool deep-indigo night sky shadow fill
    const hemi = new THREE.HemisphereLight('#ffe6c4', '#231336', 0.72);
    this.scene.add(hemi);

    // Main warm overhead patio spotlight casting crisp soft shadows onto piñata & cobblestones
    const spotKey = new THREE.SpotLight('#ffefd1', 42, 22, Math.PI * 0.34, 0.58, 1.2);
    spotKey.position.set(2.4, 6.2, 5.2);
    spotKey.target.position.set(0, 0.1, 0);
    spotKey.castShadow = true;
    spotKey.shadow.mapSize.set(2048, 2048);
    spotKey.shadow.bias = -0.0005;
    spotKey.shadow.camera.near = 2;
    spotKey.shadow.camera.far = 20;
    this.scene.add(spotKey);
    this.scene.add(spotKey.target);

    // Subtle directional warm front-fill to reveal every crepe fringe normal map
    const fillLight = new THREE.DirectionalLight('#ffdcb0', 0.95);
    fillLight.position.set(-2.5, 2.8, 5.5);
    this.scene.add(fillLight);

    // Cool violet rim light from back-left to separate piñata silhouette from the patio wall
    const rimLeft = new THREE.PointLight('#a259ff', 15, 16, 1.5);
    rimLeft.position.set(-4.4, 2.8, -2.2);
    this.scene.add(rimLeft);

    // Warm golden Edison rim from right
    const rimRight = new THREE.PointLight('#ffb14f', 16, 16, 1.5);
    rimRight.position.set(4.4, 2.4, -2.0);
    this.scene.add(rimRight);
  }

  setHighQuality(enabled: boolean): void {
    this.highQuality = enabled;
    this.renderer.setPixelRatio(enabled ? Math.min(window.devicePixelRatio || 1, 1.75) : 1);
    this.handleResize();
  }

  loadPinata(presetId: PinataPresetId, customData?: CustomPinataData | null): void {
    if (this.pinata) {
      this.scene.remove(this.pinata.root);
      this.pinata.dispose();
    }
    this.fx.clear();
    this.pinata = createPinataModel(presetId, customData);
    this.pinata.root.visible = this.pinataVisible;
    this.scene.add(this.pinata.root);
    this.ropeMesh.visible = this.pinataVisible;
    this.strikeZonesGroup.visible = this.pinataVisible && this.strikeZonesEnabled;
    this.lastDamageStage = 0;
    this.physics.reset();
  }

  setEvasionDifficulty(difficulty: EvasionDifficulty): void {
    this.physics.setDifficulty(difficulty);
  }

  setStrikeZoneMode(mode: StrikeZoneMode): void {
    this.physics.setStrikeZoneMode(mode);
  }

  setStrikeZonesVisible(visible: boolean): void {
    this.strikeZonesEnabled = visible;
    this.strikeZonesGroup.visible = visible && this.pinataVisible && this.lastDamageStage < 4;
  }

  setPinataVisible(visible: boolean): void {
    this.pinataVisible = visible;
    if (this.pinata) {
      this.pinata.root.visible = visible;
    }
    this.ropeMesh.visible = visible && this.lastDamageStage < 4;
    this.strikeZonesGroup.visible = visible && this.strikeZonesEnabled && this.lastDamageStage < 4;
  }

  setTransparentBackground(enabled: boolean): void {
    this.transparentBackground = enabled;
    if (enabled) {
      this.renderer.setClearColor(0x000000, 0);
      this.scene.fog = null;
      this.patio.setVisible(false);
    } else {
      this.renderer.setClearColor('#150c22', 1);
      this.scene.fog = this.defaultFog;
      this.patio.setVisible(true);
    }
  }

  getPinataWorldPosition(): { x: number; y: number; z: number } {
    if (!this.pinata) return { x: 0, y: 0.8, z: 0 };
    return {
      x: this.pinata.root.position.x,
      y: this.pinata.root.position.y,
      z: this.pinata.root.position.z,
    };
  }

  getCameraProjectionInfo(): {
    fovDeg: number;
    cameraZ: number;
    lookAtY: number;
    aspect: number;
  } {
    return {
      fovDeg: this.camera.fov,
      cameraZ: this.baseCameraPos.z,
      lookAtY: 0.42,
      aspect: this.camera.aspect || 16 / 9,
    };
  }

  updateVirtualStick(frame: VirtualStickFrame | null, minSwingSpeed = 3.6): void {
    this.latestStickFrame = frame;
    this.stickMinSwingSpeed = minSwingSpeed;
  }

  flashVirtualStickImpact(color?: string): void {
    this.virtualStick.flashImpact(color);
  }

  setVirtualStickColor(hex: string): void {
    this.virtualStick.setAccentColor(hex);
  }

  shuffleStrikeZones(): void {
    this.physics.shuffleStrikeZones();
  }

  applyRemotePose(pose: PinataPoseSync): void {
    this.remotePoseTarget = pose;
    if (!this.remotePoseCurrent) {
      this.remotePoseCurrent = {
        ...pose,
        strikeZones: pose.strikeZones.map((z) => ({ ...z })),
      };
    }
  }

  setEventTitle(title?: string | null): void {
    this.patio.setEventTitle(title);
  }

  setDamageStage(stage: 0 | 1 | 2 | 3 | 4): void {
    this.lastDamageStage = stage;
    this.pinata?.setDamageStage(stage);
    if (stage === 4) {
      this.ropeMesh.visible = false;
      this.strikeZonesGroup.visible = false;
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
    const mat = this.swooshMesh.material as THREE.MeshBasicMaterial;
    mat.color.set(outcome === 'miss' ? '#94a3b8' : stickColor || '#FACC15');
    this.swooshMesh.rotation.z = dirX >= 0 ? -0.45 : Math.PI - 0.45;
    this.swooshMesh.scale.setScalar(0.85 + power * 0.45);
    this.swooshLife = 1.0;

    if (!this.pinata) return;
    const worldPos = this.pinata.root.position.clone();

    if (outcome === 'miss') {
      return;
    }

    const critical = outcome === 'critical';
    this.physics.applyHitImpulse(dirX, dirY, power, critical);
    this.shakeIntensity = Math.min(0.42, (critical ? 0.28 : 0.16) * (0.5 + power * 0.7));

    // Peel real perimeter crepe paper fringes on every hit
    const peeled = this.pinata.peelRandomFringes(critical ? 9 : 5);
    if (peeled.length > 0) {
      this.fx.spawnPeeledFringes(peeled, dirX, power);
    }

    if (outcome === 'break') {
      this.shakeIntensity = 0.5;
      this.lastDamageStage = 4;
      const finalPieces = this.pinata.setDamageStage(4);
      if (finalPieces.length > 0) {
        this.fx.spawnRealDetachedPieces(finalPieces, dirX, 1.0);
      }
      this.ropeMesh.visible = false;
      this.strikeZonesGroup.visible = false;
      this.fx.spawnBreakExplosion(worldPos, this.pinata.palette);
    } else {
      const stageJustIncreased = damageStage > this.lastDamageStage;
      this.lastDamageStage = damageStage;
      const detachedPieces = this.pinata.setDamageStage(damageStage);
      if (detachedPieces.length > 0) {
        this.fx.spawnRealDetachedPieces(detachedPieces, dirX, power);
      }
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
    this.composer.setSize(w, h);
    this.bloomPass.setSize(w, h);
  }

  private animate = (): void => {
    this.rafId = requestAnimationFrame(this.animate);
    const dt = this.clock.getDelta();
    const elapsed = this.clock.elapsedTime;

    let pose: PinataPose;
    if (this.remoteControlled && this.remotePoseTarget && this.remotePoseCurrent) {
      const alpha = 1 - Math.exp(-18 * Math.min(0.05, Math.max(0.001, dt)));
      const cur = this.remotePoseCurrent;
      const tgt = this.remotePoseTarget;
      cur.x += (tgt.x - cur.x) * alpha;
      cur.y += (tgt.y - cur.y) * alpha;
      cur.z += (tgt.z - cur.z) * alpha;
      cur.anchorX += (tgt.anchorX - cur.anchorX) * alpha;
      cur.anchorY += (tgt.anchorY - cur.anchorY) * alpha;
      cur.rotX += (tgt.rotX - cur.rotX) * alpha;
      cur.rotY += (tgt.rotY - cur.rotY) * alpha;
      cur.rotZ += (tgt.rotZ - cur.rotZ) * alpha;
      cur.scaleX += (tgt.scaleX - cur.scaleX) * alpha;
      cur.scaleY += (tgt.scaleY - cur.scaleY) * alpha;
      cur.scaleZ += (tgt.scaleZ - cur.scaleZ) * alpha;
      cur.motionEnergy += (tgt.motionEnergy - cur.motionEnergy) * alpha;
      cur.inStrikeZone = tgt.inStrikeZone;
      cur.activeZoneIndex = tgt.activeZoneIndex;
      cur.isDodging = tgt.isDodging;
      cur.strikeZones = tgt.strikeZones;
      pose = cur;
    } else {
      pose = this.physics.step(dt);
      if (!this.remoteControlled && this.callbacks.onPoseSample) {
        const now = performance.now();
        if (now - this.lastPoseSampleAt >= 55) {
          this.lastPoseSampleAt = now;
          this.callbacks.onPoseSample(pose);
        }
      }
    }

    if (this.pinata && this.pinata.root.visible) {
      this.pinata.root.position.set(pose.x, pose.y, pose.z);
      this.pinata.root.rotation.set(pose.rotX, pose.rotY, pose.rotZ);
      this.pinata.bodyGroup.scale.set(pose.scaleX, pose.scaleY, pose.scaleZ);

      // Dynamic rope anchored right up to the overhead wooden pergola pulley ring
      const knotWorld = new THREE.Vector3(0, this.pinata.ropeAttachY, 0);
      this.pinata.root.localToWorld(knotWorld);
      const pulleyWorld = new THREE.Vector3(pose.anchorX * 0.45, 4.6, 0);
      const ropeVec = new THREE.Vector3().subVectors(pulleyWorld, knotWorld);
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
        if (!ribbon.mesh.visible) continue;
        const pos = ribbon.mesh.geometry.attributes.position as THREE.BufferAttribute;
        const base = ribbon.basePositions;
        for (let i = 0; i < pos.count; i++) {
          const bx = base[i * 3];
          const by = base[i * 3 + 1];
          const bz = base[i * 3 + 2];
          const t = Math.min(1, Math.abs(by) / ribbon.length);
          const wave = Math.sin(elapsed * 5.2 + ribbon.phase - t * 4.2) * flutterAmp * t * t;
          const waveZ = Math.cos(elapsed * 3.8 + ribbon.phase - t * 3.4) * flutterAmp * 0.6 * t * t;
          pos.setXYZ(i, bx + wave, by, bz + waveZ);
        }
        pos.needsUpdate = true;
      }

      this.updateStrikeZoneVisuals(
        pose.strikeZones,
        pose.activeZoneIndex,
        pose.inStrikeZone,
        dt,
        elapsed,
      );

      if (pose.inStrikeZone !== this.lastInZone || pose.isDodging !== this.lastDodging) {
        this.lastInZone = pose.inStrikeZone;
        this.lastDodging = pose.isDodging;
        this.callbacks.onStrikeZoneChange?.(pose.inStrikeZone, pose.isDodging);
      }
    }

    this.patio.update(elapsed);

    if (this.swooshLife > 0) {
      this.swooshLife = Math.max(0, this.swooshLife - dt * 4.5);
      const mat = this.swooshMesh.material as THREE.MeshBasicMaterial;
      mat.opacity = this.swooshLife * 0.65;
      this.swooshMesh.rotation.z += dt * 7.5;
    }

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
    this.virtualStick.update(this.latestStickFrame, this.stickMinSwingSpeed, dt);

    if (this.highQuality && !this.transparentBackground) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  };

  private updateStrikeZoneVisuals(
    zones: StrikeZoneCircle[],
    activeZoneIndex: number,
    inStrikeZone: boolean,
    dt: number,
    elapsed: number,
  ): void {
    if (!this.strikeZonesEnabled) {
      this.strikeZonesGroup.visible = false;
      return;
    }
    const smooth = Math.min(1, dt * 8.5);
    const multi = zones.length > 1;

    for (let i = 0; i < this.targetRings.length; i++) {
      const visual = this.targetRings[i];
      const zone = zones[i];
      if (!zone) {
        visual.group.visible = false;
        visual.initialized = false;
        continue;
      }

      visual.group.visible = true;
      const targetX = zone.x * TARGET_RING_DEPTH_SCALE;
      const targetY =
        TARGET_RING_CAMERA_Y + (zone.y - TARGET_RING_CAMERA_Y) * TARGET_RING_DEPTH_SCALE;
      const targetScale = zone.radius * TARGET_RING_DEPTH_SCALE;

      if (!visual.initialized) {
        visual.curX = targetX;
        visual.curY = targetY;
        visual.curScale = targetScale;
        visual.initialized = true;
      } else {
        visual.curX += (targetX - visual.curX) * smooth;
        visual.curY += (targetY - visual.curY) * smooth;
        visual.curScale += (targetScale - visual.curScale) * smooth;
      }

      const isLit = multi ? activeZoneIndex === i : inStrikeZone;
      const pulse = isLit ? 1 + Math.sin(elapsed * 11) * 0.028 : 1;

      visual.group.position.set(visual.curX, visual.curY, TARGET_RING_Z);
      visual.group.scale.setScalar(visual.curScale * pulse);

      if (isLit) {
        visual.ringMat.color.set('#0ACF83');
        visual.ringMat.opacity = multi ? 0.72 : 0.34;
        visual.fillMat.color.set('#0ACF83');
        visual.fillMat.opacity = multi ? 0.14 : 0.06;
        visual.dotMat.color.set('#6EE7B7');
        visual.dotMat.opacity = multi ? 0.6 : 0.25;
      } else {
        visual.ringMat.color.set('#F24E1E');
        visual.ringMat.opacity = multi ? 0.28 : 0.14;
        visual.fillMat.color.set('#F24E1E');
        visual.fillMat.opacity = multi ? 0.04 : 0.02;
        visual.dotMat.color.set('#FDBA74');
        visual.dotMat.opacity = multi ? 0.24 : 0.1;
      }
    }
  }

  dispose(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    this.pinata?.dispose();
    this.patio.dispose();
    this.virtualStick.dispose();
    this.fx.dispose();
    this.envRT.dispose();
    this.pmremGenerator.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
