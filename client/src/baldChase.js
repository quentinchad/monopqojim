// Cinématique de la carte « chauves » : le joueur se promène dans une rue ensoleillée, une bande de chauves
// sort en trombe du salon de coiffure, le prend en chasse, le plaque dans un nuage de bagarre et repart
// avec son argent pour payer le coiffeur.
import * as THREE from 'three';
import { playerModel, makeSkinModel } from './skin3d.js';
import { DEFAULT_CHARACTER } from '../../shared/characters.js';

export const BALD_DURATION = 10.5;
export const T_OUT = 1.6; // les chauves sortent du salon
export const T_CATCH = 6.2; // plaquage
export const T_AFTER = 7.8; // le nuage se dissipe

// avec l'argent volé, chacun s'offre une coupe : ils repartent tous chevelus
const NEW_HAIR = [
  { hair: 'quiff', hairColor: '#1c1410' },
  { hair: 'swoop', hairColor: '#f2cf7a' },
  { hair: 'long', hairColor: '#7c2d12' },
  { hair: 'curly', hairColor: '#111827' },
  { hair: 'messy', hairColor: '#a16207' },
];

// le chauve : crâne dégarni, couronne de cheveux gris, barbe de trois jours, chemise bleu ciel et sourire carnassier
export const BALD_GUY = {
  ...DEFAULT_CHARACTER,
  build: 'normal', height: 1, skin: '#c48a63', eyes: '#3d2616',
  hair: 'crown', hairColor: '#77716a', beard: 'stubble', beardColor: '#7d766e',
  top: 'shirt', topColor: '#a9c1dd', topColor2: '#dbe7f3', pants: '#3f3f46', shoes: '#1f2937',
  extras: ['evil'],
};

const H = 1.1; // taille des personnages
const N_BALD = 5;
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

// personnage à taille humaine, pieds au sol, sans le socle du pion
function figure(model, isCharacter) {
  const g = new THREE.Group();
  g.rotation.order = 'YXZ'; // tourner d'abord, puis se pencher dans le sens de la course
  if (isCharacter && model.children[0]) model.children[0].visible = false;
  model.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  g.add(model);
  const box = visibleBox(model);
  const s = H / (box.max.y - box.min.y || 1);
  model.scale.multiplyScalar(s);
  model.position.y -= box.min.y * s;
  const head = model.userData.head || null;
  // sommet du crâne, dans le repère de la tête (pour y faire briller le soleil)
  let crown = null;
  if (head) {
    const hb = visibleBox(head);
    crown = head.worldToLocal(new THREE.Vector3((hb.min.x + hb.max.x) / 2, hb.max.y, (hb.min.z + hb.max.z) / 2 + (hb.max.z - hb.min.z) * 0.15));
  }
  return { g, m: model, head, crown, arms: model.userData.arms || null };
}

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// poteau de barbier : spirale rouge, blanche et bleue qui tourne
function barberPoleTexture() {
  const t = canvasTex(128, 256, (x, w, h) => {
    x.fillStyle = '#ffffff';
    x.fillRect(0, 0, w, h);
    for (let k = -4; k < 8; k++) {
      x.fillStyle = k % 2 ? '#dc2626' : '#1d4ed8';
      x.beginPath();
      const y = k * 48;
      x.moveTo(0, y); x.lineTo(w, y - 64); x.lineTo(w, y - 40); x.lineTo(0, y + 24);
      x.fill();
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function signTexture(text, bg, fg) {
  return canvasTex(512, 128, (x, w, h) => {
    x.fillStyle = bg;
    x.fillRect(0, 0, w, h);
    x.strokeStyle = fg;
    x.lineWidth = 8;
    x.strokeRect(8, 8, w - 16, h - 16);
    x.fillStyle = fg;
    x.font = '900 56px Georgia, serif';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText(text, w / 2, h / 2 + 4);
  });
}

// étincelle sur les crânes au soleil
function sparkleTexture() {
  return canvasTex(64, 64, (x) => {
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 30);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(255,255,240,.8)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, 64, 64);
    x.fillStyle = '#fff';
    x.fillRect(30, 2, 4, 60);
    x.fillRect(2, 30, 60, 4);
  });
}

function billTexture() {
  return canvasTex(128, 64, (x) => {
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
  });
}

export function createBaldChase({ container, victim, roomId }) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#8ecdf5');
  scene.fog = new THREE.Fog('#8ecdf5', 14, 34);
  scene.add(new THREE.HemisphereLight('#e0f2fe', '#a8a29e', 1.1));
  const sun = new THREE.DirectionalLight('#fff7e0', 2.2);
  sun.position.set(-4, 9, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 8, bottom: -8 });
  scene.add(sun);
  scene.add(sun.target);
  const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 90);
  const disposables = [];
  const track = (o) => { disposables.push(o); return o; };
  const std = (color, extra = {}) => track(new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...extra }));
  const box = (w, h, d, mat, x, y, z) => {
    const m = new THREE.Mesh(track(new THREE.BoxGeometry(w, h, d)), mat);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    scene.add(m);
    return m;
  };

  // la rue : chaussée, trottoir, façades de boutiques
  const road = new THREE.Mesh(track(new THREE.PlaneGeometry(60, 30)), std('#57534e', { roughness: 0.95 }));
  road.rotation.x = -Math.PI / 2;
  road.receiveShadow = true;
  scene.add(road);
  for (let x = -24; x < 30; x += 3) box(1.4, 0.01, 0.12, std('#fafaf9'), x, 0.006, 1.6); // marquage au sol
  box(60, 0.12, 2.6, std('#d6d3d1'), 2, 0.06, -1.6); // trottoir
  const facadeColors = ['#fde68a', '#fca5a5', '#bfdbfe', '#c4b5fd', '#bbf7d0', '#fed7aa'];
  for (let k = 0; k < 10; k++) {
    const x = -14 + k * 3.6;
    if (Math.abs(x - -1.4) < 1) continue; // place du salon de coiffure
    box(3.5, 4 + (k % 3) * 0.8, 1, std(facadeColors[k % facadeColors.length]), x, 2 + (k % 3) * 0.4, -3.4);
    box(1.6, 1.2, 0.05, std('#1e3a5f', { roughness: 0.2, metalness: 0.4 }), x - 0.5, 1.2, -2.88); // vitrine
  }
  // le salon de coiffure
  const shopX = -1.4;
  box(3.6, 4.4, 1, std('#f5f5f4'), shopX, 2.2, -3.4);
  const sign = new THREE.Mesh(track(new THREE.PlaneGeometry(3, 0.75)), track(new THREE.MeshStandardMaterial({ map: track(signTexture('COIFFEUR', '#1e3a8a', '#fde68a')) })));
  sign.position.set(shopX, 3.4, -2.88);
  scene.add(sign);
  const door = box(1.1, 2, 0.08, std('#7c2d12'), shopX, 1.0, -2.86);
  box(1.1, 2, 0.02, std('#0c0a09'), shopX, 1.0, -2.89).castShadow = false; // l'embrasure sombre derrière la porte
  const poleTex = track(barberPoleTexture());
  const pole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.12, 0.12, 1.1, 24)), track(new THREE.MeshStandardMaterial({ map: poleTex, roughness: 0.3 })));
  pole.position.set(shopX + 1.05, 1.7, -2.75);
  scene.add(pole);
  for (const y of [1.12, 2.28]) {
    const cap = new THREE.Mesh(track(new THREE.SphereGeometry(0.15, 16, 10)), std('#d4af37', { metalness: 0.8, roughness: 0.3 }));
    cap.position.set(shopX + 1.05, y, -2.75);
    scene.add(cap);
  }

  // la victime
  const vModel = playerModel(roomId, victim);
  const V = figure(vModel, victim?.skin?.type === 'character');
  scene.add(V.g);

  // les chauves, tous taillés sur le même modèle (avec de petites variations de taille)
  const sparkTex = track(sparkleTexture());
  const balds = Array.from({ length: N_BALD }, (_, i) => {
    const model = makeSkinModel({ skin: { type: 'character', char: { ...BALD_GUY, height: 0.94 + (i % 3) * 0.05 } }, color: '#a9c1dd' });
    const f = figure(model, true);
    f.g.visible = false;
    f.out = T_OUT + i * 0.22; // ils sortent l'un après l'autre
    f.lane = (i % 2 ? -1 : 1) * (0.25 + (i % 3) * 0.2);
    f.lag = 1.2 + i * 0.55;
    f.phase = i * 1.3;
    // reflet du soleil sur le crâne
    const spark = new THREE.Sprite(track(new THREE.SpriteMaterial({ map: sparkTex, transparent: true, depthWrite: false })));
    spark.scale.setScalar(0.2);
    scene.add(spark);
    f.spark = spark;
    scene.add(f.g);
    // le même, sorti de chez le coiffeur avec une chevelure flambant neuve
    const alt = figure(makeSkinModel({ skin: { type: 'character', char: { ...BALD_GUY, height: 0.94 + (i % 3) * 0.05, ...NEW_HAIR[i % NEW_HAIR.length] } }, color: '#a9c1dd' }), true);
    alt.g.visible = false;
    alt.phase = f.phase;
    scene.add(alt.g);
    f.alt = alt;
    return f;
  });

  // points d'exclamation au-dessus des chauves quand ils repèrent leur proie
  const bang = new THREE.Sprite(track(new THREE.SpriteMaterial({
    map: track(canvasTex(64, 64, (x) => { x.fillStyle = '#ef4444'; x.font = '900 60px sans-serif'; x.textAlign = 'center'; x.fillText('!', 32, 56); })),
    transparent: true, depthWrite: false,
  })));
  bang.scale.setScalar(0.45);
  bang.visible = false;
  scene.add(bang);

  // nuage de bagarre et billets qui volent
  const cloud = new THREE.Group();
  scene.add(cloud);
  const puffMat = std('#f5f5f4', { roughness: 1 });
  const puffs = Array.from({ length: 16 }, () => {
    const m = new THREE.Mesh(track(new THREE.SphereGeometry(0.35 + Math.random() * 0.25, 14, 10)), puffMat);
    m.userData.base = new THREE.Vector3((Math.random() - 0.5) * 1.6, 0.35 + Math.random() * 0.9, (Math.random() - 0.5) * 1);
    cloud.add(m);
    return m;
  });
  const starMat = std('#fde047', { emissive: '#facc15', emissiveIntensity: 0.6 });
  const stars = Array.from({ length: 6 }, () => {
    const m = new THREE.Mesh(track(new THREE.OctahedronGeometry(0.12)), starMat);
    cloud.add(m);
    return m;
  });
  const fists = Array.from({ length: 4 }, () => {
    const m = new THREE.Mesh(track(new THREE.SphereGeometry(0.1, 10, 8)), std(BALD_GUY.skin));
    cloud.add(m);
    return m;
  });
  cloud.visible = false;
  const billMat = track(new THREE.MeshStandardMaterial({ map: track(billTexture()), side: THREE.DoubleSide }));
  const flying = Array.from({ length: 22 }, () => {
    const m = new THREE.Mesh(track(new THREE.PlaneGeometry(0.22, 0.11)), billMat);
    m.visible = false;
    m.userData = { vel: new THREE.Vector3(), spin: new THREE.Vector3(Math.random() * 8, Math.random() * 8, Math.random() * 8) };
    scene.add(m);
    return m;
  });

  // trajet de la victime : promenade, puis fuite vers la droite jusqu'au plaquage
  const victimX = (t) => (t < T_OUT ? lerp(-6, -3.6, t / T_OUT) : t < T_CATCH ? -3.6 + (t - T_OUT) * 2.3 : -3.6 + (T_CATCH - T_OUT) * 2.3);
  const catchX = victimX(T_CATCH);
  const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
  let last = 0;
  let billsOut = false;
  let shake = 0;

  function swingArms(f, t, speed, amp) {
    if (!f.arms) return;
    const s = Math.sin(t * speed + (f.phase || 0)) * amp;
    if (f.arms.right) f.arms.right.rotation.x = s;
    if (f.arms.left) f.arms.left.rotation.x = -s;
  }

  function update(t) {
    const dt = Math.min(0.1, Math.max(0, t - last));
    last = t;
    poleTex.offset.y = (t * 0.6) % 1;

    // la victime
    const vx = victimX(t);
    const running = t >= T_OUT && t < T_CATCH;
    if (t < T_CATCH) {
      V.g.position.set(vx, (running ? Math.abs(Math.sin(t * 14)) * 0.08 : Math.abs(Math.sin(t * 7)) * 0.02), running ? 0.2 : 0);
      V.g.rotation.set(running ? 0.18 : 0, Math.PI / 2, 0); // de profil, penché en avant quand il court
      // il se retourne en entendant les chauves
      if (V.head) V.head.rotation.y = t > T_OUT - 0.2 && t < T_OUT + 0.6 ? -1.3 : 0;
      swingArms(V, t, running ? 16 : 7, running ? 1.1 : 0.35);
    } else if (t >= T_AFTER) {
      // KO, étendu par terre
      V.g.position.set(catchX, 0.12, 0.25);
      V.g.rotation.set(-Math.PI / 2, Math.PI / 2, 0); // sur le dos
      if (V.arms?.right) V.arms.right.rotation.x = 0;
      if (V.arms?.left) V.arms.left.rotation.x = 0;
    }
    V.g.visible = t < T_CATCH || t >= T_AFTER;

    // les chauves : sortie du salon, course-poursuite, mêlée, puis ils repartent… chevelus
    for (const f of balds) {
      const p = f.g.position;
      f.alt.g.visible = t >= T_AFTER;
      if (t < f.out) { f.g.visible = false; f.spark.visible = false; continue; }
      f.g.visible = t < T_CATCH;
      if (t < T_CATCH) {
        const k = clamp01((t - f.out) / 0.5);
        // ils sortent par la porte puis rattrapent la victime en file
        const chaseX = Math.min(vx - 0.5, lerp(vx - f.lag - 1.5, vx - 0.55 - Math.abs(f.lane) * 0.4, ease(clamp01((t - f.out) / (T_CATCH - f.out)))));
        p.set(k < 1 ? shopX : chaseX, Math.abs(Math.sin(t * 15 + f.phase)) * 0.09, k < 1 ? lerp(-2.7, f.lane, k) : f.lane);
        f.g.rotation.set(k < 1 ? 0 : 0.2, k < 1 ? 0 : Math.PI / 2, 0);
        swingArms(f, t, 16, 1.2);
      } else if (t >= T_AFTER) {
        // ils s'éloignent en se recoiffant fièrement, une main dans leurs nouveaux cheveux
        const a = f.alt;
        const k = clamp01((t - T_AFTER) / (BALD_DURATION - T_AFTER));
        a.g.position.set(catchX - 0.6 - k * 4.5 - Math.abs(f.lane), Math.abs(Math.sin(t * 7 + f.phase)) * 0.03, f.lane * 1.3);
        a.g.rotation.set(0, -Math.PI / 2, 0);
        swingArms(a, t, 7, 0.3);
        if (a.arms?.right) a.arms.right.rotation.x = -2.6 + Math.sin(t * 5 + f.phase) * 0.15;
      }
      // reflet qui scintille sur le crâne
      if (f.crown && f.g.visible) {
        f.head.updateWorldMatrix(true, false);
        const top = f.head.localToWorld(f.crown.clone());
        f.spark.position.copy(top);
        f.spark.visible = true;
        f.spark.material.opacity = 0.35 + 0.65 * Math.max(0, Math.sin(t * 6 + f.phase * 2));
        f.spark.material.rotation = t * 2;
      } else f.spark.visible = false;
    }

    // « ! » au-dessus du premier chauve qui sort
    bang.visible = t > T_OUT && t < T_OUT + 1.1;
    if (bang.visible) bang.position.set(shopX, H + 0.55 + Math.sin(t * 20) * 0.03, -1.6);
    door.rotation.y = t > T_OUT - 0.1 ? -Math.min(1.6, (t - T_OUT + 0.1) * 8) : 0;
    door.position.x = shopX - (door.rotation.y ? 0.5 - Math.cos(door.rotation.y) * 0.55 : 0);
    door.position.z = -2.86 + (door.rotation.y ? -Math.sin(door.rotation.y) * 0.55 : 0);

    // la mêlée : nuage, étoiles, poings, et les billets qui s'envolent
    cloud.visible = t >= T_CATCH && t < T_AFTER;
    if (cloud.visible) {
      cloud.position.set(catchX - 0.4, 0, 0.1);
      const d = t - T_CATCH;
      cloud.scale.setScalar(Math.min(1, d * 5) * (t > T_AFTER - 0.3 ? (T_AFTER - t) / 0.3 : 1));
      puffs.forEach((m, i) => {
        m.position.copy(m.userData.base).add(v3(Math.sin(t * 25 + i) * 0.08, Math.cos(t * 21 + i * 2) * 0.08, 0));
      });
      stars.forEach((m, i) => {
        const a = t * 6 + (i / stars.length) * Math.PI * 2;
        m.position.set(Math.cos(a) * 1.1, 1.5 + Math.sin(a * 2) * 0.1, Math.sin(a) * 0.5);
        m.rotation.y = t * 8;
      });
      fists.forEach((m, i) => {
        const a = t * 30 + i * 1.7;
        m.position.set(Math.cos(i * 1.6) * 0.9, 0.7 + (i % 2) * 0.4, 0.55 + Math.max(0, Math.sin(a)) * 0.3);
      });
      shake = Math.max(shake, 0.05);
      if (!billsOut) {
        billsOut = true;
        for (const b of flying) {
          b.visible = true;
          b.position.set(catchX - 0.4, 1, 0.2);
          b.userData.vel.set((Math.random() - 0.5) * 3, 3 + Math.random() * 3, (Math.random() - 0.5) * 2);
        }
      }
    }
    for (const b of flying) {
      if (!b.visible) continue;
      b.userData.vel.y -= dt * 3.5;
      b.userData.vel.multiplyScalar(0.985);
      b.position.addScaledVector(b.userData.vel, dt);
      if (b.position.y < 0.02) { b.position.y = 0.02; b.userData.vel.set(0, 0, 0); }
      else {
        b.rotation.x += dt * b.userData.spin.x;
        b.rotation.y += dt * b.userData.spin.y;
      }
    }

    // caméra : travelling latéral sur la promenade et la course, puis plan sur la mêlée et le départ des chauves
    let pos, look;
    if (t < T_OUT + 0.8) {
      const k = ease(clamp01(t / (T_OUT + 0.8)));
      pos = v3(lerp(-5.5, -2.6, k), 1.4, 4.6);
      look = v3(lerp(-5, -2.2, k), 1, -0.6);
    } else if (t < T_CATCH) {
      // plan de profil : la meute à gauche, la victime à droite
      pos = v3(vx - 1.1, 1.1, 4.6);
      look = v3(vx - 1.1, 0.7, 0);
    } else if (t < T_AFTER) {
      // la mêlée, en entier dans le cadre
      pos = v3(catchX - 0.4, 1.7, 6.4);
      look = v3(catchX - 0.4, 0.9, 0);
    } else {
      // la victime KO au premier plan, les chauves qui repartent vers le salon
      const k = ease(clamp01((t - T_AFTER) / (BALD_DURATION - T_AFTER)));
      pos = v3(catchX - 0.6 - k * 1.8, 1.5 + k * 0.4, 5.6 + k * 0.8);
      look = v3(catchX - 1.4 - k * 2.2, 0.5, 0);
    }
    shake *= 0.88;
    pos.add(v3((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake, 0));
    sun.target.position.set(pos.x, 0, 0);
    sun.position.set(pos.x - 4, 9, 6);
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
    renderer.dispose();
    renderer.domElement.remove();
  }

  return { update, resize, dispose };
}
