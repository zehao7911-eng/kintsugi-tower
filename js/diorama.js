import * as THREE from '../vendor/three.module.min.js';

export const TABLE_RADIUS = 2.42;
export const VERANDA_Y = -0.84;
export const POND_Y = -1.82;

const tmpV = new THREE.Vector3();

class SpritePool {
  constructor(parent, count, texture, additive = true) {
    this.items = [];
    this.cursor = 0;
    for (let i = 0; i < count; i++) {
      const mat = new THREE.SpriteMaterial({
        map: texture,
        transparent: true,
        depthWrite: false,
        blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      });
      const s = new THREE.Sprite(mat);
      s.visible = false;
      parent.add(s);
      this.items.push({ s, vel: new THREE.Vector3(), life: 0, ttl: 1, grav: -2, size0: 0.14, size1: 0.02, alpha: 1, active: false });
    }
  }

  spawn(pos, vel, { ttl = 0.75, grav = -2.5, size0 = 0.16, size1 = 0.02, color = '#ffe088', alpha = 1 } = {}) {
    const it = this.items[this.cursor];
    this.cursor = (this.cursor + 1) % this.items.length;
    it.active = true;
    it.s.visible = true;
    it.s.position.copy(pos);
    it.vel.copy(vel);
    it.life = 0;
    it.ttl = ttl;
    it.grav = grav;
    it.size0 = size0;
    it.size1 = size1;
    it.alpha = alpha;
    it.s.material.color.set(color);
    it.s.material.opacity = alpha;
    it.s.scale.setScalar(size0);
  }

  clear() {
    for (const it of this.items) { it.active = false; it.s.visible = false; }
  }

  update(dt) {
    for (const it of this.items) {
      if (!it.active) continue;
      it.life += dt;
      if (it.life >= it.ttl) { it.active = false; it.s.visible = false; continue; }
      const k = it.life / it.ttl;
      it.vel.y += it.grav * dt;
      it.s.position.addScaledVector(it.vel, dt);
      it.s.scale.setScalar(it.size0 + (it.size1 - it.size0) * k);
      it.s.material.opacity = it.alpha * (1 - k * k);
    }
  }
}

export class KyotoDiorama {
  constructor(scene, tex) {
    this.scene = scene;
    this.t = tex;
    this.time = 0;
    this.root = new THREE.Group();
    scene.add(this.root);

    this.chimeSwing = 0;
    this.ripples = [];
    this.waterLanterns = [];

    this._initMaterials();
    this._buildSkyAndMoon();
    this._buildLighting();
    this._buildPondAndPagoda();
    this._buildVerandaAndTable();
    this._buildSakuraAndLantern();
    this._buildAmbientLife();

    this.sparkPool = new SpritePool(this.root, 180, tex.spark, true);
    this.dustPool = new SpritePool(this.root, 120, tex.glow, false);
  }

  _initMaterials() {
    const t = this.t;
    this.m = {
      veranda: new THREE.MeshStandardMaterial({ map: t.veranda.map, bumpMap: t.veranda.bumpMap, bumpScale: 0.025, roughness: 0.62, metalness: 0.04, envMapIntensity: 0.5 }),
      urushiBlack: new THREE.MeshPhysicalMaterial({ color: '#1b1419', roughness: 0.14, metalness: 0.08, clearcoat: 1.0, clearcoatRoughness: 0.10, envMapIntensity: 1.15 }),
      tableTop: new THREE.MeshPhysicalMaterial({ map: t.tableTop, roughness: 0.16, metalness: 0.12, clearcoat: 0.95, clearcoatRoughness: 0.10, envMapIntensity: 1.15 }),
      gold: new THREE.MeshPhysicalMaterial({ color: '#f4c65c', metalness: 0.92, roughness: 0.20, clearcoat: 0.45, envMapIntensity: 1.5 }),
      darkWood: new THREE.MeshStandardMaterial({ color: '#2b1c18', roughness: 0.72, envMapIntensity: 0.3 }),
      bark: new THREE.MeshStandardMaterial({ color: '#2b1e22', roughness: 0.88, envMapIntensity: 0.22 }),
      sakuraDeep: new THREE.MeshStandardMaterial({ color: '#ec88aa', emissive: '#6e2846', emissiveIntensity: 0.22, roughness: 0.68 }),
      sakuraMid: new THREE.MeshStandardMaterial({ color: '#f9b2cb', emissive: '#783450', emissiveIntensity: 0.20, roughness: 0.65 }),
      sakuraLight: new THREE.MeshStandardMaterial({ color: '#ffe0ec', emissive: '#884460', emissiveIntensity: 0.24, roughness: 0.62 }),
      lanternPaper: new THREE.MeshStandardMaterial({ map: t.lantern, emissive: '#ff9642', emissiveMap: t.lantern, emissiveIntensity: 1.35, roughness: 0.6 }),
      silkRed: new THREE.MeshStandardMaterial({ color: '#c82436', roughness: 0.58 }),
      castIron: new THREE.MeshStandardMaterial({ color: '#26242a', roughness: 0.48, metalness: 0.62, envMapIntensity: 0.8 }),
      celadonCup: new THREE.MeshPhysicalMaterial({ color: '#58b49c', roughness: 0.18, clearcoat: 0.9, envMapIntensity: 0.9 }),
      lilyPad: new THREE.MeshStandardMaterial({ color: '#1f4e46', roughness: 0.55 }),
      pagodaSil: new THREE.MeshStandardMaterial({ color: '#161b2e', roughness: 0.9 }),
      shojiGlow: new THREE.MeshBasicMaterial({ color: '#ffcf86' }),
    };
  }

  _buildSkyAndMoon() {
    // Rich Twilight Kyoto Sky Dome (velvety indigo -> dusk violet -> misty rose horizon!)
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: 'varying vec3 vW; void main(){ vW = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        varying vec3 vW;
        void main() {
          float h = clamp(vW.y * 0.5 + 0.5, 0.0, 1.0);
          vec3 low = vec3(0.10, 0.13, 0.22);
          vec3 hor = vec3(0.32, 0.22, 0.34);
          vec3 mid = vec3(0.12, 0.18, 0.33);
          vec3 top = vec3(0.04, 0.07, 0.16);
          vec3 col = mix(low, hor, smoothstep(0.38, 0.51, h));
          col = mix(col, mid, smoothstep(0.51, 0.68, h));
          col = mix(col, top, smoothstep(0.68, 0.94, h));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.root.add(new THREE.Mesh(new THREE.SphereGeometry(34, 32, 20), skyMat));

    // Luminous Full Harvest Moon + Soft Atmospheric Mist Halo framed cleanly in the open upper-right twilight sky above the Pagoda!
    const moonPos = new THREE.Vector3(-8.55, 6.85, -16.1);
    const moon = new THREE.Mesh(
      new THREE.CircleGeometry(1.48, 40),
      new THREE.MeshBasicMaterial({ color: '#fff3ce' })
    );
    moon.position.copy(moonPos);
    moon.lookAt(5.5, 3.8, 7.8);
    this.root.add(moon);

    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: this.t.glow,
      color: '#ffdfa8',
      transparent: true,
      opacity: 0.46,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    halo.position.copy(moonPos).multiplyScalar(0.985);
    halo.scale.setScalar(6.8);
    this.root.add(halo);

    // Subtle starry twilight sky specks
    const starCount = 90;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const th = Math.random() * Math.PI * 2;
      const ph = 0.22 + Math.random() * 0.95;
      const r = 28;
      starPos[i * 3] = Math.cos(th) * Math.cos(ph) * r;
      starPos[i * 3 + 1] = Math.sin(ph) * r + 2;
      starPos[i * 3 + 2] = Math.sin(th) * Math.cos(ph) * r;
    }
    const sGeo = new THREE.BufferGeometry();
    sGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.root.add(new THREE.Points(sGeo, new THREE.PointsMaterial({
      map: this.t.glow,
      color: '#e2eeff',
      size: 0.24,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })));
  }

  _buildLighting() {
    this.scene.environment = this.t.env;

    // Warm golden paper-lantern sky vs deep indigo pond shadow fill
    this.hemi = new THREE.HemisphereLight('#b2c8ee', '#3c2430', 0.72);
    this.scene.add(this.hemi);

    // Warm Golden Lantern Key Light (sculpts every chamfered wood & gold edge with crisp shadows!)
    this.keyLight = new THREE.DirectionalLight('#ffd08a', 2.25);
    this.keyLight.position.set(5.2, 7.6, 5.4);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.left = -4.2;
    this.keyLight.shadow.camera.right = 4.2;
    this.keyLight.shadow.camera.top = 6.2;
    this.keyLight.shadow.camera.bottom = -2.2;
    this.keyLight.shadow.camera.near = 2;
    this.keyLight.shadow.camera.far = 22;
    this.keyLight.shadow.bias = -0.00045;
    this.scene.add(this.keyLight);

    // Crisp Cool Silvery Moonlight Rim Light (from rear-left — etches every block silhouette!)
    this.moonLight = new THREE.DirectionalLight('#86c4ff', 1.25);
    this.moonLight.position.set(-5.8, 8.2, -5.5);
    this.scene.add(this.moonLight);

    // Subtle soft rose-blush bounce from the sakura canopy
    this.blushFill = new THREE.DirectionalLight('#ffaac4', 0.42);
    this.blushFill.position.set(-4.5, 4.2, 4.5);
    this.scene.add(this.blushFill);

    // Warm flickering lantern point light positioned right inside the hanging Chōchin lantern!
    this.lanternLight = new THREE.PointLight('#ff9f48', 3.4, 16, 1.45);
    this.lanternLight.position.set(-0.65, 4.35, -4.45);
    this.scene.add(this.lanternLight);
  }

  _buildPondAndPagoda() {
    // Custom GLSL Animated Moonlit Koi Pond Shader aligned directly with the Harvest Moon & Chōchin Lantern!
    this.waterMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: 'varying vec2 vUv; varying vec3 vPos; void main(){ vUv = uv; vec4 wp = modelMatrix * vec4(position, 1.0); vPos = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }',
      fragmentShader: `
        uniform float uTime;
        varying vec2 vUv;
        varying vec3 vPos;
        void main() {
          vec2 p = vPos.xz * 0.42;
          float w1 = sin(p.x * 2.4 + uTime * 1.15 + sin(p.y * 1.8 - uTime * 0.7));
          float w2 = cos(p.y * 3.1 - uTime * 0.95 + cos(p.x * 2.1 + uTime * 0.5));
          float wave = (w1 + w2) * 0.5;
          vec3 deep = vec3(0.05, 0.13, 0.22);
          vec3 teal = vec3(0.10, 0.26, 0.34);
          vec3 col = mix(deep, teal, smoothstep(-0.6, 0.8, wave));

          // Shimmering Harvest Moon reflection ribbon stretching from the upper-left moon across the koi pond!
          float moonAxis = dot(vPos.xz, normalize(vec2(0.72, -0.69)));
          float moonDepth = -dot(vPos.xz, normalize(vec2(0.69, 0.72)));
          float moonPath = exp(-pow((moonAxis + 0.4) * 0.28, 2.0)) * smoothstep(2.0, 14.0, moonDepth);
          float sparkle = smoothstep(0.24, 0.86, wave) * moonPath;
          col += vec3(0.88, 0.82, 0.66) * sparkle * 0.68;

          // Warm amber lantern reflection dancing beneath the hanging Chōchin!
          float lantPath = exp(-pow((vPos.x - 1.55) * 0.38, 2.0)) * exp(-pow((vPos.z + 3.95) * 0.34, 2.0));
          col += vec3(0.95, 0.48, 0.18) * lantPath * (0.42 + 0.28 * wave);

          float distFade = smoothstep(30.0, 7.0, length(vPos.xz));
          col = mix(vec3(0.10, 0.13, 0.23), col, distFade);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const pond = new THREE.Mesh(new THREE.PlaneGeometry(58, 58), this.waterMat);
    pond.rotation.x = -Math.PI / 2;
    pond.position.y = POND_Y;
    this.root.add(pond);

    // Floating Lily Pads & 4 Glowing Paper Water-Lanterns (Tōrō Nagashi) clearly visible in the moonlit pond!
    [[-5.2, -5.2, 0.56], [-6.4, -4.1, 0.42], [-2.2, -7.2, 0.52], [1.4, -6.4, 0.48], [-8.2, -6.8, 0.54]].forEach(([lx, lz, lr]) => {
      const pad = new THREE.Mesh(new THREE.CircleGeometry(lr, 20, 0.25, Math.PI * 1.85), this.m.lilyPad);
      pad.rotation.x = -Math.PI / 2;
      pad.rotation.z = lx * 1.7;
      pad.position.set(lx, POND_Y + 0.02, lz);
      this.root.add(pad);
    });

    [[-5.8, -4.6, 0.4], [-2.8, -7.8, 1.9], [0.8, -6.9, 3.3], [-8.6, -7.4, 4.7]].forEach(([x, z, ph]) => {
      const lg = new THREE.Group();
      lg.position.set(x, POND_Y + 0.04, z);
      lg.add(new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.07, 0.56), this.m.darkWood));
      const shade = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.44, 0.38), this.m.lanternPaper);
      shade.position.y = 0.26;
      lg.add(shade);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: this.t.glow,
        color: '#ffb058',
        transparent: true,
        opacity: 0.48,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }));
      glow.position.y = 0.28;
      glow.scale.setScalar(1.65);
      lg.add(glow);
      this.root.add(lg);
      this.waterLanterns.push({ g: lg, y0: POND_Y + 0.04, ph });
    });

    // Distant Misty 3-Tier Kyoto Pagoda Silhouette framed on the right far pond shore!
    const pag = new THREE.Group();
    pag.position.set(-5.6, POND_Y + 0.15, -14.8);
    pag.rotation.y = 0.55;
    // Low garden hill bank
    const bank = new THREE.Mesh(new THREE.SphereGeometry(5.5, 24, 12), this.m.pagodaSil);
    bank.scale.set(2.8, 0.28, 0.9);
    bank.position.set(-2.5, 0.2, -1.2);
    pag.add(bank);
    // 3-tier curved temple pagoda roofs + warm glowing shoji window slit
    [0, 1, 2].forEach((tier) => {
      const w = 2.4 - tier * 0.45;
      const y = 1.3 + tier * 1.45;
      const body = new THREE.Mesh(new THREE.BoxGeometry(w * 0.62, 0.95, w * 0.62), this.m.pagodaSil);
      body.position.y = y;
      pag.add(body);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(w * 0.88, 0.65, 4), this.m.pagodaSil);
      roof.rotation.y = Math.PI / 4;
      roof.position.y = y + 0.65;
      pag.add(roof);
      const win = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.24, 0.36), this.m.shojiGlow);
      win.position.set(0, y, w * 0.32);
      pag.add(win);
    });
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.07, 1.35, 8), this.m.pagodaSil);
    spire.position.y = 5.6;
    pag.add(spire);
    this.root.add(pag);
  }

  _buildVerandaAndTable() {
    const m = this.m;

    // Dark Polished Hinoki Wooden Veranda Platform (`Engawa`) overhanging the Koi Pond
    const deck = new THREE.Mesh(new THREE.BoxGeometry(9.4, 0.36, 7.6), m.veranda);
    deck.position.set(0, VERANDA_Y - 0.18, 0.35);
    deck.receiveShadow = true;
    this.root.add(deck);

    // Sculpted dark timber support pilings descending into the pond
    [[-3.8, -2.8], [3.8, -2.8], [-3.8, 3.2], [3.8, 3.2]].forEach(([px, pz]) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 1.4, 12), m.darkWood);
      post.position.set(px, VERANDA_Y - 0.85, pz);
      this.root.add(post);
    });

    // Low traditional wooden veranda edge curb beam at rear overlooking the pond
    const beam = new THREE.Mesh(new THREE.BoxGeometry(9.4, 0.16, 0.22), m.darkWood);
    beam.position.set(0, VERANDA_Y + 0.08, -3.35);
    this.root.add(beam);

    // HERO OCTAGONAL BLACK-AND-GOLD URUSHI LACQUERED CHABUDAI TABLE (y = 0.0!)
    const tableGroup = new THREE.Group();
    const topDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(TABLE_RADIUS, TABLE_RADIUS * 0.96, 0.20, 8),
      [m.urushiBlack, m.tableTop, m.urushiBlack]
    );
    topDisc.position.y = -0.10;
    topDisc.rotation.y = Math.PI / 8;
    topDisc.receiveShadow = true;
    topDisc.castShadow = true;
    tableGroup.add(topDisc);

    // Gleaming 24k Gold Octagonal Edge Filigree Rim!
    const rim = new THREE.Mesh(new THREE.TorusGeometry(TABLE_RADIUS * 0.992, 0.032, 10, 8), m.gold);
    rim.rotation.x = Math.PI / 2;
    rim.rotation.z = Math.PI / 8;
    rim.position.y = -0.01;
    tableGroup.add(rim);

    // Lacquered apron & 4 sculpted cabriole feet down to veranda
    const apron = new THREE.Mesh(new THREE.CylinderGeometry(TABLE_RADIUS * 0.82, TABLE_RADIUS * 0.78, 0.22, 8), m.urushiBlack);
    apron.position.y = -0.29;
    apron.rotation.y = Math.PI / 8;
    tableGroup.add(apron);

    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.08, 0.66, 12), m.urushiBlack);
      leg.position.set(Math.cos(a) * 1.72, -0.51, Math.sin(a) * 1.72);
      tableGroup.add(leg);
      const footGold = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.092, 0.09, 12), m.gold);
      footGold.position.set(Math.cos(a) * 1.72, -0.79, Math.sin(a) * 1.72);
      tableGroup.add(footGold);
    }
    this.root.add(tableGroup);

    // 3D Live Equilibrium / Stability Aura Ring recessed right around the tower base!
    this.stabilityMat = new THREE.MeshBasicMaterial({
      color: '#5ce0b8',
      transparent: true,
      opacity: 0.52,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.stabilityRing = new THREE.Mesh(new THREE.RingGeometry(1.16, 1.27, 48), this.stabilityMat);
    this.stabilityRing.rotation.x = -Math.PI / 2;
    this.stabilityRing.position.y = 0.012;
    this.root.add(this.stabilityRing);

    // ARTISAN STORYTELLING PROPS ON THE VERANDA (framed gracefully beside the Chabudai at hero angle az = 0.62!)
    // A) Cast-Iron Tetsubin Teapot + 2 Celadon Cups on Left Veranda Corner
    const tea = new THREE.Group();
    tea.position.set(-2.95, VERANDA_Y, 0.55);
    tea.rotation.y = 0.62;
    const tray = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.06, 0.78), m.urushiBlack);
    tray.position.y = 0.03;
    tea.add(tray);
    const pot = new THREE.Mesh(new THREE.SphereGeometry(0.27, 20, 16), m.castIron);
    pot.scale.set(1, 0.78, 1);
    pot.position.set(-0.2, 0.24, 0);
    tea.add(pot);
    const lid = new THREE.Mesh(new THREE.SphereGeometry(0.14, 16, 10), m.castIron);
    lid.scale.set(1, 0.38, 1);
    lid.position.set(-0.2, 0.42, 0);
    tea.add(lid);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.022, 8, 18, Math.PI), m.gold);
    handle.position.set(-0.2, 0.38, 0);
    tea.add(handle);
    [[0.26, -0.14], [0.34, 0.16]].forEach(([cx, cz]) => {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.08, 0.14, 16), m.celadonCup);
      cup.position.set(cx, 0.13, cz);
      tea.add(cup);
    });
    this.steamOrigin = new THREE.Vector3(-3.08, VERANDA_Y + 0.55, 0.48);
    this.root.add(tea);

    // B) Antique Brass Temple Chime Stand on Right Veranda Corner (visibly rings on Gold/Jade/Crimson pulls!)
    const stand = new THREE.Group();
    stand.position.set(1.78, VERANDA_Y, -2.55);
    stand.rotation.y = 0.32;
    stand.add(new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.07, 0.45), m.darkWood));
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.046, 1.32, 10), m.darkWood);
    pillar.position.set(0.22, 0.66, 0);
    stand.add(pillar);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.048, 0.048), m.darkWood);
    arm.position.set(0.02, 1.28, 0);
    stand.add(arm);

    this.chimePivot = new THREE.Group();
    this.chimePivot.position.set(-0.16, 1.26, 0);
    const bell = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.28, 18, 1, true), m.gold);
    bell.position.y = -0.22;
    this.chimePivot.add(bell);
    const bellTop = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 10), m.gold);
    bellTop.position.y = -0.11;
    this.chimePivot.add(bellTop);
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.08, 0.36), m.silkRed);
    strip.position.y = -0.52;
    strip.material.side = THREE.DoubleSide;
    this.chimePivot.add(strip);
    stand.add(this.chimePivot);
    this.chimeWorldPos = new THREE.Vector3(1.65, VERANDA_Y + 1.05, -2.55);
    this.root.add(stand);
  }

  _buildSakuraAndLantern() {
    const m = this.m;

    // Graceful Gnarled Sakura Cherry-Blossom Branch sweeping into upper-left frame with delicate hand-painted blossom sprites (ZERO plastic spheres!)
    const sakGroup = new THREE.Group();
    const trunkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-6.4, 2.6, -1.6),
      new THREE.Vector3(-4.9, 4.2, -2.1),
      new THREE.Vector3(-3.6, 5.0, -2.6),
      new THREE.Vector3(-2.3, 5.4, -3.1),
    ]);
    sakGroup.add(new THREE.Mesh(new THREE.TubeGeometry(trunkCurve, 22, 0.095, 10, false), m.bark));

    const twigA = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-4.6, 4.3, -2.2),
      new THREE.Vector3(-3.9, 5.4, -2.6),
      new THREE.Vector3(-2.9, 6.0, -3.0),
    ]);
    sakGroup.add(new THREE.Mesh(new THREE.TubeGeometry(twigA, 14, 0.048, 8, false), m.bark));

    const twigB = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-3.8, 4.9, -2.5),
      new THREE.Vector3(-3.3, 4.4, -2.9),
      new THREE.Vector3(-2.5, 4.5, -3.3),
    ]);
    sakGroup.add(new THREE.Mesh(new THREE.TubeGeometry(twigB, 12, 0.036, 8, false), m.bark));

    // Layered Hand-Painted Translucent Sakura Blossom Sprites clinging naturally along the twigs!
    const blossomSpots = [
      [-5.3, 3.8, -1.9, 1.45], [-4.7, 4.5, -2.1, 1.38], [-4.1, 4.9, -2.3, 1.32],
      [-3.5, 5.2, -2.6, 1.25], [-2.8, 5.4, -2.9, 1.15], [-2.2, 5.5, -3.1, 0.96],
      [-4.2, 5.5, -2.5, 1.28], [-3.5, 5.9, -2.8, 1.18], [-2.8, 6.1, -3.0, 1.02],
      [-3.3, 4.5, -2.8, 1.05], [-2.6, 4.6, -3.2, 0.92], [-5.7, 3.2, -1.7, 1.35],
    ];
    this.blossomSprites = [];
    blossomSpots.forEach(([bx, by, bz, sz], idx) => {
      for (let k = 0; k < 2; k++) {
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({
          map: this.t.sakuraCluster,
          color: k === 0 ? '#ffe4ee' : '#ffd2e4',
          transparent: true,
          opacity: 0.94,
          depthWrite: false,
        }));
        sp.position.set(
          bx + (k === 0 ? 0 : 0.24),
          by + (k === 0 ? 0 : -0.14),
          bz + (k === 0 ? 0.14 : -0.14)
        );
        sp.scale.setScalar(sz * (k === 0 ? 1.0 : 0.82));
        sp.material.rotation = idx * 0.8 + k * 1.4;
        sakGroup.add(sp);
        this.blossomSprites.push({ sp, baseRot: sp.material.rotation, ph: idx * 0.7 + k });
      }
    });
    this.root.add(sakGroup);

    // Swaying Kyoto Hanging Paper Chōchin Lantern framed cleanly in the upper-right sky (clear of tower during 360° orbit!)
    this.lanternPivot = new THREE.Group();
    this.lanternPivot.position.set(-0.55, 6.25, -4.45);
    const eaveArm = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.09, 0.11), m.darkWood);
    eaveArm.position.set(1.2, 0.04, 0);
    this.lanternPivot.add(eaveArm);
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 1.15, 6), m.darkWood);
    cord.position.y = -0.58;
    this.lanternPivot.add(cord);

    const body = new THREE.Mesh(new THREE.SphereGeometry(0.46, 22, 18), m.lanternPaper);
    body.scale.set(0.86, 1.26, 0.86);
    body.position.y = -1.62;
    this.lanternPivot.add(body);

    const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.27, 0.11, 18), m.urushiBlack);
    capTop.position.y = -1.07;
    this.lanternPivot.add(capTop);
    const capBot = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.19, 0.11, 18), m.urushiBlack);
    capBot.position.y = -2.18;
    this.lanternPivot.add(capBot);
    const goldRing = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.022, 8, 20), m.gold);
    goldRing.rotation.x = Math.PI / 2;
    goldRing.position.y = -1.12;
    this.lanternPivot.add(goldRing);
    const tassel = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.38, 10), m.silkRed);
    tassel.position.y = -2.42;
    this.lanternPivot.add(tassel);

    const lGlow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: this.t.glow,
      color: '#ffaa4a',
      transparent: true,
      opacity: 0.44,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    lGlow.position.y = -1.62;
    lGlow.scale.setScalar(2.7);
    this.lanternPivot.add(lGlow);
    this.root.add(this.lanternPivot);
  }

  _buildAmbientLife() {
    // 60 Drifting 3D Sakura Petals tumbling softly through the moonlit air!
    const petalGeo = new THREE.PlaneGeometry(0.14, 0.14);
    const petalMat = new THREE.MeshBasicMaterial({
      map: this.t.petal,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.petals = [];
    for (let i = 0; i < 60; i++) {
      const mesh = new THREE.Mesh(petalGeo, petalMat);
      const p = {
        mesh,
        x: (Math.random() - 0.5) * 11,
        y: Math.random() * 7.5 - 0.5,
        z: (Math.random() - 0.5) * 10 - 1,
        vx: 0.24 + Math.random() * 0.22,
        vy: -(0.22 + Math.random() * 0.24),
        ph: Math.random() * 6.28,
        rs: 1.4 + Math.random() * 1.8,
      };
      mesh.position.set(p.x, p.y, p.z);
      this.root.add(mesh);
      this.petals.push(p);
    }

    // 28 Glowing Golden Garden Fireflies drifting gently over the Koi Pond
    const fCount = 28;
    const fPos = new Float32Array(fCount * 3);
    this.fireflies = [];
    for (let i = 0; i < fCount; i++) {
      const fx = (Math.random() - 0.5) * 10.5;
      const fy = -1.2 + Math.random() * 5.2;
      const fz = -7.5 + Math.random() * 9.5;
      fPos[i * 3] = fx; fPos[i * 3 + 1] = fy; fPos[i * 3 + 2] = fz;
      this.fireflies.push({ x: fx, y: fy, z: fz, ph: Math.random() * 6.28, spd: 0.6 + Math.random() * 0.8 });
    }
    const fGeo = new THREE.BufferGeometry();
    fGeo.setAttribute('position', new THREE.BufferAttribute(fPos, 3));
    this.fireflyPts = new THREE.Points(fGeo, new THREE.PointsMaterial({
      map: this.t.glow,
      color: '#ffe284',
      size: 0.22,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    this.root.add(this.fireflyPts);
  }

  // -------- PUBLIC EFFECTS API --------
  setStabilityGlow(dangerRatio) {
    // 0 = calm celadon jade -> 0.5 = amber lantern -> 1.0 = pulsing crimson!
    const d = Math.max(0, Math.min(1, dangerRatio));
    if (d < 0.45) {
      this.stabilityMat.color.set('#54deb4').lerp(new THREE.Color('#ffbd48'), d / 0.45);
      this.stabilityMat.opacity = 0.40 + d * 0.35;
    } else {
      this.stabilityMat.color.set('#ffbd48').lerp(new THREE.Color('#ff3650'), (d - 0.45) / 0.55);
      this.stabilityMat.opacity = 0.58 + Math.sin(this.time * 14) * 0.26 * d;
    }
  }

  spawnGoldBurst(pos, count = 24, color = '#ffe078') {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 1.1 + Math.random() * 2.2;
      this.sparkPool.spawn(pos, new THREE.Vector3(Math.cos(a) * sp, 1.0 + Math.random() * 2.2, Math.sin(a) * sp), {
        ttl: 0.65 + Math.random() * 0.35,
        grav: -3.2,
        size0: 0.22,
        size1: 0.02,
        color,
        alpha: 1,
      });
    }
  }

  spawnWoodDust(pos, count = 10, color = '#f0cc94') {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 0.4 + Math.random() * 0.9;
      this.dustPool.spawn(pos, new THREE.Vector3(Math.cos(a) * sp, 0.35 + Math.random() * 0.6, Math.sin(a) * sp), {
        ttl: 0.55,
        grav: -1.6,
        size0: 0.14,
        size1: 0.03,
        color,
        alpha: 0.62,
      });
    }
  }

  spawnWaterRipple(x, z) {
    const mesh = new THREE.Mesh(
      new THREE.RingGeometry(0.18, 0.28, 28),
      new THREE.MeshBasicMaterial({ color: '#a8e2f8', transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false })
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, POND_Y + 0.03, z);
    this.root.add(mesh);
    this.ripples.push({ mesh, t: 0 });
  }

  ringChime() {
    this.chimeSwing = 1.0;
    this.spawnGoldBurst(this.chimeWorldPos, 16, '#ffe282');
  }

  update(dt) {
    this.time += dt;
    const t = this.time;

    this.waterMat.uniforms.uTime.value = t;
    // Gentle paper-lantern breeze sway, sakura blossom shimmer & organic candlelight warmth
    this.lanternPivot.rotation.z = Math.sin(t * 1.15) * 0.048;
    this.lanternPivot.rotation.x = Math.cos(t * 0.85) * 0.028;
    this.lanternLight.intensity = 3.5 + Math.sin(t * 7.2) * 0.18 + Math.cos(t * 11.4) * 0.12;
    if (this.blossomSprites) {
      for (const b of this.blossomSprites) {
        b.sp.material.rotation = b.baseRot + Math.sin(t * 1.3 + b.ph) * 0.06;
      }
    }

    // Floating water lanterns bobbing gently on the pond
    for (const wl of this.waterLanterns) {
      wl.g.position.y = wl.y0 + Math.sin(t * 1.6 + wl.ph) * 0.035;
      wl.g.rotation.y = Math.sin(t * 0.4 + wl.ph) * 0.18;
    }

    // Temple chime swing decay
    if (this.chimeSwing > 0) {
      this.chimeSwing = Math.max(0, this.chimeSwing - dt * 0.9);
      this.chimePivot.rotation.z = Math.sin(t * 14) * this.chimeSwing * 0.36;
    }

    // Teapot steam wisps
    if (Math.random() < dt * 3.8) {
      this.dustPool.spawn(
        this.steamOrigin.clone().add(tmpV.set((Math.random() - 0.5) * 0.12, 0, (Math.random() - 0.5) * 0.12)),
        new THREE.Vector3((Math.random() - 0.5) * 0.1, 0.55 + Math.random() * 0.25, (Math.random() - 0.5) * 0.1),
        { ttl: 1.5, grav: 0.06, size0: 0.16, size1: 0.52, color: '#dce8f6', alpha: 0.22 }
      );
    }

    // Drifting Sakura petals
    for (const p of this.petals) {
      p.x += (p.vx + Math.sin(t * 1.2 + p.ph) * 0.16) * dt;
      p.y += p.vy * dt;
      p.z += Math.cos(t * 0.9 + p.ph) * 0.12 * dt;
      if (p.y < POND_Y + 0.1 || p.x > 6.0) {
        p.x = -5.8 + Math.random() * 6.5;
        p.y = 5.6 + Math.random() * 2.2;
        p.z = -5.5 + Math.random() * 8.5;
      }
      p.mesh.position.set(p.x, p.y, p.z);
      p.mesh.rotation.set(t * p.rs + p.ph, t * p.rs * 0.7, Math.sin(t * 2 + p.ph));
    }

    // Glowing Fireflies
    const arr = this.fireflyPts.geometry.attributes.position.array;
    for (let i = 0; i < this.fireflies.length; i++) {
      const f = this.fireflies[i];
      arr[i * 3] = f.x + Math.sin(t * f.spd + f.ph) * 0.42;
      arr[i * 3 + 1] = f.y + Math.cos(t * f.spd * 0.8 + f.ph) * 0.28;
      arr[i * 3 + 2] = f.z + Math.sin(t * f.spd * 0.6 + f.ph * 1.3) * 0.35;
    }
    this.fireflyPts.geometry.attributes.position.needsUpdate = true;

    // Expanding Koi Pond Splash Ripples
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const r = this.ripples[i];
      r.t += dt * 1.45;
      if (r.t >= 1) {
        this.root.remove(r.mesh);
        this.ripples.splice(i, 1);
        continue;
      }
      r.mesh.scale.setScalar(1 + r.t * 4.5);
      r.mesh.material.opacity = (1 - r.t) * 0.85;
    }

    this.sparkPool.update(dt);
    this.dustPool.update(dt);
  }
}
