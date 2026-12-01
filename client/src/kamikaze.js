// Cinématique Kamikaze, jouée sur le plateau 3D : le joueur ruiné, bandeau blanc sur le front et ceinture
// d'explosifs, se tient sur sa case ; le détonateur bipe de plus en plus vite, puis tout saute
// (sa case et les deux voisines).
import * as THREE from 'three';
import { cellCenter, TOTAL } from './layout.js';
import { BOARD_N } from './activeBoard.js';
import { makeSkinModel } from './skin3d.js';

export const KAMIKAZE_DURATION = 8.5;
export const T_BOOM = 4.2;

const GROUND = 0.14;
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const ease = (x) => (x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2);

function cellWorld(i, y = GROUND) {
  const c = cellCenter(((i % BOARD_N) + BOARD_N) % BOARD_N);
  return new THREE.Vector3(c.x - TOTAL / 2, y, c.y - TOTAL / 2);
}

function makePawn(color) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color, metalness: 0.35, roughness: 0.35 });
  const add = (geo, y) => { const m = new THREE.Mesh(geo, mat); m.position.y = y; m.castShadow = true; g.add(m); };
  add(new THREE.CylinderGeometry(0.2, 0.22, 0.07, 32), 0.035);
  add(new THREE.CylinderGeometry(0.07, 0.16, 0.34, 32), 0.24);
  add(new THREE.SphereGeometry(0.12, 32, 20), 0.47);
  return g;
}

// boîte des parties visibles du modèle dont le centre se trouve dans la tranche [lo, hi] de sa hauteur
// (sans les bras, qui élargiraient tout)
function sliceBox(model, lo, hi) {
  model.updateMatrixWorld(true);
  const all = new THREE.Box3().setFromObject(model);
  const h = all.max.y - all.min.y;
  const box = new THREE.Box3();
  const arms = Object.values(model.userData.arms || {});
  const inArm = (o) => { for (let x = o; x; x = x.parent) if (arms.includes(x)) return true; return false; };
  model.traverse((o) => {
    if (!o.isMesh || !o.visible || inArm(o)) return;
    o.geometry.computeBoundingBox();
    const b = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld);
    const cy = (b.min.y + b.max.y) / 2;
    if (cy >= all.min.y + lo * h && cy <= all.min.y + hi * h) box.union(b);
  });
  return box.isEmpty() ? null : box;
}

// bandeau blanc noué autour du front, avec un disque rouge devant et deux pans qui flottent derrière
function addHeadband(model) {
  model.updateMatrixWorld(true);
  const head = (model.userData.head && new THREE.Box3().setFromObject(model.userData.head)) || sliceBox(model, 0.72, 1) || new THREE.Box3().setFromObject(model);
  const c = head.getCenter(new THREE.Vector3());
  const y = c.y + (head.max.y - head.min.y) * 0.12;
  // tour de tête mesuré à hauteur du front, sur les sommets réels (sans les oreilles qui dépassent)
  const root = model.userData.head || model;
  const dists = [];
  const v = new THREE.Vector3();
  const tol = (head.max.y - head.min.y) * 0.1;
  root.traverse((o) => {
    if (!o.isMesh || !o.visible) return;
    const pos = o.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
      if (Math.abs(v.y - y) < tol) dists.push(Math.hypot(v.x - c.x, v.z - c.z));
    }
  });
  dists.sort((a, b) => a - b);
  const measured = dists.length ? dists[Math.floor(dists.length * 0.8)] : 0;
  // mesures faites en coordonnées du monde : ramenées à l'échelle du modèle, qui est agrandi
  const r = (measured || Math.min(head.max.x - head.min.x, head.max.z - head.min.z) / 2) * 1.04 / model.getWorldScale(new THREE.Vector3()).x;
  const g = new THREE.Group();
  const cloth = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.9 });
  const band = new THREE.Mesh(new THREE.CylinderGeometry(r, r, r * 0.32, 32, 1, true), cloth);
  band.material.side = THREE.DoubleSide;
  g.add(band);
  const sun = new THREE.Mesh(new THREE.CircleGeometry(r * 0.15, 24), new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.7 }));
  sun.position.set(0, 0, r + 0.002);
  g.add(sun);
  const tails = [];
  for (const s of [-1, 1]) {
    const tail = new THREE.Mesh(new THREE.PlaneGeometry(r * 0.22, r * 1.1), cloth);
    tail.position.set(s * r * 0.15, -r * 0.45, -r - 0.01);
    tail.rotation.z = s * 0.25;
    g.add(tail);
    tails.push(tail);
  }
  g.position.set(c.x, y, c.z);
  model.worldToLocal(g.position);
  model.add(g);
  return tails;
}

// ceinture de bâtons de dynamite autour de la taille, avec un voyant rouge qui clignote
function addBelt(model) {
  const mid = sliceBox(model, 0.3, 0.55) || new THREE.Box3().setFromObject(model);
  const c = mid.getCenter(new THREE.Vector3());
  const r = Math.min(mid.max.x - mid.min.x, mid.max.z - mid.min.z) / 2 * 1.05 / model.getWorldScale(new THREE.Vector3()).x;
  const g = new THREE.Group();
  const stick = new THREE.MeshStandardMaterial({ color: '#b91c1c', roughness: 0.6 });
  const n = 9;
  const h = r * 0.9;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2;
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.14, r * 0.14, h, 10), stick);
    m.position.set(Math.sin(a) * r, 0, Math.cos(a) * r);
    m.castShadow = true;
    g.add(m);
  }
  const strap = new THREE.Mesh(new THREE.TorusGeometry(r * 1.02, r * 0.04, 6, 40), new THREE.MeshStandardMaterial({ color: '#3f2a14' }));
  strap.rotation.x = Math.PI / 2;
  g.add(strap);
  const box = new THREE.Mesh(new THREE.BoxGeometry(r * 0.5, r * 0.4, r * 0.18), new THREE.MeshStandardMaterial({ color: '#1f2937' }));
  box.position.set(0, 0, r * 1.15);
  g.add(box);
  const led = new THREE.Mesh(new THREE.SphereGeometry(r * 0.08, 10, 8), new THREE.MeshBasicMaterial({ color: '#ef4444' }));
  led.position.set(0, r * 0.08, r * 1.26);
  g.add(led);
  // fils rouge et bleu
  for (const [col, dx] of [['#ef4444', -1], ['#3b82f6', 1]]) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(dx * r * 0.15, -r * 0.1, r * 1.2),
      new THREE.Vector3(dx * r * 0.5, -r * 0.35, r * 1.15),
      new THREE.Vector3(dx * r * 0.8, -r * 0.1, r * 0.75),
    ]);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 12, r * 0.025, 6), new THREE.MeshStandardMaterial({ color: col })));
  }
  g.position.copy(c);
  model.worldToLocal(g.position);
  model.add(g);
  return led;
}

export function createKamikazeCinematic({ scene, camera, cell, cells, color = '#ef4444', skin, src, faceSrc, onBoom }) {
  const group = new THREE.Group();
  scene.add(group);
  const P = cellWorld(cell);
  const spots = cells.map((i) => cellWorld(i));
  // vers le centre du plateau : la caméra se place de ce côté
  const inward = new THREE.Vector3(-P.x, 0, -P.z).normalize();
  const side = new THREE.Vector3(inward.z, 0, -inward.x);

  const body = new THREE.Group();
  const model = skin && (src || skin.type === 'character') ? makeSkinModel({ skin, src, faceSrc, color }) : makePawn(color);
  if (skin?.type === 'character' && model.children[0]) model.children[0].visible = false; // socle
  model.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  body.add(model);
  body.scale.setScalar(1.6);
  body.position.copy(P);
  body.lookAt(P.clone().add(inward)); // face au centre du plateau, donc à la caméra
  group.add(body);
  const tails = addHeadband(model);
  const led = addBelt(model);
  // hauteur du joueur à l'écran : la caméra cadre en fonction (un pion est plus petit qu'un personnage)
  const bb = new THREE.Box3().setFromObject(body);
  const bh = Math.max(0.6, bb.max.y - bb.min.y);

  // cercles rouges sur les trois cases condamnées
  const rings = spots.map((s) => {
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.5, 40), new THREE.MeshBasicMaterial({ color: '#ef4444', transparent: true, opacity: 0, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.copy(s).setY(GROUND + 0.02);
    group.add(ring);
    return ring;
  });

  const flash = new THREE.PointLight('#ffb347', 0, 14, 1.4);
  flash.position.copy(P).setY(1.2);
  group.add(flash);

  // flammes lumineuses (mélange additif), le rouge extérieur reste opaque pour donner du volume
  const fireMat = (col) => new THREE.MeshBasicMaterial({
    color: col, transparent: true, opacity: 1, depthWrite: false,
    blending: col === '#dc2626' ? THREE.NormalBlending : THREE.AdditiveBlending,
  });
  const fire = [];
  const debris = [];
  const smoke = [];
  let wave = null;
  let boomed = false;
  let shake = 0;
  let last = 0;

  function explode() {
    boomed = true;
    body.visible = false;
    for (const r of rings) r.visible = false;
    flash.intensity = 60;
    shake = 0.35;
    spots.forEach((s, k) => {
      for (const [col, size, delay] of [['#fff7ae', 0.55, 0], ['#fb923c', 0.85, 0.05], ['#dc2626', 1.1, 0.12]]) {
        const m = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), fireMat(col));
        m.position.copy(s).setY(0.4);
        m.scale.setScalar(0.01);
        group.add(m);
        fire.push({ m, size: size * (k === 1 ? 1.25 : 1), delay: delay + Math.abs(k - 1) * 0.08, age: 0 });
      }
      // débris des bâtiments et de la case
      for (let i = 0; i < 16; i++) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.06 + Math.random() * 0.1, 0.06 + Math.random() * 0.1, 0.06 + Math.random() * 0.1),
          new THREE.MeshStandardMaterial({ color: ['#57534e', '#a8a29e', '#7c2d12', '#facc15'][i % 4] }));
        m.position.copy(s).setY(0.3);
        const a = Math.random() * Math.PI * 2;
        debris.push({ m, vel: new THREE.Vector3(Math.cos(a) * (1 + Math.random() * 2.5), 2.5 + Math.random() * 3.5, Math.sin(a) * (1 + Math.random() * 2.5)), spin: Math.random() * 10 });
        group.add(m);
      }
    });
    wave = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 48), new THREE.MeshBasicMaterial({ color: '#fde68a', transparent: true, opacity: 0.9, side: THREE.DoubleSide }));
    wave.rotation.x = -Math.PI / 2;
    wave.position.copy(P).setY(GROUND + 0.05);
    group.add(wave);
    onBoom?.();
  }

  function update(t) {
    const dt = Math.min(0.1, Math.max(0, t - last));
    last = t;

    if (!boomed) {
      // le voyant clignote de plus en plus vite
      const rate = 2 + (t / T_BOOM) ** 3 * 16;
      led.visible = Math.floor(t * rate) % 2 === 0;
      for (const r of rings) r.material.opacity = clamp01(t - 0.5) * (0.45 + Math.sin(t * rate * 1.5) * 0.35);
      // il tremble, puis lève les bras au ciel au dernier moment
      const nerv = clamp01((t - 1.5) / 2.5);
      body.rotation.z = Math.sin(t * 30) * 0.03 * nerv;
      body.position.y = P.y + (t > T_BOOM - 0.6 ? Math.sin((t - T_BOOM + 0.6) / 0.6 * Math.PI) * 0.35 : 0);
      for (const tail of tails) tail.rotation.x = Math.sin(t * 8 + tail.position.x * 40) * 0.25;
      if (t >= T_BOOM) explode();
    } else {
      const d = t - T_BOOM;
      flash.intensity = Math.max(0, 60 * (1 - d / 0.9));
      for (const f of fire) {
        const a = d - f.delay;
        if (a < 0) continue;
        f.m.scale.setScalar(Math.max(0.01, f.size * ease(clamp01(a / 0.45))));
        f.m.material.opacity = clamp01(1 - (a - 0.3) / 1.1);
        f.m.position.y += dt * 0.6;
        // les boules de feu laissent place à des colonnes de fumée
        if (!f.smoked && a > 0.5) {
          f.smoked = true;
          for (let i = 0; i < 3; i++) {
            const m = new THREE.Mesh(new THREE.SphereGeometry(0.3 + Math.random() * 0.25, 12, 10),
              new THREE.MeshStandardMaterial({ color: '#292524', transparent: true, opacity: 0.85, roughness: 1, depthWrite: false }));
            m.position.copy(f.m.position).add(new THREE.Vector3((Math.random() - 0.5) * 0.5, 0, (Math.random() - 0.5) * 0.5));
            smoke.push({ m, vy: 0.5 + Math.random() * 0.5 });
            group.add(m);
          }
        }
      }
      for (const p of debris) {
        p.vel.y -= dt * 9;
        p.m.position.addScaledVector(p.vel, dt);
        if (p.m.position.y < GROUND) { p.m.position.y = GROUND; p.vel.multiplyScalar(0.3); p.vel.y = Math.abs(p.vel.y) * 0.3; }
        p.m.rotation.x += dt * p.spin;
        p.m.rotation.z += dt * p.spin * 0.7;
      }
      for (const s of smoke) {
        s.m.position.y += dt * s.vy;
        s.m.scale.multiplyScalar(1 + dt * 0.35);
        s.m.material.opacity = Math.max(0, s.m.material.opacity - dt * 0.12);
      }
      if (wave) {
        const k = clamp01(d / 0.9);
        wave.scale.setScalar(0.2 + k * 4.5);
        wave.material.opacity = 0.9 * (1 - k);
      }
    }

    // caméra : plan large sur les trois cases, contre-plongée qui tourne autour du kamikaze, puis recul après l'explosion
    let pos;
    let look;
    if (t < 1.2) {
      const k = ease(clamp01(t / 1.2));
      pos = P.clone().add(inward.clone().multiplyScalar(6 - k * 1.5)).add(new THREE.Vector3(0, 5 - k * 1.5, 0));
      look = P.clone();
    } else if (!boomed) {
      const k = ease(clamp01((t - 1.2) / (T_BOOM - 1.2)));
      const ang = (k - 0.5) * 1.1;
      const dir = inward.clone().multiplyScalar(Math.cos(ang)).add(side.clone().multiplyScalar(Math.sin(ang)));
      pos = P.clone().add(dir.multiplyScalar(bh * (3.6 - k * 1.2))).add(new THREE.Vector3(0, bh * (0.45 + (1 - k) * 0.5), 0));
      look = P.clone().add(new THREE.Vector3(0, bh * 0.6, 0));
    } else {
      // le souffle repousse la caméra : recul immédiat, puis lent travelling arrière
      const k = ease(clamp01((t - T_BOOM) / 2.5));
      const kick = 1 - (1 - clamp01((t - T_BOOM) / 0.35)) ** 3;
      pos = P.clone().add(inward.clone().multiplyScalar(bh * 2.4 + kick * 2.2 + k * 3)).add(new THREE.Vector3(0, 0.6 + kick * 1 + k * 3, 0));
      look = P.clone().add(new THREE.Vector3(0, 0.6, 0));
    }
    shake *= 0.9;
    pos.add(new THREE.Vector3((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake));
    camera.position.copy(pos);
    camera.lookAt(look);
    return t >= KAMIKAZE_DURATION;
  }

  function dispose() {
    scene.remove(group);
    group.traverse((o) => {
      if (o.isMesh) {
        o.geometry.dispose();
        o.material.dispose();
      }
    });
  }

  return { update, dispose };
}
