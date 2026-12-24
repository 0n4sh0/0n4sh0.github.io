/* The realistic hill and tree. One three.js scene, driven by the same weather values as the cartoon:
   {cloud, rain, snow, fog, smog, storm: 0..1, wind: km/h, temp: °C, alt: height of the sun in degrees}
   Ground, bark and snow materials: Poly Haven (CC0). Oak leaves: EZ-Tree by Dan Greenheck (MIT). */
window.HillReal = {
  async create(canvas, tex, phone) {
    /* the library beside this page; its public address only if that copy is missing */
    const T = await import(tex.three || new URL('lib/three.module.min.js', document.baseURI).href).catch(() => import('https://cdn.jsdelivr.net/npm/three@0.185.0/build/three.module.min.js'));
    const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), ss = (a, b, v) => { v = clamp((v - a) / (b - a)); return v * v * (3 - 2 * v); }, mix = (a, b, t) => a + (b - a) * t;
    let seed = 7; const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const Q = phone ? { dpr: 1.5, grass: 52000, shadow: 1536, steps: 28, cloud: .42 } : { dpr: 1.75, grass: 120000, shadow: 2048, steps: 38, cloud: .5 };

    const gl = new T.WebGLRenderer({ canvas, context: canvas.getContext('webgl2', { alpha: false, antialias: true, stencil: false, powerPreference: 'high-performance' }) /* no see-through canvas: soft leaf edges must not show the page behind */ });
    gl.toneMapping = T.ACESFilmicToneMapping; gl.shadowMap.enabled = true; gl.shadowMap.type = T.PCFShadowMap; gl.autoClear = false;
    const aniso = Math.min(8, gl.capabilities.getMaxAnisotropy());

    /* ---------- materials ---------- */
    const load = async (name, srgb, rep = true) => {
      const b = await (await fetch(tex[name])).blob(), img = await createImageBitmap(b, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
      const t = new T.Texture(img); t.flipY = false; if (rep) t.wrapS = t.wrapT = T.RepeatWrapping; if (srgb) t.colorSpace = T.SRGBColorSpace; t.anisotropy = aniso; t.needsUpdate = true; return t;
    };
    const [groundC, groundN, mudC, barkC, barkN, snowN, leafC] = await Promise.all([load('ground_c', 1), load('ground_n'), load('mud_c', 1), load('bark_c', 1), load('bark_n'), load('snow_n'), load('leaf', 1, false)]);

    /* what takes long to work out is kept in the browser between visits */
    const VER = 'noise-1', base = await new Promise(ok => { try { const q = indexedDB.open('hill-weather', 1); q.onupgradeneeded = () => q.result.createObjectStore('made'); q.onsuccess = () => ok(q.result); q.onerror = q.onblocked = () => ok(null); setTimeout(() => ok(null), 800); } catch (e) { ok(null); } });
    const made = await new Promise(ok => { if (!base) return ok(null); try { const q = base.transaction('made').objectStore('made').get(VER); q.onsuccess = () => ok(q.result || null); q.onerror = () => ok(null); } catch (e) { ok(null); } });
    const keepMade = made ? null : {};

    /* ---------- noise ---------- */
    const lat = new Float32Array(4096).map(rnd), h2 = (x, y) => lat[((x * 73856093) ^ (y * 19349663)) & 4095];
    const vn = (x, y) => { const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); return mix(mix(h2(i, j), h2(i + 1, j), u), mix(h2(i, j + 1), h2(i + 1, j + 1), u), v); };
    const fbm = (x, y, o = 4) => { let s = 0, a = .5, n = 0; for (let i = 0; i < o; i++) { s += a * vn(x, y); n += a; x = x * 2.03 + 17; y = y * 2.03 + 9; a *= .5; } return s / n; };
    const noise2 = (() => { // tiling, 4 different fields
      const N = 256, d = made?.two || new Uint8Array(N * N * 4), wr = (x, y, p, s) => h2((((x % p) + p) % p) + s * 91, (((y % p) + p) % p) + s * 37);
      const f = (x, y, p, s) => { const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); return mix(mix(wr(i, j, p, s), wr(i + 1, j, p, s), u), mix(wr(i, j + 1, p, s), wr(i + 1, j + 1, p, s), u), v); };
      if (!made) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) for (let c = 0; c < 4; c++) { let s = 0, a = .5, n = 0; for (let o = 0, p = 6; o < 5; o++, p *= 2) { s += a * f(x / N * p, y / N * p, p, c * 7 + o); n += a; a *= .55; } d[(y * N + x) * 4 + c] = clamp((s / n - .5) * 1.9 + .5) * 255; }
      if (keepMade) keepMade.two = d;
      const t = new T.DataTexture(d, N, N); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
    })();
    const noise3 = (() => { // red: billows, green: fine cells
      const N = 48, d = made?.three || new Uint8Array(N * N * N * 2), pts = {};
      const h3 = (x, y, z, s) => lat[(Math.imul(x + 11 * s, 73856093) ^ Math.imul(y + 5 * s, 19349663) ^ Math.imul(z + 3 * s, 83492791)) >>> 7 & 4095], w = (a, p) => ((a % p) + p) % p;
      const val = (x, y, z, p, s) => { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z); let u = x - i, v = y - j, q = z - k; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); q = q * q * (3 - 2 * q); const g = (a, b, c) => h3(w(i + a, p), w(j + b, p), w(k + c, p), s); return mix(mix(mix(g(0, 0, 0), g(1, 0, 0), u), mix(g(0, 1, 0), g(1, 1, 0), u), v), mix(mix(g(0, 0, 1), g(1, 0, 1), u), mix(g(0, 1, 1), g(1, 1, 1), u), v), q); };
      const cell = (p, s) => pts[p + '_' + s] ||= new Float32Array(p * p * p * 3).map(rnd);
      const wor = (x, y, z, p, s) => { const c = cell(p, s), i = Math.floor(x), j = Math.floor(y), k = Math.floor(z); let m = 9; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let e = -1; e < 2; e++) { const o = (w(i + a, p) + p * (w(j + b, p) + p * w(k + e, p))) * 3, dx = i + a + c[o] - x, dy = j + b + c[o + 1] - y, dz = k + e + c[o + 2] - z, r = dx * dx + dy * dy + dz * dz; if (r < m) m = r; } return 1 - Math.min(1, Math.sqrt(m)); };
      let n = 0; if (!made) for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const X = x / N, Y = y / N, Z = z / N;
        const v = val(X * 4, Y * 4, Z * 4, 4, 1) * .55 + val(X * 8, Y * 8, Z * 8, 8, 2) * .29 + val(X * 16, Y * 16, Z * 16, 16, 3) * .16, a = wor(X * 4, Y * 4, Z * 4, 4, 1), b = wor(X * 8, Y * 8, Z * 8, 8, 2);
        d[n++] = clamp(v * .62 + (a * .62 + b * .38) * .5 - .06) * 255; d[n++] = clamp(b * .65 + wor(X * 12, Y * 12, Z * 12, 12, 3) * .35) * 255; }
      if (keepMade) keepMade.three = d;
      const t = new T.Data3DTexture(d, N, N, N); t.format = T.RGFormat; t.wrapS = t.wrapT = t.wrapR = T.RepeatWrapping; t.magFilter = t.minFilter = T.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; return t;
    })();

    seed = 41; if (keepMade && base) try { const st = base.transaction('made', 'readwrite').objectStore('made'); st.clear(); st.put(keepMade, VER); } catch (e) {}

    /* ---------- the shape of the land ---------- */
    const H = (x, z) => { const r = Math.hypot(x, z), near = ss(1, 6, r); return 6.2 * Math.exp(-(x * x / 338 + z * z / 722)) + near * ((fbm(x * .13 + 40, z * .13 + 20, 3) - .5) * .75 + (fbm(x * .6, z * .6, 2) - .5) * .11) + ss(80, 230, r) * (1 + 16 * fbm(x * .011 + 5, z * .011 + 3, 4)) + ss(230, 400, r) * 26 * fbm(x * .008 + 31, z * .008 + 13, 3); };

    const U = { time: { value: 0 }, wind: { value: new T.Vector3(1, 0, 0) }, snow: { value: 0 }, wet: { value: 0 }, noise: { value: noise2 }, sunV: { value: new T.Vector3() }, sunC: { value: new T.Color() }, snowN: { value: snowN }, mud: { value: mudC }, night: { value: 0 }, haze: { value: .5 }, farC: { value: new T.Color() } };
    let kinds = 0; const patch = (m, vert, frag) => { const kind = 'hill' + kinds++; m.customProgramCacheKey = () => kind; m.onBeforeCompile = s => { Object.assign(s.uniforms, { uTime: U.time, uWind: U.wind, uSnow: U.snow, uWet: U.wet, uNoise: U.noise, uSunV: U.sunV, uSunC: U.sunC, uSnowN: U.snowN, uMud: U.mud, uNight: U.night, uHaze: U.haze, uFarC: U.farC });
      const head = 'uniform float uTime,uSnow,uWet,uNight,uHaze;uniform vec3 uWind,uSunV,uSunC,uFarC;uniform sampler2D uNoise;\n'; s.vertexShader = head + s.vertexShader; s.fragmentShader = head + 'uniform sampler2D uSnowN,uMud;\n' + s.fragmentShader;
      s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_fragment>', 'diffuseColor.rgb=mix(diffuseColor.rgb,dot(diffuseColor.rgb,vec3(.3,.6,.1))*vec3(.72,.95,1.2),uNight*.72);\n#include <lights_physical_fragment>'); for (const [k, v] of vert) s.vertexShader = s.vertexShader.replace(k, v); for (const [k, v] of frag) s.fragmentShader = s.fragmentShader.replace(k, v); }; return m; };

    const scene = new T.Scene(); scene.fog = new T.FogExp2(0xffffff, .002);
    const sun = new T.DirectionalLight(0xffffff, 3); sun.castShadow = true; sun.shadow.mapSize.set(Q.shadow, Q.shadow); Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -12, near: 1, far: 90 }); sun.shadow.bias = -.0009; sun.shadow.normalBias = .03; sun.shadow.radius = 2.2; sun.target.position.set(0, 9, 0); scene.add(sun, sun.target);

    /* ground */
    const groundM = patch(new T.MeshStandardMaterial({ map: groundC, normalMap: groundN, roughness: .95, normalScale: new T.Vector2(1.2, 1.2) }),
      [['#include <common>', '#include <common>\nvarying vec3 vW;'], ['#include <begin_vertex>', '#include <begin_vertex>\nvW=position;']],
      [['#include <common>', '#include <common>\nvarying vec3 vW;float gSnow;'],
        ['#include <map_fragment>', `vec2 q=vW.xz; vec4 n1=texture2D(uNoise,q*.021),n2=texture2D(uNoise,q*.13);
          vec3 a=texture2D(map,q*.34).rgb,b=texture2D(map,mat2(.8,.6,-.6,.8)*q*.093).rgb,mud=texture2D(uMud,q*.21).rgb;
          vec3 c=mix(a,b,.35+.3*n1.g); float far=smoothstep(14.,60.,length(vW.xz)); float r=length(vW.xz);
          float lum=dot(c,vec3(.3,.6,.1)); vec3 green=mix(vec3(.082,.125,.026),vec3(.16,.19,.05),n1.r)*(.55+2.2*lum);
          c=mix(c*.8,green,mix(.62,.93,far)); c=mix(c,mud*.75,smoothstep(2.4,.7,r+(n2.r-.5)*1.6)*.85); c*=.72+.5*n1.b;
          c*=1.-.45*uWet; gSnow=smoothstep(.32,.6,uSnow*1.15+(n2.r-.5)*.5-.12*smoothstep(3.,1.,r));
          c=mix(c,vec3(.80,.85,.92)*(.93+.1*n2.g),gSnow); diffuseColor.rgb=c;`],
        ['#include <roughnessmap_fragment>', 'float roughnessFactor=mix(mix(.96,.5,uWet*(.55+.45*texture2D(uNoise,vW.xz*.2).a)),.62,gSnow);'],
        ['#include <normal_fragment_maps>', `vec3 mapN=mix(texture2D(normalMap,vW.xz*.34).xyz,texture2D(uSnowN,vW.xz*.16).xyz,gSnow)*2.-1.; mapN.xy*=normalScale*mix(1.,.55,gSnow);
          vec3 tx=normalize((viewMatrix*vec4(1.,0.,0.,0.)).xyz); tx=normalize(tx-normal*dot(tx,normal)); vec3 tz=cross(tx,normal); normal=normalize(tx*mapN.x-tz*mapN.y+normal*mapN.z);`]]);
    groundM.defines = { USE_UV: '' };
    /* the farther away, the more of the air's own colour lies over it */
    const hazy = [['#include <opaque_fragment>', '#include <opaque_fragment>\nfloat fd=vFogDepth*fogDensity,hz=uHaze*(1.-exp(-max(vFogDepth-60.,0.)*.0036)),fg=1.-exp(-fd*fd); gl_FragColor.rgb=mix(mix(gl_FragColor.rgb,uFarC*vec3(.80,.92,1.04),hz),uFarC,fg);'], ['#include <fog_fragment>', '']];
    const farM = patch(new T.MeshStandardMaterial({ roughness: .96 }), [['#include <common>', '#include <common>\nvarying vec3 vW;'], ['#include <begin_vertex>', '#include <begin_vertex>\nvW=position;']],
      [['#include <common>', '#include <common>\nvarying vec3 vW;'], ['#include <map_fragment>', 'float m=smoothstep(.3,.7,texture2D(uNoise,vW.xz*.0019,2.5).r),m2=texture2D(uNoise,vW.xz*.0041+.3,3.).g; vec3 c=mix(vec3(.074,.122,.024),vec3(.135,.158,.040),m)*(.86+.28*m2); c*=1.-.3*uWet; diffuseColor.rgb=mix(c,vec3(.80,.85,.92),smoothstep(.3,.6,uSnow));'], ...hazy]);
    const landG = (n, size, cx, cz, drop) => { const g = new T.PlaneGeometry(size, size, n, n); g.rotateX(-Math.PI / 2); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i) + cx, z = p.getZ(i) + cz, inn = drop && Math.abs(x) < 38 && Math.abs(z) < 38 ? 1.2 : 0; p.setXYZ(i, x, H(x, z) - inn, z); } g.computeVertexNormals(); return g; };
    const land = new T.Mesh(landG(phone ? 170 : 230, 80, 0, 0), groundM), farLand = new T.Mesh(landG(phone ? 120 : 170, 920, 0, 0, true), farM); land.receiveShadow = true; scene.add(land, farLand);

    /* the tree: a trunk that forks and forks again, each part grown section by section */
    const sway = `vec3 swayAt(vec3 p){ float hh=clamp((p.y-6.2)/10.,0.,1.2),w=uWind.z; float g=texture2D(uNoise,vec2(uTime*.021*(1.+w),.31)).r; float lean=hh*hh*(w*.42+w*(g-.45)*1.1);
      vec3 o=vec3(uWind.x,0.,uWind.y)*lean; float ph=dot(p,vec3(.55,.35,.6)); float r=length(p.xz)*.14*hh; o+=vec3(sin(uTime*1.7+ph),.5*sin(uTime*2.1+ph*1.3),cos(uTime*1.4+ph*.9))*r*(.05+w*.32); o.y-=lean*lean*.12; return o; }`;
    const P = [], N = [], UV = [], I = [], LP = [], LN = [], LU = [], LC = [], LI = [], up = new T.Vector3(0, 1, 0), v3 = (x, y, z) => new T.Vector3(x, y, z), q4 = (ax, a) => new T.Quaternion().setFromAxisAngle(ax, a);
    const LV = [{ len: 5.0, sec: 18, seg: 16, kids: 10, from: .33, ang: 1.0, gn: .045, taper: .66 }, { len: 4.2, sec: 11, seg: 8, kids: 7, from: .24, ang: .86, gn: .15, taper: .70 }, { len: 2.15, sec: 7, seg: 5, kids: 5, from: .2, ang: .78, gn: .2, taper: .74 }, { len: .95, sec: 4, seg: 3, kids: 0, from: .1, ang: .66, gn: .2, taper: .9 }], twigs = [];
    const grow = (o, q, len, rad, lv) => {
      const c = LV[lv], base = P.length / 3, S = [], rep = Math.max(1, Math.round(rad * 5)); let pos = o.clone(), rot = q.clone(), along = 0;
      for (let i = 0; i <= c.sec; i++) {
        const f = i / c.sec, r = Math.max(.004, rad * (1 - c.taper * f)), h = pos.y;
        for (let j = 0; j <= c.seg; j++) { const a = j / c.seg * Math.PI * 2, d = v3(Math.cos(a), 0, Math.sin(a)); let rr = r; if (lv === 0) rr *= 1 + 1.15 * Math.exp(-h / .32) * (.65 + .35 * Math.sin(a * 5 + 1.3) + .2 * Math.sin(a * 3)) + .06 * Math.sin(a * 4 + h * 1.1); d.applyQuaternion(rot); P.push(pos.x + d.x * rr, pos.y + d.y * rr, pos.z + d.z * rr); N.push(d.x, d.y, d.z); UV.push(j / c.seg * rep, along * .62); }
        S.push({ p: pos.clone(), q: rot.clone(), r }); const st = len / c.sec; pos.add(v3(0, st, 0).applyQuaternion(rot)); along += st;
        const g = c.gn * Math.min(3, Math.max(1, .28 / Math.sqrt(r))); rot.multiply(q4(v3(1, 0, 0), (rnd() - .5) * 2 * g)).multiply(q4(v3(0, 0, 1), (rnd() - .5) * 2 * g));
        const cur = up.clone().applyQuaternion(rot), pull = lv === 0 ? .03 : lv === 1 ? .045 : .02; const ax = cur.clone().cross(up); if (ax.lengthSq() > 1e-4) rot.premultiply(q4(ax.normalize(), pull * (lv === 1 && f > .5 ? 1.4 : 1)));
      }
      const W = c.seg + 1; for (let i = 0; i < c.sec; i++) for (let j = 0; j < c.seg; j++) { const a = base + i * W + j; I.push(a, a + W, a + 1, a + 1, a + W, a + W + 1); }
      const end = S[S.length - 1]; if (lv < 3) grow(end.p, end.q, LV[lv + 1].len * (lv === 0 ? .6 : .9), end.r, lv + 1); else twigs.push(S);
      if (lv === 2) twigs.push(S.slice(2));
      const off = rnd() * 6.28; for (let i = 0; i < c.kids; i++) { const t = c.from + (1 - c.from) * ((i + rnd() * .9) / c.kids) * .97, s = S[Math.min(c.sec, Math.floor(t * c.sec))], n = S[Math.min(c.sec, Math.floor(t * c.sec) + 1)], k = LV[lv + 1], p = s.p.clone().lerp(n.p, t * c.sec % 1);
        grow(p, s.q.clone().multiply(q4(up, off + i * 2.399 + (rnd() - .5) * .5)).multiply(q4(v3(1, 0, 0), k.ang * 0 + c.ang * (1.12 - .42 * t) + (rnd() - .5) * .22)), k.len * (lv === 0 ? (1.14 - .55 * Math.max(0, t - .45)) * (.78 + rnd() * .4) : .7 + rnd() * .6), Math.min(s.r * .72, rad * (lv === 0 ? .34 : .5)) * (.75 + rnd() * .35), lv + 1); }
    };
    seed = 3; /* which tree grows */
    grow(v3(0, -.25, 0), new T.Quaternion().multiply(q4(v3(0, 0, 1), -.035)), LV[0].len, .45, 0);
    const mid = v3(0, 6.6, 0), size = v3(5.2, 4.4, 5.2);
    /* Every twig carries small leafy branchlets. Light treats each bough as its own rounded mass, so the crown gets lit tops and deep gaps. */
    for (const S of twigs) { const heart = S[0].p.clone().lerp(S[S.length - 1].p, .4).add(v3(0, -.35, 0));
      for (let i = 0, n = phone ? 11 : 16; i < n; i++) {
        const s = S[Math.min(S.length - 1, Math.floor((.1 + .9 * rnd()) * S.length))], q = s.q.clone().multiply(q4(up, i * 2.4 + rnd() * 1.2)).multiply(q4(v3(1, 0, 0), .3 + rnd() * .95)).multiply(q4(up, rnd() * 6.28)), L = (phone ? .70 : .60) * (.7 + rnd() * .6), tile = Math.floor(rnd() * 4), flip = rnd() > .5;
        const rel = s.p.clone().sub(mid).divide(size), ao = .34 + .66 * ss(.2, .95, rel.length()) * (.62 + .38 * ss(-.9, .7, rel.y)), hue = rnd(), b = LP.length / 3, curl = (rnd() - .3) * .3;
        for (const [x, y] of [[-.5, 0], [.5, 0], [-.5, .5], [.5, .5], [-.5, 1], [.5, 1]]) {
          const p = v3(x * L, y * L, (y * y * curl + Math.abs(x) * .16) * L).applyQuaternion(q).add(s.p), face = v3(x * .5, 0, 1).applyQuaternion(q); if (face.dot(p.clone().sub(mid)) < 0) face.negate();
          const nn = p.clone().sub(heart).normalize().multiplyScalar(.85).add(p.clone().sub(mid).divide(size).multiplyScalar(.75)).add(face.multiplyScalar(.55)).add(v3(0, .22, 0)).normalize();
          LP.push(p.x, p.y, p.z); LN.push(nn.x, nn.y, nn.z); LU.push(((flip ? -x : x) * .985 + .5 + tile % 2) / 2, (y * .985 + .006 + (tile >> 1)) / 2); LC.push(ao, hue, y); }
        LI.push(b, b + 1, b + 3, b, b + 3, b + 2, b + 2, b + 3, b + 5, b + 2, b + 5, b + 4);
      } }
    const geo = (p, n, uv, i, c) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); if (c) g.setAttribute('aL', new T.Float32BufferAttribute(c, 3)); g.setIndex(i.length > 65535 * 3 || p.length / 3 > 65535 ? new T.Uint32BufferAttribute(i, 1) : new T.Uint16BufferAttribute(i, 1)); return g; };
    const top0 = H(0, 0), treeV = [['#include <common>', '#include <common>\nvarying vec3 vW;\n' + sway], ['#include <begin_vertex>', '#include <begin_vertex>\nvec3 wp=(modelMatrix*vec4(position,1.)).xyz; vW=wp; transformed+=swayAt(wp);']];
    const barkM = patch(new T.MeshStandardMaterial({ map: barkC, normalMap: barkN, normalScale: new T.Vector2(1.5, 1.5), roughness: .93 }), treeV, [['#include <common>', '#include <common>\nvarying vec3 vW;float gS;'],
      ['#include <map_fragment>', '#include <map_fragment>\nfloat nn=texture2D(uNoise,vW.xz*.3+vW.y*.17).r; diffuseColor.rgb*=mix(vec3(1.85,1.45,1.05),vec3(1.65,1.45,.95),smoothstep(8.5,6.3,vW.y)*nn)*(1.-.5*uWet)*mix(.7,1.,smoothstep(6.1,6.7,vW.y));'],
      ['#include <roughnessmap_fragment>', 'float roughnessFactor=mix(roughness,.55,uWet);'],
      ['#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nvec3 wN=inverseTransformDirection(normal,viewMatrix); gS=smoothstep(.25,.6,wN.y*.9+.18*wN.x+(nn-.5)*.5)*uSnow; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.82,.87,.93),clamp(gS*1.3,0.,1.));']]);
    const bark = new T.Mesh(geo(P, N, UV, I), barkM);
    const leafM = patch(new T.MeshStandardMaterial({ map: leafC, alphaTest: .42, side: T.DoubleSide, roughness: .8, alphaToCoverage: true }),
      [['#include <common>', '#include <common>\nvarying vec3 vW,vL;attribute vec3 aL;\n' + sway], ['#include <begin_vertex>', '#include <begin_vertex>\nvec3 wp=(modelMatrix*vec4(position,1.)).xyz; vW=wp; vL=aL; transformed+=swayAt(wp); float fl=aL.z*(.012+uWind.z*.11); transformed+=vec3(sin(uTime*5.1+wp.x*9.+aL.y*20.),cos(uTime*6.3+wp.z*8.),sin(uTime*4.4+wp.y*9.+aL.y*9.))*fl;']],
      [['#include <common>', '#include <common>\nvarying vec3 vW,vL;'],
        ['#include <map_fragment>', 'diffuseColor*=texture2D(map,vMapUv,-1.2);\nvec3 lt=mix(vec3(1.22,1.28,.80),vec3(1.85,1.62,.84),vL.y*vL.y); float pat=texture2D(uNoise,vW.xz*.07+vW.y*.05).b; diffuseColor.rgb*=lt*(.75+.45*pat)*(.46+.54*vL.x)*(1.-.25*uWet); if(!gl_FrontFacing)diffuseColor.rgb=mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(.3,.6,.1)))*vec3(1.02,1.12,.92),.35);'],
        ['#include <roughnessmap_fragment>', 'float roughnessFactor=mix(.82,.5,uWet);'],
        ['#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal=normalize(vNormal); vec3 wN=inverseTransformDirection(normal,viewMatrix); float sn=smoothstep(.38,.72,wN.y*.75+vL.x*.35+(texture2D(uNoise,vW.xz*.55+vW.y*.4).r-.5)*.8)*uSnow; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.84,.88,.94),clamp(sn*1.25,0.,1.));'],
        ['#include <lights_fragment_end>', '#include <lights_fragment_end>\nfloat edge=vL.x*vL.x*vL.x; float thru=pow(clamp(dot(normalize(vViewPosition),-uSunV),0.,1.),3.)*.8+.16*clamp(dot(-normal,uSunV),0.,1.); reflectedLight.directDiffuse+=diffuseColor.rgb*vec3(1.15,1.12,.42)*uSunC*thru*.62*edge*(1.-uSnow*.7); reflectedLight.indirectDiffuse*=(.48+.95*vL.x)*vec3(1.10,1.04,.86); reflectedLight.indirectSpecular*=.12+.1*uWet; reflectedLight.directSpecular*=.10+.25*uWet;']]);
    const leaves = new T.Mesh(geo(LP, LN, LU, LI, LC), leafM), treeG = new T.Group(); treeG.add(bark, leaves); treeG.position.y = top0; treeG.scale.setScalar(phone ? .79 : 1); scene.add(treeG);
    for (const m of [bark, leaves]) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; }

    const farTrees = (() => {
      const shot = new T.WebGLRenderTarget(256, 256, { type: T.HalfFloatType, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, samples: 4 }), s = new T.Scene(), eye = new T.OrthographicCamera(-6, 6, 11.7, -.3, .1, 60), old = new T.Color(), oa = gl.getClearAlpha(); eye.position.set(0, 0, 30);
      const lm = new T.ShaderMaterial({ side: T.DoubleSide, uniforms: { map: { value: leafC } }, vertexShader: 'attribute vec3 aL;varying vec2 vU;varying vec3 vL,vN;void main(){vU=uv;vL=aL;vN=normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'uniform sampler2D map;varying vec2 vU;varying vec3 vL,vN;void main(){vec4 c=texture2D(map,vU);if(c.a<.3)discard;gl_FragColor=vec4(c.rgb*mix(vec3(.80,.92,.60),vec3(1.25,1.15,.66),vL.y*vL.y)*(.3+.7*vL.x)*(.6+.8*clamp(vN.y*.6+.4,0.,1.)),1.);}' });
      s.add(new T.Mesh(leaves.geometry, lm), new T.Mesh(bark.geometry, new T.MeshBasicMaterial({ map: barkC, color: 0x9a9080 }))); for (const o of s.children) o.frustumCulled = false;
      gl.getClearColor(old); gl.setClearColor(0x2c3a18, 0); gl.setRenderTarget(shot); gl.clear(); gl.render(s, eye); gl.setRenderTarget(null); gl.setClearColor(old, oa);
      const at = [], put = (x, z, h, wide) => at.push([x, H(x, z) - h * (wide > 1.3 ? .34 : .05), z, h, wide * (rnd() > .5 ? 1 : -1)]);
      for (let i = 0, k = 0; i < 9000 && k < 420; i++) { const a = (rnd() * 2 - 1) * 1.15, d = 95 + 330 * Math.sqrt(rnd()), x = Math.sin(a) * d, z = 27 - Math.cos(a) * d; if (Math.hypot(x, z) < 92 || fbm(x * .021 + 60, z * .021 + 8, 3) < .57 && rnd() > .035) continue; put(x, z, 4.2 + rnd() * 3.6, .85 + rnd() * .35); k++; }
      for (let i = 0; i < 20; i++) { const a = (rnd() * 2 - 1) * 1.1, d = 110 + rnd() * 240, x = Math.sin(a) * d, z = 27 - Math.cos(a) * d, dir = rnd() * Math.PI, n = 22 + rnd() * 26; for (let j = 0; j < n; j++) { const X = x + Math.cos(dir) * j * 1.9 + Math.sin(j * .3 + i) * 1.2, Z = z + Math.sin(dir) * j * 1.9; if (Math.hypot(X, Z) > 92 && rnd() > .06) put(X, Z, 1.3 + rnd() * .8 + (rnd() > .94 ? 3 : 0), 1.4 + rnd() * .5); } }
      const pg = new T.PlaneGeometry(1, 1); pg.translate(0, .5, 0); const nn = pg.attributes.normal; for (let i = 0; i < nn.count; i++) nn.setXYZ(i, 0, .8, .6);
      const m = patch(new T.MeshStandardMaterial({ map: shot.texture, alphaTest: .4, alphaToCoverage: true, side: T.DoubleSide, roughness: .9 }), [], [['#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal=normalize(vNormal); diffuseColor.rgb=mix(diffuseColor.rgb*(1.-.25*uWet),vec3(.80,.85,.92),smoothstep(.25,.7,uSnow)*(.3+.5*vMapUv.y));'], ...hazy]);
      const o = new T.InstancedMesh(pg, m, at.length), M4 = new T.Matrix4(); at.forEach(([x, y, z, h, wide], i) => { const a = Math.atan2(-x, 27 - z); M4.makeRotationY(a).scale(new T.Vector3(h * wide, h, 1)).setPosition(x, y, z); o.setMatrixAt(i, M4); }); o.frustumCulled = false; scene.add(o); return o;
    })();

    /* grass: real blades, thinner and denser close to the eye */
    const CZ = 27, half = phone ? .5 : 1.02, bl = new T.InstancedBufferGeometry(), bp = [], bi = [];
    for (let i = 0; i < 4; i++) { const f = i / 3, wd = (1 - f * f * .92) * .5; if (i < 3) bp.push(-wd, f, 0, wd, f, 0); else bp.push(0, 1, 0); if (i < 2) bi.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); else if (i === 2) bi.push(4, 5, 6); }
    bl.setAttribute('position', new T.Float32BufferAttribute(bp, 3)); bl.setAttribute('normal', new T.Float32BufferAttribute(bp.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); bl.setIndex(bi);
    const A = new Float32Array(Q.grass * 4), B = new Float32Array(Q.grass * 4); let gn = 0;
    while (gn < Q.grass) { const d = 2.6 + 33 * Math.pow(rnd(), 1.25), a = (rnd() * 2 - 1) * half * 1.12, x = d * a + (rnd() - .5) * 7, z = CZ - d, tr = Math.hypot(x, z), pat = fbm(x * .55 + 9, z * .55, 3); if (tr < 2.6 && rnd() > ss(.6, 2.7, tr)) continue; if (rnd() > .35 + pat * 1.1) continue;
      const ht = (.12 + .3 * pat * pat * 1.5 + rnd() * .12) * (tr < 3 ? .6 : 1) * (1 + d * .008), k = gn * 4; A[k] = x; A[k + 1] = H(x, z) - .015; A[k + 2] = z; A[k + 3] = rnd() * 6.283; B[k] = ht; B[k + 1] = (.0075 + rnd() * .006) * (1 + d * .16); B[k + 2] = rnd(); B[k + 3] = pat; gn++; }
    /* shuffled already, so fewer blades is simply a smaller count */
    bl.setAttribute('aA', new T.InstancedBufferAttribute(A, 4)); bl.setAttribute('aB', new T.InstancedBufferAttribute(B, 4)); bl.instanceCount = Q.grass;
    const grassM = patch(new T.MeshStandardMaterial({ side: T.DoubleSide, roughness: .7 }),
      [['#include <common>', '#include <common>\nattribute vec4 aA,aB;varying vec4 vG;varying vec3 vW;'],
        ['#include <beginnormal_vertex>', 'float ca=cos(aA.w),sa=sin(aA.w); vec3 objectNormal=normalize(vec3(sa*.55+position.x*ca*1.1,1.,ca*.55-position.x*sa*1.1));'],
        ['#include <begin_vertex>', `float t=position.y,hb=aB.x*(1.-.62*uSnow),w=uWind.z; vec2 gu=aA.xz*.022-uWind.xy*uTime*(.012+w*.05); float gust=texture2D(uNoise,gu).r,small=texture2D(uNoise,aA.xz*.21+uTime*.05).g;
          vec2 bend=vec2(sa,ca)*(.16+.35*aB.z)*.8+uWind.xy*(w*(gust*1.7-.1))+(vec2(small,gust)-.5)*(.18+w*.5)+uWind.xy*sin(uTime*(3.+w*4.)+aA.x*2.1+aA.z*1.7+aB.z*4.)*w*.14; float L=length(bend); bend*=min(1.,1.15/max(L,.001)); L=min(L,1.15);
          vec3 transformed=vec3(aA.x,aA.y,aA.z)+vec3(ca*position.x*aB.y,0.,-sa*position.x*aB.y)+vec3(bend.x*t*t*hb,t*hb*(1.-.34*L*L*t),bend.y*t*t*hb); vG=vec4(t,aB.z,aB.w,gust); vW=transformed;`]],
      [['#include <common>', '#include <common>\nvarying vec4 vG;varying vec3 vW;'],
        ['#include <map_fragment>', `vec3 lo=vec3(.030,.052,.010),hi=mix(vec3(.095,.185,.022),vec3(.20,.265,.05),vG.y); hi=mix(hi,vec3(.36,.31,.14),step(.88,vG.y)*.75); float mac=texture2D(uNoise,vW.xz*.021).b;
          vec3 c=mix(lo,hi,pow(vG.x,1.25))*(.62+.55*mac+.25*vG.z); c*=1.-.3*uWet; c=mix(c,vec3(.80,.85,.92),clamp(uSnow*(vG.x*1.2+.15*vG.y)-.12,0.,.95)); diffuseColor.rgb=c;`],
        ['#include <roughnessmap_fragment>', 'float roughnessFactor=mix(.72,.4,uWet);'],
        ['#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal=normalize(vNormal);'],
        ['#include <lights_fragment_end>', '#include <lights_fragment_end>\nfloat thru=pow(clamp(dot(normalize(vViewPosition),-uSunV),0.,1.),2.5)*vG.x; reflectedLight.directDiffuse+=diffuseColor.rgb*vec3(1.1,1.2,.5)*uSunC*thru*.55*(1.-uSnow); reflectedLight.indirectDiffuse*=.35+.65*vG.x; reflectedLight.indirectSpecular*=.16+.2*uWet; reflectedLight.directSpecular*=.35;']]);
    const grass = new T.Mesh(bl, grassM); grass.frustumCulled = false; grass.receiveShadow = true; scene.add(grass);

    const fl = (() => { const n = phone ? 130 : 330, g = new T.InstancedBufferGeometry(), a = new Float32Array(n * 4), b = new Float32Array(n * 4); g.setAttribute('position', new T.Float32BufferAttribute([-1, 0, 1, 1, 0, 1, 1, 0, -1, -1, 0, -1], 3)); g.setAttribute('normal', new T.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
      for (let i = 0; i < n; i++) { let x, z, d, k = 0; do { d = 3.4 + 21 * rnd(); x = d * (rnd() * 2 - 1) * half + (rnd() - .5) * 5; z = CZ - d; } while (k++ < 9 && fbm(x * .33 + 70, z * .33, 2) < .52); a.set([x, H(x, z) + .27 + rnd() * .2, z, rnd() * 6.28], i * 4); b.set([(.013 + rnd() * .009) * (1 + d * .06), rnd(), .25 + rnd() * .5, rnd()], i * 4); }
      g.setAttribute('aA', new T.InstancedBufferAttribute(a, 4)); g.setAttribute('aB', new T.InstancedBufferAttribute(b, 4)); g.instanceCount = n;
      const m = patch(new T.MeshStandardMaterial({ side: T.DoubleSide, roughness: .8 }), [['#include <common>', '#include <common>\nattribute vec4 aA,aB;varying vec2 vQ;varying vec4 vB;'], ['#include <begin_vertex>', 'float gust=texture2D(uNoise,aA.xz*.022-uWind.xy*uTime*(.012+uWind.z*.05)).r; vec3 q=vec3(position.x,position.z*-aB.z*.9,position.z)*aB.x; float ca=cos(aA.w*.12),sa=sin(aA.w*.12); q.xz=mat2(ca,-sa,sa,ca)*q.xz; vec3 transformed=aA.xyz+q+vec3(uWind.x,0.,uWind.y)*(gust*1.6-.1+.12*sin(uTime*4.+aA.x*3.))*uWind.z*.3; vQ=position.xz; vB=aB;']],
        [['#include <common>', '#include <common>\nvarying vec2 vQ;varying vec4 vB;'], ['#include <map_fragment>', 'float R=length(vQ),an=atan(vQ.y,vQ.x)+vB.w*6.; float pet=.60+.38*sqrt(abs(cos(an*(vB.y<.6?4.5:2.5)))); if(R>pet||uSnow>.35)discard; vec3 pc=vB.y<.6?vec3(.86,.87,.84):vB.y<.86?vec3(.86,.62,.05):vec3(.42,.30,.72); diffuseColor.rgb=mix(vec3(.80,.50,.03),pc*(.6+.4*R),smoothstep(.24,.32,R));']]); const o = new T.Mesh(g, m); o.frustumCulled = false; o.receiveShadow = true; scene.add(o); return o; })();

    /* ---------- sky: air, sun, moon, stars, and clouds with depth ---------- */
    const K = { ray: { value: new T.Vector4() }, rot: { value: new T.Matrix3() }, sunD: { value: v3(0, 1, 0) }, moonD: { value: v3(0, 1, 0) }, zen: { value: new T.Color() }, hor: { value: new T.Color() }, glow: { value: new T.Color() }, fogC: { value: new T.Color() }, fogA: { value: 0 }, day: { value: 1 }, cov: { value: .3 }, cSun: { value: new T.Color() }, cAmb: { value: new T.Color() }, cLow: { value: new T.Color() }, t: { value: 0 }, wnd: { value: new T.Vector2() }, n3: { value: noise3 }, cl: { value: null }, res: { value: new T.Vector2() }, flash: { value: 0 }, moonN: { value: v3(0, 0, 1) }, prev: { value: null }, keep: { value: 0 }, jit: { value: 0 }, dens: { value: 1 }, noise: { value: noise2 } };
    const quad = new T.BufferGeometry(); quad.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const ray = 'uniform vec4 ray;uniform mat3 rot;varying vec2 vN;', vtx = 'varying vec2 vN;void main(){vN=position.xy;gl_Position=vec4(position.xy,1.,1.);}', dirF = 'vec3 dirOf(){return normalize(rot*vec3((vN.x-ray.z)*ray.x,(vN.y-ray.w)*ray.y,-1.));}';
    const cloudM = new T.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: K, vertexShader: vtx, defines: { STEPS: Q.steps }, fragmentShader: `precision highp float;precision highp sampler3D;${ray}${dirF}
      uniform sampler3D n3;uniform sampler2D prev;uniform float keep,jit;uniform vec3 sunD,moonD,cSun,cAmb,cLow;uniform float cov,t,flash,dens,day;uniform vec2 wnd;
      const float LO=1100.,HI=2700.;
      float den(vec3 p,bool fine){ float h=(p.y-LO)/(HI-LO); if(h<0.||h>1.)return 0.; vec3 q=p; q.xz+=wnd*t; q.xz+=h*260.; float b=texture(n3,q*.000105).r*.72+texture(n3,q*.00031+.37).r*.28;
        float shape=smoothstep(0.,.13,h)*mix(smoothstep(1.,.28,h),smoothstep(1.,.72,h),cov*cov); float th=mix(.64,.27,sqrt(cov)); float d=(b-th)*3.6*shape+(shape-1.)*.25; if(d<=0.)return 0.;
        if(fine){ vec2 e=texture(n3,q*.0013).rg; d-=(1.-e.g)*.30*(1.-.45*cov)+(1.-texture(n3,q*.0041).g)*.13; } return clamp(d*1.7,0.,1.); }
      float hash(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
      void main(){ vec3 d=dirOf(); if(d.y<.015){gl_FragColor=vec4(0.,0.,0.,1.);return;} float a=LO/d.y,b=min(HI/d.y,a+5200.); float st=(b-a)/float(STEPS),x=a+st*fract(hash(gl_FragCoord.xy)+jit); vec3 L=day>.04?sunD:moonD; L=normalize(vec3(L.x,max(L.y,.12),L.z));
        float mu=dot(d,L),ph=mix(.62/pow(1.36-1.2*mu,1.5)*.4,.55,.45); float T=1.; vec3 C=vec3(0.); float dist=0.,ws=0.;
        for(int i=0;i<STEPS;i++){ vec3 p=d*x; float s=den(p,true); if(s>.004){ float od=0.; od+=den(p+L*110.,true)*150.; od+=den(p+L*330.,false)*260.; od+=den(p+L*760.,false)*480.; od*=.0062*dens; float h=(p.y-LO)/(HI-LO);
            float beer=max(exp(-od),.32*exp(-od*.28)); float powd=1.-exp(-s*7.); vec3 li=cSun*beer*ph*mix(1.,powd,.45)+mix(cLow,cAmb,smoothstep(0.,.85,h))*(.55+.45*h)+vec3(.75,.82,1.)*flash*(.5+.9*texture(n3,p*.0002).r);
            float e=exp(-s*st*.0072*dens); C+=T*(1.-e)*li; dist+=T*(1.-e)*x; ws+=T*(1.-e); T*=e; if(T<.012)break; } x+=st; }
        dist=ws>0.?dist/ws:0.; gl_FragColor=vec4(C,T); gl_FragColor=mix(gl_FragColor,vec4(0.,0.,0.,1.),smoothstep(.10,.02,d.y)*.85); gl_FragColor=mix(gl_FragColor,texelFetch(prev,ivec2(gl_FragCoord.xy),0),keep); }` });
    const airF = `uniform vec3 zen,hor,glow,sunD,moonD,fogC;uniform float fogA,day,cov;
      vec3 air(vec3 d){ float y=max(d.y,0.); vec3 c=mix(hor,zen,1.-exp(-y*3.1)); float mu=max(dot(d,sunD),0.); c+=glow*(pow(mu,6.)*.42+pow(mu,60.)*1.5)*exp(-y*1.6); return c; }`;
    const skyM = new T.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: K, vertexShader: vtx, fragmentShader: `precision highp float;${ray}${dirF}${airF}uniform sampler2D cl,noise;uniform vec3 moonN;uniform vec2 res;uniform float t;uniform vec3 cSun;
      float h1(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
      void main(){ vec3 d=dirOf(); vec3 c=air(d); float nt=1.-smoothstep(0.,.35,day);
        if(nt>0.){ vec3 g=d*170.,ip=floor(g),f=fract(g)-.5; float s=h1(ip),m=smoothstep(.985,1.,s); vec3 o=(vec3(h1(ip+3.),h1(ip+7.),h1(ip+11.))-.5)*.5; float r=length(f-o); c+=nt*m*smoothstep(.16,.0,r)*(.25+.75*h1(ip+5.))*(.7+.3*sin(t*2.+s*900.))*vec3(.85,.92,1.)*.55*smoothstep(.02,.2,d.y);
          float mm=dot(d,moonD); vec3 u=normalize(cross(moonD,vec3(0.,1.,0.))),v=cross(u,moonD); vec2 q=(vN-moonN.xy)*vec2(moonN.z,1.)/.058; float R=mm>0.?length(q):99.; float disc=smoothstep(1.,.965,R); float mar=texture2D(noise,q*.11+.2).r*.6+texture2D(noise,q*.31).g*.4; c=mix(c,vec3(1.,.97,.88)*(.42+.62*smoothstep(.25,.7,mar))*sqrt(max(0.,1.-R*R*.55))*.62,disc*nt); c+=nt*vec3(.5,.6,.8)*(exp(-max(R-1.,0.)*1.1)*.055+exp(-max(R-1.,0.)*.22)*.016)*(1.-disc); }
        float sd=dot(d,sunD); c+=cSun*smoothstep(.99985,.99993,sd)*22.*step(.001,day)+cSun*pow(max(sd,0.),900.)*2.2*day;
        vec2 cu=gl_FragCoord.xy/res,px=.8/vec2(textureSize(cl,0)); vec4 k=texture2D(cl,cu)*.28+(texture2D(cl,cu+px*vec2(.9,.3))+texture2D(cl,cu+px*vec2(-.3,.9))+texture2D(cl,cu-px*vec2(.9,.3))+texture2D(cl,cu-px*vec2(-.3,.9)))*.18; c=c*k.a+k.rgb; c+=cSun*(pow(max(sd,0.),700.)*2.4+pow(max(sd,0.),40.)*.16)*(.3+.7*k.a)*smoothstep(.0,.3,day)*(1.-fogA); float hz=exp(-max(d.y,0.)*mix(16.,3.2,fogA)); c=mix(c,fogC,clamp(hz*(.35+.65*fogA)+fogA*.45,0.,1.)); if(d.y<0.)c=fogC; gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
    const tri = m => { const o = new T.Mesh(quad, m), s = new T.Scene(); o.frustumCulled = false; s.add(o); return s; }, cloudS = tri(cloudM), skyS = tri(skyM), flat = new T.Camera();
    let rt = new T.WebGLRenderTarget(8, 8, { type: T.HalfFloatType, depthBuffer: false }), rt2 = rt.clone(), drawn = 0, ck = 0;

    /* light from the whole sky, for everything in shade */
    const envM = new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, uniforms: { ...K, over: { value: 0 }, overC: { value: new T.Color() }, gr: { value: new T.Color() } }, vertexShader: 'varying vec3 vD;void main(){vD=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `varying vec3 vD;${airF}uniform float over;uniform vec3 overC,gr;void main(){vec3 d=normalize(vD);vec3 c=mix(air(d),overC*(.55+.6*max(d.y,0.)),over);c=mix(c,fogC,fogA*.7);c=mix(gr,c,smoothstep(-.12,.06,d.y));gl_FragColor=vec4(c,1.);}` });
    const envS = new T.Scene(); envS.add(new T.Mesh(new T.SphereGeometry(10, 24, 16), envM)); const pm = new T.PMREMGenerator(gl); let envRT = null, envKey = '', envAt = -9;

    /* ---------- what falls and drifts ---------- */
    const fall = (n, frag, vert, extra) => { const g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([-.5, 0, 0, .5, 0, 0, .5, 1, 0, -.5, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aR', new T.InstancedBufferAttribute(new Float32Array(n * 4).map(rnd), 4)); g.instanceCount = 0;
      const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: { ...extra, uTime: U.time, uWind: U.wind, col: { value: new T.Color() }, amt: { value: 0 } }, vertexShader: 'attribute vec4 aR;varying vec2 vU;varying float vA;uniform float uTime,amt;uniform vec3 uWind;' + vert, fragmentShader: 'varying vec2 vU;varying float vA;uniform vec3 col;' + frag }); const o = new T.Mesh(g, m); o.frustumCulled = false; o.userData.max = n; scene.add(o); return o; };
    const boxed = 'vec3 B=vec3(26.,17.,24.); vec3 q=vec3(aR.x,aR.y,aR.z)*B; ', anchor = 'q=mod(q,B)-B*vec3(.5,0.,0.); vec3 c0=vec3(cameraPosition.x+q.x,cameraPosition.y-3.+q.y,cameraPosition.z-1.2-q.z); ';
    const rain = fall(phone ? 3200 : 7000, 'void main(){float e=smoothstep(.5,.0,abs(vU.x-.5));gl_FragColor=vec4(col,vA*e*smoothstep(0.,.25,vU.y)*smoothstep(1.,.7,vU.y));\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
      `void main(){${boxed} vec3 vel=vec3(uWind.x*uWind.z*9.,-(8.5+aR.w*2.5),uWind.y*uWind.z*9.); q+=vel*uTime; ${anchor} vec3 al=normalize(vel); vec4 p=viewMatrix*vec4(c0,1.); vec3 va=(viewMatrix*vec4(al,0.)).xyz; float D=-p.z; vec2 sd=normalize(vec2(-va.y,va.x)); float len=.34+aR.w*.3; p.xyz+=va*(position.y-.5)*len; p.xy+=sd*position.x*(.0045+D*.0014); vU=vec2(position.x+.5,position.y); vA=(.22+.5*aR.w)*smoothstep(.6,2.5,D)*smoothstep(26.,12.,D)*.8; gl_Position=projectionMatrix*p; }`, {});
    const flakes = fall(phone ? 2600 : 5200, 'void main(){float r=length(vU-.5);gl_FragColor=vec4(col,vA*smoothstep(.5,.12,r));\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
      `void main(){${boxed} float ph=aR.w*40.; q+=vec3(uWind.x*uWind.z*5.,-(.8+aR.w*.7),uWind.y*uWind.z*5.)*uTime+vec3(sin(uTime*.9+ph),0.,cos(uTime*.7+ph))*.35; ${anchor} vec4 p=viewMatrix*vec4(c0,1.); float D=-p.z; p.xy+=(position.xy-vec2(0.,.5))*(.022+.03*aR.w+D*.0012); vU=vec2(position.x+.5,position.y); vA=smoothstep(.5,2.,D)*smoothstep(25.,14.,D)*.95; gl_Position=projectionMatrix*p; }`, {});
    const mist = fall(16, 'uniform sampler2D noise;uniform float uTime;varying float vS;void main(){vec2 u=vU;float e=smoothstep(0.,.3,u.x)*smoothstep(1.,.7,u.x)*smoothstep(0.,.35,u.y)*smoothstep(1.,.45,u.y);float n=texture2D(noise,u*vec2(.55,.22)+vec2(uTime*.004+vS,vS*3.)).r*.65+texture2D(noise,u*vec2(1.3,.5)-vec2(uTime*.006,vS)).g*.35;gl_FragColor=vec4(col,vA*e*smoothstep(.22,.8,n));\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
      'varying float vS;void main(){ float z=-14.+34.*aR.z; float x=mod(aR.x*60.+uTime*(.25+uWind.z*2.)*uWind.x*(.6+aR.w),60.)-30.; float y=6.2*exp(-(x*x/338.+z*z/722.))-1.3+aR.y*1.6; vec4 p=viewMatrix*vec4(x,y,z,1.); p.xy+=position.xy*vec2(26.,5.5+3.*aR.w); vU=vec2(position.x+.5,position.y); vS=aR.w; vA=amt; gl_Position=projectionMatrix*p; }', { noise: { value: noise2 } });
    /* leaves that the wind tears off */
    const loose = (() => { const n = 60, m = new T.InstancedMesh(new T.PlaneGeometry(.11, .075), new T.MeshStandardMaterial({ color: 0x7d8a2c, side: T.DoubleSide, roughness: .7 }), n); m.frustumCulled = false; const r = [...Array(n)].map(() => [rnd(), rnd(), rnd(), rnd()]), o = new T.Object3D(); m.userData.go = (t, w) => { m.count = Math.round(mix(4, n, ss(18, 50, w))); const k = clamp(w / 45, .12, 1.3); for (let i = 0; i < m.count; i++) { const a = r[i], q = (t * (.09 + k * .22) + a[0]) % 1, x0 = (a[1] - .5) * 7, y0 = top0 + 4 + a[2] * 5; const x = x0 + U.wind.value.x * q * (3 + k * 22) + Math.sin(q * 14 + i) * .5, z = (a[3] - .3) * 6 + U.wind.value.y * q * 8 + Math.cos(q * 11 + i) * .4; o.position.set(x, Math.max(H(x, z) + .04, y0 - q * (y0 - 4) * 1.5 + Math.sin(q * 20 + i) * .25), z); o.rotation.set(q * 19 + i, q * 13, i + q * 9); const s = Math.min(1, q * 12, (1 - q) * 10); o.scale.setScalar(.6 + a[2] * .7); o.scale.multiplyScalar(Math.max(.001, s)); o.updateMatrix(); m.setMatrixAt(i, o.matrix); } m.instanceMatrix.needsUpdate = true; }; scene.add(m); return m; })();
    /* a bolt far behind the hill */
    const bolt = new T.Mesh(new T.BufferGeometry(), new T.MeshBasicMaterial({ color: new T.Color(9, 10, 14), fog: false, side: T.DoubleSide, transparent: true })); bolt.visible = false; bolt.frustumCulled = false; scene.add(bolt);
    const strike = () => { const p = [], ix = [], run = (x, y, wd, to) => { while (y > to) { const ny = y - 4 - rnd() * 9, nx = x + (rnd() - .5) * 13, b = p.length / 3; p.push(x - wd, y, 0, x + wd, y, 0, nx - wd * .9, ny, 0, nx + wd * .9, ny, 0); ix.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); if (wd > .35 && rnd() > .78) run(nx, ny, wd * .4, ny - 20 - rnd() * 40); x = nx; y = ny; } }; run(0, 190, .55, 0); const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setIndex(ix); bolt.geometry.dispose(); bolt.geometry = g; bolt.position.set((phone ? 6 : 30) + (rnd() - .5) * (phone ? 50 : 150), 0, -240); };

    /* ---------- one frame ---------- */
    const cam = new T.PerspectiveCamera(60, 1, .1, 900), C = (a, b, t) => new T.Color(...a).lerp(new T.Color(...b), t); let W = 1, Hh = 1, dpr = 1, shx = 0, look = 0, lookT = 0, n = 0, lastStrike = -1, slow = 0, scale = 1; const shy = -.594;
    const size_ = (w, h) => { W = w; Hh = h; dpr = Math.min(Q.dpr, window.devicePixelRatio || 1) * scale; gl.setPixelRatio(dpr); gl.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); shx = w < 620 ? .1 : .32; const m = cam.projectionMatrix.elements; m[8] = -shx; m[9] = -shy; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); const tn = Math.tan(cam.fov * Math.PI / 360); K.ray.value.set(tn * cam.aspect, tn, shx, shy); for (const o of [rt, rt2]) o.setSize(Math.max(2, Math.round(w * dpr * Q.cloud)), Math.max(2, Math.round(h * dpr * Q.cloud))); drawn = 0; K.res.value.set(gl.domElement.width, gl.domElement.height); n = 0; };
    const frame = (t, dt, S) => {
      const day = ss(-7, 9, S.alt), low = Math.exp(-(((S.alt - 1) / 7) ** 2)), over = ss(.5, 1, S.cloud), storm = S.storm, o3 = over * (1 - .0 * storm);
      /* where the sun and moon stand: low sun in the picture, high sun from the side */
      const el = (S.alt < 25 ? S.alt + 6 * (1 - ss(6, 25, S.alt)) : S.alt) * Math.PI / 180, az = mix(phone ? 9 : 14, 47, ss(3, 30, S.alt)) * Math.PI / 180;
      K.sunD.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize(); K.moonD.value.set(Math.sin(.17) * Math.cos(.56), Math.sin(.56), -Math.cos(.17) * Math.cos(.56)).normalize();
      /* colours of the air */
      let zen = C([.0016, .0032, .0098], [.062, .185, .58], day), hor = C([.0065, .0115, .024], [.50, .68, .90], day); zen = zen.lerp(new T.Color(.050, .080, .21), low * .85 * day); hor = hor.lerp(new T.Color(.80, .30, .115), low * .9 * ss(-8, 0, S.alt));
      const grey = C([.019, .023, .034], [.60, .66, .72], day).multiplyScalar(1 - .55 * storm); hor.lerp(grey, over * .85); zen.lerp(grey.clone().multiplyScalar(.8), over * .7);
      K.zen.value.copy(zen); K.hor.value.copy(hor); K.glow.value.setRGB(1.3, .62, .22).multiplyScalar(low * ss(-9, -1, S.alt) * (1 - over * .85)).add(new T.Color(.35, .33, .28).multiplyScalar(day * (1 - low) * (1 - over)));
      const fogC = hor.clone().lerp(grey, S.fog * .7).lerp(C([.012, .011, .010], [.62, .54, .40], day), S.smog * S.fog * .55); fogC.multiplyScalar(1 - .1 * S.rain); K.fogC.value.copy(fogC); K.fogA.value = clamp(S.fog * .92 + S.rain * .28 + S.snow * .42); K.day.value = day;
      scene.fog.color.copy(fogC); scene.fog.density = .0021 + S.fog * .040 + S.rain * .0065 + S.snow * .011;
      /* sun or moon */
      const sc = new T.Color(1, .955, .87).lerp(new T.Color(1, .50, .20), low), up_ = ss(-1.5, 5, S.alt), nightL = 1 - ss(-9, -2, S.alt), shade = 1 - .965 * over, clear = 1 - S.fog * .72;
      const flash0 = (() => { if (storm < .3) return 0; const k = Math.floor(t / 4.6), q = t / 4.6 - k; if (k !== lastStrike) { lastStrike = k; strike(); } bolt.visible = q < .045; return q < .13 ? (1 - q / .13) * (.55 + .45 * Math.sin(q * 140)) * storm : 0; })(); if (storm < .3) bolt.visible = false;
      if (up_ > .02) { sun.color.copy(sc); sun.intensity = 5.2 * up_ * (1 - .25 * low) * shade * clear; sun.position.copy(K.sunD.value).multiplyScalar(42).add(sun.target.position); } else { sun.color.setRGB(.62, .74, 1); sun.intensity = .16 * nightL * shade * clear; sun.position.copy(K.moonD.value).multiplyScalar(42).add(sun.target.position); }
      U.sunC.value.copy(sun.color).multiplyScalar(sun.intensity * .55);
      K.cSun.value.copy(up_ > .02 ? sc : new T.Color(.5, .62, .9)).multiplyScalar(up_ > .02 ? 3.1 * Math.max(.12, up_) * (1 - .55 * over) * (1 - .5 * storm) : .05 * nightL); const amb = C([.011, .015, .027], [.52, .60, .72], day).lerp(new T.Color(.42, .30, .34), low * .55 * ss(-8, 1, S.alt)); K.cAmb.value.copy(amb).multiplyScalar(1 + .15 * over - .5 * storm); K.cLow.value.copy(amb).multiplyScalar(.62 - .22 * over - .2 * storm + .1 * day); K.cov.value = mix(.12, 1, clamp(S.cloud)); K.dens.value = 1 + over * .5 + storm * .8; K.flash.value = flash0 * 2.2; K.t.value = t; K.wnd.value.set(-9 - S.wind * .9, 3);
      gl.toneMappingExposure = mix(4.6, .86, ss(-12, -1, S.alt)) * (1 + .22 * over * day + .2 * S.fog * day + .28 * S.snow * day) * (1 + flash0 * .35);
      /* weather on the ground */
      const wn = clamp(S.wind / 60, .03, 1.1); U.time.value = t; U.haze.value = .74; U.farC.value.copy(fogC).multiplyScalar(mix(.2, 1, Math.max(day, S.fog)) * (1 - .5 * S.snow * (1 - S.fog)) * (1 - .3 * S.rain)); U.night.value = 1 - ss(-9, -1, S.alt); U.wind.value.set(.93, .36, wn); U.wet.value = clamp(S.rain * 1.5); U.snow.value = clamp(S.snow * 1.25);
      /* camera, with a slow drift */
      look += (lookT - look) * Math.min(1, dt * 4); const cx = look * 3 + Math.sin(t * .11) * .25, eye = H(cx, CZ) + 1.55; cam.position.set(cx, eye, CZ); cam.rotation.set(0, Math.atan2(cx, CZ), 0); cam.updateMatrixWorld(); K.rot.value.setFromMatrix4(cam.matrixWorld); U.sunV.value.copy(sun.position).sub(sun.target.position).normalize().transformDirection(cam.matrixWorldInverse);
      const key = [S.alt, day * 9, S.cloud * 14, S.fog * 10, S.snow * 6, storm * 6, S.smog * 4].map(v => Math.round(v * 1.2)).join(); if (key !== envKey && (t - envAt > .5 || !envRT)) { envKey = key; envAt = t; envM.uniforms.over.value = over; envM.uniforms.overC.value.copy(grey); envM.uniforms.gr.value.copy(C([.06, .08, .03], [.62, .66, .72], clamp(S.snow * 1.2))).multiply(hor).multiplyScalar(.5); const o = envRT; envRT = pm.fromScene(envS, 0, .1, 50); scene.environment = envRT.texture; o && o.dispose(); }
      { const m = K.moonD.value.clone().multiplyScalar(500).add(cam.position).project(cam); K.moonN.value.set(m.x, m.y, cam.aspect); }
      scene.environmentIntensity = .95 + flash0 * 5 * (1 - day * .5);
      const pc = fogC.clone().lerp(new T.Color(1, 1, 1).multiplyScalar(day * .75 + .03), .45); rain.geometry.instanceCount = Math.round(rain.userData.max * clamp(S.rain * 1.1)); rain.visible = S.rain > .02; rain.material.uniforms.col.value.copy(pc).multiplyScalar(1.15 + flash0 * 4); flakes.geometry.instanceCount = Math.round(flakes.userData.max * clamp(S.snow * 1.15)); flakes.visible = S.snow > .02; flakes.material.uniforms.col.value.setRGB(1, 1, 1).multiplyScalar(day * .95 + .06); mist.geometry.instanceCount = 16; mist.visible = S.fog > .02 || S.rain > .5; mist.material.uniforms.amt.value = S.fog * .62 + S.rain * .12; mist.material.uniforms.col.value.copy(fogC).multiplyScalar(1.12);
      loose.visible = S.snow < .3; if (loose.visible) loose.userData.go(t, S.wind);
      /* draw: clouds small, then sky, then the land */
      if (n++ % (n < 4 ? 1 : 2) === 0) { [rt, rt2] = [rt2, rt]; K.prev.value = rt2.texture; { const g = K.cov.value * 3 + day * 4 + over + storm + S.fog; const by = Math.abs(g - ck); if (by > .006) drawn = by > .3 ? 0 : Math.min(drawn, 2); ck = g; } K.keep.value = flash0 > .02 ? .35 : Math.min(.93, drawn / (drawn + 1)); K.jit.value = (drawn * .61803) % 1; drawn++; gl.setRenderTarget(rt); gl.render(cloudS, flat); gl.setRenderTarget(null); } K.cl.value = rt.texture; gl.clear(); gl.render(skyS, flat); gl.render(scene, cam);
      /* a slow phone gets fewer pixels and fewer blades */
      if (dt > 0 && n > 20) { slow = slow * .95 + (dt > .034 ? 1 : dt < .02 ? -.5 : 0) * .05; if (slow > .75 && scale > .55) { scale *= .82; bl.instanceCount = Math.round(bl.instanceCount * .75); slow = 0; size_(W, Hh); } }
    };
    return { frame, size: size_, look: v => { lookT = clamp(v, -1, 1); }, stats: () => ({ ...gl.info.render, twigs: twigs.length }) };
  }
};
