// court: the room (floor, walls, slit window, balcony, ceiling) and the things in it (rod, counter, lamp).
import * as THREE from 'three';
import { rng, FONT } from '../../engine/kit.js';
import { K, patch, boxes, PILE_GLSL, HOT_PARS, HOT_LIGHT } from './shared.js';
import { woodMaterial } from './pile.js';

export function buildRoom(U) {
  const R = rng(72), g = new THREE.Group(), pg = new THREE.Group();   // g: the room. pg: things that stand with the pile, in the pile's own frame
  const { XL, XR, ZB, ZG, ZF, H, WY0, SH, SP, NS, WT, WZ0, PITCH, NP, MUL, BALC } = K; const WY1 = WY0 + (NS - 1) * SP + SH;
  const WZ1 = WZ0 + NP * PITCH, cx = (XL + XR) / 2, wx = XR - XL;

  /* ---------- floor: narrow varnished strips, worn dull where people walked ---------- */
  const floorMat = patch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0 }), {
    key: 'floor', uniforms: U,
    fpars: /* glsl */`uniform float uHeat; ${PILE_GLSL} ${HOT_PARS}`,
    color: /* glsl */`
      vec2 fp = vWP.xz; float pw = .095; float ix = floor(fp.x / pw), fx = fract(fp.x / pw);
      float plen = 2.6, poff = hash11(ix * 7.13) * plen; float iz = floor((fp.y + poff) / plen), fz = fract((fp.y + poff) / plen);
      float pid = hash12(vec2(ix, iz));
      float grain = vnoise(vec2(fp.x * 120. + pid * 40., fp.y * 2.2 + pid * 50.));
      float wear = fbm(fp * .32 + 4.), scuff = fbm(fp * 1.7 + 19.);
      vec3 wood = mix(vec3(.105, .072, .043), vec3(.20, .145, .090), pid) * (.8 + .35 * grain);
      float seam = smoothstep(0., .05, fx) * smoothstep(1., .95, fx) * smoothstep(0., .0025, fz) * smoothstep(1., .9975, fz);
      wood *= mix(.3, 1., seam);
      wood = mix(wood, vec3(.13, .125, .12), .45 * smoothstep(.45, .8, wear));          // grey dust lying in the worn patches
      diffuseColor.rgb = wood * (.72 + .5 * scuff);`,
    rough: /* glsl */`float gloss = smoothstep(.75, .35, wear) * (.55 + .45 * smoothstep(.3, .6, scuff)); roughnessFactor = mix(.74, .2, gloss) + .1 * grain * (1. - seam);`,
    emissive: /* glsl */`{
      // the glowing pile mirrored in the varnish: a soft analytic reflection of a box of light
      vec3 V = normalize(vWP - cameraPosition); vec3 Rr = reflect(V, vec3(0., 1., 0.));
      Rr.xz += (vec2(vnoise(fp * 31.), vnoise(fp * 31. + 9.)) - .5) * .1 * roughnessFactor; Rr = normalize(Rr);
      float tt = max(dot(-fp, Rr.xz) / max(dot(Rr.xz, Rr.xz), 1e-4), 0.); vec3 P = toPileF(vWP + Rr * tt);
      float miss = length(max(abs(P.xz) - vec2(3.2), 0.)), over = max(P.y - 4.2, 0.);
      float fres = .04 + .96 * pow(1. - max(-V.y, 0.), 5.);
      totalEmissiveRadiance += HOT * uHeat * uHeat * 2.2 * exp(-miss * 1.4) * exp(-over * .9) * fres * (.2 + .8 * gloss) * step(.3, P.y);
    }
    ${HOT_LIGHT}`,
  });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(wx + 1, ZF - ZG + 1), floorMat); floor.rotation.x = -Math.PI / 2; floor.position.set(cx, 0, (ZF + ZG) / 2); floor.receiveShadow = true; g.add(floor);

  /* ---------- plaster walls and ceiling ---------- */
  const plaster = patch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0 }), {
    key: 'plaster', uniforms: U, fpars: HOT_PARS, emissive: HOT_LIGHT,
    color: /* glsl */`
      vec3 wn = abs(normalize(cross(dFdx(vWP), dFdy(vWP)))); vec2 wu = wn.x > .5 ? vWP.zy : (wn.y > .5 ? vWP.xz : vWP.xy);
      float big = fbm(wu * .21 + 3.), streak = fbm(vec2(wu.x * 1.7, wu.y * .16) + 11.), fine = vnoise(wu * 26.);
      vec3 pl = vec3(.30, .305, .315) * (.5 + .62 * big) * (.7 + .42 * streak) * (.9 + .2 * fine);
      pl *= mix(.5, 1., smoothstep(.1, 2.8, vWP.y + big * 1.2));                             // scuffed and darker low down
      pl *= 1. - .35 * smoothstep(.02, .0, abs(fract(vWP.y / 1.22 + .37) - .5) * 1.22) * step(wn.y, .5);   // lift lines in the render
      diffuseColor.rgb = pl;`,
    rough: /* glsl */`roughnessFactor = .8 + .18 * fine;`,
  });
  const W = [];   // boxes that make the shell: { p, s }
  const box = (x0, x1, y0, y1, z0, z1) => W.push({ p: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], s: [x1 - x0, y1 - y0, z1 - z0] });
  const t = WT;
  // left wall with the slit window cut through it: three long slits, one above the other
  box(XL - t, XL, 0, WY0, ZG, ZF); box(XL - t, XL, WY1, H, ZG, ZF);
  for (let i = 0; i < NS - 1; i++) box(XL - t, XL, WY0 + i * SP + SH, WY0 + (i + 1) * SP, ZG, ZF);
  box(XL - t, XL, WY0, WY1, ZG, WZ0 + MUL / 2); box(XL - t, XL, WY0, WY1, WZ1 - MUL / 2, ZF);
  for (let i = 1; i < NP; i++) box(XL - t, XL, WY0, WY1, WZ0 + i * PITCH - MUL / 2, WZ0 + i * PITCH + MUL / 2);
  box(XL - 0.5, XL - t, 0, WY0 - 0.3, ZG, ZF); box(XL - 0.5, XL - t, WY1 + 0.3, H, ZG, ZF);      // the thick wall above and below the window band
  box(XL, XL + 0.07, WY0 - 0.08, WY0, WZ0 - 0.2, WZ1 + 0.2);                                    // sill
  box(XR, XR + 0.5, 0, H, ZG, ZF);                                                            // right wall
  box(XL - 0.5, XR + 0.5, 0, BALC, ZB - 0.5, ZB);                                             // back wall under the balcony
  box(XL - 0.5, XR + 0.5, BALC, H, ZG - 0.5, ZG);                                             // back of the gallery
  box(XL - 0.5, XR + 0.5, 0, H, ZF, ZF + 0.5);                                                // wall behind the camera
  box(XL - 0.5, XR + 0.5, H, H + 0.4, ZG - 0.5, ZF + 0.5);                                    // ceiling
  box(XL, XR, BALC, BALC + 0.26, ZG, ZB + 0.85);                                              // balcony floor
  box(XL, XR, BALC - 0.42, BALC, ZB + 0.55, ZB + 0.85);                                       // balcony edge beam
  for (let i = 0; i < 7; i++) { const x = XL + 1.2 + i * (wx - 2.4) / 6; box(x - 0.12, x + 0.12, BALC - 0.95, BALC - 0.42, ZB, ZB + 0.7); }   // brackets
  const shell = boxes(W, plaster); g.add(shell);

  /* ---------- window glass: bright, dirty, small panes ---------- */
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(WZ1 - WZ0, WY1 - WY0), new THREE.ShaderMaterial({
    uniforms: U, toneMapped: false,
    vertexShader: 'varying vec3 vP; void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: /* glsl */`precision highp float; varying vec3 vP;
      float h12(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
      float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h12(i),h12(i+vec2(1,0)),f.x),mix(h12(i+vec2(0,1)),h12(i+vec2(1,1)),f.x),f.y); }
      void main(){ vec2 u=vP.zy; vec2 gq=vec2(u.x/.5,(u.y-${WY0.toFixed(2)})/${SP.toFixed(2)}); vec2 gf=abs(fract(gq)-.5); float bar=smoothstep(.47,.495,gf.x);
        float dirt=vn(u*1.1)*.6+vn(u*4.7)*.4; float pane=h12(floor(gq)+3.);
        vec3 c=vec3(.5,.71,1.)*(1.1+3.6*dirt*dirt)*(.5+.7*pane)*(1.-.94*bar)*(.75+.5*smoothstep(${WY0.toFixed(2)},${WY1.toFixed(2)},u.y));
        gl_FragColor=vec4(c,1.); }`,
  }));
  glass.rotation.y = Math.PI / 2; glass.position.set(XL - t + 0.03, (WY0 + WY1) / 2, (WZ0 + WZ1) / 2); g.add(glass);

  /* ---------- dark metal and wood dressing: railing, ceiling steel, pipes, gallery racks, door ---------- */
  const steel = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.55, metalness: 0.6 });
  const S = [];
  const zr = ZB + 0.8;
  for (let x = XL + 0.3; x < XR; x += 1.18) S.push({ p: [x, BALC + 0.26 + 0.52, zr], s: [0.045, 1.04, 0.045] });
  S.push({ p: [cx, BALC + 1.3, zr], s: [wx, 0.06, 0.07] }, { p: [cx, BALC + 0.95, zr], s: [wx, 0.025, 0.025] }, { p: [cx, BALC + 0.62, zr], s: [wx, 0.025, 0.025] });
  for (const z of [-3.5, 2.5, 8.5, 14.5]) { S.push({ p: [cx, H - 0.3, z], s: [wx, 0.6, 0.05] }, { p: [cx, H - 0.6, z], s: [wx, 0.05, 0.34] }, { p: [cx, H - 0.02, z], s: [wx, 0.05, 0.34] }); }
  S.push({ p: [XR - 0.09, 3.4, 4], s: [0.07, 0.07, ZF - ZG] }, { p: [XR - 0.09, 1.7, -2.6], s: [0.07, 3.4, 0.07] }, { p: [XR - 0.12, 3.75, -2.6], s: [0.22, 0.34, 0.3] });   // conduit and a switch box
  S.push({ p: [XL + 0.07, 2.5, -5.2], s: [0.09, 5, 0.09] }, { p: [XL + 0.07, 5.0, -5.2], s: [0.09, 0.09, 0.09] });                                              // drain pipe
  // racks and a bench on the gallery, seen as dark shapes behind the rail
  for (const [x, w, h] of [[-5.6, 1.1, 1.7], [-4.2, 0.8, 2.05], [-1.1, 1.6, 1.0], [1.4, 0.7, 1.9], [2.3, 0.7, 1.55], [5.3, 1.9, 0.95], [7.2, 0.9, 1.8]]) S.push({ p: [x, BALC + 0.26 + h / 2, ZB - 1.4], s: [w, h, 0.6] });
  g.add(boxes(S, steel));
  const dark = woodMaterial(U, 'dark', [0.55, 0.5, 0.48]);
  const D = [];
  D.push({ p: [-5.2, 1.05, ZB + 0.03], s: [1.0, 2.1, 0.06] }, { p: [-5.2, 2.16, ZB + 0.05], s: [1.24, 0.12, 0.1] }, { p: [-5.79, 1.05, ZB + 0.05], s: [0.12, 2.1, 0.1] }, { p: [-4.61, 1.05, ZB + 0.05], s: [0.12, 2.1, 0.1] });   // door
  D.push({ p: [cx, 0.09, ZB + 0.02], s: [wx, 0.18, 0.04] }, { p: [XR - 0.02, 0.09, (ZB + ZF) / 2], s: [0.04, 0.18, ZF - ZB] }, { p: [XL + 0.02, 0.09, (ZB + ZF) / 2], s: [0.04, 0.18, ZF - ZB] });                              // skirting
  g.add(boxes(D, dark));

  /* ---------- the control rod: a flat strip with inch marks, sliding out of the pile's right side ---------- */
  const rod = new THREE.Group(); const ry = K.ROD.y, rz = K.ROD.z, face = K.ROD.face, inch = K.ROD.inch;
  const RL = 4.3, OUT0 = 0.42, RH = 0.15, RT = 0.03, ZERO = 0.1;                     // length, how far it sticks out when fully in, height, thickness, pointer offset from the face
  const PXM = 900, cw = 4096, chh = Math.round(RH * PXM), span = cw / PXM;           // the painted face covers `span` metres ending at the outer tip
  const cv = document.createElement('canvas'); cv.width = cw; cv.height = chh; const c2 = cv.getContext('2d');
  c2.fillStyle = '#b9ad94'; c2.fillRect(0, 0, cw, chh);                              // cream paint over wood
  for (let i = 0; i < 2600; i++) { c2.fillStyle = `rgba(${R() < 0.5 ? '60,50,38' : '225,215,195'},${0.04 + R() * 0.08})`; c2.fillRect(R() * cw, R() * chh, 20 + R() * 160, 1 + R() * 2); }
  const sh0 = Math.round(chh * 0.72);
  c2.fillStyle = '#5d6062'; c2.fillRect(0, sh0, cw, chh - sh0);                      // the cadmium sheet nailed along the lower edge
  for (let i = 0; i < 900; i++) { c2.fillStyle = `rgba(${R() < 0.5 ? '20,22,24' : '150,155,160'},${0.05 + R() * 0.1})`; c2.fillRect(R() * cw, sh0 + R() * (chh - sh0), 10 + R() * 90, 1 + R() * 2); }
  c2.fillStyle = 'rgba(15,15,15,.55)'; c2.fillRect(0, sh0 - 2, cw, 3);
  // local x of canvas pixel px: tipX - span + px / PXM. The zero mark sits ZERO beyond the face when the rod is fully in.
  const tipX = OUT0, zeroX = ZERO, x2px = (x) => (x - (tipX - span)) * PXM;
  c2.fillStyle = '#17150f'; c2.textAlign = 'center'; c2.textBaseline = 'alphabetic';
  for (let n = 0; n <= 120; n++) { const px = x2px(zeroX - n * inch); if (px < 8) break;
    const six = n % 6 === 0; c2.fillRect(px - (six ? 2.5 : 1), 0, six ? 5 : 2, chh * (six ? 0.2 : n % 3 === 0 ? 0.14 : 0.09));
    if (six) { c2.font = `700 ${Math.round(chh * 0.42)}px ${FONT.mono}`; c2.fillText(String(n), px, chh * 0.64); }
    if (n % 4 === 0) { c2.fillStyle = '#26282a'; c2.beginPath(); c2.arc(px + 11, chh * 0.86, 3.4, 0, 6.3); c2.fill(); c2.fillStyle = '#17150f'; } }   // nail heads
  const rtex = new THREE.CanvasTexture(cv); rtex.colorSpace = THREE.SRGBColorSpace; rtex.anisotropy = 8;
  const rodBody = new THREE.Mesh(new THREE.BoxGeometry(RL, RH, RT), new THREE.MeshStandardMaterial({ color: 0x6f6452, roughness: 0.7 }));
  rodBody.position.set(tipX - RL / 2, 0, 0); rodBody.castShadow = true; rodBody.receiveShadow = true; rod.add(rodBody);
  const rodFace = new THREE.Mesh(new THREE.PlaneGeometry(span, RH), new THREE.MeshStandardMaterial({ map: rtex, roughness: 0.62, metalness: 0.05 }));
  rodFace.position.set(tipX - span / 2, 0, RT / 2 + 0.0015); rodFace.receiveShadow = true; rod.add(rodFace);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.19, 0.07), new THREE.MeshStandardMaterial({ color: 0x2a221a, roughness: 0.8 })); grip.position.set(tipX - 0.03, 0, 0); grip.castShadow = true; rod.add(grip);
  rod.position.set(face, ry, rz); pg.add(rod);
  // fixed things at the slot: guide blocks, the pointer the marks are read against, a trestle under the free end
  const P = [];
  P.push({ p: [face + 0.06, ry - RH / 2 - 0.035, rz], s: [0.14, 0.06, 0.2] }, { p: [face + 0.06, ry + RH / 2 + 0.035, rz - 0.07], s: [0.14, 0.06, 0.06] });
  // the bench the counter sits on
  const bx = 4.38, bz = 0.3, bh = 1.02;
  P.push({ p: [bx, bh, bz], s: [1.3, 0.05, 0.66] }, { p: [bx, bh - 0.12, bz + 0.3], s: [1.2, 0.1, 0.03] }, { p: [bx, bh - 0.12, bz - 0.3], s: [1.2, 0.1, 0.03] }, { p: [bx, 0.28, bz], s: [1.16, 0.03, 0.56] });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.push({ p: [bx + sx * 0.58, bh / 2, bz + sz * 0.28], s: [0.06, bh, 0.06] });
  pg.add(boxes(P, woodMaterial(U, 'prop', [1.25, 1.2, 1.1], 0.7)));
  const pointer = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.075, 0.012), new THREE.MeshStandardMaterial({ color: 0xd9d2c0, roughness: 0.35, metalness: 0.8 }));
  pointer.position.set(face + ZERO, ry + RH / 2 + 0.012, rz + RT / 2 + 0.012); pg.add(pointer);
  const pointerArm = new THREE.Mesh(new THREE.BoxGeometry(ZERO + 0.02, 0.014, 0.012), pointer.material); pointerArm.position.set(face + ZERO / 2, ry + RH / 2 + 0.05, rz + RT / 2 + 0.012); pg.add(pointerArm);

  /* ---------- the counter: a black box with a dial, two knobs and a neon lamp that flashes on every click ---------- */
  const counter = new THREE.Group(); counter.position.set(bx + 0.1, bh + 0.025, bz + 0.02); counter.rotation.y = 0.33;
  const crackle = patch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, metalness: 0.5 }), { key: 'crackle',
    color: /* glsl */`float ck = vnoise(vLP.xy * 260. + vLP.z * 190.); diffuseColor.rgb = vec3(.030, .031, .034) * (.6 + .9 * ck);`, rough: /* glsl */`roughnessFactor = .42 + .4 * ck;` });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.3, 0.26), crackle); body.position.y = 0.15; body.castShadow = true; body.receiveShadow = true; counter.add(body);
  const dcv = document.createElement('canvas'); dcv.width = dcv.height = 256; const d2 = dcv.getContext('2d');
  d2.fillStyle = '#d8cfb6'; d2.beginPath(); d2.arc(128, 128, 126, 0, 6.3); d2.fill(); d2.strokeStyle = '#1b1a17'; d2.lineCap = 'butt';
  for (let i = 0; i <= 20; i++) { const a = Math.PI * (1.15 + 0.7 * i / 20); d2.lineWidth = i % 5 === 0 ? 5 : 2; d2.beginPath(); d2.moveTo(128 + Math.cos(a) * 100, 150 + Math.sin(a) * 100); d2.lineTo(128 + Math.cos(a) * (i % 5 === 0 ? 80 : 88), 150 + Math.sin(a) * (i % 5 === 0 ? 80 : 88)); d2.stroke(); }
  const dtex = new THREE.CanvasTexture(dcv); dtex.colorSpace = THREE.SRGBColorSpace;
  const dialMat = new THREE.MeshStandardMaterial({ map: dtex, color: 0x9a9484, roughness: 0.6, emissive: 0xffe2b0, emissiveMap: dtex, emissiveIntensity: 0.012 });
  const dial = new THREE.Mesh(new THREE.CircleGeometry(0.085, 40), dialMat); dial.position.set(-0.09, 0.165, 0.1315); counter.add(dial);
  const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.008, 8, 40), new THREE.MeshStandardMaterial({ color: 0x8d8674, roughness: 0.3, metalness: 0.9 })); bezel.position.copy(dial.position); counter.add(bezel);
  const needle = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.07, 0.002), new THREE.MeshBasicMaterial({ color: 0x050505 })); needle.geometry.translate(0, 0.035, 0); needle.position.set(-0.09, 0.14, 0.134); counter.add(needle);
  const knobMat = new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 0.35, metalness: 0.2 });
  for (const kx of [0.08, 0.16]) { const k = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.03, 20), knobMat); k.rotation.x = Math.PI / 2; k.position.set(kx, 0.09, 0.145); counter.add(k); }
  const neonMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 0.02, 0.005) });
  const neon = new THREE.Mesh(new THREE.SphereGeometry(0.017, 14, 10), neonMat); neon.position.set(0.12, 0.215, 0.135); counter.add(neon);
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.005, 6, 20), bezel.material); collar.position.copy(neon.position); collar.position.z -= 0.004; counter.add(collar);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.007, 6, 20, Math.PI), bezel.material); handle.position.set(0, 0.3, 0); counter.add(handle);
  pg.add(counter);
  // the cable from the counter into the pile
  const cablePts = [[bx - 0.05, bh + 0.2, bz - 0.14], [bx - 0.35, bh + 0.03, bz - 0.26], [bx - 0.62, 0.62, bz - 0.3], [3.7, 1.1, -0.2], [3.58, 2.5, -0.3], [3.46, 2.62, -0.3]].map(a => new THREE.Vector3(a[0], a[1], a[2]));
  const cable = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cablePts), 60, 0.011, 6), new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.95 })); cable.castShadow = true; pg.add(cable);

  /* ---------- the work lamp on its stand ---------- */
  const lampPos = new THREE.Vector3(6.9, 3.6, 3.3), lampAim = new THREE.Vector3(3.6, 1.7, 1.0);
  const stand = [];
  stand.push({ p: [lampPos.x + 0.06, lampPos.y / 2 - 0.05, lampPos.z + 0.05], s: [0.035, lampPos.y - 0.1, 0.035] });
  for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.4; stand.push({ p: [lampPos.x + 0.06 + Math.cos(a) * 0.3, 0.33, lampPos.z + 0.05 + Math.sin(a) * 0.3], s: [0.028, 0.92, 0.028], r: [Math.sin(a) * 0.72, 0, -Math.cos(a) * 0.72] }); }
  pg.add(boxes(stand, steel));
  const head = new THREE.Group(); head.position.copy(lampPos); head.lookAt(lampAim);
  const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.19, 0.2, 28, 1, true), new THREE.MeshStandardMaterial({ color: 0x23262a, roughness: 0.4, metalness: 0.75 }));
  shade.rotation.x = -Math.PI / 2; shade.position.z = 0.02; shade.castShadow = false; head.add(shade);
  const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.185, 0.195, 28, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.7, 1.0), side: THREE.BackSide }));
  inner.rotation.x = -Math.PI / 2; inner.position.z = 0.02; head.add(inner);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.09, 16), shade.material); cap.rotation.x = Math.PI / 2; cap.position.z = -0.11; head.add(cap);
  const bulbMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(14, 10.5, 6.8) });
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.04, 14, 10), bulbMat); bulb.position.z = 0.02; head.add(bulb);
  pg.add(head);

  return { group: g, props: pg, rod, rodStart: face, neonMat, bulbMat, dialMat, needle, lampPos, lampAim, glass, counter, neonWorld: new THREE.Vector3() };
}
