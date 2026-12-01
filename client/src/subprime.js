// Cinématique de la crise des subprimes : soir d'orage à Wall Street, le graphique géant de la bourse
// s'effondre, des flèches rouges s'écrasent au sol et tous les joueurs pleurent sous la pluie.
import * as THREE from 'three';
import { playerModel } from './skin3d.js';

export const SUBPRIME_DURATION = 10.5;
export const T_CRASH = 3.4; // la courbe plonge
export const T_CRY = 5.6; // gros plan sur les joueurs en larmes
export const STRIKES = [1.2, 3.4, 6.3, 8.4]; // éclairs

const H = 1.15; // taille des joueurs
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const ease = (x) => (x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2);
const lerp = (a, b, k) => a + (b - a) * k;

function visibleBox(obj) {
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const walk = (o) => {
    if (!o.visible) return;
    if (o.isMesh) {
      o.geometry.computeBoundingBox();
      box.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld));
    }
    o.children.forEach(walk);
  };
  walk(obj);
  return box;
}

// joueur à taille humaine, pieds au sol
function figure(roomId, p) {
  const g = new THREE.Group();
  const m = playerModel(roomId, p);
  if (p?.skin?.type === 'character' && m.children[0]) m.children[0].visible = false;
  m.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  g.add(m);
  const box = visibleBox(m);
  const s = H / (box.max.y - box.min.y || 1);
  m.scale.multiplyScalar(s);
  m.position.y -= box.min.y * s;
  // yeux : à l'avant de la tête des personnages, sinon en haut de la boule du pion ; repérés dans le
  // repère de la tête (ou du modèle) pour que les larmes suivent quand elle se baisse
  const head = m.userData.head || null;
  const ref = head || m;
  g.updateMatrixWorld(true);
  const hb = visibleBox(head || m);
  const hw = hb.max.x - hb.min.x;
  const hh = hb.max.y - hb.min.y;
  const eyeY = head ? hb.min.y + hh * 0.55 : hb.min.y + hh * 0.8;
  const eyeZ = head ? hb.max.z : hb.max.z * 0.45;
  const spread = head ? hw * 0.2 : hw * 0.1;
  const eyes = [-1, 1].map((k) => ref.worldToLocal(new THREE.Vector3(k * spread, eyeY, eyeZ)));
  return { g, m, head, ref, eyes };
}

// ---------- le graphique de la bourse ----------
// la courbe monte gentiment, puis s'écrase ; `k` = avancement du tracé (0 → 1)
const CURVE = (() => {
  const pts = [];
  let v = 0.35;
  for (let i = 0; i <= 60; i++) {
    const x = i / 60;
    if (x < 0.62) v += 0.008 + Math.sin(i * 1.7) * 0.012;
    else v -= 0.035 + Math.sin(i * 2.3) * 0.01;
    pts.push([x, Math.max(0.03, v)]);
  }
  return pts;
})();

function drawChart(x, W, Hh, k, t) {
  x.fillStyle = '#05070d';
  x.fillRect(0, 0, W, Hh);
  // grille
  x.strokeStyle = 'rgba(80,120,160,.18)';
  x.lineWidth = 1;
  for (let i = 1; i < 10; i++) { x.beginPath(); x.moveTo((i * W) / 10, 0); x.lineTo((i * W) / 10, Hh); x.stroke(); }
  for (let i = 1; i < 6; i++) { x.beginPath(); x.moveTo(0, (i * Hh) / 6); x.lineTo(W, (i * Hh) / 6); x.stroke(); }
  const n = Math.max(2, Math.floor(k * CURVE.length));
  const pts = CURVE.slice(0, n);
  const last = pts[pts.length - 1];
  const falling = last[0] >= 0.62;
  const px = (p) => 40 + p[0] * (W - 80);
  const py = (p) => Hh - 60 - p[1] * (Hh - 160);
  // aire sous la courbe
  x.beginPath();
  x.moveTo(px(pts[0]), Hh - 60);
  for (const p of pts) x.lineTo(px(p), py(p));
  x.lineTo(px(last), Hh - 60);
  x.closePath();
  x.fillStyle = falling ? 'rgba(220,38,38,.22)' : 'rgba(34,197,94,.2)';
  x.fill();
  x.beginPath();
  pts.forEach((p, i) => (i ? x.lineTo(px(p), py(p)) : x.moveTo(px(p), py(p))));
  x.strokeStyle = falling ? '#ef4444' : '#22c55e';
  x.lineWidth = 7;
  x.shadowColor = x.strokeStyle;
  x.shadowBlur = 18;
  x.stroke();
  x.shadowBlur = 0;
  // titre et pourcentage
  x.font = '900 54px sans-serif';
  x.textAlign = 'left';
  x.fillStyle = '#e2e8f0';
  x.fillText('DOW JONES', 40, 70);
  const pct = falling ? -Math.round((last[0] - 0.62) / 0.38 * 87) : Math.round(last[0] * 14);
  x.textAlign = 'right';
  x.fillStyle = falling ? '#ef4444' : '#22c55e';
  const blink = falling && Math.floor(t * 4) % 2 === 0;
  if (!blink) x.fillText(`${pct > 0 ? '▲ +' : pct < 0 ? '▼ ' : ''}${pct} %`, W - 40, 70);
  // bandeau défilant en bas
  x.fillStyle = falling ? '#7f1d1d' : '#0f172a';
  x.fillRect(0, Hh - 44, W, 44);
  x.font = '800 26px monospace';
  x.textAlign = 'left';
  x.fillStyle = '#fde68a';
  const tape = falling
    ? 'LEHMAN ▼ 94 %   BANQUES ▼ 71 %   IMMOBILIER ▼ 63 %   PANIQUE ▲ 400 %   CAC 40 ▼ 52 %   '
    : 'IMMOBILIER ▲ 3 %   BANQUES ▲ 2 %   CRÉDITS ▲ 9 %   TOUT VA BIEN ▲ 100 %   ';
  const off = (t * 220) % (tape.length * 15.6);
  x.fillText(tape + tape + tape, 20 - off, Hh - 14);
}

// grande flèche rouge qui pique vers le sol
function makeArrow() {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: '#dc2626', emissive: '#7f1d1d', emissiveIntensity: 0.8, roughness: 0.4 });
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.6, 0.14), mat);
  shaft.position.y = 0.8;
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.7, 4), mat);
  tip.rotation.y = Math.PI / 4;
  tip.rotation.z = Math.PI;
  tip.position.y = -0.32;
  g.add(shaft, tip);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

// éclair : ligne brisée lumineuse du ciel jusqu'au sol
function makeBolt() {
  const pts = [];
  let x = 0;
  for (let y = 9; y >= 0; y -= 0.6) { pts.push(new THREE.Vector3(x, y, 0)); x += (Math.random() - 0.5) * 0.9; }
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  return new THREE.Line(geo, new THREE.LineBasicMaterial({ color: '#e0f2fe', transparent: true, opacity: 0 }));
}

function billTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const x = c.getContext('2d');
  x.fillStyle = '#86efac';
  x.fillRect(0, 0, 128, 64);
  x.strokeStyle = '#166534';
  x.lineWidth = 4;
  x.strokeRect(4, 4, 120, 56);
  x.fillStyle = '#166534';
  x.font = '900 34px sans-serif';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText('$', 64, 33);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createSubprime({ container, players, roomId }) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const sky = new THREE.Color('#141a26');
  scene.background = sky;
  scene.fog = new THREE.Fog('#141a26', 8, 26);
  const hemi = new THREE.HemisphereLight('#94a3b8', '#0b0f17', 0.7);
  scene.add(hemi);
  const moon = new THREE.DirectionalLight('#9fb4d8', 0.9);
  moon.position.set(-3, 7, 6);
  moon.castShadow = true;
  moon.shadow.mapSize.set(1024, 1024);
  Object.assign(moon.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6 });
  scene.add(moon);
  const lightning = new THREE.DirectionalLight('#e0f2fe', 0);
  lightning.position.set(2, 10, 4);
  scene.add(lightning);
  const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 80);
  // lumière douce de face, pour voir les visages en larmes
  const fill = new THREE.PointLight('#cbd5e1', 0, 8, 1.5);
  fill.position.set(0, 1.8, 3.4);
  scene.add(fill);
  const disposables = [];
  const track = (o) => { disposables.push(o); return o; };

  // sol mouillé et façades de Wall Street
  const ground = new THREE.Mesh(track(new THREE.PlaneGeometry(40, 40)), track(new THREE.MeshStandardMaterial({ color: '#1e2533', roughness: 0.25, metalness: 0.4 })));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
  const stone = track(new THREE.MeshStandardMaterial({ color: '#3a4252', roughness: 0.9 }));
  const facade = new THREE.Mesh(track(new THREE.BoxGeometry(16, 9, 1)), stone);
  facade.position.set(0, 4.5, -5.5);
  scene.add(facade);
  // colonnes de la Bourse
  const colGeo = track(new THREE.CylinderGeometry(0.28, 0.32, 5, 16));
  for (let i = -3; i <= 3; i++) {
    if (Math.abs(i) < 2) continue;
    const c = new THREE.Mesh(colGeo, stone);
    c.position.set(i * 1.6, 2.5, -4.6);
    c.castShadow = true;
    scene.add(c);
  }
  // l'écran géant au milieu de la façade
  const cv = document.createElement('canvas');
  cv.width = 1024;
  cv.height = 576;
  const ctx = cv.getContext('2d');
  const chartTex = track(new THREE.CanvasTexture(cv));
  chartTex.colorSpace = THREE.SRGBColorSpace;
  const screen = new THREE.Mesh(track(new THREE.PlaneGeometry(5.6, 3.15)), track(new THREE.MeshBasicMaterial({ map: chartTex, toneMapped: false })));
  screen.position.set(0, 3.4, -4.95);
  scene.add(screen);
  const frame = new THREE.Mesh(track(new THREE.BoxGeometry(5.9, 3.45, 0.12)), track(new THREE.MeshStandardMaterial({ color: '#111827', metalness: 0.6 })));
  frame.position.set(0, 3.4, -5.03);
  scene.add(frame);
  const screenGlow = new THREE.PointLight('#22c55e', 6, 9, 1.6);
  screenGlow.position.set(0, 3, -3.6);
  scene.add(screenGlow);

  // les joueurs, en rang devant la Bourse
  const list = players.slice(0, 8);
  const figs = list.map((p, i) => {
    const f = figure(roomId, p);
    const spread = Math.min(0.95, 5 / Math.max(1, list.length));
    f.g.position.set((i - (list.length - 1) / 2) * spread, 0, 0.6 + (i % 2) * 0.35);
    f.g.rotation.y = (Math.random() - 0.5) * 0.3;
    f.phase = Math.random() * 6;
    scene.add(f.g);
    return f;
  });

  // flèches rouges qui tombent du ciel
  const arrows = Array.from({ length: 5 }, (_, k) => {
    const a = makeArrow();
    a.position.set(-4 + k * 2 + (Math.random() - 0.5), 12, -2.5 + Math.random() * 1.5);
    a.rotation.z = (Math.random() - 0.5) * 0.4;
    a.userData = { at: T_CRASH + 0.15 + k * 0.28, landed: false };
    scene.add(a);
    return a;
  });

  // pluie
  const RAIN = 1400;
  const rainPos = new Float32Array(RAIN * 6);
  for (let i = 0; i < RAIN; i++) {
    const x = (Math.random() - 0.5) * 16, y = Math.random() * 10, z = -4 + Math.random() * 10;
    rainPos.set([x, y, z, x + 0.03, y - 0.35, z], i * 6);
  }
  const rainGeo = track(new THREE.BufferGeometry());
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  const rain = new THREE.LineSegments(rainGeo, track(new THREE.LineBasicMaterial({ color: '#9fb4d8', transparent: true, opacity: 0.35 })));
  scene.add(rain);

  const bolts = STRIKES.map((at, k) => {
    const b = makeBolt();
    b.position.set(k % 2 ? 4.5 : -5, 0, -3.5 - k * 0.5);
    scene.add(b);
    return { b, at };
  });

  // billets emportés par le vent
  const billMat = track(new THREE.MeshStandardMaterial({ map: track(billTexture()), side: THREE.DoubleSide, roughness: 0.8 }));
  const billGeo = track(new THREE.PlaneGeometry(0.26, 0.13));
  const bills = Array.from({ length: 40 }, () => {
    const m = new THREE.Mesh(billGeo, billMat);
    m.position.set((Math.random() - 0.5) * 8, 4 + Math.random() * 5, -2 + Math.random() * 4);
    m.userData = { spin: new THREE.Vector3(Math.random() * 4, Math.random() * 4, Math.random() * 4), drift: 0.6 + Math.random() };
    scene.add(m);
    return m;
  });

  // larmes : gouttes bleues qui coulent des yeux de chaque joueur
  const tearGeo = track(new THREE.SphereGeometry(0.038, 10, 8));
  const tearMat = track(new THREE.MeshBasicMaterial({ color: '#7dd3fc', transparent: true, opacity: 0.9 }));
  const tears = [];
  const dust = [];
  const dustMat = track(new THREE.MeshStandardMaterial({ color: '#64748b', transparent: true, opacity: 0.8, roughness: 1 }));
  const dustGeo = track(new THREE.SphereGeometry(0.1, 8, 6));

  const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
  let last = 0;
  let shake = 0;
  let tearClock = 0;

  function update(t) {
    const dt = Math.min(0.1, Math.max(0, t - last));
    last = t;

    drawChart(ctx, 1024, 576, clamp01(t / (T_CRASH + 0.4)), t);
    chartTex.needsUpdate = true;
    screenGlow.color.set(t > T_CRASH - 1 ? '#ef4444' : '#22c55e');

    // pluie qui tombe en boucle
    for (let i = 0; i < RAIN; i++) {
      let y = rainPos[i * 6 + 1] - dt * 14;
      if (y < 0) y += 10;
      rainPos[i * 6 + 1] = y;
      rainPos[i * 6 + 4] = y - 0.35;
    }
    rainGeo.attributes.position.needsUpdate = true;

    // éclairs : flash blanc qui baigne la scène
    let flash = 0;
    for (const { b, at } of bolts) {
      const d = t - at;
      const on = d > 0 && d < 0.35 && (d < 0.08 || (d > 0.14 && d < 0.22));
      b.material.opacity = on ? 1 : 0;
      if (d > 0 && d < 0.4) flash = Math.max(flash, 1 - d / 0.4);
    }
    lightning.intensity = flash * 5;
    scene.background.copy(sky).lerp(new THREE.Color('#cbd5e1'), flash * 0.5);
    if (flash > 0.8) shake = Math.max(shake, 0.06);

    // flèches qui s'écrasent
    for (const a of arrows) {
      const d = t - a.userData.at;
      if (d < 0) continue;
      const y = Math.max(0.5, 12 - d * d * 22);
      a.position.y = y;
      if (y <= 0.5 && !a.userData.landed) {
        a.userData.landed = true;
        shake = Math.max(shake, 0.12);
        for (let i = 0; i < 10; i++) {
          const m = new THREE.Mesh(dustGeo, dustMat);
          m.position.copy(a.position).setY(0.1);
          const ang = Math.random() * Math.PI * 2;
          dust.push({ m, vel: v3(Math.cos(ang) * 1.5, 0.6 + Math.random(), Math.sin(ang) * 1.5), life: 1 });
          scene.add(m);
        }
      }
    }
    for (const p of dust) {
      p.life -= dt;
      p.m.position.addScaledVector(p.vel, dt);
      p.vel.y -= dt * 1.5;
      p.m.scale.setScalar(1 + (1 - p.life) * 2);
      p.m.visible = p.life > 0;
    }

    // billets qui tourbillonnent et s'envolent
    for (const m of bills) {
      m.position.y -= dt * 0.45;
      m.position.x += dt * m.userData.drift * (t > T_CRASH ? 2.2 : 0.4);
      if (m.position.y < 0.05) m.position.y = 0.05;
      if (m.position.x > 7) m.position.x = -7;
      m.rotation.x += dt * m.userData.spin.x;
      m.rotation.y += dt * m.userData.spin.y;
    }

    // les joueurs : sereins, puis effondrés ; ils baissent la tête, tremblent et pleurent
    const sad = ease(clamp01((t - T_CRASH - 0.3) / 1.2));
    fill.intensity = 6 * clamp01((t - T_CRASH) / 1.5);
    tearClock += dt;
    for (const f of figs) {
      const sob = sad * Math.sin(t * 14 + f.phase) * 0.025;
      f.m.rotation.x = sad * 0.28;
      f.g.position.y = sad > 0 ? Math.abs(sob) * 0.6 : 0;
      f.m.rotation.z = sob;
      if (f.head) f.head.rotation.x = sad * 0.45;
      if (sad > 0.3 && tearClock > 0.07) {
        f.g.updateMatrixWorld(true);
        for (const eye of f.eyes) {
          const tear = new THREE.Mesh(tearGeo, tearMat);
          tear.position.copy(f.ref.localToWorld(eye.clone()));
          tear.scale.set(0.75, 1.4, 0.75); // en forme de goutte
          tears.push({ m: tear, vy: 0, life: 1.4 });
          scene.add(tear);
        }
      }
    }
    if (tearClock > 0.07) tearClock = 0;
    for (const tr of tears) {
      tr.life -= dt;
      tr.vy -= dt * 2.4;
      tr.m.position.y = Math.max(0.02, tr.m.position.y + tr.vy * dt);
      tr.m.position.z += dt * 0.05;
      tr.m.visible = tr.life > 0;
    }
    // on ne garde pas les larmes déjà séchées
    for (let i = tears.length - 1; i >= 0; i--) if (tears[i].life <= 0) { scene.remove(tears[i].m); tears.splice(i, 1); }

    // caméra : l'écran de la Bourse, plongée sur le krach, puis gros plan sur les joueurs en larmes
    let pos, look;
    if (t < T_CRASH + 0.8) {
      const k = ease(clamp01(t / (T_CRASH + 0.8)));
      pos = v3(lerp(-1.2, 0.6, k), lerp(2.6, 2.2, k), lerp(4.5, 3.2, k));
      look = v3(0, 3.2, -4.9);
    } else if (t < T_CRY) {
      const k = ease(clamp01((t - T_CRASH - 0.8) / (T_CRY - T_CRASH - 0.8)));
      pos = v3(lerp(0.6, 0, k), lerp(2.2, 1.6, k), lerp(3.2, 5.2, k));
      look = v3(0, lerp(3.2, 1.2, k), lerp(-4.9, 0, k));
    } else {
      const k = ease(clamp01((t - T_CRY) / (SUBPRIME_DURATION - T_CRY)));
      pos = v3(lerp(0, 0.4, k), lerp(1.6, 1.15, k), lerp(5.2, 3.2, k));
      look = v3(0, 0.85, 0.6);
    }
    shake *= 0.9;
    pos.add(v3((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake, 0));
    camera.position.copy(pos);
    camera.lookAt(look);
    renderer.render(scene, camera);
  }

  function resize(w, h) {
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  function dispose() {
    for (const d of disposables) d.dispose?.();
    scene.traverse((o) => { if (o.isMesh && !disposables.includes(o.geometry)) o.geometry?.dispose?.(); });
    renderer.dispose();
    renderer.domElement.remove();
  }

  return { update, resize, dispose };
}
