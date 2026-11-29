// DOMI · Mascota de cristal en 3D (three.js)
// Carga el modelo (hormiga de vidrio), le da materiales de cristal iridiscente
// y la anima: flota, parpadea, mueve las antenas, sigue el cursor y gira al tocarla.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const b64ToBuf = b64 => { const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u.buffer; };

function webglOK() {
  try { const c = document.createElement('canvas'); return !!(window.WebGL2RenderingContext && c.getContext('webgl2')); } catch (e) { return false; }
}

async function mount(container, opts = {}) {
  if (!webglOK()) throw new Error('sin WebGL2');
  const glb = opts.glb || window.DOMI_ANT_GLB;
  if (!glb) throw new Error('sin modelo');
  const reduced = !!opts.reduced;
  const W = () => Math.max(120, container.clientWidth), H = () => Math.round(W() * 1.02);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(W(), H());
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.9;

  // Luces DOMI: verde fósforo arriba a la derecha (como la luz de la portada), azul eléctrico abajo
  const green = new THREE.PointLight(0x3bff8a, 18, 12); green.position.set(2.6, 2.4, 1.2); scene.add(green);
  const blue = new THREE.PointLight(0x3d6bff, 16, 12); blue.position.set(-2.2, -1.6, 2.2); scene.add(blue);
  const key = new THREE.DirectionalLight(0xffffff, 1.4); key.position.set(-1.5, 2.5, 4); scene.add(key);
  scene.add(new THREE.AmbientLight(0x223355, 0.6));

  const camera = new THREE.PerspectiveCamera(28, W() / H(), 0.1, 50);
  camera.position.set(0, 0.05, 6.6);

  const gltf = await new Promise((res, rej) => new GLTFLoader().parse(b64ToBuf(glb), '', res, rej));
  const src = gltf.scene;

  // Materiales
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0x8fb8ff, transmission: 1, thickness: 1.1, roughness: 0.03, ior: 1.42,
    iridescence: 1, iridescenceIOR: 1.35, iridescenceThicknessRange: [120, 700],
    clearcoat: 1, clearcoatRoughness: 0.03, attenuationColor: new THREE.Color(0x3d6bff), attenuationDistance: 2.2,
    specularIntensity: 1, envMapIntensity: 1.4, transparent: true
  });
  // Aros y antenas: cristal sin transmisión para que se vean también dentro del cuerpo de vidrio
  const rimGlass = new THREE.MeshPhysicalMaterial({ color: 0x9fe6ff, roughness: 0.05, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.03, iridescence: 1, iridescenceIOR: 1.4, iridescenceThicknessRange: [150, 650], transparent: true, opacity: 0.78, emissive: 0x1a5cff, emissiveIntensity: 0.35, envMapIntensity: 1.6, depthWrite: false });
  const core = new THREE.MeshPhysicalMaterial({ color: 0x050d2e, roughness: 0.3, metalness: 0.2, emissive: 0x0a1a5c, emissiveIntensity: 0.45, transparent: true, opacity: 0.82 });
  const eyeWhite = new THREE.MeshPhysicalMaterial({ color: 0xf6f8ff, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.05 });
  const pupilMat = new THREE.MeshPhysicalMaterial({ color: 0x020306, roughness: 0.1, clearcoat: 1 });
  const catchMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const markMat = new THREE.MeshPhysicalMaterial({ color: 0x18e86a, emissive: 0x3bff8a, emissiveIntensity: 1.8, roughness: 0.08, clearcoat: 1, transparent: true, opacity: 0.92 });

  const norm = s => String(s || '').replace(/[_\s]+/g, ' ').trim().toLowerCase();
  const pick = name => { let f = null; const n = norm(name); src.traverse(o => { if (!f && o.isMesh && (norm(o.name) === n || norm(o.parent && o.parent.name) === n)) f = o; }); if (!f) throw new Error('Falta la pieza «' + name + '» en el modelo'); return f; };
  // El modelo viene con Z hacia arriba (Blender); se pasa a Y hacia arriba y se recalculan normales
  const prep = (mesh, mat) => { const g = mesh.geometry.clone(); g.rotateX(-Math.PI / 2); g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); m.renderOrder = mat.transparent ? 2 : 1; return m; };
  // Pivote en un punto: la pieza gira o escala desde ahí
  const pivot = (obj, at) => { const p = new THREE.Group(); p.position.copy(at); obj.geometry.translate(-at.x, -at.y, -at.z); p.add(obj); return p; };
  const center = obj => { obj.geometry.computeBoundingBox(); return obj.geometry.boundingBox.getCenter(new THREE.Vector3()); };

  const root = new THREE.Group(); scene.add(root);
  const body = prep(pick('Main translucent glass body'), glass);
  const inner = prep(pick('Blue inner core'), core);
  root.add(inner, body);
  // Lentes: en el modelo quedan medio hundidos en la cabeza; se adelantan para que se vean completos
  ['Glasses bridge', 'Left transparent spectacle rim', 'Right transparent spectacle rim'].forEach(n => { const m = prep(pick(n), rimGlass); m.geometry.translate(0, 0, 0.24); m.renderOrder = 3; root.add(m); });

  const eyes = ['Left', 'Right'].map(side => {
    const white = prep(pick(`${side} white eyeball`), eyeWhite);
    const c = center(white);
    const grp = pivot(white, c);
    const pupil = prep(pick(`${side} black pupil`), pupilMat), glint = prep(pick(`${side} eye catchlight`), catchMat);
    pupil.geometry.translate(-c.x, -c.y, -c.z); glint.geometry.translate(-c.x, -c.y, -c.z);
    const look = new THREE.Group(); look.add(pupil, glint); grp.add(look);
    root.add(grp);
    return { grp, look };
  });

  const antennas = ['Left', 'Right'].map((side, i) => {
    const stem = prep(pick(`${side} curved glass antenna`), rimGlass), tip = prep(pick(`${side} antenna tip`), rimGlass);
    // Pivote en la base (punto más bajo de la antena)
    const pos = stem.geometry.attributes.position; let base = new THREE.Vector3(0, Infinity, 0);
    for (let k = 0; k < pos.count; k++) { const y = pos.getY(k); if (y < base.y) base.set(pos.getX(k), y, pos.getZ(k)); }
    const g = pivot(stem, base); tip.geometry.translate(-base.x, -base.y, -base.z); g.add(tip); root.add(g);
    return { g, phase: i * 1.7 };
  });

  // Marca verde de la frente (triángulo de cristal, como en el render)
  const bb = new THREE.Box3().setFromObject(body);
  const mark = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.34, 3, 1), markMat);
  mark.rotation.set(Math.PI + 0.35, Math.PI / 6, 0);
  mark.position.set(0, bb.max.y - 0.16, bb.max.z * 0.5); mark.renderOrder = 3;
  root.add(mark);

  // Boca sonriente: una línea curva que sigue la superficie de la cabeza, debajo de los lentes
  const hc = bb.getCenter(new THREE.Vector3()), hr = (bb.max.x - bb.min.x) / 2;
  const smile = [];
  for (let i = 0; i <= 16; i++) {
    const u = i / 16 * 2 - 1, x = u * 0.24, y = hc.y - 0.47 - 0.085 * (1 - u * u) + 0.012 * u * u;
    const z = hc.z + Math.sqrt(Math.max(0, hr * hr - x * x - (y - hc.y) * (y - hc.y))) + 0.012;
    smile.push(new THREE.Vector3(x, y, z));
  }
  const mouthMat = new THREE.MeshPhysicalMaterial({ color: 0x03060f, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05 });
  const mouth = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(smile), 48, 0.026, 10, false), mouthMat);
  const capGeo = new THREE.SphereGeometry(0.026, 12, 10);
  [smile[0], smile[smile.length - 1]].forEach(pt => { const cap = new THREE.Mesh(capGeo, mouthMat); cap.position.copy(pt); mouth.add(cap.clone()); });
  mouth.children.forEach((cap, k) => cap.position.copy(k ? smile[smile.length - 1] : smile[0]));
  mouth.renderOrder = 3; root.add(mouth);

  // Centrar el modelo en cuadro
  const box = new THREE.Box3().setFromObject(root), mid = box.getCenter(new THREE.Vector3());
  root.children.forEach(o => o.position.sub(mid));
  const holder = new THREE.Group(); root.scale.set(1.12, 0.96, 1); holder.add(root); scene.add(holder);

  container.appendChild(renderer.domElement);
  renderer.domElement.style.cssText = 'display:block;width:100%;height:auto;touch-action:manipulation';

  // Interacción
  const ptr = { x: 0, y: 0, on: false }; let spinAt = -10, blinkAt = 1.2, blinkStart = -10, raf = 0, last = performance.now(), t = 0, alive = true;
  const stage = opts.stage || container;
  const onMove = e => { const r = container.getBoundingClientRect(); ptr.x = Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / (r.width * 1.4))); ptr.y = Math.max(-1, Math.min(1, (e.clientY - (r.top + r.height / 2)) / (r.height * 1.4))); ptr.on = true; };
  const onLeave = () => { ptr.on = false; };
  const onClick = () => { spinAt = t; };
  stage.addEventListener('pointermove', onMove); stage.addEventListener('pointerleave', onLeave); container.addEventListener('click', onClick);
  const onResize = () => { renderer.setSize(W(), H()); camera.aspect = W() / H(); camera.updateProjectionMatrix(); };
  window.addEventListener('resize', onResize);

  const ease = u => u * u * (3 - 2 * u);
  let gx = 0, gy = 0, yaw = 0, pitch = 0;
  const frame = now => {
    if (!alive) return;
    if (!container.isConnected) return destroy();
    const dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt;
    const live = !reduced;
    // Mirada y giro siguen al cursor; sin cursor, un vaivén lento
    const tx = ptr.on ? ptr.x : Math.sin(t * 0.55) * 0.45, ty = ptr.on ? ptr.y : Math.sin(t * 0.37) * 0.15;
    gx += (tx - gx) * 0.08; gy += (ty - gy) * 0.08;
    yaw += ((ptr.on ? ptr.x * 0.55 : Math.sin(t * 0.5) * 0.28) - yaw) * 0.06;
    pitch += ((ptr.on ? ptr.y * 0.3 : 0) - pitch) * 0.06;
    let spin = 0, hop = 0; const s = (t - spinAt) / 0.9;
    if (s >= 0 && s < 1) { spin = Math.PI * 2 * ease(s); hop = Math.sin(Math.PI * s) * 0.35; }
    holder.rotation.set(pitch, yaw + spin, live ? Math.sin(t * 1.2) * 0.03 : 0);
    holder.position.y = (live ? Math.sin(t * 1.85) * 0.07 : 0) + hop;
    // Pupilas
    eyes.forEach(e => { e.look.position.set(gx * 0.07, -gy * 0.06, 0); });
    // Parpadeo (a veces doble)
    if (live && t > blinkAt) { blinkStart = t; blinkAt = t + (Math.random() < 0.25 ? 0.3 : 2.6 + Math.random() * 3.2); }
    const bu = (t - blinkStart) / 0.17, bl = live && bu >= 0 && bu < 1 ? Math.sin(Math.PI * bu) : 0;
    eyes.forEach(e => { e.grp.scale.set(1, 1 - 0.9 * bl, 1); });
    // Antenas
    antennas.forEach(a => { a.g.rotation.z = live ? Math.sin(t * 2.4 + a.phase) * 0.1 : 0; a.g.rotation.x = live ? Math.sin(t * 1.7 + a.phase) * 0.06 : 0; });
    renderer.render(scene, camera);
    if (live || (s >= 0 && s < 1)) raf = requestAnimationFrame(frame);
  };
  const destroy = () => {
    alive = false; cancelAnimationFrame(raf);
    stage.removeEventListener('pointermove', onMove); stage.removeEventListener('pointerleave', onLeave); window.removeEventListener('resize', onResize);
    renderer.dispose(); pmrem.dispose();
  };
  raf = requestAnimationFrame(frame);
  if (reduced) container.addEventListener('click', () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(frame); });
  return { destroy, canvas: renderer.domElement };
}

window.DOMI3D = { mount, supported: webglOK };
