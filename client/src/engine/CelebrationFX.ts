import * as THREE from 'three';
import type { DetachedPieceSpawn, PeeledFringeSpawn } from './PinataFactory';

interface Particle {
  obj: THREE.Object3D;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  life: number;
  maxLife: number;
  gravity: number;
  drag: number;
  bounces: boolean;
  flutter: boolean;
  persistOnFloor: boolean;
  floorOffset: number;
}

const CANDY_PALETTE = [
  '#F24E1E',
  '#FF7262',
  '#A259FF',
  '#1ABCFE',
  '#0ACF83',
  '#FACC15',
  '#EC4899',
  '#FFFFFF',
];

const MAX_PERSISTENT_DEBRIS = 60;

export class CelebrationFX {
  private group = new THREE.Group();
  private particles: Particle[] = [];
  private persistentCount = 0;
  private floorY = -2.84;

  // Shared geometries for performance
  private confettiGeom = new THREE.PlaneGeometry(0.14, 0.24);
  private fringeGeom = new THREE.PlaneGeometry(0.11, 0.14);
  private streamerStripGeom = new THREE.PlaneGeometry(0.1, 0.65);
  private shardGeom = new THREE.BoxGeometry(0.32, 0.28, 0.08);
  private chunkGeom = new THREE.DodecahedronGeometry(0.19, 0);
  private candyWrapGeom = new THREE.CapsuleGeometry(0.08, 0.14, 6, 10);
  private candyOrbGeom = new THREE.SphereGeometry(0.11, 10, 10);
  private coinGeom = new THREE.CylinderGeometry(0.12, 0.12, 0.035, 14);
  private sparkGeom = new THREE.OctahedronGeometry(0.085, 0);

  private matCache = new Map<string, THREE.MeshStandardMaterial>();

  constructor(parent: THREE.Scene) {
    parent.add(this.group);
  }

  private getMat(
    color: string,
    opts?: { metallic?: boolean; emissive?: boolean; doubleSide?: boolean },
  ): THREE.MeshStandardMaterial {
    const key = `${color}|${opts?.metallic ? 1 : 0}|${opts?.emissive ? 1 : 0}|${opts?.doubleSide ? 1 : 0}`;
    const found = this.matCache.get(key);
    if (found) return found;

    const mat = new THREE.MeshStandardMaterial({
      color,
      roughness: opts?.metallic ? 0.2 : 0.68,
      metalness: opts?.metallic ? 0.78 : 0.08,
      emissive: opts?.emissive ? color : '#000000',
      emissiveIntensity: opts?.emissive ? 1.8 : 0,
      side: opts?.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
    });
    this.matCache.set(key, mat);
    return mat;
  }

  private trimPersistentIfNeeded(): void {
    while (this.persistentCount > MAX_PERSISTENT_DEBRIS) {
      const idx = this.particles.findIndex((p) => p.persistOnFloor);
      if (idx === -1) break;
      const old = this.particles[idx];
      this.group.remove(old.obj);
      this.particles.splice(idx, 1);
      this.persistentCount--;
    }
  }

  /**
   * Launches real cloned 3D piñata modules/pieces (Figma lobes, Star cones, Burrito ears/legs, etc.)
   * from their exact world transform so they tumble, bounce, and stay scattered across the patio floor!
   */
  spawnRealDetachedPieces(pieces: DetachedPieceSpawn[], dirX: number, power: number): void {
    const swingDir = Math.abs(dirX) < 0.15 ? (Math.random() > 0.5 ? 1 : -1) : Math.sign(dirX);

    for (const piece of pieces) {
      const holder = new THREE.Group();
      holder.position.copy(piece.worldPos);
      holder.quaternion.copy(piece.worldQuat);
      holder.scale.copy(piece.worldScale);

      // Re-center cloned geometry around its own bounding box so it tumbles naturally around its center of mass
      piece.mesh.position.set(0, 0, 0);
      piece.mesh.rotation.set(0, 0, 0);
      piece.mesh.scale.set(1, 1, 1);
      holder.add(piece.mesh);

      const box = new THREE.Box3().setFromObject(holder);
      const size = new THREE.Vector3();
      box.getSize(size);
      const floorOffset = Math.min(0.45, Math.max(0.12, Math.min(size.x, size.y, size.z) * 0.45));

      this.group.add(holder);

      const spd = 2.6 + power * 3.2 + Math.random() * 1.8;
      this.particles.push({
        obj: holder,
        vx: swingDir * (1.2 + Math.random() * 2.4) + (Math.random() - 0.5) * 2.5,
        vy: 1.6 + Math.random() * 3.0 + power * 1.4,
        vz: (Math.random() - 0.35) * spd,
        rx: (Math.random() - 0.5) * 9,
        ry: (Math.random() - 0.5) * 9,
        rz: (Math.random() - 0.5) * 9,
        life: 0,
        maxLife: 180, // persists across the entire round until next piñata
        gravity: 13.5,
        drag: 0.992,
        bounces: true,
        flutter: false,
        persistOnFloor: true,
        floorOffset,
      });
      this.persistentCount++;
    }
    this.trimPersistentIfNeeded();
  }

  /** Launches individual crepe paper fringes peeled off the piñata's perimeter */
  spawnPeeledFringes(fringes: PeeledFringeSpawn[], dirX: number, power: number): void {
    const dir = Math.abs(dirX) < 0.15 ? 0 : Math.sign(dirX);
    for (const f of fringes) {
      const mesh = new THREE.Mesh(this.fringeGeom, this.getMat(f.color, { doubleSide: true }));
      mesh.position.copy(f.worldPos);
      this.group.add(mesh);

      this.particles.push({
        obj: mesh,
        vx: dir * (1.5 + power * 2.2) + (Math.random() - 0.5) * 2.6,
        vy: 1.2 + Math.random() * 2.4,
        vz: 0.6 + Math.random() * 2.2,
        rx: (Math.random() - 0.5) * 14,
        ry: (Math.random() - 0.5) * 14,
        rz: (Math.random() - 0.5) * 14,
        life: 0,
        maxLife: 2.2 + Math.random() * 1.0,
        gravity: 4.8,
        drag: 0.96,
        bounces: false,
        flutter: true,
        persistOnFloor: false,
        floorOffset: 0.02,
      });
    }
  }

  /** Burst of crepe paper scraps + bright bloom sparks on every hit */
  spawnHitBurst(origin: THREE.Vector3, palette: string[], power: number, critical: boolean): void {
    const colors = palette.length ? palette : CANDY_PALETTE;
    const scrapCount = Math.round(16 + power * 18 + (critical ? 12 : 0));

    for (let i = 0; i < scrapCount; i++) {
      const color = colors[i % colors.length];
      const mesh = new THREE.Mesh(this.confettiGeom, this.getMat(color, { doubleSide: true }));
      mesh.position.copy(origin).add(
        new THREE.Vector3(
          (Math.random() - 0.5) * 0.7,
          (Math.random() - 0.5) * 0.7,
          0.3 + Math.random() * 0.3,
        ),
      );
      const s = 0.65 + Math.random() * 0.9;
      mesh.scale.set(s, s, 1);
      this.group.add(mesh);

      const angle = Math.random() * Math.PI * 2;
      const speed = (2.4 + Math.random() * 4.2) * (0.7 + power * 0.6);
      this.particles.push({
        obj: mesh,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed + 2.2,
        vz: (Math.random() - 0.2) * 3.5,
        rx: (Math.random() - 0.5) * 14,
        ry: (Math.random() - 0.5) * 14,
        rz: (Math.random() - 0.5) * 14,
        life: 0,
        maxLife: 1.7 + Math.random() * 0.9,
        gravity: 6.0,
        drag: 0.97,
        bounces: false,
        flutter: true,
        persistOnFloor: false,
        floorOffset: 0.02,
      });
    }

    // Impact sparks (emissive > 1 so UnrealBloomPass gives them a crisp flash!)
    const sparkCount = critical ? 18 : 9;
    for (let i = 0; i < sparkCount; i++) {
      const mesh = new THREE.Mesh(
        this.sparkGeom,
        this.getMat(critical ? '#FACC15' : '#FFF7D6', { emissive: true }),
      );
      mesh.position.copy(origin);
      this.group.add(mesh);
      const a = Math.random() * Math.PI * 2;
      const spd = 4.6 + Math.random() * 5.2;
      this.particles.push({
        obj: mesh,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd + 1.5,
        vz: 1.5 + Math.random() * 3.0,
        rx: 12,
        ry: 12,
        rz: 12,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.25,
        gravity: 9.5,
        drag: 0.92,
        bounces: false,
        flutter: false,
        persistOnFloor: false,
        floorOffset: 0.02,
      });
    }
  }

  /** Spawns ripped crepe ribbons, cardboard chunks, and leaking candies that persist on the patio tiles */
  spawnDetachedPieces(
    origin: THREE.Vector3,
    palette: string[],
    damageStage: 0 | 1 | 2 | 3 | 4,
    stageJustIncreased: boolean,
  ): void {
    const colors = palette.length ? palette : CANDY_PALETTE;

    const chunkCount = stageJustIncreased ? 7 + damageStage * 2 : damageStage >= 2 ? 3 : 1;
    for (let i = 0; i < chunkCount; i++) {
      const isRibbon = i % 2 === 0;
      const color = i % 3 === 0 ? '#a87d4b' : colors[i % colors.length];
      const geom = isRibbon ? this.streamerStripGeom : i % 4 === 1 ? this.chunkGeom : this.shardGeom;
      const mesh = new THREE.Mesh(geom, this.getMat(color, { doubleSide: isRibbon }));
      mesh.position.copy(origin).add(
        new THREE.Vector3(
          (Math.random() - 0.5) * 1.1,
          (Math.random() - 0.5) * 1.0,
          0.15 + Math.random() * 0.35,
        ),
      );
      const s = isRibbon ? 0.8 + Math.random() * 0.5 : 0.65 + Math.random() * 0.7;
      mesh.scale.setScalar(s);
      mesh.castShadow = true;
      this.group.add(mesh);

      const angle = Math.random() * Math.PI * 2;
      const spd = 2.4 + Math.random() * 4.4;
      const persist = !isRibbon;
      this.particles.push({
        obj: mesh,
        vx: Math.cos(angle) * spd,
        vy: 1.5 + Math.random() * 3.8,
        vz: (Math.random() - 0.2) * 3.2,
        rx: (Math.random() - 0.5) * 14,
        ry: (Math.random() - 0.5) * 14,
        rz: (Math.random() - 0.5) * 14,
        life: 0,
        maxLife: persist ? 120 : 4.5 + Math.random() * 2,
        gravity: isRibbon ? 4.2 : 12.5,
        drag: isRibbon ? 0.96 : 0.99,
        bounces: !isRibbon,
        flutter: isRibbon,
        persistOnFloor: persist,
        floorOffset: 0.08,
      });
      if (persist) this.persistentCount++;
    }

    // Candies spilling out on hits from stage 2+ and staying on the patio tiles!
    const candyLeakCount =
      damageStage === 3 ? (stageJustIncreased ? 12 : 6) : damageStage === 2 ? (stageJustIncreased ? 6 : 3) : 0;

    for (let i = 0; i < candyLeakCount; i++) {
      const kind = i % 3;
      const color = kind === 2 ? '#FACC15' : CANDY_PALETTE[i % CANDY_PALETTE.length];
      const geom = kind === 0 ? this.candyWrapGeom : kind === 1 ? this.candyOrbGeom : this.coinGeom;
      const mesh = new THREE.Mesh(geom, this.getMat(color, { metallic: kind !== 0 }));
      mesh.position.copy(origin).add(
        new THREE.Vector3((Math.random() - 0.5) * 0.5, -0.35 + Math.random() * 0.3, 0.25),
      );
      mesh.castShadow = true;
      this.group.add(mesh);

      this.particles.push({
        obj: mesh,
        vx: (Math.random() - 0.5) * 4.2,
        vy: 0.6 + Math.random() * 2.5,
        vz: 0.8 + Math.random() * 2.4,
        rx: (Math.random() - 0.5) * 11,
        ry: (Math.random() - 0.5) * 11,
        rz: (Math.random() - 0.5) * 11,
        life: 0,
        maxLife: 120,
        gravity: 14,
        drag: 0.992,
        bounces: true,
        flutter: false,
        persistOnFloor: true,
        floorOffset: 0.09,
      });
      this.persistentCount++;
    }

    this.trimPersistentIfNeeded();
  }

  /** Massive candy shower, piñata cardboard explosion & dual confetti cannons! */
  spawnBreakExplosion(origin: THREE.Vector3, palette: string[]): void {
    const colors = palette.length ? palette : CANDY_PALETTE;

    // 1. Cardboard shards
    for (let i = 0; i < 24; i++) {
      const mesh = new THREE.Mesh(
        this.shardGeom,
        this.getMat(i % 3 === 0 ? '#a87d4b' : colors[i % colors.length]),
      );
      mesh.position.copy(origin).add(
        new THREE.Vector3(
          (Math.random() - 0.5) * 1.1,
          (Math.random() - 0.5) * 1.2,
          (Math.random() - 0.5) * 0.6,
        ),
      );
      mesh.scale.set(0.7 + Math.random() * 0.9, 0.7 + Math.random() * 0.9, 1);
      mesh.castShadow = true;
      this.group.add(mesh);

      const a = Math.random() * Math.PI * 2;
      const spd = 3.5 + Math.random() * 6.0;
      this.particles.push({
        obj: mesh,
        vx: Math.cos(a) * spd,
        vy: 2.0 + Math.random() * 5.5,
        vz: (Math.random() - 0.4) * 5.0,
        rx: (Math.random() - 0.5) * 16,
        ry: (Math.random() - 0.5) * 16,
        rz: (Math.random() - 0.5) * 16,
        life: 0,
        maxLife: 12,
        gravity: 13,
        drag: 0.99,
        bounces: true,
        flutter: false,
        persistOnFloor: false,
        floorOffset: 0.08,
      });
    }

    // 2. 140 bouncing glossy 3D candies
    for (let i = 0; i < 140; i++) {
      const kind = i % 3;
      const color = kind === 2 ? '#FACC15' : CANDY_PALETTE[i % CANDY_PALETTE.length];
      const geom = kind === 0 ? this.candyWrapGeom : kind === 1 ? this.candyOrbGeom : this.coinGeom;
      const mat = this.getMat(color, { metallic: kind !== 0 });
      const mesh = new THREE.Mesh(geom, mat);
      mesh.position.copy(origin).add(
        new THREE.Vector3(
          (Math.random() - 0.5) * 0.9,
          (Math.random() - 0.5) * 0.9,
          (Math.random() - 0.5) * 0.5,
        ),
      );
      const scale = 0.85 + Math.random() * 0.55;
      mesh.scale.setScalar(scale);
      mesh.castShadow = true;
      this.group.add(mesh);

      const a = Math.random() * Math.PI * 2;
      const horiz = 1.2 + Math.random() * 5.2;
      this.particles.push({
        obj: mesh,
        vx: Math.cos(a) * horiz,
        vy: 1.5 + Math.random() * 6.2,
        vz: (Math.random() - 0.35) * 4.5,
        rx: (Math.random() - 0.5) * 12,
        ry: (Math.random() - 0.5) * 12,
        rz: (Math.random() - 0.5) * 12,
        life: 0,
        maxLife: 18,
        gravity: 14.5,
        drag: 0.994,
        bounces: true,
        flutter: false,
        persistOnFloor: false,
        floorOffset: 0.09,
      });
    }

    // 3. 210 fluttering confetti strips from twin cannons + center
    for (let i = 0; i < 210; i++) {
      const color = CANDY_PALETTE[i % CANDY_PALETTE.length];
      const mesh = new THREE.Mesh(this.confettiGeom, this.getMat(color, { doubleSide: true }));

      let startPos: THREE.Vector3;
      let vx: number;
      let vy: number;
      let vz: number;

      if (i < 70) {
        startPos = new THREE.Vector3(-4.5, -1.8, 0.8);
        vx = 3.4 + Math.random() * 4.8;
        vy = 6.5 + Math.random() * 5.5;
        vz = (Math.random() - 0.5) * 3.0;
      } else if (i < 140) {
        startPos = new THREE.Vector3(4.5, -1.8, 0.8);
        vx = -(3.4 + Math.random() * 4.8);
        vy = 6.5 + Math.random() * 5.5;
        vz = (Math.random() - 0.5) * 3.0;
      } else {
        startPos = origin.clone();
        const a = Math.random() * Math.PI * 2;
        const spd = 2.0 + Math.random() * 5.5;
        vx = Math.cos(a) * spd;
        vy = 3.0 + Math.random() * 5.5;
        vz = (Math.random() - 0.3) * 4.0;
      }

      mesh.position.copy(startPos);
      mesh.scale.set(0.8 + Math.random() * 0.7, 0.8 + Math.random() * 0.9, 1);
      this.group.add(mesh);

      this.particles.push({
        obj: mesh,
        vx,
        vy,
        vz,
        rx: (Math.random() - 0.5) * 11,
        ry: (Math.random() - 0.5) * 11,
        rz: (Math.random() - 0.5) * 11,
        life: 0,
        maxLife: 8 + Math.random() * 4,
        gravity: 3.4,
        drag: 0.965,
        bounces: false,
        flutter: true,
        persistOnFloor: false,
        floorOffset: 0.02,
      });
    }
  }

  clear(): void {
    for (const p of this.particles) {
      this.group.remove(p.obj);
    }
    this.particles = [];
    this.persistentCount = 0;
  }

  update(dtRaw: number): void {
    const dt = Math.min(0.05, dtRaw);

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.group.remove(p.obj);
        if (p.persistOnFloor) this.persistentCount = Math.max(0, this.persistentCount - 1);
        this.particles.splice(i, 1);
        continue;
      }

      const floorLim = this.floorY + p.floorOffset;
      const settled =
        p.bounces &&
        p.obj.position.y <= floorLim + 0.005 &&
        Math.abs(p.vy) < 0.05 &&
        Math.hypot(p.vx, p.vz) < 0.05;

      if (!settled) {
        p.vy -= p.gravity * dt;
        p.vx *= Math.pow(p.drag, dt * 60);
        p.vz *= Math.pow(p.drag, dt * 60);

        if (p.flutter) {
          p.vx += Math.sin(p.life * 6.5 + i) * 1.4 * dt;
          p.vy = Math.max(p.vy, -2.1);
        }

        p.obj.position.x += p.vx * dt;
        p.obj.position.y += p.vy * dt;
        p.obj.position.z += p.vz * dt;

        if (p.bounces && p.obj.position.y < floorLim) {
          p.obj.position.y = floorLim;
          p.vy = Math.abs(p.vy) * 0.42;
          p.vx *= 0.72;
          p.vz *= 0.72;
          if (Math.abs(p.vy) < 0.35) {
            p.vy = 0;
            p.rx *= 0.55;
            p.ry *= 0.55;
            p.rz *= 0.55;
          }
        }

        p.obj.rotation.x += p.rx * dt;
        p.obj.rotation.y += p.ry * dt;
        p.obj.rotation.z += p.rz * dt;
      }

      const remain = p.maxLife - p.life;
      if (!p.persistOnFloor && remain < 0.5) {
        p.obj.scale.multiplyScalar(Math.max(0.85, remain / 0.5));
      }
    }
  }

  dispose(): void {
    this.clear();
    this.confettiGeom.dispose();
    this.fringeGeom.dispose();
    this.streamerStripGeom.dispose();
    this.shardGeom.dispose();
    this.chunkGeom.dispose();
    this.candyWrapGeom.dispose();
    this.candyOrbGeom.dispose();
    this.coinGeom.dispose();
    this.sparkGeom.dispose();
    for (const m of this.matCache.values()) {
      m.dispose();
    }
    this.matCache.clear();
  }
}
