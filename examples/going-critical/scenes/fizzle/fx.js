// fizzle / fx: the lens (depth of field, heat shimmer), the sparks and the smoke.
import * as THREE from 'three';
import { rng, clamp, ss } from '../../engine/kit.js';
import { FAR, lumpTemp } from './bed.js';

/* ---------- lens: a gather blur driven by the depth stored in alpha, then a soft fill and the shimmer ---------- */
export function buildLens(ctx) {
  const TAPS = ctx.mobile ? 22 : 44;
  const COC = /* glsl */`
    uniform float uFocus, uK, uMaxR;
    float cocOf(float a){ float z=a*${FAR.toFixed(1)}; return clamp(uK*abs(z-uFocus)/max(z,.05),0.,1.)*uMaxR; }`;
  // the gather runs at half size; the full-size picture is kept for whatever is in focus
  const dof = ctx.pass(COC + /* glsl */`
    uniform sampler2D tS; uniform vec2 uPx;
    void main(){
      vec4 c0=texture2D(tS,vUv); float coc0=cocOf(c0.a);
      float rot=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.2832;
      vec3 acc=c0.rgb; float wt=1., cc=coc0;
      for(int i=0;i<${TAPS};i++){
        float fi=float(i)+.5, r=sqrt(fi/${TAPS}.)*uMaxR, th=fi*2.39996+rot;
        vec4 s=texture2D(tS,vUv+vec2(cos(th),sin(th))*r*uPx);
        float cs=cocOf(s.a);
        if(s.a>c0.a) cs=min(cs,coc0*2.);                 // what lies behind must not smear over a sharper thing in front
        float w=smoothstep(r-.75,r+.75,cs);
        acc+=s.rgb*w; wt+=w; cc+=cs*w;
      }
      // alpha: how blurred this spot ends up, counting the soft things in front that spill over it
      gl_FragColor=vec4(acc/wt, max(coc0,cc/wt)/max(uMaxR,1.));
    }`, { tS: null, uPx: new THREE.Vector2(), uFocus: 3, uK: 2, uMaxR: 12 });
  const fin = ctx.pass(/* glsl */`
    uniform sampler2D tS, tD; uniform vec2 uPx; uniform float uT, uShim, uAsp, uPortrait, uMaxR; uniform vec3 uBed, uCopy;
    void main(){
      vec2 uv=vUv;
      // heat shimmer: the air above the bed bends the picture, rising, strongest when the bed is hot
      vec2 d=(uv-uBed.xy)*vec2(uAsp,1.);
      float m=uShim*exp(-d.x*d.x/(uBed.z*uBed.z))*smoothstep(-.12,.1,d.y)*(1.-smoothstep(.25,.75,d.y));
      vec2 q=vec2(uv.x*uAsp,uv.y)*vec2(15.,9.)-vec2(0.,uT*1.5);
      vec2 n=vec2(vnoise(vec3(q,uT*.7)),vnoise(vec3(q+vec2(31.7,11.3),uT*.7)))-.5;
      n+=.5*(vec2(vnoise(vec3(q*2.3,uT*1.1)),vnoise(vec3(q*2.3+vec2(7.1,3.3),uT*1.1)))-.5);
      uv+=n*m*vec2(.008,.012);
      vec3 sharp=texture2D(tS,uv).rgb; vec4 c=texture2D(tD,uv);
      // a small tent over the blurred picture hides the tap pattern
      vec2 o=uPx*(1.5+3.*c.a);
      vec4 b=(texture2D(tD,uv+o*vec2(1.,.4))+texture2D(tD,uv+o*vec2(-.4,1.))+texture2D(tD,uv+o*vec2(-1.,-.4))+texture2D(tD,uv+o*vec2(.4,-1.)))*.25;
      c=(c+b*2.)/3.;
      vec3 col=mix(sharp,c.rgb,smoothstep(.8,2.6,c.a*uMaxR));
      // keep the copy area calm. uCopy: right edge and top edge of the copy block (0..1, y up), and how much to darken outright.
      // Under the words the brightest parts are pressed down first, so a small window still shows the bed, only quieter.
      float calm=mix((1.-smoothstep(uCopy.x-.17,uCopy.x+.07,vUv.x))*(1.-smoothstep(uCopy.y-.05,uCopy.y+.18,vUv.y)), 1.-smoothstep(uCopy.y-.12,uCopy.y+.08,vUv.y), uPortrait);
      col/=1.+luma(col)*4.*calm; col*=1.-uCopy.z*calm;
      gl_FragColor=vec4(col,1.);
    }`, { tS: null, tD: null, uPx: new THREE.Vector2(), uT: 0, uShim: 1, uAsp: 1.78, uPortrait: 0, uMaxR: 12, uBed: new THREE.Vector3(0.6, 0.5, 0.3), uCopy: new THREE.Vector3(0.605, 0.58, 0.72) });
  return { dof, fin, COC };
}

/* ---------- sparks: a small pool simulated on the CPU, drawn as lens discs or short streaks ---------- */
export function buildSparks(ctx, bed, COC) {
  const N = 64, pos = new Float32Array(N * 3), vel = new Float32Array(N * 3), dat = new Float32Array(N * 3);
  const age = new Float32Array(N), life = new Float32Array(N), size = new Float32Array(N), ph = new Float32Array(N);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aV', new THREE.BufferAttribute(vel, 3)); g.setAttribute('aC', new THREE.BufferAttribute(dat, 3));
  [g.attributes.position, g.attributes.aV, g.attributes.aC].forEach(a => a.setUsage(THREE.DynamicDrawUsage));
  const mat = new THREE.ShaderMaterial({
    uniforms: { tS: { value: null }, uRes: { value: new THREE.Vector2(640, 360) }, uFocus: { value: 3 }, uK: { value: 2 }, uMaxR: { value: 12 }, uKey: { value: 0.3 } },
    vertexShader: COC + /* glsl */`
      uniform sampler2D tS; uniform vec2 uRes; uniform float uKey;
      attribute vec3 aV; attribute vec3 aC;
      varying vec3 vCol; varying vec2 vDir; varying float vLen, vRad, vSize;
      void main(){
        vec4 mv=viewMatrix*vec4(position,1.); vec4 cp=projectionMatrix*mv; gl_Position=cp;
        vec2 ndc=cp.xy/cp.w, uv=ndc*.5+.5; float z=-mv.z;
        float sceneZ=texture2D(tS,clamp(uv,0.,1.)).a*${FAR.toFixed(1)};
        float vis=step(z,sceneZ+.06)*step(.004,aC.x+aC.z);
        // streak: where the spark was a shutter time ago, on screen
        vec4 cp1=projectionMatrix*viewMatrix*vec4(position-aV*.045,1.);
        vec2 dpx=(cp1.xy/cp1.w-ndc)*.5*uRes; float L=length(dpx);
        float px=uRes.y/360.;
        float core=(.6+.65*aC.y)*px*(.5+.5*aC.x);
        float coc=cocOf(z/${FAR.toFixed(1)})*.8;
        float rad=max(core,coc);
        vDir=L>.001?dpx/L:vec2(1.,0.); vLen=L; vRad=rad; vSize=2.*(rad+L*.5+1.5);
        gl_PointSize=vis>0.?vSize:0.;
        float T=aC.x;
        vec3 c=mix(vec3(1.,.035,.005),vec3(1.,.09,.016),smoothstep(.1,.45,T)); c=mix(c,vec3(1.,.13,.024),smoothstep(.45,.85,T)); c=mix(c,vec3(1.,.24,.06),smoothstep(.88,1.,T));
        // the same light spread over a bigger disc is dimmer
        vCol=c*pow(T,1.6)*40.*min(1.,core*3.2/(core*3.2+L));
        vCol+=vec3(.62,.68,.8)*aC.z*(.15+uKey)*1.1;             // a spark that has died drifts on as a fleck of ash, lit only by the cold light
        vCol*=(core*core)/(rad*rad)*vis;
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vCol; varying vec2 vDir; varying float vLen, vRad, vSize;
      void main(){
        vec2 p=(gl_PointCoord-.5)*vSize; p.y=-p.y;
        float along=clamp(dot(p,vDir),-vLen*.5,vLen*.5);
        float d=length(p-vDir*along);
        float a=1.-smoothstep(vRad-.9,vRad+.6,d);
        a*=.75+.5*smoothstep(vRad*.55,vRad,d);              // a slightly brighter rim, as a real lens gives
        gl_FragColor=vec4(vCol*a,1.);
      }`,
    depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, toneMapped: false,
  });
  const points = new THREE.Points(g, mat); points.frustumCulled = false; points.renderOrder = 2;
  const ash = new Uint8Array(N);
  let R = rng(777), acc = 0, accA = 0, T = 0;
  const kill = (i) => { age[i] = 0; life[i] = 0; ash[i] = 0; dat[i * 3] = 0; dat[i * 3 + 2] = 0; pos[i * 3 + 1] = -50; };
  const free = () => { for (let k = 0; k < N; k++) if (life[k] <= 0) return k; return -1; };
  function spawn(cool, at) {
    const i = free(); if (i < 0) return false;
    let l = null;
    if (at) l = at; else for (let tries = 0; tries < 6 && !l; tries++) { const c = bed.hot[Math.floor(R() * bed.hot.length)]; if (lumpTemp(c, cool) > 0.3 + 0.5 * R()) l = c; }
    if (!l) { const gp = bed.gaps[0]; l = { x: gp.x, y: gp.y, z: gp.z, r: 0.2 }; }
    const a = R() * 6.2832, rr = l.r * 0.7 * Math.sqrt(R());
    pos[i * 3] = l.x + Math.cos(a) * rr; pos[i * 3 + 1] = l.y + l.r * 0.35; pos[i * 3 + 2] = l.z + Math.sin(a) * rr;
    const sp = 0.5 + 1.5 * R() * R();
    vel[i * 3] = (R() - 0.5) * 0.7; vel[i * 3 + 1] = sp * (0.8 + 0.8 * R()); vel[i * 3 + 2] = (R() - 0.5) * 0.7;
    age[i] = 0; life[i] = 0.7 + 2.9 * R() * R(); size[i] = R(); ph[i] = R() * 100; ash[i] = 0;
    return true;
  }
  // a fleck of ash already in the air, somewhere over the bed
  function fleck() { const i = free(); if (i < 0) return;
    pos[i * 3] = -0.6 + 2.6 * R(); pos[i * 3 + 1] = 0.9 + 1.3 * R(); pos[i * 3 + 2] = -0.9 + 2.6 * R();
    vel[i * 3] = 0.1; vel[i * 3 + 1] = 0; vel[i * 3 + 2] = -0.05; age[i] = 0; life[i] = 5 + 4 * R(); size[i] = R(); ph[i] = R() * 100; ash[i] = 1; }
  function step(dt, cool, heat) {
    T += dt;
    acc += (0.16 + 9 * Math.pow(heat, 2.3)) * dt; accA += (0.25 + 1.5 * cool) * dt; let popped = false;
    while (acc > 1) { acc -= 1; if (spawn(cool) && R() < 0.3) popped = true; }
    while (accA > 1) { accA -= 1; fleck(); }
    for (let i = 0; i < N; i++) {
      if (life[i] <= 0) continue;
      age[i] += dt; let u = age[i] / life[i];
      if (u >= 1) { if (ash[i] || R() > 0.6) { kill(i); continue; } ash[i] = 1; age[i] = 0; life[i] = 3.5 + 4 * R(); u = 0; }      // most dead sparks go on as ash
      const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], p = ph[i];
      const tx = Math.sin(y * 2.7 + T * 1.3 + p) + 0.6 * Math.sin(z * 4.1 - T * 2.1 + p * 1.7), tz = Math.cos(y * 2.3 - T * 1.1 + p * 0.7) + 0.6 * Math.sin(x * 3.7 + T * 1.7 + p);
      if (ash[i]) {
        // ash: no lift of its own, it sinks slowly and flutters
        vel[i * 3] += (tx * 0.22 + 0.1 - vel[i * 3] * 1.6) * dt; vel[i * 3 + 2] += (tz * 0.22 - 0.06 - vel[i * 3 + 2] * 1.6) * dt;
        vel[i * 3 + 1] += ((-0.09 - 0.05 * size[i] + 0.12 * heat) - vel[i * 3 + 1] * 1.4) * dt;
        dat[i * 3] = 0; dat[i * 3 + 2] = ss(0, 0.12, u) * (1 - ss(0.7, 1, u)) * (0.5 + 0.5 * Math.sin(T * 2.3 + p * 5) * Math.sin(T * 1.1 + p)) ;
      } else {
        // rising air: a pull upward that weakens with height, swirl that grows with it, a slow drift to the right and back
        const sw = 0.5 + 1.6 * clamp(y, 0, 1.5);
        vel[i * 3] += (tx * sw + 0.28 - vel[i * 3] * 1.3) * dt; vel[i * 3 + 2] += (tz * sw - 0.2 - vel[i * 3 + 2] * 1.3) * dt;
        vel[i * 3 + 1] += ((0.75 - 0.3 * u) - vel[i * 3 + 1] * 0.95) * dt;
        // it cools as it goes, with a flicker
        const flick = 0.82 + 0.18 * Math.sin(T * 31 + p * 9);
        dat[i * 3] = clamp(Math.pow(1 - u, 0.8) * flick * (0.75 + 0.25 * ss(0, 0.06, u)), 0, 1); dat[i * 3 + 2] = 0;
      }
      pos[i * 3] = x + vel[i * 3] * dt; pos[i * 3 + 1] = y + vel[i * 3 + 1] * dt; pos[i * 3 + 2] = z + vel[i * 3 + 2] * dt;
      dat[i * 3 + 1] = size[i];
    }
    g.attributes.position.needsUpdate = true; g.attributes.aV.needsUpdate = true; g.attributes.aC.needsUpdate = true;
    return popped;
  }
  function reset() { R = rng(777); acc = 0.6; accA = 0; T = 0; for (let i = 0; i < N; i++) kill(i); }
  return { points, mat, step, reset, burst(l, n, cool) { for (let i = 0; i < n; i++) spawn(cool, l); } };
}

/* ---------- smoke: thin ribbons. Each is one strip that follows a curling path and turns to face the lens ---------- */
export function buildSmoke(ctx, bed) {
  const WISPS = [
    // x, z, on, off, keep, seed: each ribbon starts and thins at its own point in the cooling
    [bed.gaps[0].x - 0.05, bed.gaps[0].z - 0.12, -1, 2, 1, 0.13],
    [0.62, -0.1, -1, 0.62, 0.3, 0.57],
    [0.05, 0.15, 0.08, 0.5, 0.0, 0.31],
    [1.25, 0.1, 0.22, 0.72, 0.15, 0.83],
    [0.3, -0.6, 0.38, 0.9, 0.3, 0.44],
    [0.95, 0.45, 0.5, 1.3, 0.55, 0.69],
  ];
  const SEG = ctx.mobile ? 70 : 120, V = (SEG + 1) * 2, N = WISPS.length * V;
  const org = new Float32Array(N * 3), par = new Float32Array(N * 2), wsp = new Float32Array(N * 4), idx = [];
  WISPS.forEach((w, j) => { const y = bed.envAt(w[0], w[1]) + 0.01;
    for (let i = 0; i <= SEG; i++) for (let sd = 0; sd < 2; sd++) { const k = j * V + i * 2 + sd; org.set([w[0], y, w[1]], k * 3); par.set([Math.pow(i / SEG, 1.5), sd * 2 - 1], k * 2); wsp.set([w[5], w[2], w[3], w[4]], k * 4); }
    for (let i = 0; i < SEG; i++) { const k = j * V + i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(org, 3)); g.setAttribute('aP', new THREE.BufferAttribute(par, 2)); g.setAttribute('aW', new THREE.BufferAttribute(wsp, 4)); g.setIndex(idx);
  const mat = new THREE.ShaderMaterial({
    uniforms: { tS: { value: null }, uRes: { value: new THREE.Vector2(640, 360) }, uT: { value: 0 }, uCool: { value: 0 }, uHeat: { value: 1 }, uKey: { value: 0.3 }, uAmt: { value: 1 } },
    vertexShader: /* glsl */`
      uniform float uT, uCool, uHeat, uKey, uAmt; uniform vec2 uRes;
      attribute vec2 aP; attribute vec4 aW;
      varying vec4 vCol; varying vec3 vP; varying float vZ;
      const float LIFE=6.;
      // where a bit of smoke is, 'age' seconds after it left the bed: it keeps the sideways push it was born with, so the curves climb
      vec3 path(float age, float ws){
        float t0=uT-age, h=age*(.17+.07*ws)+.045*age*age, k=smoothstep(0.,.45,h);
        vec2 w1=vec2(sin(t0*1.1+ws*20.)+.5*sin(t0*2.3+ws*7.), cos(t0*.85+ws*13.)+.5*sin(t0*2.7+ws*3.));
        vec2 w2=vec2(sin(h*6.-uT*1.4+ws*9.), cos(h*5.1-uT*1.1+ws*5.));
        vec2 d=w1*.12*k*(.5+1.3*h)+w2*.035*k*(.4+h);
        return position+vec3(d.x+.13*h*h, h, d.y-.06*h*h); }
      void main(){
        float ws=aW.x, age=aP.x*LIFE, t0=uT-age;
        vec3 p=path(age,ws), p2=path(age+.06,ws); float h=p.y-position.y;
        vec4 mv=viewMatrix*vec4(p,1.), mv2=viewMatrix*vec4(p2,1.);
        vec2 tn=mv2.xy/-mv2.z-mv.xy/-mv.z; tn=normalize(tn+vec2(0.,1e-5));
        // the ribbon twists: edge-on it is a bright thread, face-on a faint sheet
        float face=abs(cos(ws*6.+h*2.6+t0*.7));
        float wd=(.007+.075*h)*(.22+.78*face);
        mv.xy+=vec2(-tn.y,tn.x)*aP.y*wd;
        gl_Position=projectionMatrix*mv; vZ=-mv.z;
        float st=smoothstep(aW.y,aW.y+.14,uCool)*(1.-(1.-aW.w)*smoothstep(aW.z,aW.z+.22,uCool));
        float a=st*uAmt*smoothstep(0.,.35,age)*(1.-smoothstep(LIFE*.45,LIFE*.95,age))*.4/(1.+1.4*h)/(.3+face);
        // smoke in the dark is seen by the light it scatters: a little warmth from below while the bed is hot, the cold light higher up
        vec3 warm=vec3(1.,.3,.1)*uHeat*.55*exp(-h*2.8);
        vec3 cold=vec3(.62,.68,.8)*.4*(.2+uKey)*(.35+.65*smoothstep(0.,.6,h));
        vCol=vec4(warm+cold, a); vP=vec3(aP.y, t0, ws);
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D tS; uniform vec2 uRes;
      varying vec4 vCol; varying vec3 vP; varying float vZ;
      float h1(float n){ return fract(sin(n*127.1)*43758.5453); }
      float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); float n=i.x+i.y*57.;
        return mix(mix(h1(n),h1(n+1.),f.x),mix(h1(n+57.),h1(n+58.),f.x),f.y); }
      void main(){
        float s=max(1.-vP.x*vP.x,0.); s*=sqrt(s);
        // strands inside the ribbon, carried up with the smoke
        float f=n2(vec2(vP.x*2.2+vP.z*31., vP.y*1.7))*.7+n2(vec2(vP.x*5.+vP.z*7., vP.y*4.3))*.5;
        float a=vCol.a*s*smoothstep(.15,.95,f);
        float sceneZ=texture2D(tS,gl_FragCoord.xy/uRes).a*${FAR.toFixed(1)};
        a=min(a*smoothstep(0.,.12,sceneZ-vZ),1.);
        gl_FragColor=vec4(vCol.rgb*a, a*.3);
      }`,
    depthTest: false, depthWrite: false, transparent: true, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, toneMapped: false,
  });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = 1;
  return { points: mesh, mat };
}
