import * as THREE from '../vendor/three.module.min.js';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function toTex(c, { srgb = true, repeat = null } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

function hash(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

// Moonlit Kyoto Teahouse PMREM Environment Map (warm lantern reflections + cool moonlight rim!)
function createKyotoEnvMap(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const s = new THREE.Scene();

  const skyGeo = new THREE.SphereGeometry(28, 32, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      varying vec3 vP;
      void main() {
        float h = clamp(vP.y * 0.5 + 0.5, 0.0, 1.0);
        vec3 bot = vec3(0.08, 0.09, 0.16);
        vec3 mid = vec3(0.24, 0.22, 0.36);
        vec3 top = vec3(0.06, 0.10, 0.22);
        vec3 col = mix(bot, mid, smoothstep(0.15, 0.55, h));
        col = mix(col, top, smoothstep(0.55, 0.95, h));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  s.add(new THREE.Mesh(skyGeo, skyMat));

  // Warm glowing Shoji paper-lantern reflection panels (right-front) + cool silver moon panel (left-rear)
  const panels = [
    { pos: [10, 7, 9], size: [9, 7], color: '#ffd08a', mult: 3.4 },
    { pos: [-11, 10, -8], size: [8, 8], color: '#a8d4ff', mult: 2.8 },
    { pos: [0, 14, 2], size: [12, 8], color: '#ffd8e4', mult: 1.4 },
    { pos: [7, -4, 7], size: [8, 4], color: '#b56a38', mult: 1.2 },
  ];
  for (const p of panels) {
    const c = new THREE.Color(p.color).multiplyScalar(p.mult);
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(p.size[0], p.size[1]),
      new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide })
    );
    m.position.set(...p.pos);
    m.lookAt(0, 0, 0);
    s.add(m);
  }

  const rt = pmrem.fromScene(s, 0.035);
  pmrem.dispose();
  return rt.texture;
}

// Organic Artisan Woodgrain PBR Texture (Hinoki Cypress / Smoked Walnut / Dark Veranda Cedar)
function createWoodTex(palette, seed = 1, repeat = null) {
  const W = 512;
  const H = 256;
  const c = makeCanvas(W, H);
  const g = c.getContext('2d');
  const b = makeCanvas(W, H);
  const bg = b.getContext('2d');

  const base = g.createLinearGradient(0, 0, 0, H);
  base.addColorStop(0, palette[0]);
  base.addColorStop(0.5, palette[1]);
  base.addColorStop(1, palette[2]);
  g.fillStyle = base;
  g.fillRect(0, 0, W, H);

  bg.fillStyle = '#808080';
  bg.fillRect(0, 0, W, H);

  // Flowing longitudinal grain fibers + gentle organic growth-ring waves
  for (let i = 0; i < 110; i++) {
    const y0 = (i / 110) * H;
    const dark = i % 3 === 0;
    const amp = 2.5 + hash(i + seed * 31) * 7.5;
    const freq = 0.008 + hash(i + seed * 71) * 0.012;
    const ph = hash(i + seed * 19) * Math.PI * 2;

    g.strokeStyle = dark ? palette[3] : palette[4];
    g.lineWidth = 0.8 + hash(i + seed * 53) * 2.4;
    g.beginPath();
    bg.strokeStyle = dark ? '#585858' : '#a4a4a4';
    bg.lineWidth = g.lineWidth;
    bg.beginPath();

    for (let x = 0; x <= W; x += 16) {
      const y = y0 + Math.sin(x * freq + ph) * amp;
      if (x === 0) { g.moveTo(x, y); bg.moveTo(x, y); }
      else { g.lineTo(x, y); bg.lineTo(x, y); }
    }
    g.stroke();
    bg.stroke();
  }

  // Subtle artisan wood pores & satin polish sheen
  for (let p = 0; p < 480; p++) {
    const px = hash(p * 3 + seed) * W;
    const py = hash(p * 7 + seed) * H;
    const len = 8 + hash(p * 11 + seed) * 24;
    g.fillStyle = 'rgba(42, 20, 10, 0.14)';
    g.fillRect(px, py, len, 1.2);
  }

  // Subtle delicate brass-gold miter hairline near block ends for artisan luxury
  if (!repeat) {
    g.fillStyle = 'rgba(244, 202, 114, 0.28)';
    g.fillRect(14, 0, 3, H);
    g.fillRect(W - 17, 0, 3, H);
  }

  return {
    map: toTex(c, { repeat }),
    bumpMap: toTex(b, { srgb: false, repeat }),
  };
}

// 24k Gold-Leaf Kintsugi Obsidian Lacquer Block Texture (iconic Japanese golden seam artistry!)
function createKintsugiTex() {
  const W = 512;
  const H = 256;
  const c = makeCanvas(W, H);
  const g = c.getContext('2d');
  const b = makeCanvas(W, H);
  const bg = b.getContext('2d');

  // Deep glossy obsidian-charcoal urushi lacquer base with subtle warm charcoal sheen
  const grad = g.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, '#1e1922');
  grad.addColorStop(0.5, '#2b232c');
  grad.addColorStop(1, '#18141c');
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);

  bg.fillStyle = '#707070';
  bg.fillRect(0, 0, W, H);

  // Subtle gold dust ("Maki-e") speckles
  for (let i = 0; i < 360; i++) {
    const x = hash(i * 5) * W;
    const y = hash(i * 11) * H;
    const r = 0.6 + hash(i * 17) * 1.8;
    g.fillStyle = `rgba(255, 214, 112, ${0.15 + hash(i * 23) * 0.45})`;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }

  // Jagged branching 24k Gold Kintsugi fractures!
  const cracks = [
    [[0, 128], [88, 96], [162, 144], [244, 108], [336, 152], [428, 104], [512, 134]],
    [[162, 144], [198, 206], [238, 256]],
    [[244, 108], [284, 52], [320, 0]],
    [[336, 152], [372, 212], [412, 256]],
  ];
  for (const pts of cracks) {
    // Soft golden aura halo
    g.strokeStyle = 'rgba(255, 198, 72, 0.35)';
    g.lineWidth = 14;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.beginPath();
    pts.forEach(([x, y], idx) => (idx === 0 ? g.moveTo(x, y) : g.lineTo(x, y)));
    g.stroke();

    // Rich molten 24k gold seam
    const gg = g.createLinearGradient(0, 0, W, H);
    gg.addColorStop(0, '#ffe896');
    gg.addColorStop(0.5, '#f6be42');
    gg.addColorStop(1, '#fff2b6');
    g.strokeStyle = gg;
    g.lineWidth = 5.5;
    g.beginPath();
    pts.forEach(([x, y], idx) => (idx === 0 ? g.moveTo(x, y) : g.lineTo(x, y)));
    g.stroke();

    // Raised lacquer gold bump ridge
    bg.strokeStyle = '#ececec';
    bg.lineWidth = 7;
    bg.beginPath();
    pts.forEach(([x, y], idx) => (idx === 0 ? bg.moveTo(x, y) : bg.lineTo(x, y)));
    bg.stroke();
  }

  // Ornate gold end-bands
  g.strokeStyle = '#f8ca5e';
  g.lineWidth = 5;
  g.strokeRect(10, 10, W - 20, H - 20);

  return { map: toTex(c), bumpMap: toTex(b, { srgb: false }) };
}

// Imperial Celadon Jade Crackle Ceramic Block Texture (Sabotage / Reverse Block!)
function createJadeTex() {
  const W = 512;
  const H = 256;
  const c = makeCanvas(W, H);
  const g = c.getContext('2d');
  const b = makeCanvas(W, H);
  const bg = b.getContext('2d');

  const grad = g.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, '#44b89c');
  grad.addColorStop(0.5, '#2d9b84');
  grad.addColorStop(1, '#1f7b6e');
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);

  bg.fillStyle = '#888888';
  bg.fillRect(0, 0, W, H);

  // Soft cloudy jade marbling
  for (let i = 0; i < 28; i++) {
    const x = hash(i * 13) * W;
    const y = hash(i * 29) * H;
    const r = 34 + hash(i * 41) * 70;
    const rad = g.createRadialGradient(x, y, 2, x, y, r);
    rad.addColorStop(0, 'rgba(176, 248, 224, 0.22)');
    rad.addColorStop(1, 'rgba(176, 248, 224, 0)');
    g.fillStyle = rad;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Fine Song-dynasty celadon crackle glaze lines
  g.strokeStyle = 'rgba(218, 255, 240, 0.28)';
  g.lineWidth = 1.4;
  bg.strokeStyle = '#505050';
  bg.lineWidth = 1.5;
  for (let k = 0; k < 22; k++) {
    let x = hash(k * 7) * W;
    let y = hash(k * 17) * H;
    g.beginPath();
    bg.beginPath();
    g.moveTo(x, y);
    bg.moveTo(x, y);
    for (let s = 0; s < 5; s++) {
      x += (hash(k * 31 + s) - 0.5) * 95;
      y += (hash(k * 43 + s) - 0.5) * 85;
      g.lineTo(x, y);
      bg.lineTo(x, y);
    }
    g.stroke();
    bg.stroke();
  }

  // Silver-gold inlaid temple medallion frame
  g.strokeStyle = 'rgba(232, 252, 242, 0.72)';
  g.lineWidth = 4;
  g.strokeRect(14, 14, W - 28, H - 28);

  return { map: toTex(c), bumpMap: toTex(b, { srgb: false }) };
}

// Crimson Urushi Lacquer High-Risk Block Texture
function createCrimsonTex() {
  const W = 512;
  const H = 256;
  const c = makeCanvas(W, H);
  const g = c.getContext('2d');

  const grad = g.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, '#c82a38');
  grad.addColorStop(0.5, '#a81c2b');
  grad.addColorStop(1, '#7e1220');
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);

  // Traditional Japanese Seigaiha wave gold filigree!
  g.strokeStyle = 'rgba(255, 214, 126, 0.34)';
  g.lineWidth = 2;
  for (let row = 0; row < 6; row++) {
    for (let col = -1; col < 10; col++) {
      const cx = col * 64 + (row % 2) * 32;
      const cy = row * 48 + 20;
      for (let r = 10; r <= 30; r += 10) {
        g.beginPath();
        g.arc(cx, cy, r, Math.PI, 0);
        g.stroke();
      }
    }
  }
  g.strokeStyle = '#f8cb66';
  g.lineWidth = 5;
  g.strokeRect(12, 12, W - 24, H - 24);
  return toTex(c);
}

// Black & 24k Gold Lacquered Octagonal Chabudai Pedestal Top
function createTableTopTex() {
  const S = 512;
  const c = makeCanvas(S, S);
  const g = c.getContext('2d');
  const cx = S / 2;

  const rad = g.createRadialGradient(cx, cx, 12, cx, cx, cx);
  rad.addColorStop(0, '#2a2024');
  rad.addColorStop(0.68, '#1b1418');
  rad.addColorStop(1, '#120d11');
  g.fillStyle = rad;
  g.fillRect(0, 0, S, S);

  // Subtle concentric lacquer gold rings + cardinal floral compass petals
  [112, 186, 224, 238].forEach((r, idx) => {
    g.strokeStyle = idx % 2 === 0 ? 'rgba(242, 194, 98, 0.55)' : 'rgba(242, 194, 98, 0.25)';
    g.lineWidth = idx === 2 ? 4 : 2;
    g.beginPath();
    g.arc(cx, cx, r, 0, Math.PI * 2);
    g.stroke();
  });

  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    g.save();
    g.translate(cx + Math.cos(a) * 205, cx + Math.sin(a) * 205);
    g.rotate(a);
    g.fillStyle = 'rgba(244, 202, 112, 0.42)';
    g.beginPath();
    g.ellipse(0, 0, 10, 4, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  return toTex(c);
}

// Glowing Ribbed Japanese Washi Paper Lantern Texture
function createLanternTex() {
  const W = 256;
  const H = 256;
  const c = makeCanvas(W, H);
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#ffd48c');
  grad.addColorStop(0.35, '#ffae54');
  grad.addColorStop(0.7, '#f2783c');
  grad.addColorStop(1, '#c84228');
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);

  // Horizontal bamboo structural ribs
  for (let y = 18; y < H; y += 22) {
    g.fillStyle = 'rgba(92, 26, 12, 0.46)';
    g.fillRect(0, y, W, 3);
    g.fillStyle = 'rgba(255, 240, 196, 0.24)';
    g.fillRect(0, y + 3, W, 2);
  }
  return toTex(c);
}

// Notched Sakura Cherry-Blossom Petal Sprite Texture
function createPetalTex() {
  const S = 128;
  const c = makeCanvas(S, S);
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 78, 8, 64, 58, 56);
  grad.addColorStop(0, '#ff8eb4');
  grad.addColorStop(0.55, '#ffc8dc');
  grad.addColorStop(1, '#fff4f8');
  g.fillStyle = grad;
  g.beginPath();
  g.moveTo(64, 116);
  g.bezierCurveTo(18, 92, 16, 36, 48, 16);
  g.lineTo(64, 34);
  g.lineTo(80, 16);
  g.bezierCurveTo(112, 36, 110, 92, 64, 116);
  g.closePath();
  g.fill();
  return toTex(c);
}

function createSoftGlowTex() {
  const c = makeCanvas(64, 64);
  const g = c.getContext('2d');
  const rad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  rad.addColorStop(0, 'rgba(255,255,255,1)');
  rad.addColorStop(0.35, 'rgba(255,244,210,0.55)');
  rad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = rad;
  g.fillRect(0, 0, 64, 64);
  return toTex(c);
}

function createSparkTex() {
  const c = makeCanvas(64, 64);
  const g = c.getContext('2d');
  const rad = g.createRadialGradient(32, 32, 0, 32, 32, 28);
  rad.addColorStop(0, 'rgba(255,255,255,1)');
  rad.addColorStop(0.3, 'rgba(255,226,142,0.55)');
  rad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = rad;
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#fffaf0';
  g.beginPath();
  g.moveTo(32, 3); g.lineTo(35, 29); g.lineTo(61, 32); g.lineTo(35, 35);
  g.lineTo(32, 61); g.lineTo(29, 35); g.lineTo(3, 32); g.lineTo(29, 29);
  g.closePath();
  g.fill();
  return toTex(c);
}

// Delicate Hand-Painted Japanese Sakura Blossom Cluster Sprite (zero blocky spheres!)
function createSakuraClusterTex() {
  const S = 256;
  const c = makeCanvas(S, S);
  const g = c.getContext('2d');

  // Soft translucent blush glow core behind flowers
  const bg = g.createRadialGradient(128, 128, 12, 128, 128, 118);
  bg.addColorStop(0, 'rgba(255, 196, 218, 0.34)');
  bg.addColorStop(0.65, 'rgba(240, 146, 182, 0.16)');
  bg.addColorStop(1, 'rgba(240, 146, 182, 0)');
  g.fillStyle = bg;
  g.fillRect(0, 0, S, S);

  const drawFlower = (cx, cy, r, rot, tint) => {
    g.save();
    g.translate(cx, cy);
    g.rotate(rot);
    for (let p = 0; p < 5; p++) {
      g.save();
      g.rotate((p / 5) * Math.PI * 2);
      const pg = g.createRadialGradient(0, -r * 0.2, r * 0.08, 0, -r * 0.55, r * 0.9);
      pg.addColorStop(0, tint[0]);
      pg.addColorStop(0.6, tint[1]);
      pg.addColorStop(1, tint[2]);
      g.fillStyle = pg;
      g.beginPath();
      g.moveTo(0, 0);
      g.bezierCurveTo(-r * 0.52, -r * 0.25, -r * 0.44, -r * 0.95, -r * 0.10, -r);
      g.lineTo(0, -r * 0.80);
      g.lineTo(r * 0.10, -r);
      g.bezierCurveTo(r * 0.44, -r * 0.95, r * 0.52, -r * 0.25, 0, 0);
      g.closePath();
      g.fill();
      g.restore();
    }
    // Warm golden sakura stamens in center
    g.fillStyle = '#d94d78';
    g.beginPath();
    g.arc(0, 0, r * 0.16, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#ffe588';
    for (let s = 0; s < 6; s++) {
      const a = (s / 6) * Math.PI * 2;
      g.beginPath();
      g.arc(Math.cos(a) * r * 0.22, Math.sin(a) * r * 0.22, r * 0.055, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
  };

  const palettes = [
    ['#ff88b2', '#ffc6dc', '#fff4f8'],
    ['#f576a6', '#ffb4d0', '#ffeef4'],
    ['#ffa6c8', '#ffd8e8', '#ffffff'],
  ];
  const spots = [
    [128, 128, 38, 0.2], [86, 102, 32, 1.1], [172, 106, 30, 2.0],
    [98, 166, 31, 0.7], [164, 164, 33, 1.8], [130, 74, 28, 2.5],
    [64, 140, 25, 0.4], [194, 138, 25, 1.4], [128, 188, 26, 2.9],
    [76, 76, 22, 1.6], [178, 76, 22, 0.8],
  ];
  spots.forEach(([x, y, r, rot], i) => drawFlower(x, y, r, rot, palettes[i % palettes.length]));

  return toTex(c);
}

export function createKyotoTextures(renderer) {
  return {
    env: createKyotoEnvMap(renderer),
    hinoki: createWoodTex(['#e4b87c', '#d4a062', '#bd864a', 'rgba(128, 76, 30, 0.34)', 'rgba(255, 232, 188, 0.25)'], 1),
    walnut: createWoodTex(['#7a4c32', '#643b24', '#4e2c1a', 'rgba(32, 14, 8, 0.42)', 'rgba(176, 118, 76, 0.24)'], 7),
    veranda: createWoodTex(['#523628', '#422a1f', '#342018', 'rgba(22, 10, 6, 0.50)', 'rgba(128, 86, 62, 0.18)'], 13, [4, 4]),
    kintsugi: createKintsugiTex(),
    jade: createJadeTex(),
    crimson: createCrimsonTex(),
    tableTop: createTableTopTex(),
    lantern: createLanternTex(),
    petal: createPetalTex(),
    sakuraCluster: createSakuraClusterTex(),
    glow: createSoftGlowTex(),
    spark: createSparkTex(),
  };
}
