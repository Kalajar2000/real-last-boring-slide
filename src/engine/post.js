// The finishing pass every frame goes through: bloom, halation, lens fringe, tone map, grade, vignette, grain, dither.
import * as THREE from 'three';
import { pass, target, lerp } from './kit.js';

export const GRADE = { exposure: 1, bloom: 0.5, threshold: 0.9, halation: 0.18, streak: 0.5, split: 1, ca: 0.0012, contrast: 1.06, sat: 1.0, vignette: 0.42, grain: 0.04, lift: [0, 0, 0], gain: [1, 1, 1], tone: 'aces' };
const TONE = { none: 0, aces: 1, agx: 2 };
export function mixGrade(a, b, t) {
  const o = {}; for (const k in GRADE) { const x = a[k] ?? GRADE[k], y = b[k] ?? GRADE[k];
    o[k] = Array.isArray(x) ? x.map((v, i) => lerp(v, y[i], t)) : typeof x === 'number' ? lerp(x, y, t) : (t < 0.5 ? x : y); }
  return o;
}

export function makePost(renderer) {
  const LEVELS = 5; let mips = [], W = 2, H = 2, sA = null, sB = null, dA = null, dB = null, fi = 0, focusFresh = true;
  // depth of field: one pixel remembers where focus is (so it can pull slowly), then a half-size blur weighted by how far out of focus each pixel is
  const LIN = 'float lin(float d){ return 2.*uN*uFar/(uFar+uN-(2.*d-1.)*(uFar-uN)); }';
  const focus = [target(renderer, 1, 1, { depth: false, filter: THREE.NearestFilter }), target(renderer, 1, 1, { depth: false, filter: THREE.NearestFilter })];
  const focusPass = pass(renderer, `uniform sampler2D tD,tPrev; uniform vec2 uF; uniform float uN,uFar,uK,uAsp; ` + LIN + `
    void main(){ vec2 o=vec2(.03/uAsp*1.78,.035);   // median of five readings around the subject, so a stray near or far pixel cannot steal focus
      float a=lin(texture2D(tD,uF+vec2(-o.x,0.)).r), b=lin(texture2D(tD,uF+vec2(o.x,0.)).r), c=lin(texture2D(tD,uF).r), d=lin(texture2D(tD,uF+vec2(0.,-o.y)).r), e=lin(texture2D(tD,uF+vec2(0.,o.y)).r);
      float A=max(min(a,b),min(d,e)), B=min(max(a,b),max(d,e)); float z=max(min(A,B),min(max(A,B),c));
      float prev=texture2D(tPrev,vec2(.5)).r; gl_FragColor=vec4(uK>=1.||prev<=0.?z:mix(prev,z,uK),0.,0.,1.); }`, { tD: null, tPrev: null, uF: new THREE.Vector2(0.62, 0.5), uN: 0.1, uFar: 100, uK: 1, uAsp: 1.78 });
  const dofPre = pass(renderer, `uniform sampler2D tA,tD,tF; uniform float uN,uFar,uS; ` + LIN + `
    void main(){ float z=lin(texture2D(tD,vUv).r), zf=texture2D(tF,vec2(.5)).r; float coc=clamp(uS*abs(z-zf)/max(z,1e-3)*(z>zf?.55:1.),0.,1.); coc*=smoothstep(.05,.2,coc/max(uS,1e-3));   // the far side blurs less than the near side, and there is a sharp zone around focus
      gl_FragColor=vec4(min(texture2D(tA,vUv).rgb,vec3(30.)),coc); }`, { tA: null, tD: null, tF: null, uN: 0.1, uFar: 100, uS: 0.5 });
  const dofBlur = pass(renderer, `uniform sampler2D tA; uniform vec2 uPx; uniform float uR;
    void main(){ vec4 c0=texture2D(tA,vUv); float r=max(c0.a,.0)*uR; vec3 acc=c0.rgb; float w=1.;
      for(int i=0;i<16;i++){ float a=float(i)*2.39996+hash12(gl_FragCoord.xy)*6.28, rr=sqrt((float(i)+.5)/16.)*r; vec4 s=texture2D(tA,vUv+vec2(cos(a),sin(a))*rr*uPx);
        float k=(smoothstep(0.,.14,s.a)+.03)*(1.+1.5*smoothstep(1.,5.,luma(s.rgb))); acc+=s.rgb*k; w+=k; }
      gl_FragColor=vec4(acc/w,c0.a); }`, { tA: null, uPx: new THREE.Vector2(), uR: 6 });
  const pre = pass(renderer, `uniform sampler2D tA; uniform float uT;
    void main(){ vec3 c=min(texture2D(tA,vUv).rgb,vec3(40.)); float l=max(c.r,max(c.g,c.b)); float k=smoothstep(uT*.6,uT*1.6,l); gl_FragColor=vec4(c*k,1.); }`, { tA: null, uT: 0.9 });
  const down = pass(renderer, `uniform sampler2D tA; uniform vec2 uPx;
    void main(){ vec3 c=texture2D(tA,vUv).rgb*4.; c+=texture2D(tA,vUv+uPx*vec2(-1,-1)).rgb+texture2D(tA,vUv+uPx*vec2(1,-1)).rgb+texture2D(tA,vUv+uPx*vec2(-1,1)).rgb+texture2D(tA,vUv+uPx*vec2(1,1)).rgb;
      gl_FragColor=vec4(c/8.,1.); }`, { tA: null, uPx: new THREE.Vector2() });
  const up = pass(renderer, `uniform sampler2D tA,tB; uniform vec2 uPx; uniform float uK;
    void main(){ vec3 c=texture2D(tA,vUv+uPx*vec2(-1,0)).rgb+texture2D(tA,vUv+uPx*vec2(1,0)).rgb+texture2D(tA,vUv+uPx*vec2(0,-1)).rgb+texture2D(tA,vUv+uPx*vec2(0,1)).rgb;
      c=c*2.+texture2D(tA,vUv+uPx*vec2(-1,-1)).rgb+texture2D(tA,vUv+uPx*vec2(1,-1)).rgb+texture2D(tA,vUv+uPx*vec2(-1,1)).rgb+texture2D(tA,vUv+uPx*vec2(1,1)).rgb;
      gl_FragColor=vec4(texture2D(tB,vUv).rgb+c/12.*uK,1.); }`, { tA: null, tB: null, uPx: new THREE.Vector2(), uK: 1 });
  // anamorphic streak: the brightest parts of the frame smeared sideways, like light through a scope lens
  const streak = pass(renderer, `uniform sampler2D tA; uniform vec2 uPx; uniform float uStep;
    void main(){ vec3 c=vec3(0.); float w=0.; for(int i=-7;i<=7;i++){ float f=float(i), k=exp(-f*f/18.); c+=texture2D(tA,vUv+vec2(f*uStep*uPx.x,0.)).rgb*k; w+=k; } gl_FragColor=vec4(c/w,1.); }`, { tA: null, uPx: new THREE.Vector2(), uStep: 1 });
  const fin = pass(renderer, `uniform sampler2D tA,tBloom,tWide,tStreak,tDof; uniform float uDof; uniform float uExp,uBloom,uHal,uStreak,uSplit,uGrainPx,uCA,uCon,uSat,uVig,uGrain,uTime,uFlash,uFade,uAsp; uniform int uTone; uniform vec3 uLift,uGain;
    vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
    vec3 agx(vec3 c){ c=max(c,1e-6); c=clamp((log2(c)+12.47393)/16.5,0.,1.); vec3 x2=c*c, x4=x2*x2; return 15.5*x4*x2-40.14*x4*c+31.96*x4-6.868*x2*c+.4298*x2+.1191*c-.00232; }
    void main(){
      vec2 d=vUv-.5; float r2=dot(d*vec2(uAsp,1.),d*vec2(uAsp,1.));
      vec2 o=d*uCA*(.4+2.4*r2);
      vec3 c=vec3(texture2D(tA,vUv-o).r,texture2D(tA,vUv).g,texture2D(tA,vUv+o).b);
      if(uDof>0.){ vec4 df=texture2D(tDof,vUv); c=mix(c,df.rgb,uDof*smoothstep(.03,.3,df.a)); }
      vec3 b=texture2D(tBloom,vUv).rgb, w=texture2D(tWide,vUv).rgb;
      c+=b*uBloom; c+=w*vec3(1.,.28,.12)*uHal;          // halation: the wide glow, warmed
      vec3 sk=texture2D(tStreak,vUv).rgb; sk=mix(sk,luma(sk)*vec3(.55,.8,1.35),.5); c+=sk*uStreak;
      c*=uExp; c+=vec3(1.,.82,.66)*uFlash*(1.2-r2);
      c=uTone==1?aces(c):uTone==2?pow(agx(c),vec3(2.2)):clamp(c,0.,1.);
      c=toSrgb(c);
      c=(c-.5)*uCon+.5; float l=luma(c); c=mix(vec3(l),c,uSat);
      float l1=clamp(l,0.,1.); c+=uSplit*(vec3(-.012,.003,.018)*(1.-l1)*(1.-l1)*smoothstep(.02,.22,l1)+vec3(.02,.007,-.018)*l1*l1);   // print look: cool shadows, warm highlights
      c=c*uGain+uLift*(1.-c);
      c*=1.-uVig*smoothstep(.12,.95,r2*1.9);
      vec2 gp=floor(gl_FragCoord.xy/uGrainPx); float n=hash13(vec3(gp,fract(uTime)*91.))+hash13(vec3(gp*.5+7.,fract(uTime)*57.))-1.; c+=n*uGrain*.62*(.5+1.1*l1*(1.-l1)*2.+.4*(1.-l1));
      c*=1.-uFade;
      c+=(hash13(vec3(gl_FragCoord.xy,fract(uTime)*53.+7.))-.5)/255.;
      gl_FragColor=vec4(clamp(c,0.,1.),1.); }`,
    { tA: null, tBloom: null, tWide: null, tStreak: null, tDof: null, uDof: 0, uStreak: 0.5, uSplit: 1, uGrainPx: 1, uExp: 1, uBloom: 0.5, uHal: 0.18, uCA: 0.0012, uCon: 1.06, uSat: 1, uVig: 0.42, uGrain: 0.04, uTime: 0, uFlash: 0, uFade: 0, uAsp: 1.78, uTone: 1, uLift: new THREE.Vector3(), uGain: new THREE.Vector3(1, 1, 1) });
  function resize(w, h) {
    W = w; H = h; mips.forEach(m => m.dispose()); mips = [];
    let mw = w / 2, mh = h / 2;
    for (let i = 0; i < LEVELS; i++) { mips.push(target(renderer, mw, mh, { depth: false })); mw = Math.max(2, mw / 2); mh = Math.max(2, mh / 2); }
    for (let i = 0; i < LEVELS - 1; i++) { mips.push(target(renderer, mips[i].width, mips[i].height, { depth: false })); }   // upsample chain
    if (dA) { dA.dispose(); dB.dispose(); } dA = target(renderer, w / 2, h / 2, { depth: false }); dB = target(renderer, w / 2, h / 2, { depth: false }); focusFresh = true;
    if (sA) { sA.dispose(); sB.dispose(); } sA = target(renderer, mips[1].width, mips[1].height, { depth: false }); sB = target(renderer, mips[1].width, mips[1].height, { depth: false });
  }
  // src: a render target holding the linear, unclamped frame. out: null for the screen.
  function render(src, grade, time, extra = {}, out = null) {
    const g = grade || GRADE;
    pre.u.tA.value = src.texture; pre.u.uT.value = g.threshold ?? GRADE.threshold; pre.render(mips[0]);
    for (let i = 1; i < LEVELS; i++) { down.u.tA.value = mips[i - 1].texture; down.u.uPx.value.set(1 / mips[i - 1].width, 1 / mips[i - 1].height); down.render(mips[i]); }
    let cur = mips[LEVELS - 1];
    for (let i = LEVELS - 2; i >= 0; i--) { const dst = mips[LEVELS + i]; up.u.tA.value = cur.texture; up.u.tB.value = mips[i].texture; up.u.uPx.value.set(1 / cur.width, 1 / cur.height); up.u.uK.value = 1; up.render(dst); cur = dst; }
    // depth of field, when the scene left real depth behind and the camera operator asks for it
    const d = extra.dof; let dofOn = 0;
    if (d && d.amount > 0.01 && d.depth) {
      const a = focus[fi], b2 = focus[1 - fi]; fi = 1 - fi;
      const fu = focusPass.u; fu.tD.value = d.depth; fu.tPrev.value = a.texture; fu.uF.value.set(d.fx, d.fy); fu.uN.value = d.near; fu.uFar.value = d.far; fu.uAsp.value = W / H;
      fu.uK.value = focusFresh || d.snap ? 1 : 1 - Math.exp(-2.4 * (d.dt || 0.016)); focusFresh = false; focusPass.render(b2);
      const pu = dofPre.u; pu.tA.value = src.texture; pu.tD.value = d.depth; pu.tF.value = b2.texture; pu.uN.value = d.near; pu.uFar.value = d.far; pu.uS.value = d.amount; dofPre.render(dA);
      dofBlur.u.tA.value = dA.texture; dofBlur.u.uPx.value.set(1 / dA.width, 1 / dA.height); dofBlur.u.uR.value = 0.0075 * H; dofBlur.render(dB); dofOn = 1;
    } else focusFresh = true;
    const sk = g.streak ?? GRADE.streak;
    if (sk > 0.001) { const px = streak.u.uPx.value.set(1 / sA.width, 1 / sA.height); void px;
      streak.u.tA.value = mips[1].texture; streak.u.uStep.value = 1.6; streak.render(sA);
      streak.u.tA.value = sA.texture; streak.u.uStep.value = 5; streak.render(sB);
      streak.u.tA.value = sB.texture; streak.u.uStep.value = 13; streak.render(sA); }
    const f = fin.u; f.tDof.value = dofOn ? dB.texture : null; f.uDof.value = dofOn; f.tA.value = src.texture; f.tBloom.value = cur.texture; f.tStreak.value = sA.texture; f.uStreak.value = sk * 0.5; f.uSplit.value = g.split ?? 1; f.uGrainPx.value = Math.max(1, H / 900); f.tWide.value = mips[LEVELS + Math.min(2, LEVELS - 2)].texture;
    f.uExp.value = g.exposure ?? 1; f.uBloom.value = (g.bloom ?? 0.5) / LEVELS * 1.6; f.uHal.value = (g.halation ?? 0.18) / LEVELS; f.uCA.value = g.ca ?? 0.0012;
    f.uCon.value = g.contrast ?? 1.06; f.uSat.value = g.sat ?? 1; f.uVig.value = g.vignette ?? 0.42; f.uGrain.value = g.grain ?? 0.04; f.uTime.value = time;
    f.uFlash.value = extra.flash || 0; f.uFade.value = extra.fade || 0; f.uAsp.value = W / H; f.uTone.value = TONE[g.tone] ?? 1;
    f.uLift.value.fromArray(g.lift || GRADE.lift); f.uGain.value.fromArray(g.gain || GRADE.gain);
    fin.render(out);
  }
  return { resize, render };
}
