// plant: shader source. Every material shares COMMON: the slot grid maths, the state of each hall as a function of the
// four beat values, the sky colour and the haze. The sky, the ground, the halls and the lights therefore always agree.
import { GLSL } from '../../engine/kit.js';
import { G } from './layout.js';

const F = (x) => { const s = String(+(+x).toFixed(5)); return /[.e]/.test(s) ? s : s + '.'; };
export const NF = 8;

export function makeGLSL() {
  const COMMON = /* glsl */`
#define NF ${NF}
#define NXf ${F(G.NX)}
#define NZf ${F(G.NZ)}
#define PX ${F(G.PX)}
#define PZ ${F(G.PZ)}
#define BX ${F(G.BX)}
#define BZ ${F(G.BZ)}
#define AX ${F(G.AX)}
#define AZ ${F(G.AZ)}
#define X0 ${F(G.X0)}
#define Z0 ${F(G.Z0)}
#define BXW ${F(G.BXW)}
#define BZW ${F(G.BZW)}
#define HL ${F(G.HL)}
#define HW ${F(G.HW)}
#define HH ${F(G.HH)}
#define ZS ${F(G.ZS)}
#define ZE ${F(G.ZE)}
#define NBf ${F(G.NB)}
#define WD ${F(G.WD)}
#define PV ${F(G.PV)}
#define PP ${F(G.PP)}
#define HS 70.
#define RHO .00125
${GLSL.noise}
${GLSL.color}
uniform float uT;
uniform vec4 uP;            // the four beats, 0..1
uniform vec4 uPow;          // power: x front radius, y ripple radius, z ripple strength, w boost
uniform vec2 uFront;        // pulses on the wires: x how far out they start, y strength
uniform vec4 uFlood[NF];    // floodlights: position and strength
uniform sampler2D uSlots;
const vec3 COOL=vec3(.6,.81,1.);
const vec3 WARM=vec3(1.,.93,.82);
const vec3 PALE=vec3(.9,.95,1.);
const vec2 SUB=vec2(${F(G.SUB[0])},${F(G.SUB[1])});
const vec2 WC=vec2(${F(G.WC[0])},${F(G.WC[1])});

float colX(float i){ return X0+i*PX+floor(i/BX)*AX+PX*.5; }
float rowZ(float j){ return Z0+j*PZ+floor(j/BZ)*AZ+PZ*.5; }
float colOf(float x){ float xb=x-X0, b=floor(xb/BXW); return b*BX+min(floor((xb-b*BXW)/PX),BX-1.); }
float rowOf(float z){ float zb=z-Z0, b=floor(zb/BZW); return b*BZ+min(floor((zb-b*BZW)/PZ),BZ-1.); }

/* ---- sky and haze ---- */
vec3 skyBase(vec3 d){
  float hp=max(d.y,0.), az=atan(d.x,-d.z);
  float lobe=.34+.66*exp(-az*az*.8);                         // the glow is strongest to the north
  vec3 c=mix(vec3(.0085,.0135,.027),vec3(.0022,.0034,.008),smoothstep(0.,.55,hp));
  c=mix(c,vec3(.03,.052,.082)*lobe*1.5,exp(-hp*7.5));
  c+=vec3(.075,.09,.1)*lobe*exp(-hp*26.);
  return c;
}
vec3 fogCol(vec3 dir){ return skyBase(normalize(vec3(dir.x,.03,dir.z)))*.5; }
float fogTr(vec3 wp){
  vec3 v=wp-cameraPosition; float d=length(v), yc=cameraPosition.y, yp=wp.y, dy=yc-yp;
  float k=abs(dy)<.05?exp(-yc/HS):HS*(exp(-yp/HS)-exp(-yc/HS))/dy;
  return exp(-RHO*d*k);
}
vec3 fogged(vec3 c,vec3 wp){ return mix(fogCol(normalize(wp-cameraPosition)),c,fogTr(wp)); }

/* ---- what state is each hall in ---- */
float sBuilt(float bo){ return bo<=0.?1.:clamp((uP.x*.95+.3-bo)/.2,0.,1.); }
float powerGain(vec2 p){ float d=length(p-SUB); return 1.+uPow.w*smoothstep(0.,1.,(uPow.x-d)/70.)+uPow.z*exp(-abs(d-uPow.y)/18.); }
// x: cool light level, y: hot level
vec2 sLight(float g,float bo,float ho,float hsh,vec2 p){
  float on=1., surge=0.;
  if(bo>0.){ float b=sBuilt(bo); on=smoothstep(.93,1.,b); surge=on*(1.-smoothstep(.0,.25,uP.x*.95+.1-bo)); }
  else if(g>0.){ float w=(uP.y-.1)*1.36-g; on=clamp(w/.03,0.,1.); surge=on*exp(-max(w-.03,0.)*11.);
    on*=1.-.7*step(.55,fract(w*95.+hsh*5.))*step(w,.03); }
  float lvl=on*(.42+.95*hsh*hsh)+surge*.8;
  lvl*=powerGain(p);
  float hot=0.;
  if(ho>.5){ float t0=ho<1.5?.05:.36+(ho-2.)/11.*.5; hot=smoothstep(t0,t0+.06,uP.w)*(1.+.9*exp(-max(uP.w-t0-.05,0.)*20.)); }
  lvl*=1.-.6*smoothstep(0.,.3,uP.w);
  return vec2(lvl*(1.-min(hot,1.)),hot);
}
// street lights follow the same wave
float waveOn(vec2 p){ float d=length((p-WC)*vec2(1.,.5))/WD; return max(step(d,.17),clamp(((uP.y-.1)*1.36-d)/.03,0.,1.)); }
vec3 flood(vec3 wp,vec3 n){ vec3 s=vec3(0.);
  for(int i=0;i<NF;i++){ vec3 L=uFlood[i].xyz-wp; float d2=dot(L,L); s+=uFlood[i].w*max(dot(n,L)*inversesqrt(d2),0.)/(1.+d2*.012); }
  return s*PALE; }
float floodOmni(vec3 wp){ float s=0.; for(int i=0;i<NF;i++){ vec3 L=uFlood[i].xyz-wp; s+=uFlood[i].w/(1.+dot(L,L)*.012); } return s; }
float box2(vec2 p,vec2 c,vec2 h){ vec2 q=abs(p-c)-h; return length(max(q,0.))+min(max(q.x,q.y),0.); }
`;

  const FX = /* glsl */`
float stripe(float x,float duty){ float w=fwidth(x)*1.2, f=abs(fract(x)-.5)*2.; return mix(smoothstep(duty-w,duty+w,f),1.-duty,smoothstep(.3,.9,w)); }
`;

  /* ================= sky ================= */
  const skyV = /* glsl */`varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.); gl_Position=p.xyww; }`;
  const skyF = COMMON + /* glsl */`
varying vec3 vD;
float stars(vec3 d,float K,float dens,float seed){
  float el=asin(clamp(d.y,-1.,1.)), az=atan(d.x,-d.z);
  vec2 q=vec2(az,el)*K, i=floor(q), f=fract(q)-.5;
  vec2 h=hash22(i+seed); float m=hash12(i*1.7+seed+3.1);
  vec2 dd=(f-(h-.5)*.7)*vec2(cos(el),1.);
  float w=max(fwidth(q.y)*.85,.03), r=length(dd);
  float mag=pow(m,14.)*2.8+step(1.-dens,m)*.05*(.2+h.x);
  float tw=.72+.28*sin(uT*(1.6+5.*h.x)+40.*h.y);
  return mag*tw*smoothstep(w*1.25,w*.2,r)*clamp(.075/w,.35,1.);
}
void main(){
  vec3 d=normalize(vD); float hp=max(d.y,0.), az=atan(d.x,-d.z);
  vec3 c=skyBase(d);
  // a band of thin cloud low over the horizon, darker than the glow behind it
  float cl=fbm(vec2(az*4.5+uT*.003,hp*30.-az*1.1));
  float streak=smoothstep(.46,.7,cl)*exp(-hp*6.5)*smoothstep(.004,.04,hp);
  c=mix(c,c*.3+vec3(.002,.003,.006),streak*.8);
  // stars, and the faint band of the galaxy
  float mw=exp(-pow(dot(d,vec3(-.284,.919,.277)),2.)*16.);
  float dust=fbm(d*5.+3.);
  c+=vec3(.0045,.0058,.0095)*mw*(.35+1.3*dust)*smoothstep(.02,.3,hp);
  float vis=smoothstep(.02,.22,hp)*(1.-streak);
  float st=stars(d,46.,.07,0.)+stars(d,104.,.10+.5*mw*dust,7.)*.6;
  c+=mix(vec3(.75,.85,1.),vec3(1.,.93,.84),hash12(floor(vec2(az,asin(d.y))*52.)))*st*vis;
  // two ranges of far hills against the glow
  float r1=.012+.016*fbm(vec2(az*2.3+4.,0.))+.004*vnoise(vec2(az*23.,1.));
  float r2=.006+.011*fbm(vec2(az*3.7+9.,3.))+.003*vnoise(vec2(az*41.,7.));
  vec3 fc=fogCol(d);
  c=mix(c,fc*.92,smoothstep(r1+.0012,r1-.0012,d.y));
  c=mix(c,fc*.6,smoothstep(r2+.001,r2-.001,d.y));
  c=mix(c,fc,smoothstep(.001,-.004,d.y));
  gl_FragColor=vec4(c,1.);
}`;

  /* ================= ground ================= */
  const groundV = /* glsl */`varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;
  const groundF = COMMON + /* glsl */`
varying vec3 vW;
void main(){
  vec2 p=vW.xz; vec3 tc=cameraPosition-vW; float dist=length(tc); vec3 V=tc/dist;
  float lod=clamp(1.-dist/520.,0.,1.);
  float n1=fbm(p*.007+11.), n2=fbm(p*.06+3.), n3=vnoise(p*1.9);
  // open country: a patchwork of fields
  vec2 fp=mat2(.92,-.39,.39,.92)*p/118.; vec2 fi=floor(fp); float fh=hash12(fi+.5); vec2 ff=abs(fract(fp)-.5);
  vec3 alb=mix(vec3(.018,.022,.023),vec3(.036,.04,.036),n1)*(.45+1.1*fh);
  alb*=1.-.2*(sin((fh>.5?fp.x:fp.y)*163.)*.5+.5)*lod*step(.3,fh);
  alb*=1.-.45*smoothstep(.465,.5,max(ff.x,ff.y));
  // a river west of the campus: it mirrors the glow on the horizon
  float rx=-232.+p.y*.25+26.*sin(p.y*.0052+.6)+12.*sin(p.y*.0137+2.1)+4.*sin(p.y*.041);
  float rw=7.+3.5*sin(p.y*.008+1.)+2.*n1;
  float river=smoothstep(rw+1.2,rw-1.2,abs(p.x-rx));
  alb=mix(alb,alb*.55,smoothstep(rw+9.,rw,abs(p.x-rx))*(1.-river));           // darker banks, trees
  // the campus pad and the bare earth of the expansion zone
  float cz=(Z0+ZS)*.5, ch=(ZS-Z0)*.5;
  float dC=box2(p,vec2(0.,cz),vec2(-X0+5.,ch+4.))+(n2-.5)*5.;
  float dE=box2(p,vec2(4.,(ZS+ZE)*.5),vec2(-X0+16.,(ZE-ZS)*.5+12.))+(n1-.5)*34.;
  float inC=smoothstep(3.,-2.,dC), inE=smoothstep(7.,-5.,dE)*(1.-inC);
  alb=mix(alb,vec3(.03,.032,.035)*(.7+.6*n2),inC);
  vec3 earth=vec3(.082,.078,.071)*(.55+.9*n2)*(.8+.4*n3);
  if(inE>.01) earth*=1.-.3*smoothstep(.55,.75,fbm(p*vec2(.9,.11)+7.));    // wheel tracks
  alb=mix(alb,earth,inE);
  // avenues
  float ax=abs(mod(p.x-(X0-AX*.5)+BXW*.5,BXW)-BXW*.5), az=abs(mod(p.y-(Z0-AZ*.5)+BZW*.5,BZW)-BZW*.5);
  float inAll=max(inC,inE*step(p.y,ZE+4.));
  float road=max(smoothstep(2.,1.7,ax),smoothstep(1.55,1.3,az))*inAll;
  alb=mix(alb,vec3(.019,.02,.022)*(.9+.2*n3),road*.9);
  float dash=max(smoothstep(.09,.04,ax)*step(.5,fract(p.y/1.8)),smoothstep(.08,.035,az)*step(.5,fract(p.x/1.8)))*lod*lod;
  alb+=vec3(.05)*dash*road;
  // the access road that leaves the campus to the south-west
  float rd=abs(p.x+32.5+ (p.y-ZE)*.42*step(ZE,p.y)); float rdo=smoothstep(2.1,1.7,rd)*step(ZE-2.,p.y);
  alb=mix(alb,vec3(.02,.021,.023),rdo*.9);

  // light from the halls: look at the 3 x 3 slots around this point
  vec3 E=vec3(0.); float ci=colOf(p.x), rj=rowOf(p.y), apron=0.;
  for(int dj=-1;dj<=1;dj++) for(int di=-1;di<=1;di++){
    float i=ci+float(di), j=rj+float(dj);
    if(i<0.||i>NXf-1.||j<0.||j>NZf-1.) continue;
    vec4 sd=texelFetch(uSlots,ivec2(int(i),int(j)),0);
    float kind=floor(sd.r*255.+.5); if(kind<.5) continue;
    vec2 c=vec2(colX(i),rowZ(j)); float hs=hash12(vec2(i,j)*1.37+.7);
    float d=max(box2(p,c,vec2(HL*.5,HW*.5)),0.);
    if(kind<1.5){
      float bo=floor(sd.b*255.+.5)/NBf, ho=floor(sd.a*255.+.5);
      vec2 L=sLight(sd.g,bo,ho,hs,c); float b=sBuilt(bo);
      float scal=.72+.28*cos((p.x-c.x)*4.18879)*exp(-d*.9)*lod;
      E+=(mix(COOL,PALE,hs*.6)*L.x*1.0+HOT*L.y*5.)*exp(-d*.85)*scal;
      E+=HOT*L.y*.9*exp(-d*.2);
      apron=max(apron,smoothstep(1.7,1.3,d)*mix(.55,1.,b));
    } else if(kind<2.5){
      float lv=sLight(sd.g,0.,0.,hs,c).x; E+=COOL*lv*1.2*exp(-d*.6); apron=max(apron,smoothstep(1.2,.8,d));
    } else {
      float sl=smoothstep(.25,.0,d); apron=max(apron,sl*.8+.5*smoothstep(.5,.3,abs(d-.9))*step(.5,hs));
    }
  }
  alb=mix(alb,vec3(.07,.073,.078)*(.8+.3*n3),apron*.85);
  // street lights: a pool under each lamp
  float lz=(fract(p.y/9.)-.5)*9., lx=(fract(p.x/10.)-.5)*10.;
  float wv=waveOn(p)*step(p.y,ZS+2.)*inC;
  float dimAll=1.-.5*smoothstep(0.,.3,uP.w);
  E+=COOL*(exp(-(ax*ax+lz*lz)*.2)*max(wv,.45*inC*step(p.y,ZS+2.))+exp(-(az*az+lx*lx)*.2)*wv)*1.3*dimAll*powerGain(p);
  // substation yard
  float dS=box2(p,SUB,vec2(15.,11.));
  alb=mix(alb,vec3(.07,.072,.075)*(.75+.5*n3),smoothstep(.6,-.2,dS));
  alb*=1.-.5*smoothstep(.35,.1,abs(dS-.9));                  // fence line
  // surge crossing the ground as the power arrives
  E+=COOL*uPow.z*.35*exp(-abs(length(p-SUB)-uPow.y)/10.)*inC;

  vec3 amb=vec3(.15,.21,.33);
  vec3 col=alb*(amb+E+flood(vW,vec3(0.,1.,0.)));
  // wet-look sheen on tarmac and roofs of light: reflect the horizon glow at grazing angles
  float fr=pow(1.-max(V.y,0.),6.);
  col+=skyBase(reflect(-V,vec3(0.,1.,0.)))*fr*.18*(.4+.6*road+.5*apron);
  if(river>0.){ vec3 wn=normalize(vec3((vnoise(p*vec2(.9,.25)+uT*.15)-.5)*.05,1.,(vnoise(p*vec2(.25,.9)-uT*.12)-.5)*.05));
    vec3 wr=reflect(-V,wn); float wf=.03+.97*pow(1.-max(dot(V,wn),0.),5.);
    col=mix(col,skyBase(vec3(wr.x,abs(wr.y)+.004,wr.z))*wf*1.5+vec3(.0008,.0012,.002),river); }
  gl_FragColor=vec4(fogged(col,vW),1.);
}`;

  /* ================= halls and other boxes ================= */
  const hallV = COMMON + /* glsl */`
attribute float aPart; attribute vec4 aSlot;
varying vec3 vL,vN,vW; varying float vPart; varying vec4 vS; varying vec3 vSt;
void main(){
  vec3 p=position; float b=sBuilt(aSlot.y);
  float hF=mix(.035,1.,smoothstep(0.,.5,b));
  if(aPart<.5) p.y*=hF;
  else if(aPart<1.5){ float k=smoothstep(.86,1.,b); p.y=HH*hF+(p.y-HH)*k-(1.-step(.001,k))*.08; }
  else if(aPart<4.5){ float k=smoothstep(.55,.85,b); p.y=p.y*k-(1.-step(.001,k))*.1; }
  vec4 wp=modelMatrix*instanceMatrix*vec4(p,1.);
  vN=normalize(mat3(instanceMatrix)*normal); vL=position; vW=wp.xyz; vPart=aPart; vS=aSlot;
  vec4 c=modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.);
  vSt=vec3(b,sLight(aSlot.x,aSlot.y,aSlot.z,aSlot.w,c.xz));
  gl_Position=projectionMatrix*viewMatrix*wp;
}`;
  const hallF = COMMON + FX + /* glsl */`
varying vec3 vL,vN,vW; varying float vPart; varying vec4 vS; varying vec3 vSt;
void main(){
  vec3 N=normalize(vN), V=normalize(cameraPosition-vW);
  float topF=step(.5,N.y), sideZ=step(.5,abs(N.z));
  if(dot(N,V)<0.) N=-N;
  float built=vSt.x, lc=vSt.y, lh=vSt.z, hsh=vS.w, yw=vW.y, lev=lc+lh;
  vec3 q=vL, tint=mix(COOL,PALE,smoothstep(.2,.8,fract(hsh*13.7))), lamp=tint*lc+HOT*lh*1.7;
  vec3 alb=vec3(.06), emi=vec3(0.); float wash=0., gloss=0., steel=0.;
  if(vPart<.5){
    if(vS.y>0.&&built<1.){                                     // going up: a steel frame first, cladding after
      float hC=HH*smoothstep(.3,.86,built);
      if(topF>.5){ if(built<.82){ if(max(stripe(q.x/.75,.84),stripe(q.z/.7,.8))<.5) discard; steel=1.; } }
      else if(yw>hC){ float u=sideZ>.5?q.x:q.z; if(max(stripe(u/.75,.85),stripe(yw/.325,.78))<.5) discard; steel=1.; }
    }
    if(steel>.5){ alb=vec3(.2,.205,.21); }
    else if(topF>.5){
      alb=vec3(.043,.046,.05)*(.75+.5*vnoise(q.xz*vec2(1.3,2.1)+hsh*40.));
      alb*=1.-.28*max(stripe(q.x/1.5,.94),stripe(q.z/1.4,.93));
      vec2 e=vec2(HL*.5-abs(q.x),HW*.5-abs(q.z)); float ed=min(e.x,e.y);
      alb=mix(alb,vec3(.1),smoothstep(.15,.11,ed));
      float lw=max(.05,fwidth(ed)*.9);
      emi+=(tint*lc*.34+HOT*lh*2.4)*smoothstep(lw,lw*.3,abs(ed-.07))*min(1.,.05/lw*2.2);   // the light strip round the roof edge
      emi+=HOT*lh*(.1+.22*exp(-ed*1.1));                                    // hot halls glow through the roof haze
      wash=exp(-ed*1.5)*.22; gloss=1.;
    } else if(sideZ>.5){
      float u=q.x; alb=vec3(.062,.065,.07)*(.82+.36*hash11(floor(u/.6)+hsh*31.));
      alb*=1.-.3*stripe(u/.6,.93); alb=mix(alb,vec3(.034),step(yw,.1));
      float band=smoothstep(.46,.5,yw)*smoothstep(1.06,1.02,yw);
      float bh=hash11(floor(u/1.2)*1.3+hsh*17.), bay=step(.22,bh)*smoothstep(.5,.44,abs(fract(u/1.2)-.5));
      alb=mix(alb,vec3(.028),band*bay);
      emi+=lamp*band*bay*(.22+.78*stripe(yw/.05,.5))*(.3+.7*bh)*.62;        // louvres, lit from inside
      float lu=(fract(u/1.5)-.5)*1.5, dy=1.2-yw, pw=max(.04,fwidth(yw)*1.1), sp=.2+.55*max(dy,0.);
      float res=smoothstep(.25,.8,fwidth(u)*2.6);
      emi+=lamp*mix(exp(-(lu*lu+dy*dy)/(pw*pw))*5.5,exp(-dy*dy/(pw*pw))*.8,res);   // wall lamps under the eave
      wash=mix(exp(-lu*lu/(sp*sp)),.5,res)*exp(-max(dy,0.)*1.5)*step(0.,dy)*1.35;
    } else {
      float u=q.z; alb=vec3(.058,.061,.067); alb*=1.-.3*stripe(u/.6,.93); alb=mix(alb,vec3(.034),step(yw,.1));
      float door=step(abs(u+.7),.55)*step(yw,.85); alb=mix(alb,vec3(.09,.094,.1)*(.65+.35*stripe(yw/.08,.5)),door);
      float dy=1.02-yw, lu=u+.7, pw=max(.045,fwidth(yw)*1.1), sp=.3+.6*max(dy,0.);
      emi+=lamp*exp(-(lu*lu+dy*dy)/(pw*pw))*7.;
      wash=exp(-lu*lu/(sp*sp))*exp(-max(dy,0.)*1.4)*step(0.,dy)*1.6;
      float win=step(abs(u-1.25),.17)*step(abs(fract(yw/.4)-.5),.3)*step(.12,yw)*step(yw,1.18);
      emi+=mix(mix(PALE,tint,.5),HOT*1.6,lh)*win*.9*max(lev,.14);
    }
  } else if(vPart<1.5){                                        // roof plant
    alb=vec3(.08,.083,.088)*(.8+.4*hash11(floor((q.x+6.)/1.1)+hsh*9.));
    if(topF>.5){ vec2 c=vec2((fract((q.x+5.5)/1.1)-.5)*1.1,abs(q.z)-.95); float r=length(c)/.27;
      alb=mix(vec3(.018),alb,smoothstep(.8,.95,r)); alb=mix(alb,vec3(.1),smoothstep(.22,.12,r)); }
    else alb*=.7+.3*stripe(yw/.05,.5);
    wash=.16; emi+=lamp*.0;
  } else if(vPart<2.5||(vPart>3.5&&vPart<4.5)){                 // generators and chillers in the yard
    alb=vec3(.07,.073,.078)*(.8+.4*hash11(floor(q.x/.9)+hsh*5.));
    if(topF<.5) alb*=.65+.35*stripe((sideZ>.5?q.x:q.z)/.09,.5); else alb*=.8;
    wash=.55*exp(-yw*.9);
  } else if(vPart<3.5){                                        // the office block on the end
    alb=vec3(.072,.075,.08);
    if(topF<.5){ float u=sideZ>.5?q.x:q.z; vec2 w=vec2(u/.5,yw/.45), wi=floor(w), wf=fract(w);
      float win=step(.16,wf.x)*step(wf.x,.84)*step(.26,wf.y)*step(wf.y,.8)*step(.05,yw)*step(yw,.9);
      float wh=hash12(wi+hsh*91.), on=step(.66-.3*min(lev,1.),wh);
      alb=mix(alb,vec3(.02),win); emi+=mix(mix(WARM,tint,step(.5,fract(wh*7.))),HOT*1.6,lh)*win*on*(.45+wh)*max(built*.9,0.); gloss=win; }
    wash=.22;
  } else if(vPart>5.5){                                        // stacked material on the building site
    alb=vec3(.13,.128,.12)*(.55+.7*hash12(floor(vW.xz*1.7)+3.))*(.7+.3*stripe(yw/.07,.5));
  } else {                                                     // cooling towers
    float ang=atan(q.z,mod(q.x+5.5,2.2)-1.1);
    alb=vec3(.1,.104,.11)*(.75+.25*stripe(ang*3.8197,.6));
    alb=mix(alb,vec3(.02),topF);
    wash=.9*exp(-yw*1.1)+.12;
  }
  vec3 amb=mix(vec3(.05,.065,.09),vec3(.13,.185,.29),N.y*.5+.5);
  float moon=max(dot(N,normalize(vec3(-.3,.45,-.84))),0.);
  vec3 col=alb*(amb+vec3(.16,.22,.34)*moon+flood(vW,N)+lamp*wash*2.3);
  vec3 R=reflect(-V,N); float fr=pow(1.-max(dot(N,V),0.),5.);
  col+=skyBase(vec3(R.x,abs(R.y)+.01,R.z))*(.05+.9*fr)*gloss;
  col+=emi;
  gl_FragColor=vec4(fogged(col,vW),1.);
}`;

  /* ================= lattice steel and wires (lines) ================= */
  const lineV = COMMON + /* glsl */`
attribute vec4 aC;   // x brightness, y distance along the wire from the substation (or -1), z phase, w how much the floodlights reach it
varying vec4 vC; varying vec3 vW;
void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vC=aC; gl_Position=projectionMatrix*viewMatrix*w; }`;
  const lineF = COMMON + /* glsl */`
varying vec4 vC; varying vec3 vW;
void main(){
  vec3 col=vec3(.82,.9,1.)*vC.x*(.1+vC.w*floodOmni(vW)*.1);
  if(vC.y>=0.){
    float f=fract((vC.y+uT*PV)/PP+vC.z), gate=smoothstep(uFront.x,uFront.x+60.,vC.y)*uFront.y;
    col+=vec3(.5,.78,1.)*((exp(-f*10.)*9.+exp(-f*2.6)*1.6)*smoothstep(0.,.006,f)+.07)*gate;
  }
  gl_FragColor=vec4(fogged(col,vW),1.);
}`;

  /* ================= lamps (points) ================= */
  const lampV = COMMON + /* glsl */`
attribute vec3 aCol; attribute float aSz; attribute vec4 aK; attribute vec3 aB;
uniform float uPx; uniform vec2 uRes;
varying vec3 vC; varying vec3 vDir;
void main(){
  vec3 p=position; float k=aK.x, I=1.; vDir=vec3(0.);
  if(k>.5&&k<1.5){ float on=waveOn(p.xz); I=mix(on,max(on,.45),aK.w)*(1.-.5*smoothstep(0.,.3,uP.w))*powerGain(p.xz); }
  else if(k>1.5&&k<2.5){ float f=fract(aK.y+uT*aK.z); p=mix(position,aB,f); I=smoothstep(0.,.03,f)*smoothstep(1.,.97,f);
    vec3 dir=normalize(aB-position); vec4 c0=projectionMatrix*viewMatrix*vec4(p,1.), c1=projectionMatrix*viewMatrix*vec4(p+dir,1.);
    vDir=vec3(normalize((c1.xy/c1.w-c0.xy/c0.w)*uRes+1e-5),1.); }
  else if(k>2.5&&k<3.5){ I=.3+.7*smoothstep(-.2,.5,sin(uT*aK.z+aK.y*6.283)); }
  else if(k>3.5&&k<4.5){ I=uFlood[int(aK.y)].w/(aK.y<4.5?13.:3.2); }
  else if(k>4.5&&k<5.5){ I=.65+.35*sin(uT*(1.3+aK.z*3.)+aK.y*40.); }
  else if(k>5.5&&k<6.5){ float f=fract((aK.y+uT*PV)/PP+aK.z), gate=smoothstep(uFront.x,uFront.x+60.,aK.y)*uFront.y; I=(exp(-f*10.)+.03)*gate; }
  vec4 mv=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv;
  float d=max(-mv.z,.1), px=aSz*uPx/d, sz=max(px,1.25);
  I*=clamp(px*px/(sz*sz),.07,1.)*fogTr(p);
  gl_PointSize=min(sz*6.,120.);
  vC=aCol*I;
}`;
  const lampF = /* glsl */`
varying vec3 vC; varying vec3 vDir;
void main(){
  vec2 q=(gl_PointCoord-.5)*2.; q.y=-q.y; float r=length(q), edge=1.-smoothstep(.65,1.,r);
  float a=exp(-r*r*36.)+.07*exp(-r*5.)*edge;
  if(vDir.z>.5){ float al=dot(q,vDir.xy), ac=dot(q,vec2(-vDir.y,vDir.x)); a+=.45*exp(-ac*ac*70.)*exp(-max(al,0.)*4.5)*step(0.,al)*edge; }
  gl_FragColor=vec4(vC*a,1.);
}`;

  /* ================= cooling plumes ================= */
  const plumeV = COMMON + /* glsl */`
attribute vec3 aSrc; attribute vec4 aSeed; attribute vec4 aSlot;   // aSlot: wave order, hash, how near the hot halls, -
varying vec2 vUv; varying vec4 vA; varying vec3 vCol,vDir; varying float vFog;
void main(){
  float age=fract(aSeed.x+uT*aSeed.y), h=age*(26.+14.*aSeed.w);
  vec3 c=aSrc+vec3(0.,1.2+h,0.)+vec3(.62,0.,.24)*(h*h*.032+h*.2);
  c.xz+=(vec2(vnoise(vec2(aSeed.w*30.,uT*.11+h*.2)),vnoise(vec2(aSeed.w*30.+9.,uT*.11+h*.2)))-.5)*(.6+h*.25);
  float size=(2.+age*13.)*aSeed.z;
  vec3 rt=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]), up=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);
  vec3 wp=c+(rt*position.x+up*position.y)*size;
  vUv=position.xy; vA=vec4(smoothstep(0.,.1,age)*pow(1.-age,1.5),aSeed.w,age,0.);
  float lv=sLight(aSlot.x,0.,0.,aSlot.y,aSrc.xz).x;
  float hot=aSlot.z*smoothstep(.4,.95,uP.w);
  vCol=(COOL*(lv*.6+.05)*(1.-.8*hot)+HOT*hot*.6)*(exp(-h*.06)+.05)+vec3(.012,.018,.03);
  vFog=fogTr(c); vDir=normalize(c-cameraPosition);
  gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
}`;
  const plumeF = COMMON + /* glsl */`
varying vec2 vUv; varying vec4 vA; varying vec3 vCol,vDir; varying float vFog;
void main(){
  float r=length(vUv)*2.; if(r>1.) discard;
  float n=fbm(vUv*2.3+vec2(vA.y*37.,vA.y*11.-uT*.07));
  float a=pow(max(1.-r,0.),1.4)*smoothstep(.18,.75,n+.25*(1.-r))*vA.x;
  gl_FragColor=vec4(mix(fogCol(vDir),vCol*(.7+.6*n),vFog),a*.5*(1.-.55*abs(vDir.y)));
}`;

  /* ================= floodlight beams and the mist over the campus ================= */
  const coneV = /* glsl */`attribute vec3 aTop,aAim; varying vec2 vQ; varying vec3 vW;
void main(){ float t=position.x; vec3 ax=aAim-aTop, c=aTop+ax*t, sd=normalize(cross(normalize(ax),normalize(cameraPosition-c)));
  vec3 w=c+sd*position.y*(.2+t*length(ax)*.36); vQ=position.xy; vW=w; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`;
  const coneF = COMMON + /* glsl */`
varying vec2 vQ; varying vec3 vW; uniform float uAmt;
void main(){ float a=pow(max(1.-vQ.y*vQ.y,0.),2.2)*pow(max(1.-vQ.x,0.),1.3)*smoothstep(0.,.025,vQ.x)/(1.+vQ.x*4.);
  float n=.7+.5*vnoise(vec3(vW.xz*.45+uT*.05,vW.y*.4-uT*.12));
  gl_FragColor=vec4(PALE*a*n*uAmt*.55*fogTr(vW),1.); }`;
  const mistF = COMMON + /* glsl */`
varying vec3 vW;
vec2 slotLight(float i,float j){ if(i<0.||i>NXf-1.||j<0.||j>NZf-1.) return vec2(0.);
  vec4 sd=texelFetch(uSlots,ivec2(int(i),int(j)),0); float kind=floor(sd.r*255.+.5); if(kind<.5||kind>2.5) return vec2(0.);
  return sLight(sd.g,floor(sd.b*255.+.5)/NBf,kind<1.5?floor(sd.a*255.+.5):0.,.5,vec2(colX(i),rowZ(j))); }
void main(){
  vec2 p=vW.xz; vec3 V=normalize(vW-cameraPosition);
  float fi=(p.x-X0)/(-2.*X0)*NXf-.5, fj=(p.y-Z0)/(ZE-Z0)*NZf-.5;
  float i0=floor(fi), j0=floor(fj); vec2 t=vec2(fi-i0,fj-j0); t=t*t*(3.-2.*t);
  vec2 L=mix(mix(slotLight(i0,j0),slotLight(i0+1.,j0),t.x),mix(slotLight(i0,j0+1.),slotLight(i0+1.,j0+1.),t.x),t.y);
  float n=fbm(vec3(p*.035+vec2(uT*.02,uT*.008),uT*.03));
  float path=min(.03/max(abs(V.y),.035),.3);
  vec3 c=(COOL*L.x*.14+HOT*L.y*1.3)*path*smoothstep(.25,.8,n)*1.1;
  c+=PALE*floodOmni(vW)*.012*path*n;
  gl_FragColor=vec4(c*fogTr(vW),1.);
}`;
  return { skyV, skyF, groundV, groundF, hallV, hallF, lineV, lineF, lampV, lampF, plumeV, plumeF, coneV, coneF, mistF };
}
