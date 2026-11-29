// flow: shader source and small maths shared by the swarm, its trails, the haze and the backdrop.
// Tube space: the vortex axis is +Y, the tube is TL long and R0 wide at its wall. The scene turns that space into the world.
import { GLSL, rng } from '../../engine/kit.js';

export const R0 = 0.5, TL = 24, RC = 3.7, OMEGA = 2.4, VAX = 0.72;
const f = (x) => x.toFixed(4);

// The slow bend of the axis and the bulges that travel along the tube. Kept in step with axisOffJS and bulgeJS below.
const SHAPE = /* glsl */`
const float TAU=6.2831853, R0=${f(R0)}, TL=${f(TL)}, RC=${f(RC)}, OMEGA=${f(OMEGA)}, VAX=${f(VAX)};
uniform float uBend;
vec2 axisOff(float y,float t){ return uBend*vec2(sin(y*.33+t*.23)+.45*sin(y*.81-t*.31), cos(y*.29-t*.19)+.45*cos(y*.67+t*.27)); }
float bulge(float y,float t){ return 1.+.15*sin(y*.62-t*.55)+.07*sin(y*1.7+t*.8); }
float sq(float x){ return x*x; }
`;
export const axisOffJS = (y, t, bend) => [bend * (Math.sin(y * 0.33 + t * 0.23) + 0.45 * Math.sin(y * 0.81 - t * 0.31)), bend * (Math.cos(y * 0.29 - t * 0.19) + 0.45 * Math.cos(y * 0.67 + t * 0.27))];
export const bulgeJS = (y, t) => 1 + 0.15 * Math.sin(y * 0.62 - t * 0.55) + 0.07 * Math.sin(y * 1.7 + t * 0.8);

// Where one agent is, as a pure function of time. No state is kept per agent: the scene only integrates four scalars (uAcc).
// a, b: eight random numbers per agent. tau: seconds into the past (used for streaks and trails).
const MOTION = SHAPE + /* glsl */`
uniform float uT,uG,uGR,uAc,uVc;
uniform vec4 uAcc,uAccR;
float pw4(vec4 A,float x){ return A.x+(A.y-A.x)*clamp(x,0.,1.)+(A.z-A.y)*clamp(x-1.,0.,1.)+(A.w-A.z)*clamp(x-2.,0.,1.); }
vec3 agentPos(vec4 a,vec4 b,float tau,out float g,out float ends){
  float t=uT-tau, G=clamp(uG-uGR*tau,0.,1.);
  float k=pow(a.x,.55)*(.8+.2*b.x);                 // how late this agent joins: the inside of the cloud goes first
  g=smoothstep(.5*k,.5*k+.5,G);
  float acc=pw4(uAcc,k*3.), ph=acc-pw4(uAccR,k*3.)*tau;   // seconds this agent has spent in the vortex
  float rt=b.y<.60 ? 1.+.2*(b.z+b.w-1.) : b.y<.74 ? .12+.75*b.z : 1.3+3.1*b.z*b.z;   // wall, core, loose sheath
  float sheath=step(.74,b.y)*smoothstep(1.3,2.6,rt);
  float wT=2./(1.+rt*rt), wC=.06*(.5+b.x);          // fast core, slow outside; the cloud turns slowly as a whole
  float th=a.y*TAU+wC*t+wT*OMEGA*ph;
  float vT=VAX*(.5+b.w)*(1.-.55*sheath), vC=uVc*(.8+.4*a.w);   // before the vortex, one broad stream along the axis
  float y0=(a.z-.5)*TL;
  float yh=y0+vC*uT+vT*acc, wrap=floor((yh+.5*TL)/TL)*TL;  // the head decides the wrap, so a streak never jumps ends
  float y=y0+vC*t+vT*ph-wrap;
  ends=1.-smoothstep(.5*TL-5.,.5*TL,abs(yh-wrap));
  float rc=RC*(.2+.8*sqrt(a.x));
  float r=mix(rc,rt*R0*bulge(y,t),g);
  vec3 base=vec3(r*cos(th),y,r*sin(th));
  float A=mix(uAc,.05+.24*sheath,g);
  vec3 d1=curl(base*.26+vec3(t*.02,t*.03,-t*.015));              // the eddies barely change: agents are carried through them
  vec3 d2=curl(base*.52+d1*.5+vec3(-t*.05,t*.04,t*.03)+11.3);
  vec3 p=base+A*(d1+.42*d2);
  p.z=mix(p.z<0.?p.z*.62:p.z,p.z,g);                // the cloud is flatter underneath, to stay off the copy
  p.xz+=axisOff(p.y,t);
  return p;
}
`;

const LENS = /* glsl */`
uniform vec2 uRes; uniform float uPx,uScale,uFocus,uCoc,uDim,uShutter,uTrail; uniform vec4 uMask; uniform float uMaskK;
// the copy's corner of the frame stays quiet: x and y are -1..1 on screen
float quiet(vec2 n){ return 1.-uMaskK*(1.-smoothstep(uMask.x,uMask.y,n.x))*(1.-smoothstep(uMask.z,uMask.w,n.y)); }
`;

// One agent = one instanced quad, stretched along its own screen-space velocity.
export const AGENT_VERT = GLSL.noise + GLSL.color + MOTION + LENS + /* glsl */`
attribute vec4 aA,aB; attribute float aLead;
varying vec2 vQ; varying float vLen; varying vec3 vCol;
void main(){
  float g,e,g1,e1;
  vec3 p0=agentPos(aA,aB,0.,g,e), p1=agentPos(aA,aB,uShutter,g1,e1);
  vec4 c0=projectionMatrix*modelViewMatrix*vec4(p0,1.), c1=projectionMatrix*modelViewMatrix*vec4(p1,1.);
  float z=c0.w;
  if(z<.6){ gl_Position=vec4(2.,2.,2.,1.); vQ=vec2(0.); vLen=0.; vCol=vec3(0.); return; }
  vec2 s0=c0.xy/z*.5*uRes, s1=c1.xy/max(c1.w,.3)*.5*uRes;
  vec2 d=s0-s1; float len=length(d); vec2 dir=len>1e-3?d/len:vec2(1.,0.);
  len=min(len,(110.+40.*aLead)*uScale);
  float real=(.010+.016*aB.z*aB.z)*(1.+1.3*aLead)*uPx/z, w0=max(real,.55*uScale);   // core radius in px, never thinner than the raster can hold
  float coc=min(uCoc*abs(z-uFocus)/z,15.)*uScale;
  float w=w0*2.4+coc, hl=.5*len;
  vec2 q=position.xy;
  vec2 px=s0-dir*hl+dir*q.x*(hl+w)+vec2(-dir.y,dir.x)*q.y*w;
  gl_Position=vec4(px/(.5*uRes)*z,c0.z,z);
  vQ=vec2(q.x*(hl+w)/w,q.y); vLen=hl/w;
  float tw=.78+.22*sin(uT*(1.2+3.*aA.w)+aA.y*61.);
  float fog=exp(-max(z-8.,0.)*.11)*smoothstep(.9,3.,z);
  float I=(.2+1.9*pow(aB.w,5.))*tw*mix(.85,1.3,g)*e*fog;        // most agents are faint, a few are bright
  I*=pow(w0*2.4/w,1.5)*pow(min(real/w0,1.),1.5)/(1.+.2*vLen);
  vec3 cool=mix(vec3(.36,.62,1.),vec3(1.,.93,.8),aA.w*aA.w);
  cool=mix(cool,vec3(.3,.5,1.),smoothstep(9.,20.,z)*.5);
  vec3 hot=(HOT*2.6+vec3(1.,.4,.1)*.7)*2.4*tw*e*fog*pow(w0*2.4/w,1.2);
  vCol=mix(cool*I*uDim, hot*mix(uDim,1.,.45), aLead)*quiet(c0.xy/z);
}`;
export const AGENT_FRAG = /* glsl */`
precision highp float;
varying vec2 vQ; varying float vLen; varying vec3 vCol;
void main(){
  float t01=clamp((vQ.x+vLen+1.)/(2.*(vLen+1.)),0.,1.), asym=clamp(vLen*.8,0.,1.);   // 0 at the tail, 1 at the head
  float yy=vQ.y/mix(1.,mix(.38,1.,smoothstep(0.,.85,t01)),asym);                   // the tail tapers
  float dx=max(abs(vQ.x)-vLen,0.), d2=dx*dx+yy*yy; if(d2>1.) discard;
  float a=(.9*exp(-d2*10.)+.1*(1.-d2))*(1.-d2);
  a*=mix(1.,mix(.1,1.3,t01*t01),asym);
  gl_FragColor=vec4(vCol*a,1.);
}`;

// The trail of a leader: a ribbon through that same agent's own past positions.
export const TRAIL_VERT = GLSL.noise + GLSL.color + MOTION + LENS + /* glsl */`
attribute vec4 aA,aB; attribute float aK,aSide;
varying float vV; varying vec3 vCol;
void main(){
  float g,e,g1,e1; float tau=aK*uTrail;
  vec3 p=agentPos(aA,aB,tau,g,e), q=agentPos(aA,aB,tau+.045,g1,e1);
  vec4 c=projectionMatrix*modelViewMatrix*vec4(p,1.), c1=projectionMatrix*modelViewMatrix*vec4(q,1.);
  float z=c.w;
  vec2 s=c.xy/max(z,.3)*.5*uRes, s1=c1.xy/max(c1.w,.3)*.5*uRes;
  vec2 d=s-s1; float l=length(d); vec2 dir=l>1e-4?d/l:vec2(1.,0.);
  float coc=min(uCoc*abs(z-uFocus)/z,15.)*uScale;
  float w0=max(.022*uPx/z*(1.-.8*aK),.6*uScale), w=w0+coc*.6;
  s+=vec2(-dir.y,dir.x)*aSide*w;
  gl_Position=vec4(s/(.5*uRes)*z,c.z,z);   // close to the lens the ribbon is left where it is and fades to nothing instead
  vV=aSide;
  float fog=exp(-max(z-8.,0.)*.11)*smoothstep(.9,3.,z);
  float I=pow(1.-aK,1.7)*e*fog*(w0/w);
  vCol=(HOT*2.+vec3(1.,.4,.1)*.3)*I*mix(uDim,1.,.45)*quiet(c.xy/max(z,.3));
}`;
export const TRAIL_FRAG = /* glsl */`
precision highp float;
varying float vV; varying vec3 vCol;
void main(){ float a=1.-vV*vV; gl_FragColor=vec4(vCol*a*a,1.); }`;

// The body of the fluid: a short ray march through noise that is wound around the tube. Rendered small, then enlarged.
export const hazeFrag = (steps) => SHAPE + /* glsl */`
uniform highp sampler3D tN; uniform mat4 uInvVP,uTubeInv; uniform vec3 uCam; uniform float uT,uG,uDim,uSwirl,uCyc,uAxial;
float nz(vec3 p){ return texture(tN,p).r; }
void main(){
  vec4 pw=uInvVP*vec4(vUv*2.-1.,1.,1.); vec3 rdW=normalize(pw.xyz/pw.w-uCam);
  vec3 ro=(uTubeInv*vec4(uCam,1.)).xyz, rd=(uTubeInv*vec4(rdW,0.)).xyz;
  float Rh=mix(5.6,3.6,uG);
  float a=dot(rd.xz,rd.xz), b=dot(ro.xz,rd.xz), c=dot(ro.xz,ro.xz)-Rh*Rh, h=b*b-a*c;
  vec3 col=vec3(0.);
  if(h>0.&&a>1e-5){
    h=sqrt(h); float t0=max((-b-h)/a,0.), t1=(-b+h)/a;
    if(abs(rd.y)>1e-4){ float ya=(-.5*TL-ro.y)/rd.y, yb=(.5*TL-ro.y)/rd.y; t0=max(t0,min(ya,yb)); t1=min(t1,max(ya,yb)); }
    if(t1>t0){
      float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
      float dt=(t1-t0)/float(${steps});
      float wide=mix(3.6,2.7,uG);
      for(int i=0;i<${steps};i++){
        float t=t0+(float(i)+j)*dt; vec3 p=ro+rd*t;
        vec2 xz=p.xz-axisOff(p.y,uT); float rr=length(xz), x=rr/R0, om=2./(1.+x*x*.35);
        float n=0., n2=0.;
        for(int k=0;k<2;k++){                       // wind the noise round the axis in two overlapping phases, so it never shears to nothing
          float ph=fract(uCyc+.5*float(k)), ang=om*(ph-.5)*uSwirl, cs=cos(ang), sn=sin(ang), wk=1.-abs(2.*ph-1.);
          vec2 q=vec2(cs*xz.x-sn*xz.y,sn*xz.x+cs*xz.y);
          vec3 np=vec3(q.x,(p.y-uAxial)*.3,q.y)*.15+float(k)*.37;
          n+=nz(np)*wk; n2+=nz(np*2.9+.4)*wk;
        }
        float m=n*.66+n2*.34, wis=smoothstep(.44,.7,m); wis*=wis;                  // sparse wisps, so they survive being seen through
        float body=(1.-smoothstep(Rh*.55,Rh,rr))/(1.+pow(rr/wide,2.4));
        float ring=uG*exp(-sq((rr-R0*1.1)/.6)), core=uG*exp(-sq(rr/.16));
        float fog=exp(-t*.05)*(1.-smoothstep(.5*TL-6.,.5*TL,abs(p.y)));
        col+=(vec3(.02,.06,.17)*body*(.12+1.5*wis)+vec3(.09,.22,.55)*ring*(.2+2.2*wis)+vec3(.3,.55,1.)*core*1.4)*fog*dt;
      }
    }
  }
  gl_FragColor=vec4(col*.42*uDim,1.);
}`;

// Backdrop: the dark fluid itself, the haze laid over it, and the shaft of the lamp above the stack.
export const BACK_VERT = /* glsl */`void main(){ gl_Position=vec4(position.xy,1.,1.); }`;
export const BACK_FRAG = GLSL.noise + GLSL.color + /* glsl */`
uniform sampler2D tHaze; uniform highp sampler3D tN; uniform vec2 uRes,uDir,uMid; uniform float uT,uSpot,uDim,uMaskK; uniform vec4 uMask; uniform mat4 uInvVP; uniform vec3 uCam,uLp,uLd; uniform float uLh,uLtan;
void main(){
  vec2 uv=gl_FragCoord.xy/uRes; float asp=uRes.x/uRes.y;
  vec3 c=vec3(.0011,.0018,.0031);
  float m=texture(tN,vec3(uv.x*asp*.22+uT*.004,uv.y*.22-uT*.006,uT*.011)).r;
  c*=.45+1.5*m*m;
  c+=vec3(.0006,.0016,.0034)*smoothstep(.15,1.,uv.y)*(.4+.6*uDim);      // a little light from far above
  // current lines: thin streaks that run with the stream, bent by slow noise, strongest in a band around the axis
  vec2 sp=(uv-uMid)*vec2(asp,1.); vec2 dirp=vec2(-uDir.y,uDir.x);
  vec2 wv=vec2(texture(tN,vec3(sp*.33,uT*.012)).r,texture(tN,vec3(sp*.33+.5,uT*.012+.3)).r)-.5;
  float al=dot(sp,uDir)+wv.x*.5, ac=dot(sp,dirp)+wv.y*.34;
  float ln=texture(tN,vec3(al*.16-uT*.03,ac*3.4,.37)).r*.6+texture(tN,vec3(al*.31-uT*.05,ac*7.9,.71)).r*.4;
  float band=exp(-ac*ac/.384)*smoothstep(-1.4,.2,al);
  vec2 nd=uv*2.-1.; float quiet=1.-uMaskK*(1.-smoothstep(uMask.x,uMask.y,nd.x))*(1.-smoothstep(uMask.z,uMask.w,nd.y));
  float st=smoothstep(.5,.78,ln); c+=vec3(.012,.03,.07)*st*st*(.25+.75*band)*(.35+.65*uDim)*quiet;
  c+=texture2D(tHaze,uv).rgb*quiet;
  // lamp shaft: how close this view ray passes to the lamp's axis, and how far down the cone
  vec4 pw=uInvVP*vec4(uv*2.-1.,1.,1.); vec3 rd=normalize(pw.xyz/pw.w-uCam), w0=uCam-uLp;
  float b=dot(rd,uLd), d=dot(rd,w0), e=dot(uLd,w0), den=max(1.-b*b,1e-4);
  float sc=(b*e-d)/den, tc=(e-b*d)/den;
  float dist=length(w0+rd*sc-uLd*tc), R=max(tc,.05)*uLtan;
  float shaft=exp(-dist*dist/(R*R)*3.2)*smoothstep(uLh-4.6,uLh-.9,tc)*(1.-smoothstep(uLh-.5,uLh+.1,tc))*step(0.,sc);   // only the last stretch above the plinth shows
  float dust=texture(tN,vec3(uv*vec2(asp,1.)*.9,uT*.02)+vec3(0.,uT*.012,0.)).r;
  c+=vec3(1.,.93,.82)*shaft*uSpot*.075*(.4+1.2*dust);
  gl_FragColor=vec4(c,1.);
}`;

// A small repeating block of smooth noise, so the ray march costs four texture reads per step instead of dozens of hashes.
export function noise3D(n = 48, seed = 5) {
  const R = rng(seed), data = new Uint8Array(n * n * n), sm = (t) => t * t * (3 - 2 * t);
  const octs = [[4, 0.55], [8, 0.29], [16, 0.16]].map(([p, amp]) => { const L = new Float32Array(p * p * p); for (let i = 0; i < L.length; i++) L[i] = R(); return { p, amp, L }; });
  let i = 0;
  for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let v = 0;
    for (const { p, amp, L } of octs) {
      const fx = x / n * p, fy = y / n * p, fz = z / n * p, x0 = Math.floor(fx), y0 = Math.floor(fy), z0 = Math.floor(fz);
      const tx = sm(fx - x0), ty = sm(fy - y0), tz = sm(fz - z0), x1 = (x0 + 1) % p, y1 = (y0 + 1) % p, z1 = (z0 + 1) % p;
      const at = (a, b, c) => L[(c * p + b) * p + a];
      const lx = (b, c) => at(x0, b, c) + (at(x1, b, c) - at(x0, b, c)) * tx;
      const ly = (c) => lx(y0, c) + (lx(y1, c) - lx(y0, c)) * ty;
      v += amp * (ly(z0) + (ly(z1) - ly(z0)) * tz);
    }
    data[i++] = Math.max(0, Math.min(255, Math.round(v * 255)));
  }
  return data;
}
