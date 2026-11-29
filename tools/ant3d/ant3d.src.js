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
  renderer.toneMappingExposure = 1.1;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.6;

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
    color: 0x3358c8, transmission: 0.9, thickness: 0.5, roughness: 0.03, ior: 1.3, opacity: 0.55,
    iridescence: 1, iridescenceIOR: 1.6, iridescenceThicknessRange: [200, 900],
    clearcoat: 1, clearcoatRoughness: 0.02, attenuationColor: new THREE.Color(0x1d3fc4), attenuationDistance: 1.4,
    specularIntensity: 0.8, envMapIntensity: 0.7, transparent: true, depthWrite: false
  });
  // Aros y antenas: cristal sin transmisión para que se vean también dentro del cuerpo de vidrio
  const rimGlass = new THREE.MeshPhysicalMaterial({ color: 0x9fe6ff, roughness: 0.05, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.03, iridescence: 1, iridescenceIOR: 1.4, iridescenceThicknessRange: [150, 650], transparent: true, opacity: 0.32, emissive: 0x2a6bff, emissiveIntensity: 0.5, envMapIntensity: 1.8, depthWrite: false });
  const fresnels = [];
  const fresnelMat = (power, strength, opacity) => { const m = fresnelMatRaw(power, strength, opacity); fresnels.push(m); return m; };
  const fresnelMatRaw = (power, strength, opacity) => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.FrontSide,
    uniforms: { p: { value: power }, k: { value: strength }, o: { value: opacity } },
    vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 w = modelMatrix*vec4(position,1.0); vN = normalize(mat3(modelMatrix)*normal); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix*viewMatrix*w; }',
    fragmentShader: `uniform float p; uniform float k; uniform float o; varying vec3 vN; varying vec3 vV;
      vec3 rainbow(float t){ t = fract(t);
        vec3 g = vec3(0.23,1.0,0.54), c = vec3(0.30,0.90,1.0), b = vec3(0.24,0.42,1.0), v = vec3(0.62,0.40,1.0);
        return t < 0.25 ? mix(g,c,t*4.0) : t < 0.5 ? mix(c,b,(t-0.25)*4.0) : t < 0.75 ? mix(b,v,(t-0.5)*4.0) : mix(v,g,(t-0.75)*4.0); }
      void main(){ vec3 n = normalize(vN); float d = max(dot(n, normalize(vV)), 0.0); float f = pow(1.0 - d, p);
        float h = 0.08 - n.x*0.22 - n.y*0.18 + f*0.35;
        vec3 col = rainbow(h);
        float spec = smoothstep(0.88, 1.0, dot(n, normalize(vec3(-0.45,0.55,0.7)))) * 0.9 + smoothstep(0.93, 1.0, dot(n, normalize(vec3(0.6,0.35,0.72)))) * 0.6;
        gl_FragColor = vec4(col*(f*k + o) + vec3(spec), 1.0); }`
  });;
  const core = new THREE.MeshPhysicalMaterial({ color: 0x030820, roughness: 0.3, metalness: 0.1, emissive: 0x081448, emissiveIntensity: 0.5, transparent: true, opacity: 0.45 });
  const eyeWhite = new THREE.MeshPhysicalMaterial({ color: 0xf6f8ff, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.05 });
  const pupilMat = new THREE.MeshPhysicalMaterial({ color: 0x020306, roughness: 0.1, clearcoat: 1 });
  const catchMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const markMat = new THREE.MeshStandardMaterial({ color: 0x3bff8a, emissive: 0x22e070, emissiveIntensity: 0.85, roughness: 0.12, metalness: 0, toneMapped: false });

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
  const halo = new THREE.Mesh(body.geometry, fresnelMat(2.8, 2.6, 0.0)); halo.scale.setScalar(1.004); halo.renderOrder = 4;
  root.add(inner, body, halo);
  // Lentes: más grandes, como en el render, y apenas adelantados para que se vean completos
  ['Glasses bridge', 'Left transparent spectacle rim', 'Right transparent spectacle rim'].forEach(n => { const m = prep(pick(n), rimGlass); { m.geometry.computeBoundingBox(); const c = m.geometry.boundingBox.getCenter(new THREE.Vector3()); m.geometry.translate(-c.x, -c.y, -c.z); m.geometry.scale(n.startsWith('Glasses') ? 1 : 1.06, 1.1, 1); m.geometry.translate(c.x * (n.startsWith('Glasses') ? 1 : 1.04), c.y, c.z); } m.geometry.translate(0, 0, 0.14); m.renderOrder = 3; root.add(m); const gl = new THREE.Mesh(m.geometry, fresnelMat(2.6, 1.7, 0.02)); gl.renderOrder = 4; root.add(gl); });

  // Párpado: cristal azul oscuro, brillante, como el interior de la cabeza
  const lidMat = new THREE.MeshPhysicalMaterial({ color: 0x07102e, roughness: 0.18, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.06, emissive: 0x060d30, emissiveIntensity: 0.3 });
  const eyes = ['Left', 'Right'].map((side, si) => {
    const white = prep(pick(`${side} white eyeball`), eyeWhite);
    const c = center(white);
    const grp = pivot(white, c); white.geometry.scale(1.08, 1.12, 1.1); grp.position.x *= 1.04; grp.position.z += 0.06;
    const pupil = prep(pick(`${side} black pupil`), pupilMat), glint = prep(pick(`${side} eye catchlight`), catchMat);
    pupil.geometry.translate(-c.x, -c.y, -c.z); glint.geometry.translate(-c.x, -c.y, -c.z); pupil.geometry.scale(1.0, 1.04, 1.1); glint.geometry.scale(1.0, 1.04, 1.1);
    white.geometry.computeBoundingSphere(); const er = white.geometry.boundingSphere.radius;
    const lid = new THREE.Mesh(new THREE.SphereGeometry(er * 1.03, 40, 20, 0, Math.PI * 2, 0, 0.6), lidMat);
    lid.rotation.set(0.55, 0, si ? -0.22 : 0.22, 'ZXY');   // la orilla exterior baja: expresión amable lid.renderOrder = 2; grp.add(lid);
    const look = new THREE.Group(); look.add(pupil, glint); look.scale.set(1.12, 1.16, 1); grp.add(look);
    root.add(grp);
    return { grp, look };
  });

  // Geometría de la cabeza (esfera): centro y radio
  const bb = new THREE.Box3().setFromObject(body);
  const hc = bb.getCenter(new THREE.Vector3()), hr = (bb.max.x - bb.min.x) / 2;
  // Punto sobre la superficie: x lateral, e = elevación desde el frente (0 = frente, 90° = arriba)
  const onHead = (x, e, lift = 0) => { const d = new THREE.Vector3(x / hr, Math.sin(e), Math.cos(e)).normalize(); return { p: hc.clone().addScaledVector(d, hr + lift), n: d }; };

  // Marca verde: triángulo de cristal pegado al frente de la cabeza, apuntando hacia abajo (como en el render)
  const MARK_E = 0.95;   // ~54°
  const tri = new THREE.Shape(); tri.moveTo(-0.15, 0.12); tri.lineTo(0.15, 0.12); tri.lineTo(0, -0.25); tri.closePath();
  const markGeo = new THREE.ExtrudeGeometry(tri, { depth: 0.035, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.022, bevelSegments: 3 });
  markGeo.translate(0, 0, -0.03);
  const mark = new THREE.Mesh(markGeo, markMat);
  { const { p, n } = onHead(0, MARK_E, 0.01); const up = new THREE.Vector3(0, Math.cos(MARK_E), -Math.sin(MARK_E)), right = new THREE.Vector3(1, 0, 0);
    mark.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, n)); mark.position.copy(p); }
  mark.renderOrder = 3; root.add(mark);

  // Antenas: tubos de cristal gruesos y transparentes que nacen en las esquinas superiores del triángulo,
  // suben y se abren hacia afuera con la punta redondeada
  const antGlass = new THREE.MeshPhysicalMaterial({ color: 0xbfe9ff, roughness: 0.03, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.02,
    iridescence: 1, iridescenceIOR: 1.45, iridescenceThicknessRange: [180, 720], specularIntensity: 1, envMapIntensity: 2.6,
    emissive: 0x2f7dff, emissiveIntensity: 0.35, transparent: true, opacity: 0.22, depthWrite: false });
  const antennas = [-1, 1].map((sx, i) => {
    const { p: base } = onHead(sx * 0.12, MARK_E + 0.17, -0.04);
    const pts = [[0, 0, 0], [0.02, 0.22, -0.015], [0.07, 0.46, -0.035], [0.15, 0.64, -0.05], [0.25, 0.75, -0.055], [0.32, 0.78, -0.05]]
      .map(([x, y, z]) => new THREE.Vector3(x * sx, y, z));
    const curve = new THREE.CatmullRomCurve3(pts);
    const stem = new THREE.Mesh(new THREE.TubeGeometry(curve, 64, 0.052, 18, false), antGlass);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.06, 20, 16), antGlass); tip.position.copy(pts[pts.length - 1]);
    const sGl = new THREE.Mesh(stem.geometry, fresnelMat(2.0, 2.2, 0.04)), tGl = new THREE.Mesh(tip.geometry, fresnelMat(2.0, 2.2, 0.04)); tGl.position.copy(tip.position); sGl.renderOrder = tGl.renderOrder = 4;
    const g = new THREE.Group(); g.position.copy(base); g.add(stem, tip, sGl, tGl); g.renderOrder = 3; root.add(g);
    return { g, phase: i * 1.7 };
  });

  // Boca sonriente: una línea curva que sigue la superficie de la cabeza, debajo de los lentes
  const smile = [];
  for (let i = 0; i <= 16; i++) {
    const u = i / 16 * 2 - 1, x = u * 0.24, y = hc.y - 0.555 - 0.08 * (1 - u * u) + 0.012 * u * u;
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
  const holder = new THREE.Group(); root.scale.set(1.1, 0.95, 1); holder.add(root); scene.add(holder);

  let shaderFailed = false;
  renderer.debug.checkShaderErrors = true;
  renderer.debug.onShaderError = () => { shaderFailed = true; };
  const safeBasic = () => new THREE.MeshBasicMaterial({ color: 0x5fd8ff, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false });
  const swapFresnels = () => { scene.traverse(o => { if (o.isMesh && fresnels.includes(o.material)) o.material = safeBasic(); }); };
  try { renderer.compile(scene, camera); } catch (e) { shaderFailed = true; }
  if (shaderFailed) { swapFresnels(); shaderFailed = false; try { renderer.compile(scene, camera); } catch (e) { /* */ } }
  if (shaderFailed) throw new Error('el equipo no pudo compilar los materiales 3D');
  container.appendChild(renderer.domElement);
  renderer.domElement.style.cssText = 'display:block;width:100%;height:auto;touch-action:manipulation';

  // Interacción
  const ptr = { x: 0, y: 0, on: false }, tilt = { x: 0, y: 0, on: false, b0: null }; let spinAt = -10, blinkAt = 1.2, blinkStart = -10, raf = 0, last = performance.now(), t = 0, alive = true;
  const stage = opts.stage || container;
  const onMove = e => { if (e.pointerType !== 'mouse' && tilt.on) return; const r = container.getBoundingClientRect(); ptr.x = Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / (r.width * 1.4))); ptr.y = Math.max(-1, Math.min(1, (e.clientY - (r.top + r.height / 2)) / (r.height * 1.4))); ptr.on = true; };
  const onLeave = () => { ptr.on = false; };
  const onClick = () => { spinAt = t; };
  const onTilt = e => {
    if (e.gamma == null || e.beta == null) return;
    // El «centro» sigue lentamente a como sostienes el celular: quieto mira al frente, al moverlo reacciona
    if (tilt.b0 == null) { tilt.b0 = e.beta; tilt.g0 = e.gamma; }
    tilt.b0 += (e.beta - tilt.b0) * 0.025; tilt.g0 += (e.gamma - tilt.g0) * 0.025;
    tilt.x = Math.max(-1, Math.min(1, (e.gamma - tilt.g0) / 16));
    tilt.y = Math.max(-1, Math.min(1, (e.beta - tilt.b0) / 16));
    tilt.on = true;
  };
  window.addEventListener('deviceorientation', onTilt);
  // Toque: pointerup responde al dedo aunque el navegador no genere «click»
  let downAt = 0;
  const onDown = () => { downAt = performance.now(); };
  const onUp = () => {};   // sin giro al tocar
  stage.addEventListener('pointermove', onMove); stage.addEventListener('pointerleave', onLeave);
  container.addEventListener('pointerdown', onDown); container.addEventListener('pointerup', onUp);
  const onResize = () => { renderer.setSize(W(), H()); camera.aspect = W() / H(); camera.updateProjectionMatrix(); };
  window.addEventListener('resize', onResize);

  const ease = u => u * u * (3 - 2 * u);
  let gx = 0, gy = 0, yaw = 0, pitch = 0;
  const frame = now => {
    if (!alive) return;
    if (!container.isConnected) return destroy();
    const dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt;
    const live = true;
    // Mirada y giro siguen al cursor; sin cursor, un vaivén lento
    const src = ptr.on ? ptr : tilt.on ? tilt : null;
    const tx = src ? src.x * 0.6 : Math.sin(t * 0.55) * 0.35 + Math.sin(t * 1.3) * 0.08, ty = src ? src.y * 0.5 : Math.sin(t * 0.37) * 0.12;
    gx += (tx - gx) * 0.08; gy += (ty - gy) * 0.08;
    yaw += ((src ? src.x * 0.42 : Math.sin(t * 0.5) * 0.4 + Math.sin(t * 0.21) * 0.12) - yaw) * 0.08;
    pitch += ((src ? Math.max(-0.18, Math.min(0.14, src.y * 0.22)) : 0) - pitch) * 0.08;
    let spin = 0, hop = 0; const s = (t - spinAt) / 0.9;
    if (s >= 0 && s < 1) { spin = Math.PI * 2 * ease(s); hop = Math.sin(Math.PI * s) * 0.35; }
    const bounce = Math.max(0, Math.sin(t * 0.9)) ** 12 * 0.18;   // saltito alegre cada ~7 s
    holder.rotation.set(pitch + (reduced ? 0 : Math.sin(t * 0.8) * 0.05), yaw + spin, reduced ? 0 : Math.sin(t * 1.1) * 0.08);
    holder.position.y = (reduced ? 0 : Math.sin(t * 1.6) * 0.12 + bounce) + hop;
    holder.scale.set(1 + bounce * 0.15, 1 - bounce * 0.1, 1);
    // Pupilas
    eyes.forEach(e => { e.look.position.set(gx * 0.045, -gy * 0.035 - 0.012, 0); });
    // Parpadeo (a veces doble)
    if (live && t > blinkAt) { blinkStart = t; blinkAt = t + (Math.random() < 0.25 ? 0.3 : 2.6 + Math.random() * 3.2); }
    const bu = (t - blinkStart) / 0.17, bl = live && bu >= 0 && bu < 1 ? Math.sin(Math.PI * bu) : 0;
    eyes.forEach(e => { e.grp.scale.set(1, 1 - 0.9 * bl, 1); });
    // Antenas
    antennas.forEach(a => { a.g.rotation.z = live ? Math.sin(t * 2.4 + a.phase) * 0.16 + bounce * 0.6 * (a.phase ? -1 : 1) : 0; a.g.rotation.x = live ? Math.sin(t * 1.7 + a.phase) * 0.1 : 0; });
    renderer.render(scene, camera);
    if (live || (s >= 0 && s < 1)) raf = requestAnimationFrame(frame);
  };
  const destroy = () => {
    alive = false; cancelAnimationFrame(raf);
    window.removeEventListener('deviceorientation', onTilt); container.removeEventListener('pointerdown', onDown); container.removeEventListener('pointerup', onUp);
    stage.removeEventListener('pointermove', onMove); stage.removeEventListener('pointerleave', onLeave); window.removeEventListener('resize', onResize);
    renderer.dispose(); pmrem.dispose();
  };
  raf = requestAnimationFrame(frame);
  return { destroy, canvas: renderer.domElement };
}

window.DOMI3D = { mount, supported: webglOK };
