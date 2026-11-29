// GLSL for the wall world. One full-screen pass traces the hall analytically (wall, floor, ceiling, side walls),
// so the lit block is drawn by the same function at every zoom: cell by cell up close, exact area coverage when far.

export const FRAG = /* glsl */`
precision highp int;
uniform mat4 uIP, uCW; uniform vec3 uCam;
uniform float uPx, uT, uCount, uN, uHeatK, uHeatOn, uEmber, uIgnite, uHazeK, uHotFill, uLevel, uSmall, uSlots, uLine;
uniform vec4 uR[15];      // the lit set as rectangles (Morton prefix), in cell units
uniform vec4 uBox;        // light proxy: block width, height, glow radius on the wall, indirect level
uniform vec3 uGlow;       // mean radiance of the lit block
uniform vec4 uLp;         // haze light: position, softening radius
uniform float uOutP[4];   // draw-on progress of the four outlines

const float HY=576., FY=512., XL=512., XR=1216., SK=.5;
const vec3 CELL=vec3(1.,.93,.82), COOL=vec3(.6,.76,1.), FOGC=vec3(.010,.014,.023);

int part1(int v){ v=(v|(v<<4))&0x0F0F; v=(v|(v<<2))&0x3333; v=(v|(v<<1))&0x5555; return v; }
// Z-order index of a cell: x takes the even bits, y the odd bits. Cells outside the 256 x 128 field never light.
float mortonIdx(vec2 c){ if(c.x<0.||c.x>=256.||c.y<0.||c.y>=128.) return 1e9; return float(part1(int(c.x))|(part1(int(c.y))<<1)); }
// box-filtered periodic line: exact coverage of lines of width w every P units inside a footprint f
float lineF(float x,float P,float w){ float k=floor(x/P+.5); return k*w+clamp(x-k*P+w*.5,0.,w); }
float lineCov(float x,float f,float P,float w){ f=max(f,1e-3); return (lineF(x+f*.5,P,w)-lineF(x-f*.5,P,w))/f; }
// share of the footprint [x-f/2, x+f/2] that lies inside [a, b]
float seg(float x,float a,float b,float f){ return clamp((min(b,x+f*.5)-max(a,x-f*.5))/f,0.,1.); }
// exact area of the lit set inside the pixel footprint
float litCov(vec2 p,vec2 f){ vec2 a=p-f*.5,b=p+f*.5; if(b.x<0.||b.y<0.||a.x>256.||a.y>128.) return 0.; float c=0.;
  for(int i=0;i<15;i++){ vec4 r=uR[i]; vec2 o=clamp((min(b,r.zw)-max(a,r.xy))/f,0.,1.); c+=o.x*o.y; } return c; }
// settled cells are bone white; a cell that has just lit is orange, and the very newest are close to white hot
vec3 ramp(float h){ vec3 a=CELL*uLevel, m=vec3(1.,.6,.3)*1.7, b=HOT*1.5, c=HOT*3.4, d=vec3(1.,.42,.14)*6.;
  vec3 o=mix(b,c,smoothstep(.3,.9,h)); o=mix(o,d,smoothstep(.93,1.,h));
  return h<.12 ? mix(a,m,smoothstep(0.,.12,h)) : mix(m,o,smoothstep(.12,.3,h)); }
float heatOf(float idx){ return clamp(uHeatOn*exp(-max(uN-log2(idx+1.),0.)*uHeatK)+uEmber*step(idx,.5),0.,1.); }
// mean emission of the lit cells inside a footprint: a few jittered taps, so blurred reflections blur their colour too
vec3 litMean(vec2 p,vec2 f,float jit){ vec3 acc=vec3(0.); float w=0.;
  for(int i=0;i<5;i++){ vec2 o=vec2(fract(jit*7.31+float(i)*.618)-.5,(float(i)+jit)*.2-.5);
    float idx=mortonIdx(floor(p+o*f)); if(idx<uCount){ acc+=ramp(heatOf(idx)); w+=1.; } }
  if(w<.5){ float idx=mortonIdx(clamp(floor(p),vec2(0.),uBox.xy-1.)); return ramp(heatOf(min(idx,uCount-1.))); }
  return acc/w; }
float edgeRev(float s,float head,float sw,float g){ return smoothstep(head+sw,head-sw,s)*(1.+3.*exp(-abs(s-head)/(6.*sw))*step(g,.995)); }

// radiance of the wall at pw. fp: size of one pixel on the wall, f: the filter footprint (pixel, plus blur for reflections)
vec3 wallFn(vec2 pw, float fp, vec2 f, float jit){
  f=max(f,vec2(1e-3)); float fm=max(f.x,f.y);
  vec2 p=vec2(pw.x,pw.y-SK);
  // light spilling from the lit block onto the wall around it
  vec2 dd=max(max(-p,p-uBox.xy),0.); float dl2=dot(dd,dd);
  float Ew=uBox.w*(1.+1.5*uSmall)/(1.+dl2/(uBox.z*uBox.z));
  vec3 Lw=uGlow*Ew;
  // cool wash from the light slots overhead: brighter high on the wall, scalloped under each slot
  float wash=(.62+.38*clamp(pw.y/HY,0.,1.))*(.8+.2*cos((pw.x-64.)*.0245437));
  vec3 amb=COOL*.017*wash;
  vec2 ci=floor(p), lp=p-ci-.5;
  float mv=1.+.12*(hash12(floor(p/16.)+7.3)-.5)*smoothstep(9.,3.,fm)+.12*(hash12(floor(p/4.)+1.9)-.5)*smoothstep(2.4,.8,fm);
  float k=smoothstep(.2,.5,fm);
  vec3 col=vec3(0.);
  // filled-area picture: exact coverage, so the block keeps its shape and level when cells are smaller than a pixel
  if(k>0.){ float cov=litCov(p,f); col=Lw*.05+amb*.6*mv; if(cov>0.) col=mix(col,litMean(p,f,jit)*uIgnite*mv,cov); }
  if(k<1.){
    // cell by cell: a rounded lens over an emitter, dark smoked glass when off
    float idx=mortonIdx(ci);
    vec2 q=abs(lp)-(.36-.07); float d=length(max(q,0.))+min(max(q.x,q.y),0.)-.07;
    float aa=fm*.75+.003, body=smoothstep(aa,-aa,d);
    float on=clamp((uCount-.5-idx)*4.,0.,1.);      // lit once the count, rounded, includes it
    float cv=hash12(ci+3.7);
    float prof=(.5+.5*exp(-dot(lp,lp)*18.))*(1.-.4*smoothstep(-.1,0.,d))*(.9+.2*cv)*(1.+.045*sin(uT*(2.+4.*cv)+cv*50.));   // each emitter breathes a little
    vec3 lit=ramp(heatOf(idx))*uIgnite*mv*prof*3.4;
    vec2 toL=clamp(p,vec2(0.),uBox.xy)-p; toL/=max(length(toL),1e-3);
    float edge=smoothstep(-.14,-.03,d)*body;
    vec2 nb=lp/max(length(lp),1e-3);
    vec3 glass=Lw*(.02+.022*cv)+amb*mv*(.5+.55*cv)+uGlow*Ew*edge*max(dot(nb,toL),0.)*.8+COOL*wash*edge*max(nb.y,0.)*.03;
    col=mix(mix(Lw*.007+amb*.1,mix(glass,lit,on),body),col,k);
  }
  // module seams every 16 cells, panel joints every 128: both sit in the gaps between cells
  float s16=min(lineCov(p.x,f.x,16.,.3)+lineCov(p.y,f.y,16.,.3),1.);
  float s128=min(lineCov(p.x,f.x,128.,.34)+lineCov(p.y,f.y,128.,.34),1.);
  col*=(1.-.6*s16)*(1.-.85*s128);
  float lum=max(col.r,max(col.g,col.b));
  float jw=max(.2,.4*uLine*fp);        // panel joints keep a hairline of light however far the camera is
  col+=COOL*wash*(.012*lineCov(p.y-.08,f.y,16.,.1)+.026*lineCov(p.y-.08,f.y,128.,jw)+.018*lineCov(p.x-.08,f.x,128.,jw))*smoothstep(.2,.02,lum);
  // above the cell field a concrete lintel, below it a metal kick plate
  float inF=seg(p.y,0.,FY-SK,f.y);
  if(inF<1.){
    vec3 conc=(Lw*.03+amb*1.2)*(.6+.8*fbm(pw*.03))*(1.-.5*min(lineCov(pw.x,f.x,64.,.7),1.));
    vec3 skirt=Lw*.03+amb*.3+COOL*.03*seg(pw.y,.36,.5,f.y);
    col=mix(p.y<8.?skirt:conc,col,inF);
  }
  // outlines of the next doublings, drawn from the shared corner round both sides. At least 1.4 screen pixels wide.
  float neu=0., hot=0., hw=max(.5,.72*uLine*fp);
  for(int i=0;i<4;i++){ float g=uOutP[i]; if(g<=0.) continue;
    vec2 S=i==0?vec2(256.,225.):i==1?vec2(512.,225.):i==2?vec2(512.,450.):vec2(696.,450.);
    if(p.x>S.x+hw+f.x||p.y>S.y+hw+f.y||p.x<-hw-f.x||p.y<-hw-f.y) continue;
    float lx=seg(p.x,-hw,hw,f.x), rx=seg(p.x,S.x-hw,S.x+hw,f.x), by=seg(p.y,-hw,hw,f.y), ty=seg(p.y,S.y-hw,S.y+hw,f.y);
    float inx=seg(p.x,-hw,S.x+hw,f.x), iny=seg(p.y,-hw,S.y+hw,f.y);
    float sw=max(2.5*fm,1.5), head=g*(S.x+S.y+2.*sw)-sw;
    float cx=clamp(p.x,0.,S.x), cy=clamp(p.y,0.,S.y);
    float v=max(max(lx*iny*edgeRev(cy,head,sw,g), ty*inx*edgeRev(S.y+cx,head,sw,g)), max(by*inx*edgeRev(cx,head,sw,g), rx*iny*edgeRev(S.x+cy,head,sw,g)));
    if(i==3) hot=v; else neu=max(neu,v);
  }
  col+=vec3(.78,.86,1.)*.85*neu*(1.-min(hot,1.))+HOT*2.6*hot;
  if(uHotFill>0.) col+=HOT*uHotFill*seg(p.x,0.,696.,f.x)*seg(p.y,0.,450.,f.y);
  return col;
}

float glowInt(vec3 ro,vec3 rd,float ta,float tb,vec3 L,float r){ vec3 oc=ro-L; float b=dot(oc,rd), h=sqrt(max(dot(oc,oc)+r*r-b*b,1e-4)); return (atan((tb+b)/h)-atan((ta+b)/h))/h; }
// light from the block on a far surface, as a soft point
float blockE(vec3 p,vec3 n){ vec3 v=vec3(uBox.x*.5,uBox.y*.5,0.)-p; float A=uBox.x*uBox.y, d2=dot(v,v)+A*.4; return A*max(dot(n,v),0.)*max(p.z,0.)/(3.1416*d2*d2); }

void main(){
  vec2 ndc=vUv*2.-1.; vec4 v4=uIP*vec4(ndc,1.,1.); vec3 rd=normalize(mat3(uCW)*(v4.xyz/v4.w)), ro=uCam;
  // the room unfolded through its floor: the mirror image of wall and ceiling hangs below y = 0
  float tW=rd.z<0.?-ro.z/rd.z:1e9;
  float tC=rd.y>0.?(HY-ro.y)/rd.y:(-HY-ro.y)/min(rd.y,-1e-6);
  float tS=rd.x<0.?(-XL-ro.x)/min(rd.x,-1e-6):(XR-ro.x)/max(rd.x,1e-6);
  float tF=rd.y<0.?-ro.y/rd.y:1e9;
  float t=min(tW,min(tC,tS)); vec3 hp=ro+rd*t;
  float below=step(tF,t), t1=min(t,tF), t2=max(t-tF,0.);
  float cosv=abs(rd.y), Fr=(.04+.96*pow(1.-cosv,5.))*.5;
  float jit=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  float fp=t*uPx/max(-rd.z,.25);
  float direct=t==tW ? clamp(hp.y/fp+.5,0.,1.) : 1.-below;     // 1 on the wall itself, 0 in its mirror image; soft across the join
  // the floor where the ray meets it: patchy polish, a slight unevenness, slab joints
  vec3 q=ro+rd*tF; float fx=tF*uPx, fz=fx/max(cosv,.03), rv=.5, rough=0., jn=0.; vec2 wob=vec2(0.);
  if(direct<1.){
    rv=(.5*vnoise(q.xz*.031+4.)+.25*vnoise(q.xz*.063+21.)+.125*vnoise(q.xz*.127+13.))/.875;
    rough=.012+.03*rv+.008*vnoise(q.xz*.9+11.)*smoothstep(1.5,.2,fz);
    wob=(vec2(vnoise(q.xz*.11+3.),vnoise(q.xz*.11+19.))-.5)*.0022+(vec2(vnoise(q.xz*.013+7.),vnoise(q.xz*.013+31.))-.5)*.003;
    jn=min(lineCov(q.x,fx,64.,.5)+lineCov(q.z,fz,64.,.5),1.);
  }
  vec3 col;
  if(t==tW){
    vec2 wp=vec2(hp.x,abs(hp.y))+(1.-direct)*wob*t2;
    col=wallFn(wp,fp,vec2(fp)+(1.-direct)*rough*t2*vec2(.5,4.),jit);
  } else if(t==tC){
    // ceiling: long ribs running to the wall, cross ribs, and thin cool light slots near the wall
    vec2 c=hp.xz; float f=t*uPx/max(cosv,.04), fzc=f/max(cosv,.04);
    float rib=min(lineCov(c.x,f,128.,16.)+lineCov(c.y,fzc,192.,18.),1.);
    float slot=lineCov(c.x-64.,f,256.,4.)*seg(c.y,30.,300.,max(fzc,1e-3));   // wall-washer slots: they stop short of the camera
    vec3 n=vec3(0.,-1.,0.); vec3 pc=vec3(hp.x,HY,hp.z);
    col=(uGlow*blockE(pc,n)*.06+COOL*.006)*(.6+.6*vnoise(c*.02))*(1.-.65*rib)+COOL*slot*.16*uSlots;
  } else {
    // side walls: concrete with pilasters
    float f=t*uPx/max(abs(rd.x),.04);
    float pil=min(lineCov(hp.z,f,160.,22.),1.);
    vec3 n=vec3(hp.x<0.?1.:-1.,0.,0.); vec3 ps=vec3(hp.x,abs(hp.y),hp.z);
    col=(uGlow*blockE(ps,n)*.05+COOL*(.003+.012*abs(hp.y)/HY))*(.6+.6*vnoise(vec2(hp.z,hp.y)*.02))*(1.+.7*pil);
  }
  if(direct<1.){
    // floor: dark polished stone. Diffuse light from the block as a strip on the wall, then the mirror on top
    float z=max(q.z,0.), bw=uBox.x, bh=uBox.y;
    float Ev=.5*(1.-z/sqrt(z*z+bh*bh+1e-4)), zz=z+.1*bh+.05;
    float Eh=max((atan((bw-q.x)/zz)+atan(q.x/zz))/3.1416,0.);
    float fleck=smoothstep(.62,.9,vnoise(q.xz*5.3))*smoothstep(.7,.15,fz)+.5*smoothstep(.6,.9,vnoise(q.xz*.7+5.))*smoothstep(5.,1.,fz);
    float al=.07*(.7+.6*rv)*(1.+1.4*fleck)*(1.-.55*jn);
    vec3 fl=uGlow*Ev*Eh*al*(1.+8.*uSmall)+COOL*.0058*(.5+rv)*(1.+1.2*fleck)*(1.-.5*jn);
    col=mix(col*Fr*(1.-.4*jn)+fl,col,direct);
  }
  // haze: the block's light scattered along the ray (closed form for a soft point), seen again in the floor
  float g=glowInt(ro,rd,0.,t1,uLp.xyz,uLp.w)+below*Fr*glowInt(ro,rd,tF,t,uLp.xyz*vec3(1.,-1.,1.),uLp.w);
  float fog=1.-exp(-t*.00045);
  col=col*exp(-t*.00006)+FOGC*fog*(1.+1.5*smoothstep(0.,HY,abs(hp.y)))+uGlow*uHazeK*g;
  gl_FragColor=vec4(max(col,0.),1.);
}`;

export const DUST_VERT = /* glsl */`
attribute vec4 aSeed;
uniform float uT, uPxS; uniform vec4 uLp; uniform vec3 uGlow; uniform float uPow;
varying vec3 vC;
void main(){
  // scale-free dust: every distance from the first cell has its own motes, so there is always some near the lens
  float r=exp(mix(log(2.5),log(5200.),aSeed.w));
  vec3 p=vec3(aSeed.x*3.2-1.5,aSeed.y*1.05+.02,aSeed.z*1.7+.03)*r;
  p+=r*.06*vec3(sin(uT*.11+aSeed.w*50.),sin(uT*.08+aSeed.x*40.)*.5,cos(uT*.09+aSeed.y*30.));
  p.y=abs(p.y);
  vec4 mv=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv;
  float dist=max(-mv.z,1e-3), sz=r*.005*uPxS/dist;
  float inside=step(-512.,p.x)*step(p.x,1216.)*step(p.y,576.)*step(0.,p.z);
  float fade=smoothstep(r*.12,r*.45,dist)*inside;
  gl_PointSize=clamp(sz,1.,5.);
  vec3 v=p-uLp.xyz; float I=uPow/(dot(v,v)+uLp.w*uLp.w);
  vC=(uGlow*I+vec3(.6,.76,1.)*.006)*min(1.,sz*sz)*fade*(.3+.7*aSeed.x);
}`;
export const DUST_FRAG = /* glsl */`
precision highp float; varying vec3 vC;
void main(){ float d=length(gl_PointCoord-.5); float a=smoothstep(.5,.1,d); gl_FragColor=vec4(vC*a,1.); }`;
