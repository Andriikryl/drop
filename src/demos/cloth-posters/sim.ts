/**
 * One sheet of cloth: a grid of particles joined by distance constraints, solved with XPBD in small steps.
 *
 * - The middle of the grid is pinned to the slide's position (that is the only thing that drives it).
 * - No gravity. Two forces act: air resistance along the surface normal, and a weak spring back to the flat pose.
 * - Very fast drags are capped so the sheet cannot fold through itself (see CARRY / JOLT).
 * - A sheet at rest is not simulated.
 */

export const NX = 25;
export const NY = 33;
const COUNT = NX * NY;

/** Tuning. Mutable on purpose so a debug panel or a test can change it. */
export const tuning = {
  substeps: 3,
  iterations: 2,
  air: 9, // 1/s: how hard air pushes back along the normal
  spring: 75, // 1/s^2: pull toward the flat pose
  damping: 4.5, // 1/s
  bendCompliance: 1e-5, // soft bending, structural/shear constraints are rigid
  carry: 1450, // px/s: the fastest pull a sheet feels
  jolt: 9500, // px/s^2: the hardest that pull may change
  settleAfter: 0.4, // s after the pin stops before the sheet is gently ironed flat
  settleTime: 0.45, // s over which that ironing ramps up
};

export class Cloth {
  /** Particle positions, xyz interleaved. Shared with the render geometry. */
  readonly pos = new Float32Array(COUNT * 3);
  readonly normals = new Float32Array(COUNT * 3);
  asleep = true;

  private readonly prev = new Float32Array(COUNT * 3);
  private readonly vel = new Float32Array(COUNT * 3);
  private readonly rest = new Float32Array(COUNT * 3); // flat pose relative to the pin centre
  private readonly invMass = new Float32Array(COUNT);
  private readonly ci: Uint16Array;
  private readonly cj: Uint16Array;
  private readonly cl: Float32Array;
  private readonly cc: Float32Array;
  private readonly lambda: Float32Array;

  private px = 0; // current pin centre
  private py = 0;
  private lastFx = 0; // last felt pin delta (for the jolt limit)
  private lastFy = 0;
  private calm = 0;
  private idle = 0; // seconds since the pin last moved

  /** @param width poster width in px; height is 4/3 of it. @param yaw how far the sheet is turned across the strip. */
  constructor(width: number, yaw: number) {
    const d = width / (NX - 1);
    const cx = (NX - 1) / 2;
    const cy = (NY - 1) / 2;
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);

    for (let j = 0; j < NY; j++) {
      for (let i = 0; i < NX; i++) {
        const k = (j * NX + i) * 3;
        const lx = (i - cx) * d;
        this.rest[k] = lx * cos;
        this.rest[k + 1] = (cy - j) * d;
        this.rest[k + 2] = lx * sin;
        // a small patch in the middle is the pin
        this.invMass[j * NX + i] = Math.abs(i - cx) <= 1 && Math.abs(j - cy) <= 1 ? 0 : 1;
      }
    }

    const a: number[] = [];
    const b: number[] = [];
    const l: number[] = [];
    const c: number[] = [];
    const add = (i0: number, j0: number, i1: number, j1: number, comp: number) => {
      const p = j0 * NX + i0;
      const q = j1 * NX + i1;
      a.push(p);
      b.push(q);
      l.push(Math.hypot(this.rest[p * 3] - this.rest[q * 3], this.rest[p * 3 + 1] - this.rest[q * 3 + 1], this.rest[p * 3 + 2] - this.rest[q * 3 + 2]));
      c.push(comp);
    };
    for (let j = 0; j < NY; j++) {
      for (let i = 0; i < NX; i++) {
        if (i + 1 < NX) add(i, j, i + 1, j, 0); // structural
        if (j + 1 < NY) add(i, j, i, j + 1, 0);
        if (i + 1 < NX && j + 1 < NY) {
          add(i, j, i + 1, j + 1, 0); // shear
          add(i + 1, j, i, j + 1, 0);
        }
        if (i + 2 < NX) add(i, j, i + 2, j, tuning.bendCompliance); // bend
        if (j + 2 < NY) add(i, j, i, j + 2, tuning.bendCompliance);
      }
    }
    this.ci = Uint16Array.from(a);
    this.cj = Uint16Array.from(b);
    this.cl = Float32Array.from(l);
    this.cc = Float32Array.from(c);
    this.lambda = new Float32Array(a.length);

    this.reset(0, 0);
  }

  /** Put the sheet flat at (x, y) and put it to sleep. */
  reset(x: number, y: number) {
    this.px = x;
    this.py = y;
    this.lastFx = 0;
    this.lastFy = 0;
    this.idle = 0;
    this.settleFlat();
  }

  private settleFlat() {
    for (let i = 0; i < COUNT; i++) {
      const k = i * 3;
      this.pos[k] = this.px + this.rest[k];
      this.pos[k + 1] = this.py + this.rest[k + 1];
      this.pos[k + 2] = this.rest[k + 2];
    }
    this.prev.set(this.pos);
    this.vel.fill(0);
    this.computeNormals();
    this.asleep = true;
    this.calm = 0;
  }

  /** Advance the sheet; (tx, ty) is where its pin should be now. Returns false when nothing changed (asleep). */
  step(dt: number, tx: number, ty: number): boolean {
    const dx = tx - this.px;
    const dy = ty - this.py;
    const moving = Math.abs(dx) + Math.abs(dy) > 1e-3;
    if (this.asleep && !moving) return false;
    this.asleep = false;
    this.idle = moving ? 0 : this.idle + dt;
    // once the pin has been still for a moment, spring and damping ramp up so the sheet irons itself flat
    const settle = Math.min(1, Math.max(0, (this.idle - tuning.settleAfter) / tuning.settleTime));
    const spring = tuning.spring * (1 + 6 * settle);
    const damping = tuning.damping * (1 + 1.5 * settle);

    /* input cap: only a limited, smoothly changing part of the pin motion drives the cloth,
       the rest carries the whole sheet rigidly with the pin */
    let fx = dx;
    let fy = dy;
    const maxStep = tuning.carry * dt;
    const len = Math.hypot(fx, fy);
    if (len > maxStep) {
      fx *= maxStep / len;
      fy *= maxStep / len;
    }
    const jx = fx - this.lastFx;
    const jy = fy - this.lastFy;
    const maxJolt = tuning.jolt * dt * dt;
    const jl = Math.hypot(jx, jy);
    if (jl > maxJolt) {
      fx = this.lastFx + (jx * maxJolt) / jl;
      fy = this.lastFy + (jy * maxJolt) / jl;
    }
    this.lastFx = fx;
    this.lastFy = fy;
    const rigidX = dx - fx;
    const rigidY = dy - fy;
    if (rigidX !== 0 || rigidY !== 0) {
      for (let i = 0; i < COUNT; i++) {
        this.pos[i * 3] += rigidX;
        this.pos[i * 3 + 1] += rigidY;
      }
      this.px += rigidX;
      this.py += rigidY;
    }

    this.computeNormals();
    const { pos, prev, vel, rest, invMass, normals } = this;
    const h = dt / tuning.substeps;
    const damp = Math.exp(-damping * h);

    for (let s = 1; s <= tuning.substeps; s++) {
      const cx = this.px + (fx * s) / tuning.substeps;
      const cy = this.py + (fy * s) / tuning.substeps;

      for (let i = 0; i < COUNT; i++) {
        const k = i * 3;
        const tx2 = cx + rest[k];
        const ty2 = cy + rest[k + 1];
        const tz2 = rest[k + 2];
        prev[k] = pos[k];
        prev[k + 1] = pos[k + 1];
        prev[k + 2] = pos[k + 2];

        if (invMass[i] === 0) {
          // pinned: follows the slide, no forces
          pos[k] = tx2;
          pos[k + 1] = ty2;
          pos[k + 2] = tz2;
          vel[k] = vel[k + 1] = vel[k + 2] = 0;
          continue;
        }

        let ax = spring * (tx2 - pos[k]);
        let ay = spring * (ty2 - pos[k + 1]);
        let az = spring * (tz2 - pos[k + 2]);
        // air: push back along the surface normal by how fast the particle moves that way
        const vn = vel[k] * normals[k] + vel[k + 1] * normals[k + 1] + vel[k + 2] * normals[k + 2];
        ax -= tuning.air * vn * normals[k];
        ay -= tuning.air * vn * normals[k + 1];
        az -= tuning.air * vn * normals[k + 2];

        vel[k] = (vel[k] + ax * h) * damp;
        vel[k + 1] = (vel[k + 1] + ay * h) * damp;
        vel[k + 2] = (vel[k + 2] + az * h) * damp;
        pos[k] += vel[k] * h;
        pos[k + 1] += vel[k + 1] * h;
        pos[k + 2] += vel[k + 2] * h;
      }

      this.solve(h);

      for (let i = 0; i < COUNT; i++) {
        if (invMass[i] === 0) continue;
        const k = i * 3;
        vel[k] = (pos[k] - prev[k]) / h;
        vel[k + 1] = (pos[k + 1] - prev[k + 1]) / h;
        vel[k + 2] = (pos[k + 2] - prev[k + 2]) / h;
      }
    }

    this.px += fx;
    this.py += fy;
    this.computeNormals();

    /* sleep: once the pin has stopped and the sheet is back to flat, stop simulating it */
    if (!moving) {
      let dev = 0;
      let speed = 0;
      for (let i = 0; i < COUNT; i++) {
        const k = i * 3;
        const ex = pos[k] - (this.px + rest[k]);
        const ey = pos[k + 1] - (this.py + rest[k + 1]);
        const ez = pos[k + 2] - rest[k + 2];
        dev = Math.max(dev, ex * ex + ey * ey + ez * ez);
        speed = Math.max(speed, vel[k] * vel[k] + vel[k + 1] * vel[k + 1] + vel[k + 2] * vel[k + 2]);
      }
      this.calm = dev < 1 && speed < 4 ? this.calm + 1 : 0; // within 1px of flat and nearly still
      if (this.calm >= 4) this.settleFlat(); // renders one last, perfectly flat frame
    } else {
      this.calm = 0;
    }
    return true;
  }

  /** XPBD: project every distance constraint (Gauss-Seidel), with compliance for the soft bend ones. */
  private solve(h: number) {
    const { pos, invMass, ci, cj, cl, cc, lambda } = this;
    const m = ci.length;
    const inv = 1 / (h * h);
    lambda.fill(0);
    for (let it = 0; it < tuning.iterations; it++) {
      for (let c = 0; c < m; c++) {
        const i = ci[c];
        const j = cj[c];
        const wi = invMass[i];
        const wj = invMass[j];
        const w = wi + wj;
        if (w === 0) continue;
        const a = i * 3;
        const b = j * 3;
        const dx = pos[a] - pos[b];
        const dy = pos[a + 1] - pos[b + 1];
        const dz = pos[a + 2] - pos[b + 2];
        const len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
        const alpha = cc[c] * inv;
        const dl = (-(len - cl[c]) - alpha * lambda[c]) / (w + alpha);
        lambda[c] += dl;
        const nx = dx / len;
        const ny = dy / len;
        const nz = dz / len;
        pos[a] += wi * dl * nx;
        pos[a + 1] += wi * dl * ny;
        pos[a + 2] += wi * dl * nz;
        pos[b] -= wj * dl * nx;
        pos[b + 1] -= wj * dl * ny;
        pos[b + 2] -= wj * dl * nz;
      }
    }
  }

  /** Smooth per-vertex normals from the grid (central differences), facing +z for the front side. */
  computeNormals() {
    const { pos, normals } = this;
    for (let j = 0; j < NY; j++) {
      const j0 = Math.max(j - 1, 0);
      const j1 = Math.min(j + 1, NY - 1);
      for (let i = 0; i < NX; i++) {
        const i0 = Math.max(i - 1, 0);
        const i1 = Math.min(i + 1, NX - 1);
        const a = (j * NX + i1) * 3;
        const b = (j * NX + i0) * 3;
        const c = (j1 * NX + i) * 3;
        const e = (j0 * NX + i) * 3;
        const ux = pos[a] - pos[b];
        const uy = pos[a + 1] - pos[b + 1];
        const uz = pos[a + 2] - pos[b + 2];
        const vx = pos[c] - pos[e];
        const vy = pos[c + 1] - pos[e + 1];
        const vz = pos[c + 2] - pos[e + 2];
        // v points down the sheet, u points right: cross(v, u) faces the viewer
        let nx = vy * uz - vz * uy;
        let ny = vz * ux - vx * uz;
        let nz = vx * uy - vy * ux;
        const l = Math.hypot(nx, ny, nz) || 1;
        nx /= l;
        ny /= l;
        nz /= l;
        const k = (j * NX + i) * 3;
        normals[k] = nx;
        normals[k + 1] = ny;
        normals[k + 2] = nz;
      }
    }
  }
}
