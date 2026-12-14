import * as THREE from 'three';

interface Particle {
  mesh: THREE.Mesh;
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

export class CelebrationFX {
  private group = new THREE.Group();
  private particles: Particle[] = [];
  private floorY = -2.85;

  // Shared geometries for performance
  private confettiGeom = new THREE.PlaneGeometry(0.14, 0.24);
  private streamerStripGeom = new THREE.PlaneGeometry(0.1, 0.65);
  private shardGeom = new THREE.BoxGeometry(0.32, 0.28, 0.08);
  private chunkGeom = new THREE.DodecahedronGeometry(0.19, 0);
  private candyWrapGeom = new THREE.CapsuleGeometry(0.08, 0.14, 6, 10);
  private candyOrbGeom = new THREE.SphereGeometry(0.11, 10, 10);
  private coinGeom = new THREE.CylinderGeometry(0.12, 0.12, 0.035, 14);
  private sparkGeom = new THREE.OctahedronGeometry(0.075, 0);

  private matCache = new Map<string, THREE.MeshStandardMaterial>();

  constructor(parent: THREE.Scene) {
    parent.add(this.group);
  }

  private getMat(color: string, opts?: { metallic?: boolean; emissive?: boolean; doubleSide?: boolean }): THREE.MeshStandardMaterial {
    const key = `${color}|${opts?.metallic ? 1 : 0}|${opts?.emissive ? 1 : 0}|${opts?.doubleSide ? 1 : 0}`;
    const found = this.matCache.get(key);
    if (found) return found;

    const mat = new THREE.MeshStandardMaterial({
      color,
      roughness: opts?.metallic ? 0.22 : 0.65,
      metalness: opts?.metallic ? 0.72 : 0.08,
      emissive: opts?.emissive ? color : '#000000',
      emissiveIntensity: opts?.emissive ? 0.55 : 0,
      side: opts?.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
    });
    this.matCache.set(key, mat);
    return mat;
  }

  /** Burst of crepe paper scraps + golden sparks on every hit */
  spawnHitBurst(origin: THREE.Vector3, palette: string[], power: number, critical: boolean): void {
    const colors = palette.length ? palette : CANDY_PALETTE;
    const scrapCount = Math.round(16 + power * 18 + (critical ? 12 : 0));

    for (let i = 0; i < scrapCount; i++) {
      const color = colors[i % colors.length];
      const mesh = new THREE.Mesh(
        this.confettiGeom,
        this.getMat(color, { doubleSide: true }),
      );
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
        mesh,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed + 2.2,
        vz: (Math.random() - 0.2) * 3.5,
        rx: (Math.random() - 0.5) * 14,
        ry: (Math.random() - 0.5) * 14,
        rz: (Math.random() - 0.5) * 14,
        life: 0,
        maxLife: 1.6 + Math.random() * 0.9,
        gravity: 6.2,
        drag: 0.97,
        bounces: false,
        flutter: true,
      });
    }

    // Impact sparks
    const sparkCount = critical ? 16 : 8;
    for (let i = 0; i < sparkCount; i++) {
      const mesh = new THREE.Mesh(
        this.sparkGeom,
        this.getMat(critical ? '#FACC15' : '#FFF7D6', { emissive: true }),
      );
      mesh.position.copy(origin);
      this.group.add(mesh);
      const a = Math.random() * Math.PI * 2;
      const spd = 4.5 + Math.random() * 5.0;
      this.particles.push({
        mesh,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd + 1.5,
        vz: 1.5 + Math.random() * 3.0,
        rx: 12,
        ry: 12,
        rz: 12,
        life: 0,
        maxLife: 0.5 + Math.random() * 0.3,
        gravity: 9,
        drag: 0.93,
        bounces: false,
        flutter: false,
      });
    }
  }

  /**
   * Spawns detached cardboard chunks, ripped crepe ribbons, and leaking candies
   * when damage accumulates on the piñata!
   */
  spawnDetachedPieces(
    origin: THREE.Vector3,
    palette: string[],
    damageStage: 0 | 1 | 2 | 3 | 4,
    stageJustIncreased: boolean,
  ): void {
    const colors = palette.length ? palette : CANDY_PALETTE;

    // Ripped crepe streamers / cardboard chunks flying off and bouncing on floor
    const chunkCount = stageJustIncreased ? 8 + damageStage * 3 : damageStage >= 2 ? 3 : 1;
    for (let i = 0; i < chunkCount; i++) {
      const isRibbon = i % 2 === 0;
      const color = i % 3 === 0 ? '#a87d4b' : colors[i % colors.length];
      const geom = isRibbon ? this.streamerStripGeom : i % 4 === 1 ? this.chunkGeom : this.shardGeom;
      const mesh = new THREE.Mesh(
        geom,
        this.getMat(color, { doubleSide: isRibbon }),
      );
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
      this.particles.push({
        mesh,
        vx: Math.cos(angle) * spd,
        vy: 1.5 + Math.random() * 3.8,
        vz: (Math.random() - 0.2) * 3.2,
        rx: (Math.random() - 0.5) * 14,
        ry: (Math.random() - 0.5) * 14,
        rz: (Math.random() - 0.5) * 14,
        life: 0,
        maxLife: 4.5 + Math.random() * 2,
        gravity: isRibbon ? 4.2 : 12.5,
        drag: isRibbon ? 0.96 : 0.99,
        bounces: !isRibbon,
        flutter: isRibbon,
      });
    }

    // Starting at stage 2, candies start spilling out on hits as a thrilling hint!
    const candyLeakCount =
      damageStage === 3 ? (stageJustIncreased ? 12 : 6) : damageStage === 2 ? (stageJustIncreased ? 6 : 3) : 0;

    for (let i = 0; i < candyLeakCount; i++) {
      const kind = i % 3;
      const color = kind === 2 ? '#FACC15' : CANDY_PALETTE[i % CANDY_PALETTE.length];
      const geom =
        kind === 0 ? this.candyWrapGeom : kind === 1 ? this.candyOrbGeom : this.coinGeom;
      const mesh = new THREE.Mesh(geom, this.getMat(color, { metallic: kind !== 0 }));
      mesh.position.copy(origin).add(
        new THREE.Vector3((Math.random() - 0.5) * 0.5, -0.35 + Math.random() * 0.3, 0.25),
      );
      mesh.castShadow = true;
      this.group.add(mesh);

      this.particles.push({
        mesh,
        vx: (Math.random() - 0.5) * 4.2,
        vy: 0.6 + Math.random() * 2.5,
        vz: 0.8 + Math.random() * 2.4,
        rx: (Math.random() - 0.5) * 11,
        ry: (Math.random() - 0.5) * 11,
        rz: (Math.random() - 0.5) * 11,
        life: 0,
        maxLife: 8,
        gravity: 14,
        drag: 0.992,
        bounces: true,
        flutter: false,
      });
    }
  }

  /** Massive candy shower, piñata cardboard explosion & dual confetti cannons! */
  spawnBreakExplosion(origin: THREE.Vector3, palette: string[]): void {
    const colors = palette.length ? palette : CANDY_PALETTE;

    // 1. Exploding cardboard piñata chunks
    for (let i = 0; i < 26; i++) {
      const mesh = new THREE.Mesh(
        this.shardGeom,
        this.getMat(i % 4 === 0 ? '#a87d4b' : colors[i % colors.length]),
      );
      mesh.position.copy(origin).add(
        new THREE.Vector3(
          (Math.random() - 0.5) * 1.1,
          (Math.random() - 0.5) * 1.2,
          (Math.random() - 0.5) * 0.6,
        ),
      );
      mesh.scale.set(0.7 + Math.random() * 0.9, 0.7 + Math.random() * 0.9, 1);
      this.group.add(mesh);

      const a = Math.random() * Math.PI * 2;
      const spd = 3.5 + Math.random() * 6.0;
      this.particles.push({
        mesh,
        vx: Math.cos(a) * spd,
        vy: 2.0 + Math.random() * 5.5,
        vz: (Math.random() - 0.4) * 5.0,
        rx: (Math.random() - 0.5) * 16,
        ry: (Math.random() - 0.5) * 16,
        rz: (Math.random() - 0.5) * 16,
        life: 0,
        maxLife: 5.5,
        gravity: 13,
        drag: 0.99,
        bounces: true,
        flutter: false,
      });
    }

    // 2. 135 bouncing 3D candies (wrapped capsules, glossy orbs, golden coins)
    for (let i = 0; i < 135; i++) {
      const kind = i % 3;
      const color = kind === 2 ? '#FACC15' : CANDY_PALETTE[i % CANDY_PALETTE.length];
      const geom =
        kind === 0 ? this.candyWrapGeom : kind === 1 ? this.candyOrbGeom : this.coinGeom;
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
        mesh,
        vx: Math.cos(a) * horiz,
        vy: 1.5 + Math.random() * 6.2,
        vz: (Math.random() - 0.35) * 4.5,
        rx: (Math.random() - 0.5) * 12,
        ry: (Math.random() - 0.5) * 12,
        rz: (Math.random() - 0.5) * 12,
        life: 0,
        maxLife: 14,
        gravity: 14.5,
        drag: 0.994,
        bounces: true,
        flutter: false,
      });
    }

    // 3. 210 fluttering confetti strips (center burst + left & right cannons)
    for (let i = 0; i < 210; i++) {
      const color = CANDY_PALETTE[i % CANDY_PALETTE.length];
      const mesh = new THREE.Mesh(this.confettiGeom, this.getMat(color, { doubleSide: true }));

      let startPos: THREE.Vector3;
      let vx: number;
      let vy: number;
      let vz: number;

      if (i < 70) {
        // Left cannon
        startPos = new THREE.Vector3(-4.5, -1.8, 0.8);
        vx = 3.4 + Math.random() * 4.8;
        vy = 6.5 + Math.random() * 5.5;
        vz = (Math.random() - 0.5) * 3.0;
      } else if (i < 140) {
        // Right cannon
        startPos = new THREE.Vector3(4.5, -1.8, 0.8);
        vx = -(3.4 + Math.random() * 4.8);
        vy = 6.5 + Math.random() * 5.5;
        vz = (Math.random() - 0.5) * 3.0;
      } else {
        // Center burst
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
        mesh,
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
      });
    }
  }

  clear(): void {
    for (const p of this.particles) {
      this.group.remove(p.mesh);
    }
    this.particles = [];
  }

  update(dtRaw: number): void {
    const dt = Math.min(0.05, dtRaw);

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.group.remove(p.mesh);
        this.particles.splice(i, 1);
        continue;
      }

      p.vy -= p.gravity * dt;
      p.vx *= Math.pow(p.drag, dt * 60);
      p.vz *= Math.pow(p.drag, dt * 60);

      if (p.flutter) {
        p.vx += Math.sin(p.life * 6.5 + i) * 1.4 * dt;
        p.vy = Math.max(p.vy, -2.1);
      }

      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;

      if (p.bounces && p.mesh.position.y < this.floorY) {
        p.mesh.position.y = this.floorY;
        p.vy = Math.abs(p.vy) * 0.44;
        p.vx *= 0.76;
        p.vz *= 0.76;
        if (Math.abs(p.vy) < 0.35) {
          p.vy = 0;
          p.rx *= 0.7;
          p.ry *= 0.7;
          p.rz *= 0.7;
        }
      }

      p.mesh.rotation.x += p.rx * dt;
      p.mesh.rotation.y += p.ry * dt;
      p.mesh.rotation.z += p.rz * dt;

      // Gentle scale fade out at the end of life
      const remain = p.maxLife - p.life;
      if (remain < 0.5) {
        p.mesh.scale.multiplyScalar(Math.max(0.85, remain / 0.5));
      }
    }
  }

  dispose(): void {
    this.clear();
    this.confettiGeom.dispose();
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
