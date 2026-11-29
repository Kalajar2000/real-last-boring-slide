// panel: a macro shot of a 1940s instrument panel. One meter reads the speed-up as k, one slide shows how far the rod is out.
import * as THREE from 'three';
import { CONTENT } from '../content.js';
import { frame, ss, lerp, clamp, ease, rng, FONT } from '../engine/kit.js';
import { M, SL, DEG, PRINT, phiOf, makeCardPaper, makeCardPrint, makeStrip, makeSlideFace, makeCrackle, makeTurning, makeSmudge } from './panel/tex.js';

const K_REST = -0.035, K_STOP = -0.04;                     // the needle rests on a pin just under 1x
const ROD = [0.8, 7.1, 13.4, 19.7, 26], ROD_AT = [0.22, 0.38, 0.54, 0.7];   // rod withdrawn, %: four pulls, timed as fractions of the third beat
const SX = -11.7, SY = -0.3;                               // where the slide plate sits on the panel
const LAMP = [-6.5, 4.5];                                  // pilot lamp
const KEY_DIR = new THREE.Vector3(-0.336, 0.695, 0.635).normalize(), KEY_DIST = 40;   // the one soft source: above, a little left

// camera per moment: target on the panel, span (visible height in landscape, width in portrait), angles in degrees, frame shift, focus
const CAM = {
  land: [
    { tx: 0.0, ty: 0.7, span: 17.4, minW: 25, hx: 6.0, lift: 0.05, yaw: 11, pitch: -14, x: 0.21, y: 0.03, gain: 5, dead: 0.9 },
    { tx: 0.0, ty: 0.7, span: 14.6, minW: 21, hx: 6.0, lift: 0.05, yaw: 8, pitch: -15.5, x: 0.21, y: 0.03, gain: 5, dead: 0.9 },
    { tx: 0.0, ty: 1.3, span: 13.0, minW: 19, hx: 4.75, lift: 0.03, yaw: 6, pitch: -17.5, x: 0.277, y: 0.185, gain: 5.5, dead: 0.85 },
    { tx: SX + 0.25, ty: SY - 0.5, span: 15.4, minW: 23, hx: 2.8, lift: 0.09, yaw: 17, pitch: -4, x: 0.23, y: 0.0, gain: 4.5, dead: 1.0 },
  ],
  port: [
    { tx: 0.0, ty: 0.2, span: 13.6, yaw: 7, pitch: -13, x: 0, y: 0.215, gain: 7, dead: 0.8 },
    { tx: 0.0, ty: 0.35, span: 11.2, yaw: 5, pitch: -15, x: 0, y: 0.215, gain: 7, dead: 0.8 },
    { tx: 0.0, ty: 0.9, span: 10.0, yaw: 4, pitch: -17, x: 0, y: 0.24, gain: 8, dead: 0.75 },
    { tx: SX, ty: SY, span: 13.0, yaw: 14, pitch: -3, x: 0.06, y: 0.22, gain: 6, dead: 0.9 },
  ],
};
const mixCam = (a, b, t, o) => { for (const k in a) o[k] = lerp(a[k], b[k] ?? a[k], t); return o; };

const GLASS_FRAG = /* glsl */`
  uniform vec3 uBoxC, uBoxN, uBoxU, uBoxV, uBoxCol, uB2C, uB2N, uB2U, uB2V, uB2Col; uniform vec2 uBoxH, uB2H; uniform float uWarm;
  varying vec3 vWp, vWn;
  float hash(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
  // where the mirror ray lands on a flat light: its two coordinates across the panel, or 9 if it misses
  vec2 hit(vec3 R, vec3 C, vec3 Nn, vec3 U, vec3 Vv, vec2 H){ float dn=dot(R,Nn); if(abs(dn)<1e-4) return vec2(9.); float t=dot(C-vWp,Nn)/dn; if(t<=0.) return vec2(9.); vec3 q=vWp+R*t-C; return clamp(vec2(dot(q,U)/H.x,dot(q,Vv)/H.y),-9.,9.); }
  void main(){
    vec3 N=normalize(vWn), V=normalize(cameraPosition-vWp), R=reflect(-V,N);
    float F=.04+.96*pow(clamp(1.-dot(N,V),0.,1.),5.);                 // clamped: where the glass faces the lens the base can dip below zero
    // the soft source seen in the glass: a long window with glazing bars
    vec2 a=hit(R,uBoxC,uBoxN,uBoxU,uBoxV,uBoxH);
    vec3 c=uBoxCol*smoothstep(1.,.86,abs(a.x))*smoothstep(1.,.55,abs(a.y))*mix(.5,1.,smoothstep(.0,.03,abs(fract(a.x*1.5+.5)-.5)/1.5));
    // the wall behind the camera: a broad, faint veil low on the glass
    vec2 b=hit(R,uB2C,uB2N,uB2U,uB2V,uB2H); c+=uB2Col*smoothstep(1.,.15,abs(b.x))*smoothstep(1.,.15,abs(b.y));
    // the rest of the room, very dim, and the lit strip seen warm at grazing angles
    c+=vec3(.35,.42,.55)*(.25+.75*smoothstep(-.2,.9,R.y))*.5;
    c+=vec3(1.,.62,.3)*uWarm*.35*smoothstep(.2,-.6,R.y);
    // dust and a wiped smear: only visible where the glass has something to reflect
    vec2 g=vWp.xy*26.; vec2 id=floor(g); float d=length(fract(g)-.5-(vec2(hash(id),hash(id+7.3))-.5)*.7);
    float speck=step(.93,hash(id+3.1))*smoothstep(.16,.04,d);
    float smear=.5+.5*sin(vWp.x*3.1+vWp.y*5.7+sin(vWp.y*2.3)*2.);
    vec3 col=c*F*(1.+.35*smear)+vec3(.55,.6,.7)*speck*.07;
    gl_FragColor=vec4(max(col,0.),1.);
  }`;
const WORLD_VERT = /* glsl */`varying vec3 vWp, vWn; void main(){ vec4 w=modelMatrix*vec4(position,1.); vWp=w.xyz; vWn=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }`;
const JEWEL_FRAG = /* glsl */`
  uniform vec3 uCol; uniform float uLevel; varying vec3 vWp, vWn;
  void main(){
    vec3 N=normalize(cross(dFdx(vWp),dFdy(vWp))+vec3(0.,0.,1e-9)), V=normalize(cameraPosition-vWp); float f=abs(dot(N,V));
    vec3 Ns=normalize(vWn); float core=pow(max(dot(Ns,V),0.),2.5);
    vec3 col=uCol*(.10+.55*pow(f,3.)+1.3*core*core)*uLevel;        // the filament glows through the middle of the lens
    col+=vec3(.5,.55,.65)*pow(max(dot(reflect(-V,N),normalize(vec3(-.28,.64,.72))),0.),40.)*1.5;   // the room in one facet
    gl_FragColor=vec4(col,1.);
  }`;
const COC = /* glsl */`
  uniform mat4 uPI; uniform vec3 uPN; uniform float uPD,uZf,uGain,uDead,uMax,uScale;
  // the panel is a plane, so its depth under any pixel is known exactly: no depth buffer needed
  float coc(vec2 uv){ vec4 q=uPI*vec4(uv*2.-1.,1.,1.); vec3 r=q.xyz/q.w; float z=-r.z*uPD/dot(uPN,r);
    float d=z-uZf; d*=d<0.?1.25:1.; return clamp((abs(d)-uDead)*uGain,0.,uMax)*uScale; }`;

export default {
  id: 'panel', title: 'Reading the counter', enterWith: 'iris',
  grade: { bloom: 0.9, threshold: 1.3, halation: 0.32, ca: 0.0014, contrast: 1.09, sat: 1.02, vignette: 0.5, grain: 0.05, lift: [0.0, 0.003, 0.009], gain: [1.0, 0.99, 0.975] },
  beats: CONTENT.panel.map((c, i) => ({ ...c, ...[{ delay: 1.5, dur: 3.2, hold: 5 }, { delay: 0.15, dur: 2.6, hold: 6 }, { delay: 0.1, dur: 3.8, hold: 6 }][i] })),

  async create(ctx) {
    const R = ctx.renderer, mobile = ctx.mobile, aniso = Math.min(16, R.capabilities.getMaxAnisotropy());
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(24, 1, 2, 220);
    const add = (o, parent = scene) => { parent.add(o); return o; };
    const lathe = (pts, seg = 128) => { const g = new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), seg); g.rotateX(Math.PI / 2); return g; };   // axis along +z, out of the panel
    const arc = (cx, cz, r, a0, a1, n) => Array.from({ length: n + 1 }, (_, i) => { const a = (a0 + (a1 - a0) * i / n) * DEG; return [cx + r * Math.cos(a), cz + r * Math.sin(a)]; });
    const shadowed = (m, cast = true, recv = true) => { m.castShadow = cast; m.receiveShadow = recv; return m; };
    // the big textures are built and sent to the GPU one at a time, with the frame handed back in between, so the scene before this one does not hitch
    const ready = async (...tex) => { for (const t of tex) R.initTexture(t); await new Promise(r => setTimeout(r, 0)); return tex[0]; };

    /* ---------- the room, as seen in metal and glass: one long soft window above, dim cool fill ---------- */
    const boxC = KEY_DIR.clone().multiplyScalar(KEY_DIST), boxN = KEY_DIR.clone().negate();
    const boxU = new THREE.Vector3(0, 1, 0).cross(boxN).normalize(), boxV = boxN.clone().cross(boxU).normalize(), boxH = new THREE.Vector2(10.5, 2.7);
    const b2C = new THREE.Vector3(0.19, -0.07, 0.98).normalize().multiplyScalar(KEY_DIST), b2N = b2C.clone().normalize().negate(), b2U = new THREE.Vector3(0, 1, 0).cross(b2N).normalize(), b2V = b2N.clone().cross(b2U).normalize(), b2H = new THREE.Vector2(8, 6.5);
    let envMap = null;
    {
      const env = new THREE.Scene();
      const card = (w, h, pos, col) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide })); m.position.copy(pos); m.lookAt(0, 0, 0); env.add(m); };
      card(boxH.x * 2, boxH.y * 2, boxC, new THREE.Color(9, 10, 12));
      card(60, 26, new THREE.Vector3(34, 6, 30), new THREE.Color(0.2, 0.25, 0.34));       // cool wall to the right
      card(70, 30, new THREE.Vector3(-10, -30, 26), new THREE.Color(0.05, 0.045, 0.04));  // floor bounce
      card(40, 40, new THREE.Vector3(-40, 4, 22), new THREE.Color(0.1, 0.12, 0.16));      // far left
      card(8, 5, new THREE.Vector3(8, 34, 14), new THREE.Color(2.2, 2.4, 2.9));            // a second small skylight, far up
      card(b2H.x * 2, b2H.y * 2, b2C, new THREE.Color(0.55, 0.6, 0.7));                    // pale wall behind the camera
      const pm = new THREE.PMREMGenerator(R); envMap = pm.fromScene(env, 0.035, 1, 200).texture; pm.dispose();
    }
    await ready();
    // the scales are drawn with the display face: make sure it has arrived before any canvas is painted
    if (document.fonts && document.fonts.load) { try { await Promise.race([document.fonts.load(`700 40px ${FONT.display}`), new Promise(r => setTimeout(r, 2500))]); } catch (e) { /* fallback face */ } }

    /* ---------- materials ---------- */
    const std = (o, env) => new THREE.MeshStandardMaterial({ metalness: 0, envMap, envMapIntensity: env, ...o });   // each surface takes its own share of the room
    const crack = makeCrackle(mobile ? 256 : 512, aniso), TILE = 5.12, turning = makeTurning(); await ready(crack.normal, crack.orm);
    crack.normal.repeat.set(140 / TILE, 90 / TILE); crack.orm.repeat.copy(crack.normal.repeat);
    const wear = makeSmudge(128, 31, 0.62, 1), handled = makeSmudge(128, 47, 0.7, 1, 2.6); wear.repeat.set(3, 2); handled.repeat.set(5, 1);
    const paint = std({ color: 0x0a0a0c, map: wear, roughness: 1, normalMap: crack.normal, normalScale: new THREE.Vector2(0.9, 0.9), roughnessMap: crack.orm, aoMap: crack.orm, aoMapIntensity: 1 }, 0.34);
    turning.repeat.set(1, 26);
    const brass = std({ color: 0xbf9650, metalness: 1, roughness: 0.34, roughnessMap: handled, bumpMap: turning, bumpScale: 0.35 }, 1.25);
    const brassDull = std({ color: 0x9c7a41, metalness: 1, roughness: 0.42 }, 1.2);
    const steel = std({ color: 0x8f8f8a, metalness: 1, roughness: 0.34 }, 1.1);
    const plateMat = std({ color: 0x151517, roughness: 0.36 }, 0.55);
    const capMat = std({ color: 0x0c0c0d, roughness: 0.4 }, 0.7);
    const matte = std({ color: 0x050505, roughness: 0.85 }, 0.2);
    const hotPaint = std({ color: 0xff4b1f, roughness: 0.5, emissive: 0xff4b1f, emissiveIntensity: 0.3 }, 0.3);
    const hotZoneMat = std({ color: 0xff4b1f, roughness: 0.6, emissive: 0xff4b1f, emissiveIntensity: 0.85 }, 0.2);

    /* ---------- the panel ---------- */
    shadowed(add(new THREE.Mesh(new THREE.PlaneGeometry(140, 90), paint)), false, true);

    const screwHead = (r) => lathe([[r, 0], [r, 0.3 * r], [0.93 * r, 0.44 * r], [0.66 * r, 0.57 * r], [0.33 * r, 0.63 * r], [0.001, 0.645 * r]], 20);
    const rr = rng(5);
    const screw = (x, y, z, r, mat, parent = scene) => { const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.z = rr() * Math.PI;
      shadowed(add(new THREE.Mesh(screwHead(r), mat), g)); const sl = add(new THREE.Mesh(new THREE.BoxGeometry(1.82 * r, 0.2 * r, 0.08 * r), matte), g); sl.position.z = 0.612 * r; add(g, parent); return g; };

    /* ---------- the meter ---------- */
    const meter = add(new THREE.Group()); meter.position.z = 0.24;
    const ZC = -0.14;                                                   // the card sits a little behind the panel face
    const bezelPts = [[5.78, -0.24], [5.78, 0.1], [5.78, 0.1], [5.72, 0.16], [5.72, 0.16], [5.12, 0.16], [5.12, 0.16], ...arc(4.85, 0.21, 0.25, -12, 180, 14)];
    shadowed(add(new THREE.Mesh(lathe(bezelPts), brass), meter));
    add(new THREE.Mesh(lathe([[4.6, 0.21], [4.6, ZC - 0.02]], 96), matte), meter).receiveShadow = true;
    for (let i = 0; i < 4; i++) { const a = (45 + 90 * i) * DEG; screw(Math.cos(a) * 5.44, Math.sin(a) * 5.44, 0.16, 0.16, brassDull, meter); }

    const printTex = await ready(makeCardPrint(mobile ? 1536 : 3072, aniso)), stripTex = makeStrip(mobile ? 1024 : 2048, aniso); await ready(stripTex.map, stripTex.glow);
    const faceTex = await ready(makeSlideFace(mobile ? 1536 : 2560, aniso));
    const paper = std({ map: makeCardPaper(mobile ? 512 : 1024, aniso), roughness: 0.92 }, 0.25);
    const card = add(new THREE.Mesh(new THREE.CircleGeometry(M.RC + 0.01, 128), paper), meter); card.position.z = ZC; card.receiveShadow = true;
    const print = add(new THREE.Mesh(new THREE.PlaneGeometry(PRINT.W, PRINT.H), std({ map: printTex, transparent: true, roughness: 0.62, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }, 0.25)), meter);
    print.position.set(PRINT.X0 + PRINT.W / 2, PRINT.YT - PRINT.H / 2, ZC + 0.003); print.receiveShadow = true; print.renderOrder = 1;

    const hotZone = add(new THREE.Mesh(new THREE.RingGeometry(M.RBAND, M.RMAJ, 20, 1, Math.PI / 2 - phiOf(1), phiOf(1) - phiOf(M.HOT0)), hotZoneMat), meter); hotZone.position.set(0, M.PY, ZC + 0.0015); hotZone.receiveShadow = true;
    const stripMat = std({ map: stripTex.map, emissiveMap: stripTex.glow, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.3 }, 0.3);
    const strip = add(new THREE.Mesh(new THREE.RingGeometry(M.SIN, M.SOUT, 128, 1, Math.PI / 2 - M.SEND, 2 * M.SEND), stripMat), meter); strip.position.set(0, M.PY, ZC + 0.01); strip.receiveShadow = true;

    // needle: a thin black blade, and its soft shadow lying on the card, pushed away from the light
    const blade = (w) => { const s = new THREE.Shape(); s.moveTo(-0.052 * w, 0.4); s.lineTo(0.052 * w, 0.4); s.lineTo(0.024 * w, M.RTIP - 0.34); s.lineTo(0, M.RTIP); s.lineTo(-0.024 * w, M.RTIP - 0.34); s.closePath(); return new THREE.ShapeGeometry(s); };
    const NZ = 0.3, needle = add(new THREE.Mesh(blade(1), std({ color: 0x060606, roughness: 0.38, metalness: 0.4, side: THREE.DoubleSide }, 0.6)), meter); needle.position.set(0, M.PY, ZC + NZ);
    const nShadow = add(new THREE.Group(), meter); nShadow.position.set(-KEY_DIR.x / KEY_DIR.z * NZ, M.PY - KEY_DIR.y / KEY_DIR.z * NZ, ZC + 0.006);
    [[1.1, 0.36], [2.4, 0.18], [4.2, 0.09]].forEach(([w, a], i) => { const m = add(new THREE.Mesh(blade(w), new THREE.MeshBasicMaterial({ color: 0x0a0806, transparent: true, opacity: a, depthWrite: false })), nShadow); m.position.z = i * 0.0004; m.renderOrder = 2; });
    // hub cap with a zero-adjust screw, stop pins, card screws
    shadowed(add(new THREE.Mesh(lathe([[0.86, 0], [0.86, 0.17], ...arc(0.76, 0.17, 0.1, 0, 80, 5), [0.5, 0.3], [0.3, 0.315], [0.3, 0.315], [0.3, 0.26], [0.001, 0.26]], 64), capMat), meter)).position.set(0, M.PY, ZC);
    screw(0, M.PY, ZC + 0.25, 0.2, brassDull, meter);
    for (const k of [K_STOP - 0.022, 1.045]) { const p = phiOf(k), pin = shadowed(add(new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.36, 12), brassDull), meter)); pin.rotation.x = Math.PI / 2; pin.position.set(3.02 * Math.sin(p), M.PY + 3.02 * Math.cos(p), ZC + 0.18); }
    screw(-2.7, -3.0, ZC, 0.11, brassDull, meter); screw(2.7, -3.0, ZC, 0.11, brassDull, meter);
    shadowed(add(new THREE.Mesh(lathe([[0.46, 0], [0.46, 0.09], ...arc(0.4, 0.09, 0.06, 0, 90, 4), [0.001, 0.15]], 40), capMat), meter)).position.set(0, -3.3, ZC); screw(0, -3.3, ZC + 0.15, 0.17, brassDull, meter);   // zero adjust

    // curved glass: only what it reflects is drawn
    const RG = (4.6 * 4.6 + 0.55 * 0.55) / 1.1, domePts = Array.from({ length: 25 }, (_, i) => { const r = 4.6 * (1 - i / 24) + 0.0001; return [r, 0.21 + Math.sqrt(RG * RG - r * r) - Math.sqrt(RG * RG - 4.6 * 4.6)]; });
    const glassMat = new THREE.ShaderMaterial({ vertexShader: WORLD_VERT, fragmentShader: GLASS_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uBoxC: { value: boxC }, uBoxN: { value: boxN }, uBoxU: { value: boxU }, uBoxV: { value: boxV }, uBoxH: { value: boxH }, uBoxCol: { value: new THREE.Color(6.5, 7.2, 8.6) }, uWarm: { value: 0 },
        uB2C: { value: b2C }, uB2N: { value: b2N }, uB2U: { value: b2U }, uB2V: { value: b2V }, uB2H: { value: b2H }, uB2Col: { value: new THREE.Color(1.8, 2.05, 2.5) } } });
    const glass = add(new THREE.Mesh(lathe(domePts, 96), glassMat), meter); glass.renderOrder = 10;

    /* ---------- the pilot lamp ---------- */
    const lamp = add(new THREE.Group()); lamp.position.set(LAMP[0], LAMP[1], 0);
    shadowed(add(new THREE.Mesh(lathe([[1.0, 0], [1.0, 0.16], [1.0, 0.16], [0.9, 0.3], [0.9, 0.3], ...arc(0.72, 0.3, 0.1, 0, 180, 6), [0.62, 0.14]], 48), brass), lamp));
    add(new THREE.Mesh(lathe([[0.62, 0.3], [0.62, 0.1], [0.001, 0.1]], 32), matte), lamp);
    const jewelMat = new THREE.ShaderMaterial({ vertexShader: WORLD_VERT, fragmentShader: JEWEL_FRAG, uniforms: { uCol: { value: new THREE.Color(7.5, 3.1, 0.8) }, uLevel: { value: 1 } } });
    const jewel = add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.6, 1), jewelMat), lamp); jewel.scale.set(1, 1, 0.72); jewel.position.z = 0.22; lamp.scale.setScalar(0.72); jewel.rotation.set(0.3, 0.5, 0.2);
    const lampLight = add(new THREE.PointLight(0xff9d4d, 7, 5.4, 2), lamp); lampLight.position.set(0, 0, 1.25);

    /* ---------- the rod position slide ---------- */
    const slide = add(new THREE.Group()); slide.position.set(SX, SY, 0);
    const sBrass = brassDull.clone(), sSteel = steel.clone(), slideMats = [[sBrass, 1.2], [sSteel, 1.1], [plateMat, 0.55], [hotPaint, 0.3]];   // their share of the room follows the slide's own light
    {
      const rect = (w, h, r, x = 0, y = 0, P = THREE.Shape) => { const s = new P(), a = x - w / 2, b = y - h / 2; s.moveTo(a + r, b); s.lineTo(a + w - r, b); s.absarc(a + w - r, b + r, r, -Math.PI / 2, 0); s.lineTo(a + w, b + h - r); s.absarc(a + w - r, b + h - r, r, 0, Math.PI / 2); s.lineTo(a + r, b + h); s.absarc(a + r, b + h - r, r, Math.PI / 2, Math.PI); s.lineTo(a, b + r); s.absarc(a + r, b + r, r, Math.PI, 1.5 * Math.PI); return s; };
      const plateShape = rect(SL.W, SL.H, 0.34), slotH = SL.Y1 - SL.Y0 + 0.7, slotY = (SL.Y0 + SL.Y1) / 2;
      plateShape.holes.push(rect(SL.SW, slotH, SL.SW / 2 - 0.001, SL.XS, slotY, THREE.Path));
      const PT = 0.36;                                                  // the plate stands this far proud of the panel
      const plate = shadowed(add(new THREE.Mesh(new THREE.ExtrudeGeometry(plateShape, { depth: PT - 0.15, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.06, bevelSegments: 3, curveSegments: 14 }), plateMat), slide)); plate.position.z = 0.1;
      const face = add(new THREE.Mesh(new THREE.PlaneGeometry(SL.W, SL.H), std({ map: faceTex, transparent: true, roughness: 0.7, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }, 0.25)), slide); face.position.z = PT + 0.004; face.receiveShadow = true; face.renderOrder = 1;
      // a brass liner round the slot, the dark channel behind it, and the steel guide the pointer rides on
      const liner = rect(SL.SW + 0.2, slotH + 0.2, SL.SW / 2 + 0.099, SL.XS, slotY); liner.holes.push(rect(SL.SW, slotH, SL.SW / 2 - 0.001, SL.XS, slotY, THREE.Path));
      shadowed(add(new THREE.Mesh(new THREE.ExtrudeGeometry(liner, { depth: 0.02, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 2, curveSegments: 14 }), sBrass), slide)).position.z = PT + 0.012;
      const floor = add(new THREE.Mesh(new THREE.PlaneGeometry(SL.SW + 0.1, slotH + 0.1), matte), slide); floor.position.set(SL.XS, slotY, 0.02); floor.receiveShadow = true;
      const rod = shadowed(add(new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, slotH - 0.1, 12), sSteel), slide)); rod.position.set(SL.XS, slotY, 0.2);
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) screw(sx * (SL.W / 2 - 0.36), sy * (SL.H / 2 - 0.36), PT, 0.15, sSteel, slide);
    }
    const pointer = add(new THREE.Group(), slide); pointer.position.set(SL.XS, SL.Y0, 0);
    {
      shadowed(add(new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.5, 0.36), sSteel), pointer)).position.z = 0.28;
      const s = new THREE.Shape(); s.moveTo(-0.4, -0.2); s.lineTo(0.22, -0.2); s.lineTo(0.3, -0.15); s.lineTo(SL.XT - SL.XS - 0.05, 0); s.lineTo(0.3, 0.15); s.lineTo(0.22, 0.2); s.lineTo(-0.4, 0.2); s.closePath();
      const flag = shadowed(add(new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 1 }), hotPaint), pointer)); flag.position.z = 0.475;
      shadowed(add(new THREE.Mesh(screwHead(0.1), sBrass), pointer)).position.set(0, 0, 0.535);
    }

    /* ---------- light ---------- */
    const mkKey = (tx, ty, angle, size) => { const l = add(new THREE.SpotLight(0xf1f2f4, 1, 0, angle, 0.9, 2)); l.position.copy(KEY_DIR).multiplyScalar(KEY_DIST).add(V.set(tx, ty, 0)); l.target.position.set(tx, ty, 0); add(l.target);
      l.castShadow = true; l.shadow.mapSize.set(size, size); l.shadow.camera.near = 24; l.shadow.camera.far = 60; l.shadow.bias = -0.0004; l.shadow.normalBias = 0.02; l.shadow.radius = 2.2; return l; };
    const V = new THREE.Vector3(), keyM = mkKey(0, 0.3, 0.25, mobile ? 1024 : 2048), keyS = mkKey(SX, SY - 1.0, 0.25, 1024);
    const stripLight = add(new THREE.PointLight(0xffc48a, 0, 9, 2), meter); stripLight.position.set(0, M.PY + 2.0, 0.5);

    /* ---------- dust in the light: a few slow motes between the lens and the panel, far out of focus ---------- */
    const NM = mobile ? 16 : 26, mg = new THREE.BufferGeometry(), mp = new Float32Array(NM * 3), ms = new Float32Array(NM * 4), mr = rng(21);
    for (let i = 0; i < NM; i++) { mp[i * 3] = -15 + mr() * 24; mp[i * 3 + 1] = -5 + mr() * 13; mp[i * 3 + 2] = 2.5 + mr() * 13; for (let j = 0; j < 4; j++) ms[i * 4 + j] = mr(); }
    mg.setAttribute('position', new THREE.BufferAttribute(mp, 3)); mg.setAttribute('aSeed', new THREE.BufferAttribute(ms, 4));
    const moteMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
      uniforms: { uT: { value: 0 }, uZf: { value: 30 }, uPx: { value: 500 }, uAxis: { value: KEY_DIR } },
      vertexShader: /* glsl */`attribute vec4 aSeed; uniform float uT,uZf,uPx; uniform vec3 uAxis; varying float vA;
        void main(){ vec3 p=position; float t=uT;
          p+=vec3(sin(t*(.05+.07*aSeed.x)+aSeed.y*6.28)*1.6, sin(t*(.04+.05*aSeed.z)+aSeed.w*6.28)*1.1+t*.02*(aSeed.x-.3), cos(t*(.045+.05*aSeed.y)+aSeed.z*6.28)*1.2);
          vec4 mv=viewMatrix*vec4(p,1.); float z=-mv.z, d=(.015+.02*aSeed.w)+.04*abs(uZf-z);   // disc width in world units: wider the further it floats from the focus plane
          float px=d*uPx/z; gl_PointSize=clamp(px,2.,120.);
          vec3 q=p-vec3(0.,.3,0.); float off=length(q-uAxis*dot(q,uAxis));                         // distance from the middle of the key light
          vA=(.4+.8*aSeed.x)*pow(2.5/max(px,2.5),1.3)*exp(-off*off/70.);
          gl_Position=projectionMatrix*mv; }`,
      fragmentShader: /* glsl */`varying float vA; void main(){ float d=length(gl_PointCoord-.5)*2.; float a=smoothstep(1.,.55,d)*(.75+.25*smoothstep(.3,.8,d)); gl_FragColor=vec4(vec3(.85,.93,1.)*vA*a*1.5,1.); }` });
    const motes = add(new THREE.Points(mg, moteMat)); motes.frustumCulled = false; motes.renderOrder = 20;

    /* ---------- depth of field: a half-size gather, then a composite that leaves the focus plane untouched ---------- */
    const TAPS = mobile ? 18 : 30;
    const dofU = () => ({ tA: null, uPI: new THREE.Matrix4(), uPN: new THREE.Vector3(0, 0, 1), uPD: 1, uZf: 30, uGain: 6, uDead: 0.8, uMax: 15, uScale: 1 });
    const blur = ctx.pass(COC + /* glsl */`uniform sampler2D tA; uniform vec2 uRes;
      void main(){ float Rr=coc(vUv); vec3 acc=vec3(0.); float a0=hash12(gl_FragCoord.xy)*6.2832;
        for(int i=0;i<${TAPS};i++){ float fi=float(i), r=sqrt((fi+.5)/${TAPS}.), a=a0+fi*2.39996; acc+=max(vec3(0.),texture2D(tA,vUv+vec2(cos(a),sin(a))*r*Rr/uRes).rgb); }   // max(0, x) also stops a bad pixel spreading
        gl_FragColor=vec4(acc/${TAPS}.,1.); }`, { ...dofU(), uRes: new THREE.Vector2(1, 1) });
    const comp = ctx.pass(COC + /* glsl */`uniform sampler2D tA,tB;
      void main(){ float Rr=coc(vUv); gl_FragColor=vec4(max(vec3(0.),mix(texture2D(tA,vUv).rgb,texture2D(tB,vUv).rgb,smoothstep(.25,2.4,Rr))),1.); }`, { ...dofU(), tB: null });
    let rtColor = null, rtBlur = null;

    /* ---------- state that moves ---------- */
    const nd = { x: K_REST, v: 0 }, rodS = { x: ROD[0], v: 0 }, prev = { p0: 0, p1: 0, idx: 0 };
    const cam = {}, T = new THREE.Vector3(), pn = new THREE.Vector3(), nm = new THREE.Matrix3();
    const spring = (st, target, w, z, dt) => { const n = Math.max(1, Math.ceil(dt * 240)), h = dt / n; for (let i = 0; i < n; i++) { st.v += (w * w * (target - st.x) - 2 * z * w * st.v) * h; st.x += st.v * h; } };
    const rodIdx = (p) => ROD_AT.reduce((n, a) => n + (p >= a ? 1 : 0), 0);
    const needleTarget = (s) => lerp(K_REST, 0.5 + 0.003 * Math.sin(s.t * 1.7) + 0.002 * Math.sin(s.t * 2.9 + 1.3) + 0.0012 * Math.sin(s.t * 5.3 + 0.4), ss(0, 0.05, s.p[0]));

    return {
      scene, camera,
      enter(s) { nd.x = needleTarget(s); nd.v = 0; prev.idx = rodIdx(s.p[2]); rodS.x = ROD[prev.idx]; rodS.v = 0; prev.p0 = s.p[0]; prev.p1 = s.p[1]; },
      resize(w, h) {
        if (rtColor) { rtColor.dispose(); rtBlur.dispose(); }
        rtColor = ctx.target({ w, h, samples: mobile ? 0 : 4, depth: true }); rtBlur = ctx.target({ w: Math.ceil(w / 2), h: Math.ceil(h / 2), depth: false });
      },
      update(s, dt) {
        const p0 = s.p[0], p1 = s.p[1], p2 = s.p[2], t = s.t;
        // the meter movement: a damped spring, so it overshoots 2x and settles
        spring(nd, needleTarget(s), 6.2, 0.47, dt); if (nd.x < K_STOP) { nd.x = K_STOP; nd.v = Math.abs(nd.v) * 0.3; }
        needle.rotation.z = nShadow.rotation.z = -phiOf(nd.x);
        // the k strip comes on like a tungsten lamp behind celluloid: a kick, a dip, then up to full
        const lvl = p1 <= 0 ? 0 : (0.72 * ss(0, 0.035, p1) * (1 - 0.6 * ss(0.04, 0.062, p1) * (1 - ss(0.07, 0.12, p1))) + 0.28 * ss(0.1, 0.5, p1)) * (1 + 0.012 * Math.sin(t * 9.1));
        stripMat.emissiveIntensity = 1.05 * lvl; stripLight.intensity = 0.3 * lvl; glassMat.uniforms.uWarm.value = lvl;
        // the rod indicator: four pulls
        const idx = rodIdx(p2); spring(rodS, ROD[idx], 24, 0.5, dt); pointer.position.y = SL.Y0 + (SL.Y1 - SL.Y0) * rodS.x / 100;
        // pilot lamp: mains breath
        const breath = 1 + 0.03 * Math.sin(t * 4.4) + 0.015 * Math.sin(t * 19.3 + 1.0); jewelMat.uniforms.uLevel.value = breath; lampLight.intensity = 7 * breath;

        // sound
        if (prev.p0 <= 0 && p0 > 0) ctx.audio.sfx('tick', { gain: 0.5 });
        if (prev.p1 <= 0.01 && p1 > 0.01) { ctx.audio.sfx('switch', { gain: 0.7, pan: 0.2 }); ctx.audio.sfx('shimmer', { gain: 0.25, delay: 0.12 }); }
        if (idx > prev.idx) ctx.audio.sfx('clack', { gain: 0.8, pan: 0.1, rate: 0.94 + 0.04 * idx });
        prev.p0 = p0; prev.p1 = p1; prev.idx = idx;
        ctx.audio.set({ hum: 0.14 + 0.22 * lvl, room: 0.2, geiger: 0.5 + 1.6 * clamp(nd.x) });   // the counter ticks faster as the needle rises

        // camera: slow push on the meter, closer for the k scale, then a slide across to the rod indicator
        const C = s.portrait ? CAM.port : CAM.land;
        mixCam(C[0], C[1], ease.inOut(p0), cam); const e2 = ease.inOut(ss(0, 0.4, p2)); mixCam(cam, C[2], ease.inOut(ss(0, 0.9, p1)), cam); mixCam(cam, C[3], e2, cam);
        keyM.intensity = 3700 * (1 - 0.5 * e2) * (1 - 0.3 * ss(0, 0.3, p1)); keyS.intensity = 3700 * (0.02 + 0.98 * e2); for (const [m, v] of slideMats) m.envMapIntensity = v * (0.12 + 0.88 * e2);
        const creep = 1 - 0.035 * (1 - Math.exp(-t / 12));
        // narrower screens: keep the same width of panel in view, never push the subject off the right edge, lift it clear of the taller copy
        const land = !s.portrait, span = land ? Math.max(cam.span, cam.minW / s.aspect) : cam.span;
        const fx = land ? Math.min(cam.x, 0.49 - cam.hx / (span * s.aspect)) : cam.x, fy = land ? cam.y + cam.lift * clamp((1.6 - s.aspect) / 0.6) : cam.y;
        frame(camera, s, { fov: 24, x: fx, y: fy, px: fx, py: fy });
        const tanV = Math.tan(camera.fov * Math.PI / 360);
        const D = (s.portrait ? span / (2 * tanV * s.aspect) : span / (2 * tanV)) * creep;
        const yaw = (cam.yaw + 0.55 * Math.sin(t * 0.19 + 1.0)) * DEG, pitch = (cam.pitch + 0.4 * Math.sin(t * 0.157 + 2.0)) * DEG;
        T.set(cam.tx + 0.07 * Math.sin(t * 0.23), cam.ty + 0.05 * Math.sin(t * 0.31 + 0.7), 0);
        camera.position.set(T.x + D * Math.sin(yaw) * Math.cos(pitch), T.y + D * Math.sin(pitch), D * Math.cos(yaw) * Math.cos(pitch));
        camera.up.set(0, 1, 0); camera.lookAt(T); camera.rotateZ(0.006 * Math.sin(t * 0.13)); camera.updateMatrixWorld();
        // focus plane through the target; the panel plane in view space gives every pixel its blur
        nm.setFromMatrix4(camera.matrixWorldInverse); pn.set(0, 0, 1).applyMatrix3(nm).normalize(); V.set(0, 0, 0).applyMatrix4(camera.matrixWorldInverse);
        for (const P of [blur, comp]) { const u = P.u; u.uPI.value.copy(camera.projectionMatrixInverse); u.uPN.value.copy(pn); u.uPD.value = pn.dot(V); u.uZf.value = D; u.uGain.value = cam.gain; u.uDead.value = cam.dead; u.uScale.value = (s.portrait ? s.w : s.h) / span / 52; }

        moteMat.uniforms.uT.value = t; moteMat.uniforms.uZf.value = D; moteMat.uniforms.uPx.value = s.h / (2 * tanV);

        if (s.beat === 1) s.hud = 'speed-up = 1 / (1 - k)\n<b>2× gives k = 0.5</b>';
        else if (s.beat === 2) { const n = Math.min(Math.round(rodS.x), Math.round(ROD[idx])); s.hud = `rod withdrawn\n<b>${rodS.x < 1 ? 'under 1%' : n + '%'}</b>`; }
      },
      render(target) {
        R.setRenderTarget(rtColor); R.clear(); R.render(scene, camera);
        blur.u.tA.value = rtColor.texture; blur.u.uRes.value.set(rtColor.width, rtColor.height); blur.render(rtBlur);
        comp.u.tA.value = rtColor.texture; comp.u.tB.value = rtBlur.texture; comp.render(target);
      },
    };
  },
};
