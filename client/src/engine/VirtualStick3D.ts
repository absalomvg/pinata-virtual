import * as THREE from 'three';
import type { VirtualStickFrame } from '../vision/stickKinematics';

const TRAIL_POINTS = 14;
const UP = new THREE.Vector3(0, 1, 0);

/**
 * Handcrafted wooden piñata stick decorated with Lotería/Kermés crepe bands,
 * a warm wood pommel, and a dynamic tip trail that lights up when swinging fast
 * enough to register a physical collision.
 */
export class VirtualStick3D {
  readonly group = new THREE.Group();
  private stickPivot = new THREE.Group();
  private shaftGroup = new THREE.Group();
  private tipRingMat: THREE.MeshBasicMaterial;
  private tipGlowMesh: THREE.Mesh;
  private bandMats: THREE.MeshStandardMaterial[] = [];
  private bodyMats: THREE.MeshStandardMaterial[] = [];

  private trailGeo: THREE.BufferGeometry;
  private trailMat: THREE.LineBasicMaterial;
  private trailLine: THREE.Line;
  private trailPositions: Float32Array;
  private trailBuffer: THREE.Vector3[] = [];

  private impactFlash = 0;
  private impactColor = new THREE.Color('#E5A91A');
  private defaultGlowColor = new THREE.Color('#F08A1A');
  private readyGlowColor = new THREE.Color('#2A7B4F');
  private tmpGrip = new THREE.Vector3();
  private tmpTip = new THREE.Vector3();
  private tmpDir = new THREE.Vector3();
  private tmpQuat = new THREE.Quaternion();

  constructor() {
    this.group.visible = false;

    // Build stick along +Y axis from y=0 (handle base) to y=1 (unit length scaled per frame)
    const woodMat = new THREE.MeshStandardMaterial({
      color: '#C89B6E',
      roughness: 0.72,
      metalness: 0.04,
      transparent: true,
      opacity: 1,
    });
    const gripMat = new THREE.MeshStandardMaterial({
      color: '#261A16',
      roughness: 0.88,
      metalness: 0.02,
      transparent: true,
      opacity: 1,
    });
    this.bodyMats.push(woodMat, gripMat);

    // Main tapered shaft (slightly thicker toward the striking tip)
    const shaftGeo = new THREE.CylinderGeometry(0.056, 0.036, 1.0, 16);
    shaftGeo.translate(0, 0.5, 0);
    const shaft = new THREE.Mesh(shaftGeo, woodMat);
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    this.shaftGroup.add(shaft);

    // Handle wrap (bottom 22%)
    const wrapGeo = new THREE.CylinderGeometry(0.042, 0.04, 0.22, 14);
    wrapGeo.translate(0, 0.11, 0);
    const wrap = new THREE.Mesh(wrapGeo, gripMat);
    this.shaftGroup.add(wrap);

    // Pommel cap at handle base
    const pommelGeo = new THREE.SphereGeometry(0.047, 14, 12);
    const pommel = new THREE.Mesh(pommelGeo, gripMat);
    this.shaftGroup.add(pommel);

    // Decorative Lotería / Kermés crepe paper bands along the barrel
    const bandColors = ['#C82829', '#E5A91A', '#1E6FA8', '#F08A1A', '#D91E63'];
    bandColors.forEach((hex, idx) => {
      const mat = new THREE.MeshStandardMaterial({
        color: hex,
        roughness: 0.82,
        metalness: 0.05,
        transparent: true,
        opacity: 1,
      });
      this.bandMats.push(mat);
      this.bodyMats.push(mat);
      const y = 0.52 + idx * 0.092;
      const t = y;
      const radius = 0.038 + (0.058 - 0.038) * t + 0.004;
      const bandGeo = new THREE.CylinderGeometry(radius + 0.002, radius, 0.048, 16);
      bandGeo.translate(0, y, 0);
      const band = new THREE.Mesh(bandGeo, mat);
      this.shaftGroup.add(band);
    });

    // Rounded wooden tip cap
    const tipCapGeo = new THREE.SphereGeometry(0.058, 14, 12);
    const tipCap = new THREE.Mesh(tipCapGeo, woodMat);
    tipCap.position.set(0, 1.0, 0);
    this.shaftGroup.add(tipCap);

    // Subtle striking halo ring at the tip (shows when speed crosses hit threshold)
    const tipRingGeo = new THREE.SphereGeometry(0.115, 16, 14);
    this.tipRingMat = new THREE.MeshBasicMaterial({
      color: '#F08A1A',
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.tipGlowMesh = new THREE.Mesh(tipRingGeo, this.tipRingMat);
    this.tipGlowMesh.position.set(0, 1.0, 0);
    this.shaftGroup.add(this.tipGlowMesh);

    this.stickPivot.add(this.shaftGroup);
    this.group.add(this.stickPivot);

    // Tip motion trail in world space
    this.trailPositions = new Float32Array(TRAIL_POINTS * 3);
    this.trailGeo = new THREE.BufferGeometry();
    this.trailGeo.setAttribute('position', new THREE.BufferAttribute(this.trailPositions, 3));
    this.trailMat = new THREE.LineBasicMaterial({
      color: '#E5A91A',
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.trailLine = new THREE.Line(this.trailGeo, this.trailMat);
    this.trailLine.frustumCulled = false;
    this.group.add(this.trailLine);
  }

  setAccentColor(hex: string): void {
    this.defaultGlowColor.set(hex);
    if (this.bandMats[0]) {
      this.bandMats[0].color.set(hex);
    }
  }

  flashImpact(colorHex = '#E5A91A'): void {
    this.impactColor.set(colorHex);
    this.impactFlash = 1.0;
  }

  update(frame: VirtualStickFrame | null, minSwingSpeed: number, dt: number): void {
    if (this.impactFlash > 0) {
      this.impactFlash = Math.max(0, this.impactFlash - dt * 4.5);
    }

    if (!frame || !frame.visible) {
      this.group.visible = false;
      this.trailBuffer.length = 0;
      return;
    }

    this.group.visible = true;
    this.tmpGrip.set(frame.gripPos.x, frame.gripPos.y, frame.gripPos.z);
    this.tmpTip.set(frame.tipPos.x, frame.tipPos.y, frame.tipPos.z);
    this.tmpDir.subVectors(this.tmpTip, this.tmpGrip);
    const length = Math.max(0.25, this.tmpDir.length());
    this.tmpDir.normalize();

    this.stickPivot.position.copy(this.tmpGrip);
    this.tmpQuat.setFromUnitVectors(UP, this.tmpDir);
    this.stickPivot.quaternion.copy(this.tmpQuat);
    this.shaftGroup.scale.set(1, length, 1);

    // Visual distinction between actively clutched stick vs locked/frozen ghost stick
    const targetOpacity = frame.clutched ? 1.0 : 0.36;
    for (const mat of this.bodyMats) {
      mat.opacity = targetOpacity;
      mat.depthWrite = frame.clutched;
    }

    if (!frame.clutched) {
      this.tipRingMat.opacity = 0;
      this.trailBuffer.length = 0;
      this.trailMat.opacity = 0;
      return;
    }

    // Update speed cue on tip halo & trail
    const speedRatio = Math.min(1.5, frame.tipSpeed / Math.max(0.5, minSwingSpeed));
    const readyToHit = speedRatio >= 1.0;

    if (this.impactFlash > 0.02) {
      this.tipRingMat.color.copy(this.impactColor);
      this.tipRingMat.opacity = 0.72 * this.impactFlash;
      this.tipGlowMesh.scale.setScalar(1.35 + (1 - this.impactFlash) * 1.15);
    } else if (speedRatio >= 0.45) {
      this.tipRingMat.color.copy(readyToHit ? this.readyGlowColor : this.defaultGlowColor);
      this.tipRingMat.opacity = Math.min(0.42, (speedRatio - 0.35) * 0.42);
      this.tipGlowMesh.scale.setScalar(readyToHit ? 1.15 : 0.85);
    } else {
      this.tipRingMat.opacity = 0;
    }

    // Push tip position to world-space trail
    this.trailBuffer.unshift(this.tmpTip.clone());
    if (this.trailBuffer.length > TRAIL_POINTS) {
      this.trailBuffer.length = TRAIL_POINTS;
    }
    const lastPt = this.trailBuffer[this.trailBuffer.length - 1] ?? this.tmpTip;
    for (let i = 0; i < TRAIL_POINTS; i++) {
      const pt = this.trailBuffer[i] ?? lastPt;
      this.trailPositions[i * 3] = pt.x;
      this.trailPositions[i * 3 + 1] = pt.y;
      this.trailPositions[i * 3 + 2] = pt.z;
    }
    (this.trailGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;

    this.trailMat.color.copy(
      this.impactFlash > 0.05
        ? this.impactColor
        : readyToHit
          ? this.readyGlowColor
          : this.defaultGlowColor,
    );
    this.trailMat.opacity =
      this.trailBuffer.length < 2
        ? 0
        : this.impactFlash > 0.05
          ? 0.85
          : Math.max(0, Math.min(0.7, (speedRatio - 0.4) * 0.72));
  }

  dispose(): void {
    this.group.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mat = mesh.material;
      if (Array.isArray(mat)) {
        mat.forEach((m) => m.dispose());
      } else if (mat) {
        mat.dispose();
      }
    });
  }
}
