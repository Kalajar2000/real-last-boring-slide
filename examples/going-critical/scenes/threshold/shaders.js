// GLSL for the threshold world: a dry lakebed before dawn. Everything is linear HDR; the finishing pass tone maps.
import { GLSL } from '../../engine/kit.js';

const HEAD = 'precision highp float;\n' + GLSL.noise + GLSL.color;

/* ---------- shared air: the dawn gradient, the haze colour, the ground mist ---------- */
export const ATMOS = /* glsl */`
uniform vec2 uSunXZ;      // unit heading of the sun, still below the horizon
uniform float uDawn;      // 0..1 how far the dawn has come
uniform float uTime;
uniform float uFogK;

float fbm3(vec2 p){ return .5*vnoise(p)+.3*vnoise(p*2.07+vec2(17.1,9.2))+.2*vnoise(p*4.31+vec2(3.3,41.7)); }
// the sky without clouds or stars. Also used for the sheen on the ground.
vec3 skyGrad(vec3 d){
  float e=max(asin(clamp(d.y,-1.,1.)),0.);                    // elevation in radians
  vec2 h=normalize(d.xz+vec2(1e-5));
  float daz=acos(clamp(dot(h,uSunXZ),-1.,1.));                 // heading away from the sun
  float dw=.5+.5*uDawn;
  // the night that is leaving: deep blue overhead, a little paler low down
  vec3 zen=vec3(.0026,.0058,.0185), mid=vec3(.0085,.0225,.0560), low=vec3(.0200,.0460,.0800);
  vec3 c=mix(mid,zen,smoothstep(.10,.95,e));
  c=mix(low*(.62+.38*cos(daz*.9)),c,smoothstep(0.,.30,e));
  c*=dw;
  // the twilight arch: a low, flat dome of light centred on the sun's heading
  float rT=length(vec2(daz/1.30,e/.250)); c+=vec3(.024,.082,.090)*exp(-rT*rT*1.7)*dw;        // pale teal over the warm band
  float rY=length(vec2(daz/.95,e/.110));  c+=vec3(.27,.185,.085)*exp(-rY*rY*1.6)*uDawn;      // straw yellow
  float rO=length(vec2(daz/.74,e/.052));  c+=vec3(.74,.155,.026)*exp(-rO*rO*1.35)*(.35+.65*uDawn); // the hot band, thin
  float rR=length(vec2(daz/1.05,e/.020)); c+=vec3(.22,.022,.010)*exp(-rR*rR)*dw;              // dusky red at the very bottom
  return c;
}
// colour of the air lying on the lakebed, for a view heading h (unit xz)
vec3 hazeCol(vec2 h){
  float f=pow(max(dot(h,uSunXZ)*.5+.5,0.),10.);
  return mix(vec3(.0125,.0185,.0330),vec3(.082,.043,.038),f)*(.55+.5*uDawn);
}
// how much of a point survives the mist between it and the camera (mist hugs the ground and thins with height)
float fogT(vec3 wp){
  vec3 v=wp-cameraPosition; float L=length(v);
  float k=v.y*.2; float t=abs(k)>1e-3?(1.-exp(-k))/k:1.-.5*k;
  float pat=.6+.8*vnoise(wp.xz*.011+vec2(uTime*.02,uTime*.006));
  float od=uFogK*pat*exp(-cameraPosition.y*.2)*L*t+L*.0008;
  return exp(-od);
}
vec3 fogMix(vec3 c,vec3 wp){ vec2 h=normalize(wp.xz-cameraPosition.xz+vec2(1e-5)); return mix(hazeCol(h),c,fogT(wp)); }
`;

/* ---------- sky dome ---------- */
export const SKY_V = /* glsl */`
varying vec3 vDir;
void main(){ vDir=position; vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position=p; }`;

export const SKY_F = HEAD + ATMOS + /* glsl */`
varying vec3 vDir;
uniform float uPx;        // angle of one pixel, radians
uniform vec3 uPlanet;     // the morning star
float n1(float x){ return vnoise(vec2(x,3.7)); }
float ridge(float th,float s,float o){ return .55*n1(th*s+o)+.27*n1(th*s*2.3+o*1.7)+.12*n1(th*s*5.3+o*.3)+.06*n1(th*s*13.+o); }
float cirr(vec2 q){
  q+=.7*(vec2(fbm3(q*.45+vec2(3.1,1.7)),fbm3(q*.45+vec2(8.3,2.8)))-.5);
  float n=fbm(vec2(q.x*.20,q.y*2.5));
  float m=fbm3(q*.13+vec2(11.,4.));
  float w=vnoise(vec2(q.x*.9,q.y*11.));                    // fine combed strands
  return smoothstep(.57,.88,n*.84+m*.52)*(.55+.75*w);
}
float bars(float th,float e){
  float y=e*57.3;                                           // degrees up
  float n=fbm(vec2(th*4.6+uTime*.0025,y*1.25+2.));
  float band=smoothstep(.7,1.9,y)*smoothstep(7.5,3.4,y);
  return smoothstep(.55,.72,n)*band;
}
void main(){
  vec3 d=normalize(vDir);
  float el=asin(clamp(d.y,-1.,1.)), e=max(el,0.);
  vec2 h=normalize(d.xz+vec2(1e-5)); float ca=dot(h,uSunXZ);
  float th=atan(d.x,-d.z);                                  // heading, 0 = along the row of posts
  vec3 c=skyGrad(d);
  float fwd=pow(max(ca,0.),3.);

  // high thin cloud, already in the sun
  vec2 q=d.xz/(d.y+.10); q=mat2(.83,-.56,.56,.83)*q*1.25+vec2(uTime*.006,uTime*.0015);
  float cd=e>.02?cirr(q)*smoothstep(.022,.11,e)*smoothstep(1.25,.5,e):0.;

  // a few last stars, only where the sky is still dark and clear
  float dark=smoothstep(.075,.012,luma(c))*smoothstep(.04,.15,el)*(1.-cd);
  if(dark>.004){
    vec3 p=d*118., ip=floor(p), fp=p-ip; vec3 hp=hash33(ip); float hb=hash13(ip+19.3);
    float r=max(118.*uPx*.95,.03); float ds=length(p-normalize(ip+.25+.5*hp)*118.); float m=fract(hb*1731.7);   // each star sits on the dome, so the count does not change with screen size
    float tw=.7+.3*sin(uTime*(1.4+5.*m)+hb*50.);
    c+=mix(vec3(.75,.86,1.),vec3(1.,.9,.78),fract(hb*7.7))*step(.982,hb)*exp(-ds*ds/(r*r))*(.06+2.4*pow(m,4.))*tw*dark;
  }
  // the morning star
  { float a=length(d-uPlanet), r=uPx*1.4; c+=vec3(1.,.95,.86)*(exp(-a*a/(r*r))*4.+exp(-a/(uPx*5.))*.10)*(1.-cd); }

  { vec3 lit=mix(vec3(.46,.17,.16),vec3(1.,.45,.19),fwd*exp(-e*3.))*(.03+.46*fwd*exp(-e*2.4))*uDawn;
    c=mix(c,c*.84+lit,cd*.8);
  }
  // long dark bars of low cloud across the band, their undersides lit
  if(e>.008&&e<.14){ float b=bars(th,e), b2=bars(th,e+.0045);
    vec3 bc=mix(vec3(.012,.012,.020),vec3(.050,.022,.022),fwd);
    c=mix(c,bc,b*.66);
    c+=vec3(1.,.42,.14)*clamp(b2-b,0.,1.)*(.10+.55*fwd)*uDawn;
  }
  // far ranges around the lakebed, lower where the row is heading
  if(el<.05){ float gap=.26+.74*smoothstep(.03,.55,abs(th-.05));
    float r1=(.0035+.024*ridge(th,5.2,2.))*gap, r2=(.0008+.015*ridge(th,2.7,9.))*gap;
    float aa=uPx*1.1; vec3 hz=hazeCol(h);
    c=mix(c,mix(vec3(.016,.019,.032),hz,.42),1.-smoothstep(r1-aa,r1+aa,el));
    c=mix(c,mix(vec3(.0065,.0075,.0125),hz,.20),1.-smoothstep(r2-aa,r2+aa,el));
    c=mix(c,hz*1.12,exp(-e/.0042)*.86);                    // mist over the far lakebed hides their feet
    if(el<0.) c=hz;
  }
  gl_FragColor=vec4(c,1.);
}`;

/* ---------- the lakebed ---------- */
export const GROUND_V = /* glsl */`
varying vec3 vW;
void main(){ vec4 wp=modelMatrix*vec4(position,1.); vW=wp.xyz; gl_Position=projectionMatrix*viewMatrix*wp; }`;

export const GROUND_F = HEAD + ATMOS + /* glsl */`
varying vec3 vW;
uniform float uD,uNPost,uPostH,uShLen,uLineZ,uLineI;
uniform vec2 uShDir;          // unit xz direction the shadows fall in
uniform vec4 uColA,uColB;     // xy = base xz, z = height, w = intensity
uniform vec3 uColAC,uColBC;
uniform vec3 uFlag;           // x = z of the first flag, y = z of the second, z = intensity

// cracked mud: distance to the nearest crack, the direction to it, and an id for the plate
float voro(vec2 p,out vec2 toEdge,out vec2 id){
  vec2 ip=floor(p), fp=p-ip; float d1=8., d2=8.; vec2 r1=vec2(0.), r2=vec2(1.,0.); id=ip;
  for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){
    vec2 g=vec2(float(i),float(j)); vec2 r=g+hash22(ip+g)*.86+.07-fp; float dd=dot(r,r);
    if(dd<d1){ d2=d1; r2=r1; d1=dd; r1=r; id=ip+g; } else if(dd<d2){ d2=dd; r2=r; } }
  vec2 dr=r2-r1; float l=max(length(dr),1e-4); toEdge=dr/l;
  return dot(.5*(r1+r2),toEdge);
}
// long soft shadows of the posts, thrown away from the glow
float postShadow(vec2 P){
  float istar=(P.x*uShDir.y-P.y*uShDir.x)/(uD*uShDir.x);
  float s=0.;
  for(int k=-1;k<=1;k++){
    float i=clamp(floor(istar+.5)+float(k),0.,uNPost-1.);
    vec2 rel=vec2(P.x,P.y+i*uD);
    float t=dot(rel,uShDir), v=rel.x*uShDir.y-rel.y*uShDir.x;
    float w=.10+.0135*max(t,0.);
    float a=smoothstep(w,w*.22,abs(v))*smoothstep(-.06,.12,t)*(1.-smoothstep(uShLen*.45,uShLen,t))*pow(.10/w,.36);
    s=max(s,a);
  }
  return s;
}
vec3 pool(vec2 P,vec3 N,vec4 col,vec3 cc){
  vec2 dl=P-col.xy; float r2=dot(dl,dl), hg=col.z;
  vec3 Lc=normalize(vec3(-dl.x,hg*.45+.3,-dl.y));
  return cc*col.w*hg/(r2+hg*2.2+3.)*(.25+.75*max(dot(N,Lc),0.));
}
void main(){
  vec2 P=vW.xz; vec3 V=normalize(cameraPosition-vW);
  float fw=.5*(length(dFdx(P))+length(dFdy(P)));            // size of a pixel on the ground, metres
  // broad variation: paler crust, darker damp patches, faint wind streaks
  float big=fbm3(P*.033+vec2(4.,9.));
  float streak=fbm3(vec2(P.x*.42+P.y*.10,P.y*.028)+7.);
  // three sizes of cracking: long master cracks, the plates between them, hairlines inside each plate
  const float C0=.50, C1=3.4, C2=8.3;
  vec2 wob=vec2(0.), wob0=vec2(0.);
  vec2 n0,id0,n1,id1,n2,id2;
  float f0=1.-smoothstep(.10,.50,fw*C0), f1=1.-smoothstep(.14,.60,fw*C1), f2=1.-smoothstep(.14,.55,fw*C2), f3=1.-smoothstep(.005,.028,fw);
  float e0=1., e1=1., e2=1., h2=.5; n0=n1=n2=vec2(0.); id0=id1=id2=vec2(0.);
  if(f0>.01){ wob0=vec2(fbm3(P*.21+3.),fbm3(P*.21+17.))-.5; e0=voro(P*C0+wob0*.55+41.,n0,id0); }
  if(f1>.01){ wob=vec2(vnoise(P*.8),vnoise(P*.8+31.))-.5; e1=voro(P*C1+wob*.5,n1,id1); }
  #ifndef LITE
  if(f2>.01){ e2=voro(P*C2+wob+13.,n2,id2); h2=hash12(id2+7.); }
  #endif
  float a0=fw*C0*1.3+.002, a1=fw*C1*1.3+.006, a2=fw*C2*1.3+.008;
  float h0=mix(.5,hash12(id0+3.),f0), h1=mix(.5,hash12(id1),f1);
  float cw0=.0050+.0075*h0, cw1=.014+.034*h1*h1, cw2=.030+.03*h2;
  float crack0=(1.-smoothstep(cw0,cw0+a0,e0))*f0*clamp(cw0*3./a0,0.,1.);
  float crack1=(1.-smoothstep(cw1,cw1+a1,e1))*f1*clamp(cw1*2.4/a1,0.,1.);
  float crack2=(1.-smoothstep(cw2,cw2+a2,e2))*f2*clamp(cw2*2.4/a2,0.,1.)*smoothstep(.30,.62,h2)*.85;
  // relief: plate edges curl up a little, each plate leans its own way, fine grit on top
  vec3 N=vec3(0.,1.,0.);
  N.xz-=n0*exp(-e0*60.)*.55*f0;
  N.xz-=n1*exp(-e1*8.5)*.60*f1;
  N.xz-=n2*exp(-e2*9.)*.20*f2;
  N.xz+=(hash22(id1)-.5)*.13*f1;
  N.xz+=(vec2(vnoise(P*47.),vnoise(P*47.+9.))-.5)*.22*f3;
  N=normalize(N);
  vec3 alb=mix(vec3(.25,.235,.22),vec3(.47,.45,.42),smoothstep(.28,.72,big));
  alb*=.86+.22*h0; alb*=.80+.34*h1; alb*=.90+.2*streak; alb*=.93+.14*vnoise(P*63.)*f3;
  alb*=1.-.16*exp(-e1*5.)*f1; alb*=1.-.22*exp(-e0*30.)*f0;
  float flake=smoothstep(.60,.68,vnoise(P*8.5+h1*40.))*f3*smoothstep(.06,.14,e1);   // patches where the top skin has lifted off
  alb*=1.-.20*flake;
  alb*=(1.-.92*crack0)*(1.-.88*crack1)*(1.-.62*crack2);
  float crk=max(crack0,crack1);

  // light: cool sky from above, the warm glow raking in low from ahead, and the posts' shadows across it
  vec3 Ls=normalize(vec3(uSunXZ.x,.105,uSunXZ.y));
  float sh=postShadow(P);
  float ir=clamp(floor(-P.y/uD+.5),0.,uNPost-1.); float dp=length(vec2(P.x,P.y+ir*uD));
  float ao=1.-.65*exp(-dp*dp/.06);
  float dw=.5+.5*uDawn;
  vec3 amb=vec3(.021,.035,.066)*dw*(.6+.4*N.y);
  float nl=max(dot(N,Ls)*.8+.2,0.);                         // the glow is a wide source: let it wrap a little
  vec3 glow=vec3(1.,.66,.46)*.235*uDawn*nl*(1.-.96*sh);
  vec3 c=alb*(amb*(1.-.45*sh)*ao+glow*ao);
  // dry crust has a faint sheen at grazing angles: it picks up the band of dawn
  vec3 R=reflect(-V,N); R.y=abs(R.y)+.03;
  float F=pow(1.-max(dot(N,V),0.),5.);
  vec3 sg=skyGrad(normalize(R));
  c+=mix(vec3(luma(sg)),sg,.6)*F*.062*(1.-.8*sh)*(1.-crk)*(.6+.8*h1)*ao;

  // the crossing lights the crust beside it and lays a faint path back along the row
  float dz=abs(vW.z-uLineZ); float lx=.22*exp(-vW.x*vW.x/45000.)+.78*exp(-vW.x*vW.x/2200.);
  vec3 lineC=vec3(1.,.21,.04)*uLineI;
  vec2 toL=normalize(vec2(0.,uLineZ)-P+vec2(1e-4)); float lipL=.45+.55*clamp(dot(N.xz,toL)*4.+.5,0.,1.6);
  c+=alb*lineC*lx*(.75*exp(-dz/6.)+.16*exp(-dz/38.)+.008*exp(-dz/160.))*lipL*(1.-.6*sh);
  vec2 hv=normalize(P-cameraPosition.xz+vec2(1e-5)), hl=normalize(vec2(0.,uLineZ)-cameraPosition.xz);
  float path=pow(max(dot(hv,hl),0.),900.)*F*F*(.4+1.2*h1)*step(vW.z,cameraPosition.z)*step(uLineZ,vW.z);

  // light from the two columns and from the flags
  c+=alb*(pool(P,N,uColA,uColAC)+pool(P,N,uColB,uColBC));
  vec2 g0=P-vec2(-.5,uFlag.x), g1=P-vec2(-.5,uFlag.y);
  c+=alb*vec3(1.,.16,.03)*uFlag.z*(1./(dot(g0,g0)+3.2)+1./(dot(g1,g1)+3.2));

  c=fogMix(c,vW);
  c+=lineC*path*.0055*(1.-.7*sh);
  gl_FragColor=vec4(c,1.);
}`;

/* ---------- the crossing: a thin line of light across the ground, and the glow it throws into the mist ---------- */
export const LINE_V = /* glsl */`
uniform float uLineZ,uHalf,uThick;
varying vec2 vQ; varying float vX;
void main(){
  vec3 wp=vec3(position.x*uHalf,.03,uLineZ);
  vec4 cp=projectionMatrix*viewMatrix*vec4(wp,1.);
  cp.y+=position.y*uThick*cp.w;                            // constant thickness on screen
  vQ=position.xy; vX=wp.x; gl_Position=cp;
}`;
export const LINE_F = HEAD + /* glsl */`
varying vec2 vQ; varying float vX;
uniform float uLineI,uGlow,uTime;
void main(){
  float lx=.22*exp(-vX*vX/45000.)+.78*exp(-vX*vX/2200.);
  float fl=.86+.14*vnoise(vec2(vX*.045+uTime*.6,uTime*.35));
  float y=abs(vQ.y); vec3 c;
  if(uGlow>.5){ float a=exp(-y*y*9.)*.55+exp(-y*y*60.)*.6; c=vec3(1.,.17,.03)*a*uLineI*.085*lx*fl*smoothstep(1.,.75,y);
    c+=vec3(1.,.30,.08)*uLineI*.10*exp(-vX*vX/420.)*exp(-y*y*16.)*smoothstep(1.,.6,y); }
  else { float a=smoothstep(1.,.25,y); c=mix(vec3(1.,.24,.05),vec3(1.,.52,.2),a*a)*a*uLineI*lx*fl; }
  gl_FragColor=vec4(c,1.);
}`;

/* ---------- marker posts ---------- */
export const POST_V = /* glsl */`
varying vec3 vW,vN; varying float vY,vSeed;
uniform float uPostH;
void main(){
  mat4 m=modelMatrix;
  #ifdef USE_INSTANCING
  m=m*instanceMatrix;
  #endif
  vec4 wp=m*vec4(position,1.); vW=wp.xyz; vN=normalize(mat3(m)*normal); vY=position.y/uPostH; vSeed=m[3].z;
  gl_Position=projectionMatrix*viewMatrix*wp;
}`;
export const POST_F = HEAD + ATMOS + /* glsl */`
varying vec3 vW,vN; varying float vY,vSeed;
uniform float uLineZ,uLineI;
uniform vec4 uColA,uColB; uniform vec3 uColAC,uColBC; uniform vec3 uFlag;
vec3 colLight(vec3 N,vec4 col,vec3 cc){ vec3 dl=vec3(col.x-vW.x,col.z*.4-vW.y,col.y-vW.z); float r2=dot(dl,dl);
  return cc*col.w*col.z/(r2+col.z*2.2+3.)*max(dot(N,normalize(dl))*.8+.2,0.); }
void main(){
  vec3 N=normalize(vN), V=normalize(cameraPosition-vW);
  float band=smoothstep(.795,.805,vY)*(1.-smoothstep(.925,.935,vY));
  float grain=vnoise(vec2(vSeed*3.1+atan(N.x,N.z)*5.,vW.y*3.))*.6+vnoise(vec2(vSeed,vW.y*42.))*.4;
  vec3 alb=mix(vec3(.075,.066,.058),vec3(.60,.57,.52),band)*(.72+.5*grain);
  alb*=mix(.55,1.,smoothstep(0.,.5,vY));                    // dust and damp near the ground
  vec3 Ls=normalize(vec3(uSunXZ.x,.105,uSunXZ.y)); float dw=.5+.5*uDawn;
  vec3 c=alb*(vec3(.046,.070,.120)*dw*(.62+.38*N.y)+vec3(1.,.56,.32)*.50*uDawn*max(dot(N,Ls),0.));
  // the glow wraps round the edges of whatever stands in front of it
  float rim=pow(1.-max(dot(N,V),0.),2.6);
  c+=vec3(1.,.50,.24)*rim*(.040+.12*alb.r)*uDawn*smoothstep(-.4,.9,dot(-V,Ls))*4.*smoothstep(-.2,.5,dot(N,Ls)+.25);
  // the crossing, far ahead
  vec3 toL=normalize(vec3(-vW.x*.3,.02,uLineZ-vW.z));
  c+=alb*vec3(1.,.21,.04)*uLineI*.0035*max(dot(N,toL),0.);
  c+=alb*(colLight(N,uColA,uColAC)+colLight(N,uColB,uColBC));
  float fz=min(abs(vW.z-uFlag.x),abs(vW.z-uFlag.y));
  c+=alb*vec3(1.,.16,.03)*uFlag.z*step(fz,.5)*(.35*exp(-pow((vW.y-1.9)/.45,2.)))*max(-N.x*.6+.5,0.);
  c=fogMix(c,vW);
  gl_FragColor=vec4(c,1.);
}`;

/* ---------- the two flags ---------- */
export const FLAG_V = /* glsl */`
uniform float uTime,uPhase;
varying vec2 vUv; varying vec3 vW; varying float vFold;
void main(){
  vUv=uv; float u=uv.x; vec3 p=position;
  float ph=u*8.-uTime*5.2+uPhase, ph2=u*17.-uTime*8.7+uPhase*2.3+uv.y*4.;
  float amp=.07*smoothstep(0.,.5,u)+.03*u;
  p.z+=sin(ph)*amp+sin(ph2)*.022*u; p.y-=.20*u*u+.025*sin(ph)*u; p.x*=1.-.08*u;
  vFold=cos(ph)*smoothstep(0.,.5,u)+.35*cos(ph2)*u;        // which way this strip of cloth leans
  vec4 wp=modelMatrix*vec4(p,1.); vW=wp.xyz; gl_Position=projectionMatrix*viewMatrix*wp;
}`;
export const FLAG_F = HEAD + ATMOS + /* glsl */`
varying vec2 vUv; varying vec3 vW; varying float vFold;
uniform float uLit;
void main(){
  float u=vUv.x, v=abs(vUv.y-.5)*2.;
  float edge=1.-.88*u;                                      // a pennant: tapers to a point
  float a=1.-smoothstep(edge-.07,edge,v); if(a<.02) discard;
  float weave=.88+.12*sin(vUv.y*150.)*sin(u*300.);
  float hem=1.-.45*smoothstep(edge-.22,edge-.08,v)-.35*smoothstep(.05,0.,u);
  float shade=(.50+.42*vFold)*hem;                          // thin cloth with the light behind it: folds go dark
  vec3 c=mix(vec3(1.,.040,.006),vec3(1.,.105,.016),smoothstep(.15,.9,shade))*(.5+2.3*uLit)*(.25+shade)*weave;
  c=mix(hazeCol(normalize(vW.xz-cameraPosition.xz+vec2(1e-5))),c,mix(1.,fogT(vW),.6));
  gl_FragColor=vec4(c,a);
}`;

/* ---------- mist lying in sheets just above the ground ---------- */
export const MIST_F = HEAD + ATMOS + /* glsl */`
varying vec3 vW;
uniform float uSeed,uAmt;
void main(){
  vec3 v=vW-cameraPosition; float dist=length(v);
  vec2 q=vW.xz*vec2(.011,.027)+vec2(uTime*.011+uSeed*7.,uSeed*3.);   // long banks lying across the lakebed
  float n=fbm3(q+.6*vnoise(q*2.3+uTime*.012));
  float a=smoothstep(.42,.72,n);
  float graze=clamp(.05/(abs(v.y)/dist+1e-4),0.,1.);        // a thin sheet looks thicker edge-on
  a*=graze*smoothstep(9.,42.,dist)*smoothstep(300.,120.,dist)*uAmt;
  vec2 h=normalize(v.xz+vec2(1e-5)); float f=pow(max(dot(h,uSunXZ),0.),9.);
  vec3 c=vec3(.030,.044,.070)*(.5+.5*uDawn)+hazeCol(h)*.8+vec3(1.,.42,.20)*.11*f*uDawn;
  if(a<.004) discard;
  gl_FragColor=vec4(c,a);
}`;

/* ---------- columns of light ---------- */
export const COL_V = /* glsl */`
varying vec3 vO,vN,vW;
void main(){ vO=position; vN=normal; vec4 wp=modelMatrix*vec4(position,1.); vW=wp.xyz; gl_Position=projectionMatrix*viewMatrix*wp; }`;
// a lit column: uSize = its world size (x, height, z)
export const COL_F = HEAD + /* glsl */`
varying vec3 vO,vN,vW;
uniform vec3 uColor,uSize; uniform float uI,uTime;
void main(){
  float y=vO.y;                                             // 0 at the ground, 1 at the top
  vec3 V=normalize(cameraPosition-vW);
  bool top=abs(vN.y)>.5;
  float across=abs(vN.x)>.5?vO.z:vO.x;
  float thick=top?1.35:.62+.55*(1.-abs(dot(normalize(vN),V)));   // a face seen edge-on is a longer path through the light
  float streak=.60+.40*vnoise(vec2(across*6.+3.,vW.y*.5-uTime*.8))+.16*(vnoise(vec2(across*21.,vW.y*2.2-uTime*1.7))-.5);
  float foot=1.+.6*exp(-vW.y/1.2);
  float cap=top?0.:smoothstep(uSize.y-.20,uSize.y-.07,vW.y);
  float core=.80+.20*(1.-abs(across)*2.);
  vec3 c=uColor*uI*thick*(top?1.:streak*core)*mix(1.,.78,y)*foot;
  c+=uColor*uI*cap*1.3;
  gl_FragColor=vec4(c,1.);
}`;
// the faint full-height reference: thin edges and a breath of fill
export const REF_F = HEAD + /* glsl */`
varying vec3 vO,vN,vW;
uniform vec3 uColor,uSize; uniform float uI,uTime;
void main(){
  vec3 q=vec3(vO.x+.5,vO.y,vO.z+.5)*uSize;                  // metres along each side
  vec3 m=min(q,uSize-q);
  float d=abs(vN.y)>.5?min(m.x,m.z):abs(vN.x)>.5?min(m.y,m.z):min(m.x,m.y);
  float w=fwidth(d)*1.15+.012;
  float line=1.-smoothstep(w*.5,w*1.5,d);
  float fill=.05+.05*vnoise(vec2((vO.x+vO.z)*5.,vW.y*.3-uTime*.25));
  float top=abs(vN.y)>.5?.5:0.;
  float fade=mix(.55,1.,smoothstep(0.,.25,vO.y));           // do not fight the lit columns at the base
  gl_FragColor=vec4(uColor*uI*(line*.75+fill*1.5+top)*fade,1.);
}`;

/* ---------- dust in the air ---------- */
export const DUST_V = /* glsl */`
attribute vec4 aSeed;
uniform float uTime,uScale; uniform vec3 uBox;
varying float vA; varying vec3 vW;
void main(){
  vec3 p=position;
  p.x+=uTime*(-.55-.5*aSeed.x)+sin(uTime*.4+aSeed.y*40.)*.3;
  p.y+=sin(uTime*.27+aSeed.z*30.)*.18;
  p.z+=sin(uTime*.19+aSeed.w*30.)*.5;
  vec3 c=cameraPosition; c.y=0.;
  p.xz=mod(p.xz-c.xz+uBox.xz*.5,uBox.xz)-uBox.xz*.5+c.xz;  // wrap around the camera
  vW=p; vec4 mv=viewMatrix*vec4(p,1.); float dist=-mv.z;
  gl_Position=projectionMatrix*mv;
  gl_PointSize=clamp(uScale*(.012+.02*aSeed.w)/max(dist,.3),1.,uScale*.012);
  vA=smoothstep(.6,3.,dist)*smoothstep(uBox.z*.5,uBox.z*.3,dist)*(.35+.65*aSeed.z);
}`;
export const DUST_F = HEAD + /* glsl */`
varying float vA; varying vec3 vW;
uniform vec2 uSunXZ; uniform float uDawn;
void main(){
  vec2 q=gl_PointCoord-.5; float a=smoothstep(.5,.05,length(q));
  vec2 h=normalize(vW.xz-cameraPosition.xz+vec2(1e-5)); float f=pow(max(dot(h,uSunXZ),0.),10.);   // lit from behind: brightest looking into the glow
  vec3 c=mix(vec3(.02,.03,.05),vec3(1.,.42,.16),f)*(.03+.55*f)*uDawn;
  gl_FragColor=vec4(c*a*vA,1.);
}`;
