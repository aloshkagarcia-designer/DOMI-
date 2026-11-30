// Hormiga de la portada con volumen: usa los píxeles del render original (misma textura).
// 1) En un lienzo 2D mueve las pupilas, parpadea y cambia la boca.
// 2) Con WebGL proyecta ese lienzo sobre una malla con relieve: al girar, lentes y ojos
//    se desplazan más que el borde de la cabeza. Sin WebGL se queda la versión CSS.
(() => {
  'use strict';
  const W = 527, H = 617, LOOP = 10.8;
  const EYES = [{ x: 147, px: 151 }, { x: 374.5, px: 373 }], EY = 412, RX = 68, RY = 75.5, PR = 39.5;

  // ---------- Guion (segundos): [tiempo, valor] ----------
  // Mira arriba → izquierda y derecha → se agacha y brinca → curiosea → sorpresa → doble parpadeo → sonríe → se balancea
  const TRACKS = {
    yaw: [[0, 0], [1.1, 0], [1.6, .3], [2.3, .3], [2.8, -.31], [3.6, -.31], [4.1, 0], [8.9, 0], [9.4, .16], [10.1, -.16], [10.6, 0]],
    pitch: [[0, 0], [2.8, 0], [3.1, -.18], [3.6, -.18], [4.1, .08], [4.6, 0], [4.9, .2], [5.7, .2], [5.9, 0], [6.1, 0], [6.4, .12], [7, .1], [7.3, 0], [8, -.1], [8.8, -.06], [9.2, 0]],
    roll: [[0, 0], [1.1, 0], [1.6, .105], [2.3, .105], [2.8, -.087], [3.6, -.087], [4.1, 0], [4.7, 0], [4.9, -.12], [5.7, -.12], [5.9, 0], [8.9, 0], [9.4, .11], [10.1, -.1], [10.6, 0]],
    lift: [[0, 0], [2.8, 0], [3.1, 17], [3.6, 17], [4, -53], [4.5, 0]],                         // píxeles; negativo = arriba
    sq: [[0, 1], [3.55, 1], [3.7, .92], [3.85, 1.04], [4.4, 1], [4.5, .93], [4.75, 1], [5.95, 1], [6.1, .95], [6.3, 1]],   // aplastón
    gx: [[0, 0], [.4, .6], [.9, .6], [1.1, 0], [4.7, 0], [4.9, -.4], [5.7, -.4], [5.9, 0]],
    gy: [[0, 0], [.4, -.7], [.9, -.7], [1.1, 0], [4.7, 0], [4.9, -.8], [5.7, -.8], [5.9, 0]],
    zoom: [[0, 1], [6.1, 1], [6.5, 1.06], [7, 1.04], [7.4, 1]],
    wide: [[0, 1], [6.1, 1], [6.4, 1.07], [7, 1.07], [7.3, 1]],
    happy: [[0, 0], [7.8, 0], [8.2, 1], [9.9, 1], [10.4, 0]],
    oh: [[0, 0], [6.15, 0], [6.35, 1], [6.95, 1], [7.2, 0]]
  };
  // Parpadeos: doble muy rápido, uno sencillo y otro doble
  const BLINKS = [.12, .3, 5.07, 7.46, 7.64];
  const ease = (track, t) => {
    const a = TRACKS[track];
    for (let i = 1; i < a.length; i++) if (t <= a[i][0]) { let u = (t - a[i - 1][0]) / (a[i][0] - a[i - 1][0]); u = u * u * (3 - 2 * u); return a[i - 1][1] + (a[i][1] - a[i - 1][1]) * u; }
    return a[a.length - 1][1];
  };
  const blinkAt = t => BLINKS.reduce((v, b) => Math.max(v, 1 - Math.abs(t - b) / .09), 0);

  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

  // Globo ocular sin pupila: rellena el hueco con un degradado suave tomado del blanco que la rodea
  const cleanEye = (img, eye) => {
    const c = canvas(W, H), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
    const R = PR + 5, x0 = Math.floor(eye.px - R), y0 = Math.floor(EY - R), n = Math.ceil(R * 2) + 1;
    const data = g.getImageData(x0, y0, n, n), d = data.data, ring = [];
    for (let i = 0; i < 72; i++) {
      const a = i / 72 * Math.PI * 2, x = Math.cos(a) * (R + 1), y = Math.sin(a) * (R + 1);
      const s = g.getImageData(Math.round(eye.px + x), Math.round(EY + y), 1, 1).data;
      ring.push([eye.px + x - x0, EY + y - y0, s[0], s[1], s[2]]);
    }
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      if (Math.hypot(x + x0 - eye.px, y + y0 - EY) > R) continue;
      let r = 0, gr = 0, b = 0, sum = 0;
      for (const p of ring) { const w = 1 / (Math.pow((x - p[0]) ** 2 + (y - p[1]) ** 2, 1.5) + 1); r += p[2] * w; gr += p[3] * w; b += p[4] * w; sum += w; }
      const k = (y * n + x) * 4; d[k] = r / sum; d[k + 1] = gr / sum; d[k + 2] = b / sum; d[k + 3] = 255;
    }
    g.putImageData(data, x0, y0);
    return c;
  };

  // Párpado de cristal con volumen: luz arriba a la izquierda, sombra hacia el borde y un brillo
  const lid = (g, x, edge, fromTop) => {
    const far = fromTop ? EY - 170 : EY + 170, bend = fromTop ? 34 : -34;
    const shape = () => { g.beginPath(); g.moveTo(x - 90, far); g.lineTo(x + 90, far); g.lineTo(x + 90, edge); g.quadraticCurveTo(x, edge + bend, x - 90, edge); g.closePath(); };
    g.save(); g.shadowColor = 'rgba(8,14,50,.55)'; g.shadowBlur = 14; g.shadowOffsetY = fromTop ? 8 : -6;
    const fill = g.createRadialGradient(x - 22, EY - 30, 4, x, EY, 100);
    fill.addColorStop(0, '#e9f6ff'); fill.addColorStop(.32, '#93b8ff'); fill.addColorStop(.68, '#3f6fd6'); fill.addColorStop(1, '#14245c');
    shape(); g.fillStyle = fill; g.fill(); g.restore();
    g.beginPath(); g.moveTo(x + 90, edge); g.quadraticCurveTo(x, edge + bend, x - 90, edge);
    g.lineWidth = 4; g.strokeStyle = 'rgba(190,255,235,.85)'; g.stroke();
  };

  const mouth = (g, oh, grin) => {
    g.fillStyle = g.strokeStyle = '#03060f'; g.lineWidth = 10; g.lineCap = 'round';
    g.globalAlpha = Math.max(0, 1 - Math.max(oh, grin) * 1.4);
    g.beginPath(); g.moveTo(203, 493); g.quadraticCurveTo(262, 539, 321, 493); g.stroke();
    g.globalAlpha = oh; g.beginPath(); g.ellipse(262, 515, 15 * (.5 + oh / 2), 20 * (.5 + oh / 2), 0, 0, Math.PI * 2); g.fill();
    g.globalAlpha = grin; g.beginPath(); g.moveTo(212, 496); g.quadraticCurveTo(262, 508, 312, 496); g.bezierCurveTo(303, 548, 221, 548, 212, 496); g.fill();
    g.globalAlpha = 1;
  };

  const clamp1 = v => Math.max(-1, Math.min(1, v));
  const faceAt = t => ({ gx: clamp1(ease('gx', t) + Math.sin(ease('yaw', t)) * 2.8), gy: clamp1(ease('gy', t) - Math.sin(ease('pitch', t)) * 1.5), wide: ease('wide', t), happy: ease('happy', t), oh: ease('oh', t), blink: blinkAt(t) });
  const paintFace = (g, img, eyes, { gx, gy, wide, happy, oh, blink }) => {
    g.clearRect(0, 0, W, H); g.drawImage(img, 0, 0);
    EYES.forEach((eye, i) => {
      g.save(); g.translate(eye.x, EY); g.scale(wide, wide); g.translate(-eye.x, -EY);
      g.beginPath(); g.ellipse(eye.x, EY, RX - 1, RY - 1, 0, 0, Math.PI * 2); g.clip();
      g.drawImage(eyes[i], 0, 0);
      // La pupila gira sobre el globo: se desplaza y se achata hacia la orilla
      const dx = gx * 21, dy = gy * 24, away = Math.hypot(dx, dy) / 26, a = Math.atan2(dy, dx);
      g.save(); g.translate(eye.px + dx, EY + dy); g.rotate(a); g.scale(1 - .13 * away, 1); g.rotate(-a);
      g.beginPath(); g.arc(0, 0, PR, 0, Math.PI * 2); g.clip();
      g.drawImage(img, eye.px - PR, EY - PR, PR * 2, PR * 2, -PR, -PR, PR * 2, PR * 2); g.restore();
      if (blink > 0) lid(g, eye.x, EY - 135 + blink * 212, true);
      if (happy > 0) lid(g, eye.x, EY + 125 - happy * 64, false);
      g.restore();
    });
    mouth(g, oh, happy);
  };

  // ---------- WebGL: malla con relieve ----------
  const VS = `attribute vec3 p; uniform vec3 rot; uniform vec2 bend; uniform float zoom; uniform vec2 hop; varying vec2 uv; varying float shade;
    void main(){
      uv = p.xy / vec2(${W}.0, ${H}.0);
      vec3 q = vec3(p.x - 262.0, p.y - 400.0, p.z - 55.0);
      float up = clamp((225.0 - p.y) / 215.0, 0.0, 1.0);            // antenas: se mecen desde la base
      q.x += (p.x < 262.0 ? bend.x : bend.y) * up * up;
      float cy = cos(rot.x), sy = sin(rot.x), cp = cos(rot.y), sp = sin(rot.y), cr = cos(rot.z), sr = sin(rot.z);
      q = vec3(q.x * cy + q.z * sy, q.y, -q.x * sy + q.z * cy);
      q = vec3(q.x, q.y * cp - q.z * sp, q.y * sp + q.z * cp);
      q.xy = mat2(cr, sr, -sr, cr) * q.xy;
      float k = zoom * 1100.0 / (1100.0 - q.z);
      vec2 s = q.xy * k + vec2(262.0, 400.0);
      s = vec2(262.0 + (s.x - 262.0) * (2.0 - hop.y), 590.0 + (s.y - 590.0) * hop.y + hop.x);   // hop: altura y aplastón desde la barbilla
      shade = 1.0 - (p.x - 262.0) / 262.0 * rot.x * 0.22;           // el lado que se aleja se oscurece un poco
      gl_Position = vec4((s.x + ${W}.0 * .15) / (${W}.0 * 1.3) * 2.0 - 1.0, 1.0 - (s.y + ${H}.0 * .2) / (${H}.0 * 1.4) * 2.0, -q.z / 600.0, 1.0);
    }`;
  const FS = `precision mediump float; uniform sampler2D tex; varying vec2 uv; varying float shade;
    void main(){ vec4 c = texture2D(tex, uv); if (c.a < 0.004) discard; gl_FragColor = vec4(c.rgb * min(shade, 1.08), c.a); }`;

  // Relieve en píxeles: cabeza abombada y los lentes un poco más al frente
  const depth = (x, y) => {
    const r2 = ((x - 262) / 240) ** 2 + ((y - 400) / 200) ** 2;
    let z = 150 * Math.pow(Math.max(0, 1 - r2), .65);
    for (const e of EYES) { const u = Math.max(0, 1 - Math.hypot(x - e.x, y - EY) / 135); z += 34 * u * u * (3 - 2 * u); }
    return z;
  };

  const setup = gl => {
    const prog = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(prog, s);
    }
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    const N = 90, pos = [], idx = [];
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const x = i / N * W, y = j / N * H; pos.push(x, y, depth(x, y)); }
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, b = a + N + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pos), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
    const p = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(p); gl.vertexAttribPointer(p, 3, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const u = name => gl.getUniformLocation(prog, name);
    return { rot: u('rot'), bend: u('bend'), zoom: u('zoom'), hop: u('hop'), count: idx.length };
  };

  // Reacciones que la app puede pedir: mirar un punto, alegrarse (sonrisa + brinco) o sorprenderse
  const makeCtl = () => {
    const c = { lookX: null, lookY: null, happyAt: -9, ohAt: -9 };
    c.look = (x, y) => { c.lookX = x; c.lookY = y; };
    c.free = () => { c.lookX = c.lookY = null; };
    c.react = type => { const n = performance.now() / 1000; if (type === 'oh') c.ohAt = n; else c.happyAt = n; };
    c.amount = (at, dur) => { const u = (performance.now() / 1000 - at) / dur; return u < 0 || u > 1 ? 0 : Math.sin(Math.PI * Math.min(1, u * 1.6)) * (u < .62 ? 1 : 1 - (u - .62) / .38); };
    return c;
  };

  window.DOMIAnt = el => {
    const ctl = makeCtl();
    const base = el.querySelector('.ant-base'), box = el.querySelector('.ant-float');
    if (!base || !box) return ctl;
    const start = () => {
      let view, gl;
      try {
        view = canvas(1, 1); view.className = 'ant-gl'; view.setAttribute('aria-hidden', 'true');
        gl = view.getContext('webgl', { premultipliedAlpha: true, antialias: true });
        if (!gl) return;
        const u = setup(gl), face = canvas(W, H), g = face.getContext('2d'), eyes = EYES.map(e => cleanEye(base, e));
        const still = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
        box.appendChild(view);
        const t0 = performance.now(), refl = el.querySelector('.ant-refl'); let px = 0, py = 0, shown = '';
        const frame = now => {
          if (!view.isConnected) { const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext(); return; }   // libera la GPU al salir de la portada
          const t = still ? 0 : ((now - t0) / 1000) % LOOP;
          const scale = Math.min(2, window.devicePixelRatio || 1), w = Math.round(view.clientWidth * scale), h = Math.round(view.clientHeight * scale);
          if (w && (view.width !== w || view.height !== h)) { view.width = w; view.height = h; gl.viewport(0, 0, w, h); }
          const state = faceAt(t);
          const hap = ctl.amount(ctl.happyAt, 1.4), ohh = ctl.amount(ctl.ohAt, 1.1);
          if (ctl.lookX != null) { state.gx = clamp1(ctl.lookX); state.gy = clamp1(ctl.lookY); }
          state.happy = Math.max(state.happy, hap); state.oh = Math.max(state.oh * (1 - hap), ohh); state.wide = Math.max(state.wide, 1 + ohh * .07);
          const key = Object.values(state).map(v => v.toFixed(3)).join();
          if (key !== shown) { shown = key; paintFace(g, base, eyes, state); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, face); }
          // El dedo, el cursor o la inclinación del celular también la giran
          px += ((parseFloat(el.style.getPropertyValue('--ry')) || 0) / 16 - px) * .07;
          py += ((parseFloat(el.style.getPropertyValue('--rx')) || 0) / 10 - py) * .07;
          const yaw = ease('yaw', t), sway = i => still ? 0 : Math.sin(t / LOOP * Math.PI * 8 + i * 1.7) * 11;
          // Flota despacio (dos veces por ciclo) y encima va el brinco
          const height = (still ? 0 : -(1 - Math.cos(t / LOOP * Math.PI * 4)) * 30) + ease('lift', t) - Math.sin(Math.PI * Math.min(1, Math.max(0, (performance.now() / 1000 - ctl.happyAt) / .55))) * 46;
          gl.uniform3f(u.rot, yaw + px * .22, ease('pitch', t) + py * .14, ease('roll', t));
          gl.uniform2f(u.bend, sway(0) - yaw * 24, sway(1) - yaw * 24);
          gl.uniform1f(u.zoom, ease('zoom', t));
          gl.uniform2f(u.hop, height, ease('sq', t));
          // El reflejo se encoge y se apaga cuando la hormiga sube
          if (refl) { const up = Math.max(0, -height); refl.style.transform = `scaleX(${(1.05 - up / 260).toFixed(3)})`; refl.style.opacity = Math.max(.25, 1 - up / 150).toFixed(3); }
          gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
          gl.drawElements(gl.TRIANGLES, u.count, gl.UNSIGNED_SHORT, 0);
          el.classList.add('is-25d');
          if (!still) requestAnimationFrame(frame);
        };
        view.addEventListener('webglcontextlost', () => { el.classList.remove('is-25d'); if (refl) refl.removeAttribute('style'); view.remove(); });
        requestAnimationFrame(frame);
      } catch (e) {
        console.warn('Hormiga con volumen no disponible:', e.message);
        el.classList.remove('is-25d'); if (view) view.remove();
      }
    };
    if (base.complete && base.naturalWidth) start(); else base.addEventListener('load', start, { once: true });
    return ctl;
  };
})();
