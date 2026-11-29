// court: the air. Dust motes that light up where light passes, and a half-resolution pass that draws the shafts and glows.
import * as THREE from 'three';
import { rng, GLSL } from '../../engine/kit.js';
import { K, LIGHT_GLSL } from './shared.js';

/* ---------- dust: points moved in the vertex shader, lit by the window light, the lamp and the pile ---------- */
export function buildDust(U, count) {
  const R = rng(311), pos = new Float32Array(count * 3), rnd = new Float32Array(count * 4);
  const bmin = [K.XL + 0.2, 0.05, K.ZB + 0.3], bsz = [K.XR - K.XL - 0.4, K.H - 0.6, 26];
  for (let i = 0; i < count; i++) {
    let x, y, z;
    if (i < count * 0.55) {            // most of it where the light is: under the window, around the pile
      x = -7 + R() * 12.5; y = 0.2 + R() * 8.2; z = -4 + R() * 16;
    } else { x = bmin[0] + R() * bsz[0]; y = bmin[1] + R() * bsz[1]; z = bmin[2] + R() * bsz[2]; }
    pos.set([x, y, z], i * 3); rnd.set([R(), R(), R(), R()], i * 4);
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('aRnd', new THREE.BufferAttribute(rnd, 4));
  const mat = new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    vertexShader: /* glsl */`
      attribute vec4 aRnd; uniform float uT, uPx, uHeat, uLamp, uFocus, uRise; uniform vec3 uSun, uSunC, uLampC, uLampPos, uLampDir, uCore;
      varying vec3 vCol; varying float vA;
      const vec3 HOTC = vec3(1., .09, .016);
      ${LIGHT_GLSL}
      void main(){
        float sd = aRnd.w; vec3 p = position;
        p += vec3(sin(uT * .07 + sd * 40.) + .5 * sin(uT * .19 + sd * 91.), 0., cos(uT * .06 + sd * 63.) + .5 * sin(uT * .23 + sd * 27.)) * .32;
        p.y += .22 * sin(uT * .11 + sd * 77.) - uT * .011 * (.4 + aRnd.x);
        // warm air rising off the pile when it runs
        float near = exp(-dot(p.xz, p.xz) * .012); p.y += uRise * near * (.5 + aRnd.y); p.xz += normalize(p.xz + 1e-3) * uRise * near * .25;
        vec3 bmin = vec3(${bmin.map(v => v.toFixed(2)).join(',')}), bsz = vec3(${bsz.map(v => v.toFixed(2)).join(',')});
        p = bmin + mod(p - bmin, bsz);
        vec3 c = uSunC * slit(p) * pileShade(p) * 1.5;
        vec3 L = p - uLampPos; float dl = length(L); c += uLampC * uLamp * smoothstep(.72, .93, dot(L / dl, uLampDir)) * 5. / (1. + dl * dl);
        float dc = length(p - uCore); c += HOTC * uHeat * uHeat * 12. / (5. + dc * dc);
        c += vec3(.010, .014, .021);
        float tw = .22 + .78 * pow(abs(sin(uT * (.5 + aRnd.y * 1.6) + sd * 50.)), 8.);
        vec4 mv = viewMatrix * vec4(p, 1.); float dist = -mv.z;
        float size = (.009 + .017 * aRnd.z * aRnd.z) * uPx / max(dist, .05);
        float coc = abs(1. / max(dist, .05) - 1. / uFocus) * uPx * .034;
        float px = size + coc, pxc = max(px, 1.25);
        vA = (size * size) / (pxc * pxc) * smoothstep(.25, 1.1, dist) * exp(-dist * .022);
        vA = min(vA, 1.) ; vCol = c * tw * (1. + 2.5 * step(.985, aRnd.x));
        gl_PointSize = min(pxc, 64.); gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`precision highp float; varying vec3 vCol; varying float vA;
      void main(){ float d = length(gl_PointCoord - .5) * 2.; float m = smoothstep(1., .35, d); gl_FragColor = vec4(vCol * m * vA, 1.); }`,
  });
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; pts.renderOrder = 10;
  return pts;
}

/* ---------- the volumetric pass: analytic slit-window shafts marched through the room, and closed-form glows ---------- */
export function buildVolume(ctx, U) {
  const frag = /* glsl */`
    uniform sampler2D tDepth; uniform mat4 uPI, uCW; uniform vec3 uCam, uSun, uSunC, uLampC, uLampPos, uLampDir, uCore, uBalc;
    uniform float uT, uHeat, uLamp, uShaft; uniform int uSteps;
    ${LIGHT_GLSL}
    // light scattered toward the eye from a point source in thin haze, integrated along the ray in closed form
    float glow(vec3 ro, vec3 rd, float tmax, vec3 L, float a){ vec3 q=ro-L; float b=dot(rd,q); float h=sqrt(max(dot(q,q)-b*b,0.)+a*a); return (atan((tmax+b)/h)-atan(b/h))/h; }
    void main(){
      float d=texture2D(tDepth,vUv).x; vec4 v=uPI*vec4(vUv*2.-1.,d*2.-1.,1.); v/=v.w; vec3 wp=(uCW*v).xyz;
      vec3 rd=wp-uCam; float tmax=length(rd); rd/=tmax; vec3 ro=uCam; vec3 col=vec3(0.);
      // where the ray is inside the slab of daylight (the window swept along the sun direction)
      vec2 k=uSun.yz/uSun.x; float sx=ro.x-(${K.XL.toFixed(2)});
      vec2 A=ro.yz-k*sx, B=rd.yz-k*rd.x; vec2 lo=vec2(${K.WY0.toFixed(2)},${K.WZ0.toFixed(2)}), hi=vec2(${(K.WY0 + (K.NS - 1) * K.SP + K.SH).toFixed(2)},${(K.WZ0 + K.NP * K.PITCH).toFixed(2)});
      vec2 iB=1./(abs(B)+1e-5)*sign(B+1e-9); vec2 ta=(lo-A)*iB, tb=(hi-A)*iB; vec2 tn=min(ta,tb), tf=max(ta,tb);
      float t0=max(max(tn.x,tn.y),0.), t1=min(min(tf.x,tf.y),tmax);
      if(t1>t0){
        float n=float(uSteps), dt=(t1-t0)/n; float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))+uT*0.);
        float acc=0.;
        for(int i=0;i<40;i++){ if(i>=uSteps) break; vec3 p=ro+rd*(t0+(float(i)+j)*dt);
          float m=slit(p); if(m>.001){ m*=pileShade(p);
            float dn=vnoise(p*.55+vec3(uT*.02,-uT*.035,uT*.015))*.65+vnoise(p*1.7+vec3(-uT*.03,uT*.02,7.))*.35;
            acc+=m*(.3+1.5*dn*dn)*exp(-max(p.x-(${K.XL.toFixed(2)}),0.)*.035); } }
        float mu=dot(uSun,-rd); float ph=.55+.9*pow(max(mu,0.),3.)+.25*(1.+mu*mu);
        col+=uSunC*acc*dt*ph*uShaft;
      }
      // the work lamp's haze, kept inside its cone
      { vec3 q=ro-uLampPos; float b=dot(rd,q); float tc=clamp(-b,0.,tmax); vec3 pc=ro+rd*tc-uLampPos; float cone=smoothstep(.55,.95,dot(normalize(pc+uLampDir*.25),uLampDir));
        col+=uLampC*uLamp*(glow(ro,rd,tmax,uLampPos,.16)*.016*(.25+.75*cone)); }
      col+=uLampC*glow(ro,rd,tmax,uBalc,.3)*.004;
      // the pile's light in the air: a tight core and a wide wash, streaked a little as if it leaked out between bricks
      if(uHeat>.0005){ vec3 q=ro-uCore; float b=dot(rd,q); float tc=clamp(-b,0.,tmax); vec3 dir=normalize(ro+rd*tc-uCore);
        float streak=.72+.5*vnoise(dir*9.+vec3(0.,uT*.12,0.))*vnoise(dir*23.-vec3(uT*.07,0.,0.));
        float h2=uHeat*uHeat;
        col+=HOT*h2*(glow(ro,rd,tmax,uCore,2.1)*.17*streak+glow(ro,rd,tmax,uCore,7.)*.014);
        col+=vec3(1.,.3,.07)*h2*uHeat*glow(ro,rd,tmax,uCore,1.4)*.05*streak; }
      gl_FragColor=vec4(col,1.);
    }`;
  const vol = ctx.pass(frag, { tDepth: null, uPI: new THREE.Matrix4(), uCW: new THREE.Matrix4(), uCam: new THREE.Vector3(), uSteps: 28 });
  for (const k of ['uSun', 'uSunC', 'uLampC', 'uLampPos', 'uLampDir', 'uCore', 'uBalc', 'uT', 'uHeat', 'uLamp', 'uShaft']) vol.u[k] = U[k];
  const add = ctx.pass(/* glsl */`uniform sampler2D tA; uniform vec2 uPx; uniform float uFlash, uAsp;
    void main(){ vec3 c=texture2D(tA,vUv).rgb*.4; vec2 fd=(vUv-.5)*vec2(uAsp,1.); c+=(texture2D(tA,vUv+uPx*vec2(1.,.5)).rgb+texture2D(tA,vUv+uPx*vec2(-.5,1.)).rgb+texture2D(tA,vUv+uPx*vec2(-1.,-.5)).rgb+texture2D(tA,vUv+uPx*vec2(.5,-1.)).rgb)*.15;
      c+=vec3(1.,.82,.66)*uFlash*(1.2-dot(fd,fd));
      gl_FragColor=vec4(c,1.); }`, { tA: null, uPx: new THREE.Vector2(), uFlash: 0, uAsp: 1.78 }, { blend: THREE.AdditiveBlending });
  let depthRT = null, volRT = null;
  const depthMat = new THREE.MeshBasicMaterial({ colorWrite: false });
  function resize(w, h) {
    const hw = Math.max(2, Math.round(w / 2)), hh = Math.max(2, Math.round(h / 2));
    if (depthRT) { depthRT.depthTexture.dispose(); depthRT.dispose(); volRT.dispose(); }
    const dt = new THREE.DepthTexture(hw, hh); dt.type = THREE.UnsignedIntType; dt.minFilter = dt.magFilter = THREE.NearestFilter;
    depthRT = new THREE.WebGLRenderTarget(hw, hh, { depthTexture: dt, depthBuffer: true, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
    volRT = ctx.target({ w: hw, h: hh, depth: false });
    add.u.uPx.value.set(1 / hw, 1 / hh); add.u.uAsp.value = w / h;
  }
  // draw: scene depth at half size, then the haze, then add it over the finished frame
  function render(target, scene, camera, hide, flash = 0) {
    const r = ctx.renderer;
    hide.forEach(o => { o.visible = false; }); scene.overrideMaterial = depthMat;
    r.setRenderTarget(depthRT); r.render(scene, camera);
    scene.overrideMaterial = null; hide.forEach(o => { o.visible = true; });
    vol.u.tDepth.value = depthRT.depthTexture; vol.u.uPI.value.copy(camera.projectionMatrixInverse); vol.u.uCW.value.copy(camera.matrixWorld); vol.u.uCam.value.setFromMatrixPosition(camera.matrixWorld);
    vol.render(volRT);
    add.u.tA.value = volRT.texture; add.u.uFlash.value = flash; add.render(target);
  }
  return { resize, render, vol };
}
