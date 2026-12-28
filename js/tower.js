import * as THREE from '../vendor/three.module.min.js';
import { TABLE_RADIUS, VERANDA_Y, POND_Y } from './diorama.js?v=3';

export const BLOCK_L = 1.56;
export const BLOCK_W = 0.50;
export const BLOCK_H = 0.30;
export const SLOT_STEP = 0.518;
export const INITIAL_LAYERS = 12;

export const BLOCK_TYPES = {
  hinoki:  { label: 'HINOKI',        pts: 200, risk: 1.0,  color: '#e8c488' },
  walnut:  { label: 'WALNUT',        pts: 200, risk: 1.0,  color: '#c28b62' },
  gold:    { label: '24K KINTSUGI!', pts: 500, risk: 1.25, color: '#ffe06e' },
  jade:    { label: 'CELADON JADE!', pts: 350, risk: 0.9,  color: '#62f2c8' },
  crimson: { label: 'URUSHI RISK!',  pts: 600, risk: 1.55, color: '#ff6676' },
};

// Build a TRUE Chamfered-Bevel Artisan Block Geometry with clean box-projected UVs!
function createBeveledBlockGeometry() {
  const bevel = 0.020;
  const w = BLOCK_L - bevel * 2;
  const h = BLOCK_H - bevel * 2;
  const d = BLOCK_W - bevel * 2;
  const r = 0.022;

  const shape = new THREE.Shape();
  const hw = w / 2;
  const hh = h / 2;
  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: d,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: 4,
  });
  geo.center();

  // Clean planar tri-axis UV projection so wood grain & Kintsugi veins wrap seamlessly on all 6 faces!
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ax = Math.abs(norm.getX(i));
    const ay = Math.abs(norm.getY(i));
    const az = Math.abs(norm.getZ(i));
    if (ay >= ax && ay >= az) {
      uv.setXY(i, x / BLOCK_L + 0.5, z / BLOCK_W + 0.5);
    } else if (az >= ax) {
      uv.setXY(i, x / BLOCK_L + 0.5, y / BLOCK_H + 0.5);
    } else {
      uv.setXY(i, z / BLOCK_W + 0.5, y / BLOCK_H + 0.5);
    }
  }
  uv.needsUpdate = true;
  return geo;
}

export class KintsugiTower {
  constructor(parent, tex) {
    this.parent = parent;
    this.t = tex;
    this.geo = createBeveledBlockGeometry();

    // Base master materials (cloned per block only when highlighting/emissive needed -> fast & rich!)
    this.baseMats = {
      hinoki: new THREE.MeshPhysicalMaterial({
        map: tex.hinoki.map, bumpMap: tex.hinoki.bumpMap, bumpScale: 0.018,
        roughness: 0.36, metalness: 0.04, clearcoat: 0.35, clearcoatRoughness: 0.28, envMapIntensity: 0.72,
      }),
      walnut: new THREE.MeshPhysicalMaterial({
        map: tex.walnut.map, bumpMap: tex.walnut.bumpMap, bumpScale: 0.020,
        roughness: 0.32, metalness: 0.06, clearcoat: 0.45, clearcoatRoughness: 0.24, envMapIntensity: 0.82,
      }),
      gold: new THREE.MeshPhysicalMaterial({
        map: tex.kintsugi.map, bumpMap: tex.kintsugi.bumpMap, bumpScale: 0.026,
        emissive: '#3a2406', emissiveIntensity: 0.42,
        roughness: 0.22, metalness: 0.42, clearcoat: 0.62, clearcoatRoughness: 0.16, envMapIntensity: 1.25,
      }),
      jade: new THREE.MeshPhysicalMaterial({
        map: tex.jade.map, bumpMap: tex.jade.bumpMap, bumpScale: 0.014,
        emissive: '#0c3a30', emissiveIntensity: 0.45,
        roughness: 0.14, metalness: 0.08, clearcoat: 1.0, clearcoatRoughness: 0.06, envMapIntensity: 1.35,
      }),
      crimson: new THREE.MeshPhysicalMaterial({
        map: tex.crimson,
        emissive: '#38060c', emissiveIntensity: 0.45,
        roughness: 0.14, metalness: 0.18, clearcoat: 1.0, clearcoatRoughness: 0.08, envMapIntensity: 1.30,
      }),
    };

    // Tilting tower root anchored cleanly at table center (0, 0, 0)
    this.root = new THREE.Group();
    parent.add(this.root);

    // 3D Glowing Directional Extraction Arrow showing exactly where a touched block slides!
    this._buildSlideArrow();

    this.blocks = [];
    this.layers = []; // layers[y] = [slot0, slot1, slot2] (block or null)
    this.tiltX = 0;
    this.tiltZ = 0;
    this.tiltVx = 0;
    this.tiltVz = 0;
    this.instability = 0; // 0..1 continuous danger gauge
    this.collapsed = false;
    this.flyingBlock = null; // { block, p0, p1, p2, r0, r1, t, dur, onDone }
    this.highlightedBlock = null;
    this.hintBlock = null;
    this.time = 0;
  }

  _buildSlideArrow() {
    this.arrowGroup = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: '#ffd966', transparent: true, opacity: 0.92, depthWrite: false, side: THREE.DoubleSide });
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.10), mat);
    shaft.position.x = 0.22;
    this.arrowGroup.add(shaft);

    const headShape = new THREE.Shape();
    headShape.moveTo(0.28, 0);
    headShape.lineTo(0, 0.18);
    headShape.lineTo(0, -0.18);
    headShape.closePath();
    const headGeo = new THREE.ExtrudeGeometry(headShape, { depth: 0.06, bevelEnabled: false });
    headGeo.center();
    const head = new THREE.Mesh(headGeo, mat);
    head.rotation.x = Math.PI / 2;
    head.position.x = 0.52;
    this.arrowGroup.add(head);

    this.arrowGroup.visible = false;
    this.root.add(this.arrowGroup);
  }

  reset() {
    for (const b of this.blocks) {
      if (b.mesh.parent) b.mesh.parent.remove(b.mesh);
      b.mesh.material.dispose();
    }
    this.blocks = [];
    this.layers = [];
    this.tiltX = 0;
    this.tiltZ = 0;
    this.tiltVx = 0;
    this.tiltVz = 0;
    this.instability = 0;
    this.collapsed = false;
    this.flyingBlock = null;
    this.highlightedBlock = null;
    this.hintBlock = null;
    this.root.rotation.set(0, 0, 0);
    this.arrowGroup.visible = false;

    // Choose curated special artisan block placements (layers 2..9) for exciting early drama!
    const specials = new Map([
      ['3-1', 'gold'],
      ['5-0', 'jade'],
      ['6-2', 'gold'],
      ['7-1', 'crimson'],
      ['8-0', 'jade'],
      ['9-1', 'gold'],
      ['4-2', 'crimson'],
    ]);

    for (let ly = 0; ly < INITIAL_LAYERS; ly++) {
      const row = [null, null, null];
      const alongX = ly % 2 === 0;
      for (let slot = 0; slot < 3; slot++) {
        const key = `${ly}-${slot}`;
        let kind = specials.get(key);
        if (!kind) {
          // Alternating rich Hinoki & Smoked Walnut pattern for museum marquetry beauty!
          kind = (ly + slot) % 2 === 0 ? 'hinoki' : 'walnut';
        }
        const b = this._createBlock(kind, ly, slot, alongX);
        row[slot] = b;
        this.blocks.push(b);
      }
      this.layers.push(row);
    }

    // Pick an inviting safe glowing block in the upper-middle for the opening embedded tutorial cue!
    this.hintBlock = this.layers[6][1];
    this._syncBlockRestPositions();
  }

  _createBlock(kind, layer, slot, alongX) {
    const mat = this.baseMats[kind].clone();
    const mesh = new THREE.Mesh(this.geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.root.add(mesh);
    const block = {
      id: `${layer}_${slot}_${Math.random().toString(36).slice(2, 6)}`,
      kind,
      layer,
      slot,
      alongX,
      slide: 0, // -BLOCK_L .. +BLOCK_L along its long axis
      mesh,
      baseEmissive: mat.emissive.clone(),
      baseEmissiveInt: mat.emissiveIntensity,
      state: 'stacked', // 'stacked' | 'sliding' | 'flying' | 'fallen'
      // Collapse rigid-body state
      vx: 0, vy: 0, vz: 0,
      rvx: 0, rvy: 0, rvz: 0,
      splashed: false,
      clacks: 0,
    };
    mesh.userData.block = block;
    return block;
  }

  _getSlotLocalPos(layer, slot, alongX, slide = 0) {
    const offset = (slot - 1) * SLOT_STEP;
    const y = layer * BLOCK_H + BLOCK_H * 0.5;
    if (alongX) return new THREE.Vector3(slide, y, offset);
    return new THREE.Vector3(offset, y, slide);
  }

  _syncBlockRestPositions() {
    for (const b of this.blocks) {
      if (b.state === 'stacked' || b.state === 'sliding') {
        const p = this._getSlotLocalPos(b.layer, b.slot, b.alongX, b.slide);
        b.mesh.position.copy(p);
        b.mesh.rotation.set(0, b.alongX ? 0 : Math.PI / 2, 0);
      }
    }
  }

  // Standard Jenga rule: any block BELOW the topmost complete layer is pullable!
  getTopPullableLayer() {
    let topFull = this.layers.length - 1;
    while (topFull > 0) {
      const cnt = this.layers[topFull].filter(Boolean).length;
      if (cnt === 3) break;
      topFull--;
    }
    return Math.max(0, topFull - 1);
  }

  isBlockPullable(block) {
    if (!block || this.collapsed || block.state !== 'stacked') return false;
    return block.layer <= this.getTopPullableLayer();
  }

  // Returns difficulty/friction rating (0 = loose & easy, 1 = tight load-bearing, 2 = CRITICAL OVERHANG!)
  getBlockLoadInfo(block) {
    const row = this.layers[block.layer];
    const present = row.map((b) => Boolean(b));
    const count = present.filter(Boolean).length;
    if (count === 3) return { friction: 0.35, overhang: 0, willBreak: false, label: 'LOOSE' };
    if (count === 2) {
      // Removing center when both outers remain is safe; removing an outer leaves only 1 outer OR 1 center!
      const rem = present.map((v, i) => (i === block.slot ? false : v));
      if (rem[1]) return { friction: 0.68, overhang: 0.32, willBreak: false, label: 'TIGHT' }; // leaves center pillar
      if (rem[0] && rem[2]) return { friction: 0.48, overhang: 0.08, willBreak: false, label: 'STEADY' }; // impossible with count 2
      // Leaves ONLY ONE OUTER BLOCK -> huge overhang torque!
      return { friction: 1.0, overhang: 1.0, willBreak: true, label: 'CRITICAL!' };
    }
    // Only 1 block left in layer -> removing it ALWAYS collapses!
    return { friction: 1.0, overhang: 1.4, willBreak: true, label: 'FATAL!' };
  }

  getPullableBlocks() {
    return this.blocks.filter((b) => this.isBlockPullable(b));
  }

  getTowerHeight() {
    return this.layers.length * BLOCK_H;
  }

  getBlockAxisWorld(block) {
    const localAxis = block.alongX ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
    return localAxis.applyQuaternion(this.root.quaternion).normalize();
  }

  setHighlight(block, slideDir = 1) {
    if (this.highlightedBlock && this.highlightedBlock !== block) {
      const prev = this.highlightedBlock;
      prev.mesh.material.emissive.copy(prev.baseEmissive);
      prev.mesh.material.emissiveIntensity = prev.baseEmissiveInt;
    }
    this.highlightedBlock = block;
    if (block && (block.state === 'stacked' || block.state === 'sliding')) {
      block.mesh.material.emissive.set('#ffba42');
      block.mesh.material.emissiveIntensity = 0.58;
      this.arrowGroup.visible = true;
      const p = this._getSlotLocalPos(block.layer, block.slot, block.alongX, block.slide);
      const sign = slideDir >= 0 ? 1 : -1;
      const edgeOffset = BLOCK_L * 0.52 + 0.08;
      if (block.alongX) {
        this.arrowGroup.position.set(p.x + sign * edgeOffset, p.y, p.z);
        this.arrowGroup.rotation.set(0, sign > 0 ? 0 : Math.PI, 0);
      } else {
        this.arrowGroup.position.set(p.x, p.y, p.z + sign * edgeOffset);
        this.arrowGroup.rotation.set(0, sign > 0 ? -Math.PI / 2 : Math.PI / 2, 0);
      }
    } else {
      this.arrowGroup.visible = false;
    }
  }

  // Apply calibrated lateral nudge torque when sliding a block (loose pulls stay calm; tight/wild pulls creak & sway!)
  applySlideDisturbance(block, deltaSlide, jerkiness, loadInfo) {
    const risk = BLOCK_TYPES[block.kind].risk;
    const smoothFactor = Math.abs(deltaSlide) * (0.14 + loadInfo.friction * 0.34);
    const jerkFactor = jerkiness * (0.28 + loadInfo.friction * 0.65);
    const force = (smoothFactor + jerkFactor) * risk;
    const dir = Math.sign(deltaSlide) || 1;
    if (block.alongX) {
      this.tiltVz -= dir * force * 0.18;
      this.tiltVx += (Math.random() - 0.5) * force * 0.10;
    } else {
      this.tiltVx += dir * force * 0.18;
      this.tiltVz += (Math.random() - 0.5) * force * 0.10;
    }
    this.instability = Math.min(1.15, this.instability + force * 0.032);
  }

  stabilizeBoost(amount = 0.34) {
    this.instability = Math.max(0.06, this.instability - amount);
    this.tiltX *= 0.45;
    this.tiltZ *= 0.45;
    this.tiltVx *= 0.3;
    this.tiltVz *= 0.3;
  }

  // Extract a block completely and fly it gracefully up to the top of the tower!
  completeExtraction(block, slideSign, onLanded) {
    this.hintBlock = null;
    const row = this.layers[block.layer];
    if (row && row[block.slot] === block) row[block.slot] = null;

    // Check if removing this block broke structural integrity of its layer!
    const rem = row ? row.map(Boolean) : [true, true, true];
    const remCount = rem.filter(Boolean).length;
    const singleOuter = remCount === 1 && !rem[1];
    const emptyLayer = remCount === 0;

    // Find next open slot on top of the tower
    let topIdx = this.layers.length - 1;
    let openSlot = this.layers[topIdx].findIndex((x) => x === null);
    if (openSlot === -1) {
      this.layers.push([null, null, null]);
      topIdx = this.layers.length - 1;
      openSlot = 0;
    }
    const targetAlongX = topIdx % 2 === 0;
    const p0 = block.mesh.position.clone();
    const p2 = this._getSlotLocalPos(topIdx, openSlot, targetAlongX, 0);
    const dir = slideSign >= 0 ? 1 : -1;
    const p1 = new THREE.Vector3(
      block.alongX ? p0.x + dir * 0.9 : p0.x * 1.4,
      Math.max(p0.y, p2.y) + 1.15,
      block.alongX ? p0.z * 1.4 : p0.z + dir * 0.9
    );

    block.state = 'flying';
    block.layer = topIdx;
    block.slot = openSlot;
    block.alongX = targetAlongX;
    block.slide = 0;
    this.layers[topIdx][openSlot] = block;
    this.setHighlight(null);

    // Add structural instability from the new hollow gap & height!
    const heightFactor = Math.max(0, (this.layers.length - 12) * 0.032);
    this.instability = Math.min(1.2, this.instability + (remCount === 1 ? 0.24 : 0.085) + heightFactor);

    if (emptyLayer || singleOuter) {
      // Immediate structural failure direction toward the unsupported side!
      const tipSign = rem[0] ? 1 : -1;
      const dx = block.alongX ? 0 : tipSign;
      const dz = block.alongX ? tipSign : 0;
      return { fatal: true, dx, dz };
    }

    this.flyingBlock = {
      block,
      p0,
      p1,
      p2,
      r0: block.mesh.rotation.y,
      r1: targetAlongX ? 0 : Math.PI / 2,
      t: 0,
      dur: 0.56,
      onDone: onLanded,
    };
    return { fatal: false };
  }

  // Trigger FULL 60 FPS Multi-Block 3D Collapse Physics (`TIMBER!!`)!
  triggerCollapse(dirX = 0.7, dirZ = 0.7, diorama = null, audio = null) {
    if (this.collapsed) return;
    this.collapsed = true;
    this.flyingBlock = null;
    this.setHighlight(null);
    this.hintBlock = null;
    this.root.updateMatrixWorld(true);

    const len = Math.hypot(dirX, dirZ) || 1;
    const nx = dirX / len;
    const nz = dirZ / len;

    const wPos = new THREE.Vector3();
    const wQuat = new THREE.Quaternion();

    for (const b of this.blocks) {
      b.mesh.getWorldPosition(wPos);
      b.mesh.getWorldQuaternion(wQuat);
      // Reparent directly to scene root so every block tumbles freely in world space!
      this.parent.add(b.mesh);
      b.mesh.position.copy(wPos);
      b.mesh.quaternion.copy(wQuat);
      b.state = 'fallen';

      const hFactor = Math.max(0.25, wPos.y / 3.2);
      const scatter = 0.8 + Math.random() * 1.1;
      b.vx = nx * (1.8 + hFactor * 3.1) + (Math.random() - 0.5) * 1.9 * scatter;
      b.vz = nz * (1.8 + hFactor * 3.1) + (Math.random() - 0.5) * 1.9 * scatter;
      b.vy = 0.4 + hFactor * 1.2 + Math.random() * 0.9;
      b.rvx = (Math.random() - 0.5) * 7.5;
      b.rvy = (Math.random() - 0.5) * 6.5;
      b.rvz = (Math.random() - 0.5) * 7.5;
      b.splashed = false;
      b.clacks = 0;
    }

    if (diorama) {
      diorama.spawnGoldBurst(new THREE.Vector3(0, 1.8, 0), 38, '#ffd478');
      diorama.spawnWoodDust(new THREE.Vector3(0, 1.2, 0), 26, '#e8c488');
    }
    if (audio) audio.clack(1.0);
  }

  // Compute current net structural tilt & overhang pressure
  _computeStructuralBias() {
    let bx = 0;
    let bz = 0;
    let weakCount = 0;
    for (let ly = 0; ly < this.layers.length - 1; ly++) {
      const row = this.layers[ly];
      const c = row.filter(Boolean).length;
      if (c === 1) weakCount += 1.4;
      else if (c === 2) {
        weakCount += 0.35;
        const alongX = ly % 2 === 0;
        const sumSlot = (row[0] ? -1 : 0) + (row[2] ? 1 : 0);
        if (alongX) bz += sumSlot * 0.012;
        else bx += sumSlot * 0.012;
      }
    }
    return { bx, bz, weakCount };
  }

  update(dt, diorama, audio) {
    this.time += dt;

    // Gentle pulse on opening tutorial hint block before first extraction
    if (this.hintBlock && this.hintBlock.state === 'stacked' && this.hintBlock !== this.highlightedBlock && !this.collapsed) {
      const glow = 0.18 + 0.22 * (0.5 + 0.5 * Math.sin(this.time * 4.2));
      this.hintBlock.mesh.material.emissive.set('#e8a836');
      this.hintBlock.mesh.material.emissiveIntensity = glow;
    }

    if (!this.collapsed) {
      // Smooth spring-pendulum sway physics for the entire stacked tower!
      const { bx, bz, weakCount } = this._computeStructuralBias();
      const breath = (0.004 + this.instability * 0.022 + weakCount * 0.0025);
      const targetX = bx + Math.sin(this.time * (2.2 + this.instability * 3.5)) * breath;
      const targetZ = bz + Math.cos(this.time * (1.9 + this.instability * 3.2)) * breath;

      const kSpring = Math.max(4.5, 14.0 - this.instability * 7.5);
      const damp = Math.exp(-3.4 * dt);
      this.tiltVx = (this.tiltVx + (targetX - this.tiltX) * kSpring * dt) * damp;
      this.tiltVz = (this.tiltVz + (targetZ - this.tiltZ) * kSpring * dt) * damp;
      this.tiltX += this.tiltVx * dt;
      this.tiltZ += this.tiltVz * dt;

      this.root.rotation.x = this.tiltX;
      this.root.rotation.z = this.tiltZ;

      // Subtle arrow pulse
      if (this.arrowGroup.visible) {
        this.arrowGroup.scale.setScalar(0.95 + Math.sin(this.time * 8) * 0.08);
      }

      // Animate extracted block arcing smoothly onto top of tower!
      if (this.flyingBlock) {
        const fb = this.flyingBlock;
        fb.t += dt / fb.dur;
        const u = Math.min(1, fb.t);
        const ease = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
        const inv = 1 - ease;
        fb.block.mesh.position.set(
          inv * inv * fb.p0.x + 2 * inv * ease * fb.p1.x + ease * ease * fb.p2.x,
          inv * inv * fb.p0.y + 2 * inv * ease * fb.p1.y + ease * ease * fb.p2.y,
          inv * inv * fb.p0.z + 2 * inv * ease * fb.p1.z + ease * ease * fb.p2.z
        );
        fb.block.mesh.rotation.y = fb.r0 + (fb.r1 - fb.r0) * ease;
        if (u >= 1) {
          fb.block.state = 'stacked';
          fb.block.mesh.position.copy(fb.p2);
          fb.block.mesh.rotation.set(0, fb.r1, 0);
          const done = fb.onDone;
          this.flyingBlock = null;
          if (done) done(fb.block);
        }
      }

      // Live danger ratio drives diorama stability ring & audio tension!
      const tiltMag = Math.hypot(this.tiltX, this.tiltZ);
      const danger = Math.min(1, Math.max(this.instability * 0.85, tiltMag / 0.14));
      if (diorama) diorama.setStabilityGlow(danger);
      if (audio) audio.setTension(danger);
      return { collapsedNow: false, danger };
    }

    // COLLAPSED STATE: 60 FPS Multi-Block World-Space Tumbling + Table/Veranda Bounce + Koi Pond Splashes!
    for (const b of this.blocks) {
      if (b.state !== 'fallen') continue;
      b.vy -= 14.2 * dt;
      b.mesh.position.x += b.vx * dt;
      b.mesh.position.y += b.vy * dt;
      b.mesh.position.z += b.vz * dt;
      b.mesh.rotation.x += b.rvx * dt;
      b.mesh.rotation.y += b.rvy * dt;
      b.mesh.rotation.z += b.rvz * dt;

      const r = Math.hypot(b.mesh.position.x, b.mesh.position.z);
      const floorY = r < TABLE_RADIUS - 0.08
        ? BLOCK_H * 0.5
        : (Math.abs(b.mesh.position.x) < 4.5 && b.mesh.position.z > -3.2 && b.mesh.position.z < 3.8)
          ? VERANDA_Y + BLOCK_H * 0.5
          : POND_Y;

      if (floorY > POND_Y) {
        if (b.mesh.position.y <= floorY && b.vy < 0) {
          b.mesh.position.y = floorY;
          const impact = Math.abs(b.vy);
          b.vy = -b.vy * 0.34;
          b.vx *= 0.72;
          b.vz *= 0.72;
          b.rvx *= 0.65;
          b.rvy *= 0.65;
          b.rvz *= 0.65;
          if (impact > 1.2 && b.clacks < 3 && audio) {
            b.clacks++;
            audio.clack(Math.min(1, impact / 6));
          }
          if (Math.abs(b.vy) < 0.25) b.vy = 0;
        }
      } else if (!b.splashed && b.mesh.position.y <= POND_Y + 0.08) {
        b.splashed = true;
        b.vx *= 0.3;
        b.vz *= 0.3;
        b.vy *= 0.2;
        if (diorama) diorama.spawnWaterRipple(b.mesh.position.x, b.mesh.position.z);
        if (audio) audio.waterSplash();
      } else if (b.splashed) {
        b.vy = Math.max(-0.5, b.vy);
      }
    }

    return { collapsedNow: false, danger: 1 };
  }
}
