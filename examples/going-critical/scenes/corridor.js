// corridor: a flight down a dark hall of light gates, one gate per year of progress.
// Phase one: ten gates, 12 apart. A flash. Phase two: the same flight past a hundred gates, 1.2 apart.
// Everything is a pure function of s.bt, so the rig can seek anywhere. All gate light (pools on the walls,
// reflections in the wet floor, haze) comes from one closed-form sum over the endless row of gates, so it
// stays smooth at any spacing and any distance.
import * as THREE from 'three';
import { CONTENT } from '../content.js';
import { frame, ss, lerp, clamp, ease, GLSL } from '../engine/kit.js';

const NG = 132, S1 = 12, S2 = 1.2;
const P1 = 5.4, GAP = 1.7, P2 = 5.4, T2 = P1 + GAP, TE = T2 + P2;   // phase one, the pause, phase two
const Z0 = 4, Z1 = -120.6, DIST = Z0 - Z1;                          // both flights cover exactly this
const HOLD10 = 0.45;                                                // the readout keeps its 10 through the flash

// phase one: ease into a steady pace. phase two: drop, hold, and land softly on gate 100.
const C1 = 0.45, N1 = 1 - C1 / 2;
const f1 = (x) => (x < C1 ? x * x / (2 * C1) : x - C1 / 2) / N1, v1 = (x) => (x < C1 ? x / C1 : 1) / N1;
const A2 = 0.1, B2 = 0.16, N2 = 1 - A2 / 2 - B2 / 2;
const f2 = (x) => x < A2 ? x * x / (2 * A2) / N2 : x > 1 - B2 ? 1 - (1 - x) * (1 - x) / (2 * B2) / N2 : (x - A2 / 2) / N2;
const v2 = (x) => (x < A2 ? x / A2 : x > 1 - B2 ? (1 - x) / B2 : 1) / N2;

function flight(bt) {
  if (bt < P1) { const x = bt / P1; return { phase: 0, z: Z0 - DIST * f1(x), S: S1, v: v1(x), k: 0, x }; }
  if (bt < T2) { const g = (bt - P1) / GAP, k = ease.inOut(clamp((g - 0.07) / 0.7)); return { phase: 1, z: Z0, S: S1 * Math.pow(S2 / S1, k), v: 0, k, x: g }; }
  const x = Math.min(1, (bt - T2) / P2); return { phase: 2, z: Z0 - DIST * f2(x), S: S2, v: v2(x), k: 1, x };
}
const passed = (F) => clamp(Math.floor(-F.z / F.S + 1e-7), 0, F.phase === 0 ? 10 : 100);

/* ---------- shared GLSL ---------- */
const HEAD = 'precision highp float;\n' + GLSL.noise + GLSL.color;
const COMMON = /* glsl */`
uniform vec3 uCam;
uniform float uS,uTime,uSigma,uHazeK,uLd,uLh,uEd,uEh,uBlur,uEr,uSill,uAmb;
uniform vec3 uGrad;      // x,y: 1/size of the frame in pixels. z: strength, negative on a phone held upright
const float NG=132., GA=4.1, GH=5.6, HW=5.3, HH=6.9, TD=.022, TH=.04, SILL=.035;
const vec3 COOL=vec3(.46,.70,1.);
float hyp(float a,float b){ return sqrt(a*a+b*b); }
// sum over every integer k of 1/(c^2+(z-kS)^2): an endless row of line lights, in closed form
float lsum(float z,float c,float S){
  float x=6.2831853*c/S, om=x<.03?x*(1.-x*(.5-x*.16666667)):1.-exp(-x), e=1.-om, sn=sin(3.14159265*fract(z/S));
  return 3.14159265/(c*S)*om*(2.-om)/(om*om+4.*e*sn*sn);
}
// the row is finite: gates stand at z=-S .. -NG*S
float win(float z,float w){ w=max(w,.03); float a=-.5*uS, b=-(NG+.5)*uS; return (1.-smoothstep(a-w,a+w,z))*smoothstep(b-w,b+w,z); }
// x: light from all gates at perpendicular distance c. y: from the hot ones only (every tenth)
vec2 rows(float z,float c){ return c*vec2(lsum(z,c,uS),lsum(z,c,uS*10.))*win(z,c); }
vec3 lit(vec2 r){ return COOL*(uLd*max(r.x-r.y,0.)+uAmb)+HOT*(uLh*r.y); }
// the bars themselves seen in a mirror, blurred by ex along z. Energy is kept, so far or rough reflections melt into a glow.
vec3 barRow(float z,float ex){
  float wd=hyp(TD,ex), wh=hyp(TH,ex);
  float a=TD*wd*lsum(z,wd,uS), hd=TD*wd*lsum(z,wd,uS*10.), hh=TH*wh*lsum(z,wh,uS*10.);
  // the bars are far brighter than a screen can show, so a blurred image of one still reads; a sharp one clips at the bar's own value
  return (COOL*min(uEd*uEr*max(a-hd,0.),uEd*1.1)+HOT*min(uEh*uEr*hh,uEh*1.1))*win(z,max(wh,.1));
}
vec3 hazeCol(){ return (COOL*(.9*uLd)+HOT*(.1*uLh))*(uHazeK/uS); }
// fog along a ray, glowing where the gates stand
vec3 haze(vec3 col,vec3 ro,vec3 rd,float t){
  float iz=1./min(rd.z,-1e-4);
  float ta=clamp((-.5*uS-ro.z)*iz,0.,t), tb=clamp((-(NG+.5)*uS-ro.z)*iz,0.,t);
  return col*exp(-uSigma*t)+hazeCol()*(exp(-uSigma*ta)-exp(-uSigma*tb));
}
// value noise whose octaves fade out as they shrink below a pixel (fp: pixel footprint in p space)
float bnoise(vec2 p,float fp){ float s=0.,a=.5,f=1.; for(int i=0;i<4;i++){ float k=1.-smoothstep(.2,.6,fp*f); s+=a*mix(.5,vnoise(p*f),k); a*=.5; f*=2.03; } return s/.9375; }
float wetMask(vec2 xz,float fp){ return bnoise(xz*vec2(.5,.16)+vec2(1.7,4.),fp); }
`;
// fragment shaders only: a graduated filter over the part of the frame the words sit on, so bright bars never fight the copy
const FGRAD = /* glsl */`
float grad(){ vec2 q=gl_FragCoord.xy*uGrad.xy; float k=abs(uGrad.z);
  float m=uGrad.z<0.?1.-smoothstep(.3,.62,q.y):(1.-smoothstep(.18,.78,q.x))*(1.-smoothstep(.3,.72,q.y));
  m=max(m,.8*(1.-smoothstep(.12,.45,q.x))*smoothstep(.84,.97,q.y));          // and the readout, top left
  return 1.-k*m; }
`;
const HALL_VERT = /* glsl */`varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;

const FLOOR_FRAG = /* glsl */`
varying vec3 vW;
void main(){
  vec3 P=vW, V=P-uCam; float dist=length(V); V/=dist;
  vec2 wp=P.xz*vec2(.5,.16); float fp=max(fwidth(wp.x),fwidth(wp.y));
  float pn=wetMask(P.xz,fp);
  float puddle=smoothstep(.47,.57,pn);
  float fine=bnoise(P.xz*vec2(6.,2.5),fp*14.);
  float rough=mix(.016+.03*fine,.0012,puddle);
  // slow ripples on the water film; past the point where they shrink under a pixel they become roughness
  float rf=1.-smoothstep(.15,.5,fp*5.);
  vec2 rp=vec2(vnoise(P.xz*vec2(2.1,1.3)+vec2(uTime*.11,0.)),vnoise(P.xz*vec2(2.1,1.3)+vec2(5.3,uTime*.09)))-.5;
  float ra=mix(.03,.008,puddle);
  vec3 N=normalize(vec3(rp.x*ra*rf,1.,rp.y*ra*rf)); rough+=ra*(1.-rf)*.35;
  vec3 R=reflect(V,N); R.y=max(R.y,.004);
  float cv=clamp(dot(-V,N),0.,1.);
  float F=(.04+.96*pow(1.-cv,5.))*mix(.42,1.,puddle);
  float rx=(R.x<0.?-1.:1.)*max(abs(R.x),1e-4);
  // where the mirrored ray meets the planes the bars stand in
  float tL=(-GA-P.x)/rx, tR=(GA-P.x)/rx, tT=GH/R.y, tS=2.*SILL/R.y;
  float zL=P.z+R.z*tL, zR=P.z+R.z*tR, zT=P.z+R.z*tT, zS=P.z+R.z*tS;
  float fL=fwidth(zL), fR=fwidth(zR), fT=fwidth(zT), fS=fwidth(zS);
  vec3 rfl=vec3(0.);
  // posts: a rough wet floor smears them toward the viewer far more than sideways
  if(tL>0.){ float ey=.03+2.*rough*tL; rfl+=barRow(zL,2.*rough*R.y*tL/abs(rx)+uBlur+.7*fL)*(1.-smoothstep(GH-ey,GH+ey,R.y*tL)); }
  if(tR>0.){ float ey=.03+2.*rough*tR; rfl+=barRow(zR,2.*rough*R.y*tR/abs(rx)+uBlur+.7*fR)*(1.-smoothstep(GH-ey,GH+ey,R.y*tR)); }
  { float x=abs(P.x+R.x*tT); rfl+=barRow(zT,2.*rough*tT/R.y+uBlur+.7*fT)*(1.-smoothstep(GA-.03,GA+.03,x)); }
  { rfl+=barRow(zS,2.*rough*tS/R.y+uBlur+.7*fS)*(1.-smoothstep(GA-.03,GA+.03,abs(P.x))); }
  // the lit hall above, seen in the floor
  float tc=HH/R.y, tw=((R.x>0.?HW:-HW)-P.x)/rx, te=min(tc,tw); vec3 Q=P+R*te; vec3 env;
  if(tc<tw) env=.07*lit(rows(Q.z,hyp(HH-GH,2.*rough*tc/R.y+uBlur)))*(1.-smoothstep(GA-.1,GA+.5,abs(Q.x)));
  else env=.07*lit(rows(Q.z,hyp(HW-GA,2.*rough*R.y*tw/abs(rx)+uBlur)))*(1.-smoothstep(GH-.2,GH+.5,Q.y));
  env=haze(env,P,R,te);
  // what little the floor scatters back
  float alb=mix(.05,.02,puddle)*(.75+.5*fine);
  vec3 E=lit(rows(P.z,hyp(.2,uBlur)))*uSill*(1.-smoothstep(GA-.1,GA+.1,abs(P.x)))
        +lit(rows(P.z,hyp(GH,uBlur)))*.7
        +lit(rows(P.z,hyp(hyp(.3,abs(P.x)-GA),uBlur)))*.5;
  vec3 col=alb*E+F*(rfl+env);
  gl_FragColor=vec4(haze(col,uCam,V,dist)*grad(),1.);
}`;

const WALL_FRAG = /* glsl */`
varying vec3 vW;
void main(){
  vec3 P=vW, V=P-uCam; float dist=length(V); V/=dist; float sx=P.x<0.?-1.:1.;
  float fp=max(fwidth(P.z),fwidth(P.y));
  // cast concrete: big panels, shutter seams, stains where water runs down
  float n1=bnoise(vec2(P.z*.33+sx*9.,P.y*.8),fp*.8);
  float drip=bnoise(vec2(P.z*1.6+sx*4.,P.y*.16),fp*1.6);
  float grit=bnoise(vec2(P.z,P.y)*5.,fp*5.);
  float alb=.07*(.55+.9*n1)*(.7+.6*drip)*(.85+.3*grit);
  float sw=.012+fp;
  float seam=1.-smoothstep(0.,sw,abs(fract(P.z/6.+.5)-.5)*6.);
  seam=max(seam,1.-smoothstep(0.,sw,abs(P.y-1.9))); seam=max(seam,1.-smoothstep(0.,sw,abs(P.y-3.9)));
  vec2 hole=vec2(fract(P.z/1.5)-.5,fract((P.y-.95)/1.95)-.5)*vec2(1.5,1.95);       // form-tie holes
  float tie=(1.-smoothstep(.035,.05+fp,length(hole)))*(1.-smoothstep(.2,.5,fp*8.));
  alb*=1.-.55*max(seam,tie);
  float wet=clamp(smoothstep(.5,.72,drip)*.85+.15+(1.-smoothstep(0.,1.1,P.y))*.6,0.,1.);
  float rough=mix(.07,.014,wet);
  vec3 E=lit(rows(P.z,hyp(HW-GA,uBlur)))*(1.-smoothstep(GH-.15,GH+.45,P.y))
        +lit(rows(P.z,hyp(1.7,uBlur)))*.3;
  // two service pipes run along each wall on brackets; a painted kerb band at the foot
  float fy=fwidth(P.y), pipe=0., shade=1.;
  for(int i=0;i<2;i++){ float yc=4.62+.3*float(i), u=(P.y-yc)/.075; float in1=1.-smoothstep(1.-fy/.075,1.+fy/.075,abs(u));
    float a=clamp(u,-1.,1.), cs=sqrt(1.-a*a);
    pipe=max(pipe,in1); shade=mix(shade,(.25+.75*cs)*(.75+.5*smoothstep(-.2,.9,a)),in1);
    shade*=1.-.55*(1.-smoothstep(.0,.16,yc-.075-P.y))*step(P.y,yc-.075)*(1.-in1); }
  float br=(1.-smoothstep(.05,.06+fp,abs(fract(P.z/3.+.25)-.5)*3.))*(1.-smoothstep(.34,.36+fy,abs(P.y-4.77)));
  alb=mix(alb,.045,pipe)*shade; alb=mix(alb,.03,br*(1.-pipe)); wet=mix(wet,.9,pipe); rough=mix(rough,.02,pipe);
  float kerb=1.-smoothstep(.3,.3+fy,P.y); alb*=1.-.45*kerb; alb*=1.-.5*(1.-smoothstep(0.,.012+fy,abs(P.y-.3)));
  // the near posts again, in the damp gloss of the wall: long streaks where the view grazes it
  vec3 R=reflect(V,vec3(-sx,0.,0.)); float rn=max(-R.x*sx,2e-3);
  float t=(HW-GA)/rn; vec3 Q=P+R*t; float fq=fwidth(Q.z);
  float F=(.04+.96*pow(1.-rn,5.))*mix(.12,.75,wet);
  float ey=.04+2.*rough*t;
  vec3 sp=barRow(Q.z,2.*rough*t/rn+uBlur+.7*fq)*(1.-smoothstep(GH-ey,GH+ey,Q.y))*smoothstep(-ey,ey,Q.y);
  gl_FragColor=vec4(haze(alb*E+F*sp,uCam,V,dist)*grad(),1.);
}`;

const CEIL_FRAG = /* glsl */`
varying vec3 vW;
void main(){
  vec3 P=vW, V=P-uCam; float dist=length(V); V/=dist;
  float fp=max(fwidth(P.x),fwidth(P.z)*.3);
  float n=bnoise(P.xz*vec2(.9,.3),fp);
  float alb=.06*(.6+.8*n);
  // two service rails run the length of the hall
  float rail=1.-smoothstep(.09,.11+fp,abs(abs(P.x)-1.25));
  alb*=1.-.75*rail;
  float sw=.012+fwidth(P.z);
  alb*=1.-.5*(1.-smoothstep(0.,sw,abs(fract(P.z/6.+.5)-.5)*6.));
  vec3 E=lit(rows(P.z,hyp(HH-GH,uBlur)))*(1.-smoothstep(GA-.1,GA+.45,abs(P.x)))+lit(rows(P.z,hyp(1.6,uBlur)))*.3;
  gl_FragColor=vec4(haze(alb*E,uCam,V,dist)*grad(),1.);
}`;
const CAP_FRAG = /* glsl */`varying vec3 vW; void main(){ vec3 V=vW-uCam; float d=length(V); gl_FragColor=vec4(haze(vec3(0.),uCam,V/d,d),1.); }`;

/* gate bars: four boxes per gate, placed in the vertex shader from the spacing */
const GATE_PLACE = /* glsl */`
attribute float aK,aBar;
uniform float uStreak,uPx,uWaveZ,uWaveA,uThick;
// like the marks on a rule: every fifth gate a little stronger, every tenth hot
float mark(float k){ float five=step(mod(k,5.),.5)*(1.-step(mod(k,10.),.5)); return (.68+.3*hash11(k*7.31))*(1.+.55*five); }
`;
const BAR_VERT = GATE_PLACE + /* glsl */`
uniform float uTail;
varying vec3 vW; varying vec3 vE; varying float vZ,vTh;
void main(){
  float hot=step(mod(aK,10.),.5), zk=-aK*uS, th=2.*mix(TD,TH,hot)*uThick*(1.+.3*step(mod(aK,5.),.5));
  float depth=max(uCam.z-zk,.05);
  float thE=max(th,1.5*uPx*depth), g=th/thE;      // far bars stay a pixel wide and dim to match, so they do not crawl
  float Lz=th+uStreak*uTail; vZ=position.z*Lz; vTh=th;   // uTail 0: the bar itself. 1: the streak the open shutter draws behind and ahead of it
  vec3 c,sc;
  if(aBar<.5){ c=vec3(-GA,GH*.5,zk); sc=vec3(thE,GH+thE,Lz); }
  else if(aBar<1.5){ c=vec3(GA,GH*.5,zk); sc=vec3(thE,GH+thE,Lz); }
  else if(aBar<2.5){ c=vec3(0.,GH,zk); sc=vec3(2.*GA+thE,thE,Lz); }
  else { c=vec3(0.,SILL+thE*.5,zk); sc=vec3(2.*GA+thE,thE,Lz); }
  vec3 w=c+position*sc; vW=w;
  float v=mix(mark(aK),1.,hot)+uWaveA*exp(-pow((zk-uWaveZ)/2.2,2.));
  vE=mix(COOL*uEd,HOT*uEh,hot)*g*v; if(uTail>.5) vE*=1./(1.+depth*depth/90.);
  gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
}`;
const BAR_FRAG = /* glsl */`varying vec3 vW; varying vec3 vE; void main(){ vec3 V=vW-uCam; float d=length(V); gl_FragColor=vec4(haze(vE,uCam,V/d,d)*grad(),1.); }`;
const TAIL_FRAG = /* glsl */`uniform float uStreak,uTailK; varying vec3 vW; varying vec3 vE; varying float vZ,vTh;
void main(){ float u=clamp(vZ/max(uStreak,1e-3)+.5,0.,1.);                     // 0 at the far end of the streak, 1 at the end nearest the viewer
  float p=u<.72?pow(u/.72,2.2):pow((1.-u)/.28,1.5);
  gl_FragColor=vec4(vE*(uTailK*p*exp(-uSigma*length(vW-uCam))*grad()),1.); }`;

/* the glow each bar throws into the haze: a soft strip in the plane of the gate */
const HALO_VERT = GATE_PLACE + /* glsl */`
uniform float uHalo;
varying vec3 vW; varying vec3 vE; varying vec2 vD; varying vec3 vM;
void main(){
  float hot=step(mod(aK,10.),.5), zk=-aK*uS, m=mix(.5,1.,hot);
  vec3 c; vec2 sz; float ax, hl;
  if(aBar<.5){ c=vec3(-GA,GH*.5,zk); sz=vec2(2.*m,GH+2.*m); ax=1.; hl=GH*.5; }
  else if(aBar<1.5){ c=vec3(GA,GH*.5,zk); sz=vec2(2.*m,GH+2.*m); ax=1.; hl=GH*.5; }
  else if(aBar<2.5){ c=vec3(0.,GH,zk); sz=vec2(2.*GA+2.*m,2.*m); ax=0.; hl=GA; }
  else { c=vec3(0.,SILL,zk); sz=vec2(2.*GA+2.*m,2.*m); ax=0.; hl=GA; }
  vD=position.xy*sz; vM=vec3(ax,hl,m);
  vec3 w=c+vec3(vD,0.); vW=w;
  float v=mix(mark(aK),1.,hot)+uWaveA*exp(-pow((zk-uWaveZ)/2.2,2.));
  vE=mix(COOL*uEd*.3,HOT*uEh*.4,hot)*uHalo*v;
  gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
}`;
const HALO_FRAG = /* glsl */`
varying vec3 vW; varying vec3 vE; varying vec2 vD; varying vec3 vM;
void main(){
  vec2 d=vM.x>.5?vec2(vD.x,max(abs(vD.y)-vM.y,0.)):vec2(vD.y,max(abs(vD.x)-vM.y,0.));
  float r=length(d), w=vM.z*.07;
  float g=pow(w/(w+r),1.7)*(1.-smoothstep(vM.z*.4,vM.z,r));
  g*=.7+.6*vnoise(vec3(vW.xy*.7,vW.z*.25+uTime*.12));      // the haze is not even
  if(vW.y<0.) g=0.;
  gl_FragColor=vec4(vE*g*exp(-uSigma*length(vW-uCam))*grad(),1.);
}`;

/* gate numbers, and their image in the floor */
const NUM_VERT = /* glsl */`varying vec3 vW; varying vec2 vUv; void main(){ vUv=uv; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;
const NUM_FRAG = /* glsl */`
uniform sampler2D tMap; uniform float uRefl,uNum;
varying vec3 vW; varying vec2 vUv;
void main(){
  vec3 V=vW-uCam; float d=length(V); V/=d; float k=1., bias=0.;
  if(uRefl>.5){ float t=uCam.y/max(uCam.y-vW.y,1e-3); vec3 Pf=uCam+(vW-uCam)*t; vec2 wp=Pf.xz*vec2(.5,.16); float fp=max(fwidth(wp.x),fwidth(wp.y));
    float puddle=smoothstep(.47,.57,wetMask(Pf.xz,fp)); k=(.04+.96*pow(1.-clamp(-V.y,0.,1.),5.))*mix(.3,1.,puddle); bias=3.*(1.-puddle); }
  float a=texture2D(tMap,vUv,bias).a;
  if(uRefl>.5) gl_FragColor=vec4(HOT*(uNum*a*k*.5*exp(-uSigma*d)*grad()),1.);
  else gl_FragColor=vec4(haze(HOT*uNum,uCam,V,d)*a,a);
}`;

/* dust in the air: specks at a walk, streaks at speed */
const MOTE_VERT = /* glsl */`
attribute vec4 aSeed;
uniform float uMoteL,uPx,uDrift,uMote;
varying vec3 vC; varying vec2 vQ;
void main(){
  const float LW=64.;
  vec3 p=vec3((aSeed.x*2.-1.)*(HW-.12),.06+aSeed.y*(HH-.14),0.);
  p.x+=sin(uTime*.21+aSeed.w*40.)*.14; p.y+=sin(uTime*.17+aSeed.w*70.)*.1;
  float a=mod(uCam.z+aSeed.z*LW+uTime*uDrift*(aSeed.w-.35),LW);
  p.z=uCam.z+1.5-a;
  float L=uMoteL*(.5+aSeed.w)+.02;
  vec3 view=p-uCam; float d=length(view);
  vec3 side=normalize(cross(vec3(0.,0.,1.),view));
  float w0=.008+.012*aSeed.w, wid=max(w0,uPx*d*1.1);
  vec3 w=p+vec3(0.,0.,position.y*L)+side*(position.x*wid);
  vQ=position.xy*2.;
  float fade=smoothstep(0.,3.,a-1.5)*(1.-smoothstep(LW*.6,LW-2.,a));
  vC=(lit(rows(p.z,1.3))*.22+hazeCol()*1.2)*(uMote*fade*(w0/wid)*exp(-d/13.)*(.3+.9*aSeed.w)*(.02/(.02+.25*L)+.3));
  gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
}`;
const MOTE_FRAG = /* glsl */`varying vec3 vC; varying vec2 vQ; void main(){ float g=(1.-abs(vQ.x))*(1.-vQ.y*vQ.y); gl_FragColor=vec4(vC*g*grad(),1.); }`;

/* the flash at the crossing, and the wash of light at the edge of frame as a gate goes by */
const OVER_FRAG = /* glsl */`
uniform float uFlash,uAsp; uniform vec3 uPulse; uniform vec2 uVP;
varying vec2 vUv;
void main(){
  float r=length((vUv-uVP)*vec2(uAsp,1.));
  float edge=smoothstep(.1,.95,r);                       // white-hot in the middle, burning out to orange toward the corners
  vec3 c=mix(vec3(1.,.2,.04),vec3(1.,.84,.68),smoothstep(.1,1.,uFlash)*(1.-edge))*uFlash*smoothstep(0.,.25,uFlash)*(1.25-.95*edge);
  float e=smoothstep(.2,1.,r); c+=uPulse*e*e;
  gl_FragColor=vec4(c,1.);
}`;

/* the open shutter: each pixel keeps its sharp image and drags a trail back toward the vanishing point */
const SMEAR_FRAG = (n) => /* glsl */`
uniform sampler2D tA; uniform vec2 uVP; uniform float uAmt,uAsp,uT;
void main(){
  vec2 d=vUv-uVP; float r=length(d*vec2(uAsp,1.));
  float k=uAmt*r/(1.+r);                                  // near things sit far from the centre and move fastest
  float j=hash12(gl_FragCoord.xy+fract(uT)*61.);
  vec3 c=vec3(0.); float ws=0.;
  for(int i=0;i<${n};i++){ float f=(float(i)+j)/${n}.; float w=(1.-f)*(1.-f)+.06; c+=texture2D(tA,vUv-d*(k*f)).rgb*w; ws+=w; }
  vec3 sharp=texture2D(tA,vUv).rgb;
  gl_FragColor=vec4(mix(sharp,c/ws,.52),1.);
}`;

export default {
  id: 'corridor', title: 'A century in a decade',
  enterWith: 'push',
  grade: { bloom: 0.5, threshold: 0.9, halation: 0.1, vignette: 0.5, grain: 0.05, contrast: 1.08, ca: 0.0016 },
  beats: CONTENT.corridor.map((c, i) => ({ ...c, ...[{ dur: 13, hold: 2.5 }][i] })),
  create(ctx) {
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(42, 1, 0.05, 1200);
    const U = {
      uCam: { value: new THREE.Vector3() }, uGrad: { value: new THREE.Vector3(1 / 1280, 1 / 720, 0.4) }, uS: { value: S1 }, uTime: { value: 0 }, uSigma: { value: 0.011 }, uHazeK: { value: 0.5 },
      uLd: { value: 3 }, uLh: { value: 7 }, uEd: { value: 2.6 }, uEh: { value: 2.5 }, uBlur: { value: 0 }, uEr: { value: 7 }, uSill: { value: 0.4 }, uAmb: { value: 0.2 }, uTailK: { value: 0.25 },
      uStreak: { value: 0 }, uPx: { value: 0.002 }, uWaveZ: { value: 0 }, uWaveA: { value: 0 }, uHalo: { value: 1 }, uThick: { value: 1 },
      uMoteL: { value: 0 }, uDrift: { value: 0.5 }, uMote: { value: 1 }, uNum: { value: 1.7 },
    };
    const mat = (vs, fs, o = {}) => new THREE.ShaderMaterial({ uniforms: o.uniforms || U, vertexShader: HEAD + COMMON + vs, fragmentShader: HEAD + COMMON + FGRAD + fs, side: THREE.DoubleSide, ...o.set });
    const ADD = { blending: THREE.AdditiveBlending, transparent: true, depthWrite: false };

    /* the hall: four long planes and an end cap that travel with the camera; all shading is from world position */
    const LEN = 760, HW = 5.3, HH = 6.9, hall = new THREE.Group(); scene.add(hall);
    const plane = (w, h, fs, px, py, pz, rx, ry) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat(HALL_VERT, fs)); m.position.set(px, py, pz); m.rotation.set(rx, ry, 0); m.frustumCulled = false; hall.add(m); return m; };
    plane(2 * HW, LEN, FLOOR_FRAG, 0, 0, -LEN / 2 + 20, -Math.PI / 2, 0);
    plane(2 * HW, LEN, CEIL_FRAG, 0, HH, -LEN / 2 + 20, Math.PI / 2, 0);
    plane(LEN, HH, WALL_FRAG, -HW, HH / 2, -LEN / 2 + 20, 0, Math.PI / 2);
    plane(LEN, HH, WALL_FRAG, HW, HH / 2, -LEN / 2 + 20, 0, -Math.PI / 2);
    plane(2 * HW, HH, CAP_FRAG, 0, HH / 2, -LEN + 20, 0, 0);

    /* gates */
    const inst = (base, n) => { const g = new THREE.InstancedBufferGeometry(); g.index = base.index; g.setAttribute('position', base.attributes.position); g.instanceCount = n; return g; };
    const aK = new Float32Array(NG * 4), aBar = new Float32Array(NG * 4);
    for (let k = 0; k < NG; k++) for (let b = 0; b < 4; b++) { aK[k * 4 + b] = k + 1; aBar[k * 4 + b] = b; }
    const gateAttrs = (g) => { g.setAttribute('aK', new THREE.InstancedBufferAttribute(aK, 1)); g.setAttribute('aBar', new THREE.InstancedBufferAttribute(aBar, 1)); return g; };
    const box = new THREE.BoxGeometry(1, 1, 1);
    const bars = new THREE.Mesh(gateAttrs(inst(box, NG * 4)), mat(BAR_VERT, BAR_FRAG, { uniforms: { ...U, uTail: { value: 0 } } })); bars.frustumCulled = false; scene.add(bars);
    const tails = new THREE.Mesh(gateAttrs(inst(box, NG * 4)), mat(BAR_VERT, TAIL_FRAG, { uniforms: { ...U, uTail: { value: 1 } }, set: ADD })); tails.frustumCulled = false; tails.renderOrder = 1; scene.add(tails);
    const halos = new THREE.Mesh(gateAttrs(inst(new THREE.PlaneGeometry(1, 1), NG * 4)), mat(HALO_VERT, HALO_FRAG, { set: ADD })); halos.frustumCulled = false; halos.renderOrder = 1; scene.add(halos);

    /* numbers on every tenth gate up to 100, top right inside the frame, plus their reflections */
    const GA = 4.1, GH = 5.6, NUMH = 2.7, nums = [];
    for (let j = 1; j <= 10; j++) {
      const tx = ctx.text(String(j * 10), { size: 240, weight: 800, font: 'display', pad: 20 });
      const geo = new THREE.PlaneGeometry(NUMH * tx.aspect, NUMH);
      for (const refl of [0, 1]) {
        const m = new THREE.Mesh(geo, mat(NUM_VERT, NUM_FRAG, { uniforms: { ...U, tMap: { value: tx.texture }, uRefl: { value: refl } }, set: refl ? { ...ADD, depthTest: false } : { transparent: true, depthWrite: false, premultipliedAlpha: true } }));
        m.position.set(GA - 0.3 - NUMH * tx.aspect / 2, (GH - 0.05 - NUMH / 2) * (refl ? -1 : 1), 0); if (refl) m.scale.y = -1;
        m.frustumCulled = false; m.renderOrder = refl ? 3 : 2; scene.add(m); nums.push({ m, j });
      }
    }

    /* dust */
    const NM = ctx.mobile ? 800 : 1600, seed = new Float32Array(NM * 4); { let s = 12345; const r = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; for (let i = 0; i < NM * 4; i++) seed[i] = r(); }
    const mg = inst(new THREE.PlaneGeometry(1, 1), NM); mg.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4));
    const motes = new THREE.Mesh(mg, mat(MOTE_VERT, MOTE_FRAG, { set: ADD })); motes.frustumCulled = false; motes.renderOrder = 4; scene.add(motes);

    /* flash and edge wash, drawn over everything */
    const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); tri.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
    const OU = { uFlash: { value: 0 }, uAsp: { value: 1.78 }, uPulse: { value: new THREE.Vector3() }, uVP: { value: new THREE.Vector2(0.6, 0.54) } };
    const over = new THREE.Mesh(tri, new THREE.ShaderMaterial({ uniforms: OU, vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: HEAD + OVER_FRAG, ...ADD, depthTest: false }));
    over.frustumCulled = false; over.renderOrder = 99; scene.add(over);

    const smear = ctx.pass(SMEAR_FRAG(ctx.mobile ? 8 : 14), { tA: null, uVP: new THREE.Vector2(0.6, 0.55), uAmt: 0, uAsp: 1.78, uT: 0 });
    let rt = null;
    const wob = (t, a, b, c) => Math.sin(t * a) * 0.5 + Math.sin(t * b + 1.3) * 0.3 + Math.sin(t * c + 4.1) * 0.2;   // smooth, repeatable shake
    const look = new THREE.Vector3(), vp = new THREE.Vector3();
    let prevBt = 0, lastN = 0, lastPhase = 0;

    return {
      scene, camera,
      resize(w, h) { if (rt) rt.dispose(); rt = ctx.target({ w, h, samples: ctx.mobile ? 0 : 4 }); },
      render(target) {
        const R = ctx.renderer;
        if (!rt || smear.u.uAmt.value < 0.004) { R.setRenderTarget(target); R.render(scene, camera); return; }
        R.setRenderTarget(rt); R.render(scene, camera); smear.u.tA.value = rt.texture; smear.render(target);
      },
      enter(s) { const F = flight(s.bt); prevBt = s.bt; lastN = passed(F); lastPhase = F.phase; },
      update(s, dt) {
        const bt = s.bt, t = s.t, F = flight(bt), n = passed(F), rest = Math.max(0, bt - TE);
        const fly = F.phase === 2 ? F.v : 0, calm = ease.outCubic(clamp(rest / 1.8));

        /* light and air */
        const xl = (a, b) => a * Math.pow(b / a, F.k);          // intensities follow the spacing, which closes up geometrically
        U.uS.value = F.S; U.uTime.value = t;
        U.uLd.value = 3.0 * xl(1, 0.08); U.uLh.value = 7.0 * xl(1, 0.07); U.uEd.value = 2.6 * xl(1, 0.62); U.uEh.value = 2.5;   // ten times the gates: each lights the hall less, the sum still more
        U.uEr.value = xl(7, 2.0); U.uSill.value = xl(0.4, 1.8); U.uAmb.value = 0.22; U.uThick.value = xl(1, 0.62); U.uSigma.value = lerp(0.011, 0.018, F.k);
        U.uHazeK.value = xl(0.2, 0.45); U.uHalo.value = xl(0.8, 0.1);
        U.uStreak.value = F.phase === 2 ? 0.3 * fly : 0; tails.visible = U.uStreak.value > 0.01;
        U.uBlur.value = F.phase === 0 ? 0.03 * F.v : 0.06 * fly;
        U.uMoteL.value = F.phase === 0 ? 0.035 * F.v : 1.5 * fly; U.uDrift.value = 0.5; U.uMote.value = lerp(1, 1.3, F.k) * (1 - 0.7 * calm);
        // at rest a slow pulse runs on down the gates still ahead
        U.uWaveA.value = 0.9 * calm; U.uWaveZ.value = F.z - 3 - ((rest * 9) % 46);

        /* camera */
        const shake = fly * (s.portrait ? 0.6 : 1);
        const cy = F.phase === 2 ? lerp(2.3, 1.7, ss(0, 0.25, F.x)) + 0.35 * calm : 2.3;
        const cx = 0.16 * Math.sin(t * 0.23) + 0.035 * shake * wob(bt, 23, 37, 51);
        camera.position.set(cx, cy + 0.04 * Math.sin(t * 0.31) + 0.03 * shake * wob(bt, 29, 41, 17), F.z);
        look.set(cx * 0.35, cy - 0.1 - 1.4 * (F.phase === 2 ? ss(0, 0.2, F.x) * (1 - calm) : 0), F.z - 30); const roll = F.phase === 2 ? 0.05 * Math.sin((bt - T2) * 0.9) * ss(0, 0.2, F.x) * (1 - calm) : 0;
        camera.up.set(Math.sin(roll + 0.012 * shake * wob(bt, 3.1, 7.3, 13) + 0.004 * Math.sin(t * 0.19)), 1, 0).normalize(); camera.lookAt(look);
        let fov = F.phase === 0 ? 42 : F.phase === 1 ? 42 - 5 * ss(0.45, 1, F.x) : lerp(37 + 19 * ss(0, 0.13, F.x) + 5 * F.x, 44, calm);
        if (s.portrait) fov = 42 + (fov - 42) * 0.5;
        const fx = 0.13, fy = 0.06, py = 0.19;
        frame(camera, s, { fov, x: fx, y: fy, px: 0, py });
        hall.position.z = F.z; U.uCam.value.copy(camera.position); U.uGrad.value.set(1 / s.w, 1 / s.h, (s.portrait ? -1 : 1) * lerp(0.35, 0.62, F.k)); U.uPx.value = 2 * Math.tan(camera.fov * Math.PI / 360) / s.h;
        for (const o of nums) o.m.position.z = -o.j * 10 * F.S + 0.03;

        /* flash at the crossing; edge wash as each gate goes by (only the hot ones once they come fast) */
        const tau = bt - P1; OU.uFlash.value = tau < 0 ? 2.4 * Math.pow(ss(-0.14, 0, tau), 2) : tau < 2.4 ? 2.4 * Math.exp(-4.2 * tau) : 0;
        camera.updateMatrixWorld(); vp.set(cx, cy, F.z - 1e4).project(camera);     // where the hall vanishes on screen, whatever the tilt and roll
        OU.uAsp.value = s.aspect; OU.uVP.value.set(vp.x * 0.5 + 0.5, vp.y * 0.5 + 0.5);
        let pr = 0, pg = 0, pb = 0;
        if (F.phase !== 1 && n > 0) { const kk = F.phase === 0 ? n : Math.floor(n / 10) * 10, past = -F.z - kk * F.S, hot = kk % 10 === 0;
          if (kk > 0) { const a = F.phase === 0 ? Math.exp(-past / 4.5) * (hot ? 0.5 : 0.085) : Math.exp(-past / 2.2 - rest * 4) * 0.16; if (hot) { pr = a; pg = a * 0.07; pb = a * 0.012; } else { pr = a * 0.46; pg = a * 0.7; pb = a; } } }
        OU.uPulse.value.set(pr, pg, pb);
        smear.u.uAmt.value = 0.24 * fly; smear.u.uVP.value.copy(OU.uVP.value); smear.u.uAsp.value = s.aspect; smear.u.uT.value = t;

        /* readout */
        s.hud = F.phase === 0 || (F.phase === 1 && tau < HOLD10) ? `years of progress crossed\n<b>${F.phase === 0 ? n : 10}</b>`
          : F.phase === 1 ? 'same ten years, after the crossing' : `years of progress crossed\n<i>${n}</i>`;

        /* sound: fire on crossings only */
        const A = ctx.audio, cross = (T) => prevBt < T && bt >= T;
        if (F.phase === lastPhase && n > lastN) {
          if (F.phase === 0) for (let k = lastN + 1; k <= n; k++) { if (k % 10 === 0) A.sfx('tick', { gain: 1.2 }); else A.sfx('click', { gain: 0.34, rate: 0.62 + 0.02 * k, pan: k % 2 ? -0.25 : 0.25 }); }
          else if (F.phase === 2) for (let k = lastN + 1; k <= n; k++) if (k % 10 === 0) { A.sfx('tick', { gain: 1.1, rate: 1 + 0.1 * (k / 10) }); if (k === 100) A.sfx('sub', { gain: 0.55 }); }
        }
        if (cross(P1)) { A.sfx('whoosh', { gain: 1.1, rate: 0.85 }); A.sfx('sub', { gain: 0.5 }); }
        if (cross(P1 + 0.1)) A.sfx('riser', { gain: 0.9 });                       // peaks as the drop begins
        if (cross(T2)) { A.sfx('whoosh', { gain: 0.8, rate: 1.3 }); A.sfx('riser', { gain: 0.7, rate: 1.25 }); }
        if (cross(T2 + 1.6)) A.sfx('riser', { gain: 0.75, rate: 1.6 });
        if (cross(T2 + 3.2)) A.sfx('riser', { gain: 0.8, rate: 2.0 });
        if (cross(TE)) A.sfx('shimmer', { gain: 0.5 });
        const sp = F.phase === 0 ? F.v : fly;
        A.set({ wind: 0.12 + (F.phase === 2 ? 0.55 : 0.22) * sp, roar: 0.4 * fly, hum: 0.16 + 0.2 * F.k, room: 0.3, geiger: F.phase === 2 ? Math.min(60, fly * DIST / P2 / S2) : 0 });
        prevBt = bt; lastN = n; lastPhase = F.phase;
      },
    };
  },
};
