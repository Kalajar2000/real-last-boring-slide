// Transitions between worlds. Each one gets the outgoing frame (A) and the incoming frame (B) as textures and draws the mix.
// Contract:  name: { dur: seconds, create(ctx) { return { render({ A, B, p, out, time, aspect, w, h }) {} } } }
// A, B, out are render targets holding linear, unclamped colour. p runs 0..1. `fade` is built into the engine.
//
// Every transition here is a pure function of p (no feedback buffers), so it can be frozen, sped up or seeked.
// At p = 0 each one returns A untouched and at p = 1 B untouched: every effect term carries an envelope that is exactly 0 at the ends.
// Nothing is clamped or tone mapped. Hot edges go well above 1 so the finishing pass blooms them.
// Budget: one or two full-screen passes, at most 24 texture reads per pixel (push and whip use two passes and one shared scratch buffer).
// Sizes come from `aspect` and `res`, so the look holds from a phone held upright to a wide desktop.

const HEAD = /* glsl */`
uniform sampler2D tA,tB,tT; uniform float p,time,aspect; uniform vec2 res;
float ign(vec2 c){ return fract(52.9829189*fract(dot(c,vec2(.06711056,.00583715)))); }   // per-pixel dither for blur taps
vec2 mir(vec2 u){ return 1.-abs(1.-mod(u,2.)); }                                         // mirror instead of smearing the edge texel
float sat(float x){ return clamp(x,0.,1.); }
vec2 focus(){ return mix(vec2(.5,.69),vec2(.63,.53),smoothstep(.8,1.25,aspect)); }       // where subjects sit: right of centre, or the upper half on a phone
`;

// one shared scratch buffer for the two-pass transitions (only one transition runs at a time)
let scratch = null;
function make(dur, ...frags) {
  return { dur, create(ctx) {
    const passes = frags.map(f => ctx.pass(HEAD + f, { tA: null, tB: null, tT: null, p: 0, time: 0, aspect: 1, res: new ctx.THREE.Vector2(1, 1) }));
    return { render({ A, B, p, out, time, aspect, w, h }) {
      w = w || A.width; h = h || A.height;
      if (passes.length > 1 && (!scratch || scratch.width !== w || scratch.height !== h)) { if (scratch) scratch.dispose(); scratch = ctx.target({ w, h, depth: false }); }
      passes.forEach((f, i) => { const u = f.u, last = i === passes.length - 1;
        u.tA.value = A.texture; u.tB.value = B.texture; u.tT.value = i ? scratch.texture : null;
        u.p.value = Math.min(1, Math.max(0, p)); u.time.value = time || 0; u.aspect.value = aspect || w / h; u.res.value.set(w, h);
        f.render(last ? out : scratch); });
    } };
  } };
}

/* ---------- scan: the picture collapses to an oscilloscope trace, the beam flies back and draws B line by line ---------- */
const SCAN = /* glsl */`
void main(){
  vec2 uv=vUv; float py=1./res.y, lw=max(1.4*py,.0024);
  float env=1.-smoothstep(.9,1.,p);
  // A is squeezed toward the centre line, faster and faster
  float tc=sat(p/.24), s=1.-tc*tc, si=1./max(s,.002);
  float ady=abs(uv.y-.5), hb=.5*s;
  float spread=min(max(py*si-py,0.),1.);
  float yc=clamp(.5+(uv.y-.5)*si,spread*.5,1.-spread*.5);
  float j=ign(gl_FragCoord.xy)-.5;
  vec3 a=vec3(0.);
  for(int i=0;i<8;i++){ float t=(float(i)+.5+j)/8.-.5; a+=texture2D(tA,vec2(uv.x,yc+t*spread)).rgb; }
  a*=.125;
  float inBand=1.-smoothstep(hb,hb+lw,ady);
  float gain=pow(max(s,.02),-.6);
  vec3 c=a*gain*inBand*(1.-smoothstep(.24,.3,p));
  // phosphor afterglow where the picture used to be: cool, rastered, and oldest at the top and bottom
  float lines=.5+.5*cos(6.2832*uv.y*min(res.y/3.,240.));
  float pl=.24*sqrt(sat(1.-2.*ady));
  vec3 a0=texture2D(tA,uv).rgb;
  float ag=(1.-inBand)*exp(-max(p-pl,0.)/.22)*(1.-smoothstep(.5,.85,p));
  c+=vec3(.3,.72,1.)*(1.-exp(-luma(a0)*2.5))*(.14+.2*lines)*ag;
  // the beam: rests on the centre line, flies back to the top, then sweeps down
  float fly=smoothstep(.27,.34,p), sc=sat((p-.34)/.58);
  float yl=p<.34?mix(.5,1.03,fly*fly):mix(1.03,-.06,mix(sc,sc*sc*(3.-2.*sc),.25));
  float dyb=uv.y-yl;
  float core=exp(-dyb*dyb/(lw*lw));
  float halo=exp(-abs(dyb)/.012)*.1+exp(-abs(dyb)/.06)*.012;
  float bI=smoothstep(.6,1.,tc)*(1.+1.8*exp(-abs(p-.24)/.03))*env;
  vec3 beam=(vec3(1.,.8,.6)*8.*core+HOT*(5.*core+6.*halo))*bI;
  // the flyback leaves a short trail on the phosphor
  beam+=HOT*.8*exp(-max(yl-uv.y,0.)/.08)*step(uv.y,yl)*step(.5,uv.y)*fly*(1.-fly)*4.;
  // B is drawn behind the beam; fresh lines are brighter and still show their raster
  float on=step(.34,p);
  float drawn=on*smoothstep(yl,yl+lw,uv.y);
  float fresh=exp(-max(uv.y-yl,0.)/.07)*env;
  vec3 b=texture2D(tB,vec2(uv.x+.006*fresh*fresh*sin(uv.y*150.+p*90.),uv.y)).rgb;      // fresh lines have not quite settled
  b*=1.+fresh*(.9-1.1*lines);
  beam+=texture2D(tB,vec2(uv.x,sat(yl))).rgb*4.*core*on*env;
  float xs=fract(sc*6.5+.2), dxs=(uv.x-xs)*aspect;
  beam+=(vec3(1.,.9,.8)*16.*exp(-dxs*dxs/.0012-dyb*dyb/(lw*lw*2.))+HOT*2.*exp(-length(vec2(dxs*.5,dyb))/.012))*on*bI;
  gl_FragColor=vec4(mix(c,b,drawn)+beam,1.);
}`;

/* ---------- push: a dolly through the middle of A into B ---------- */
const PUSH_COMMON = /* glsl */`
float oback(float t){ float u=t-1.; return 1.+1.9*u*u*u+.9*u*u; }                         // lands about 3% long, then settles
float pSB(){ return mix(.05,1.,oback(pow(sat((p-.34)/.6),1.2))); }                       // B's size
float pRo(float rmax){ return .47*min(aspect,1.)*min(pSB(),1.)*step(.34,p)+rmax/.55*pow(smoothstep(.67,.93,p),1.5); }   // the opening B shows through
vec2 pC(){ return vec2(.5,mix(.66,.5,smoothstep(.8,1.25,aspect))); }                       // the point we fly through: the centre, or the upper half on a phone
float pBA(){ float t=sat(p/.7); return .9*t*t/(.35+.65*t); }
float pBB(){ return .35*pow(1.-smoothstep(.34,.78,p),1.5); }
`;
const PUSH_1 = PUSH_COMMON + /* glsl */`
void main(){
  vec2 uv=vUv, c=pC(), d=uv-c; float r=length(d*vec2(aspect,1.));
  float rmax=length(max(c,1.-c)*vec2(aspect,1.));
  float j=ign(gl_FragCoord.xy);
  float Ro=pRo(rmax);
  float mB=p>.34?1.-smoothstep(Ro*.55,Ro,r):0.;
  vec3 col=vec3(0.);
  if(p<.86){
    // A rushes at us; its middle, where we are headed, goes dark
    float ta=sat(p/.7), zA=1.+9.*ta*ta*ta, bA=pBA();
    vec3 a=vec3(0.);
    for(int i=0;i<8;i++){ float t=(float(i)+j)/8.; a+=texture2D(tA,c+d/(zA*(1.+bA*t))).rgb; }
    a*=.125*(1.+1.2*ta)*(1.-smoothstep(.66,.86,p));
    float Rh=max(Ro*1.3,rmax*.75*pow(smoothstep(.1,.5,p),2.));
    a*=mix(1.,smoothstep(Rh*.3,max(Rh,1e-4),r),smoothstep(0.,.03,p));
    col=a*(1.-mB);
  }
  if(p>.34){
    // B comes out of the same point, a small round picture that grows to fill the frame
    float sB=pSB(), bB=pBB(), tb=sat((p-.34)/.66);
    vec3 b=vec3(0.);
    for(int i=0;i<8;i++){ float t=(float(i)+j)/8.; b+=texture2D(tB,mir(c+d/(sB*(1.+bB*t)))).rgb; }
    b*=.125*(1.+.35*(1.-tb)*(1.-tb));
    col+=b*mB;
  }
  float gl=smoothstep(.24,.36,p)*(1.-smoothstep(.38,.56,p));
  col+=(HOT*2.*exp(-r/(.025+Ro*.3))+vec3(1.,.8,.6)*2.5*exp(-r/(.007+Ro*.1)))*gl;
  gl_FragColor=vec4(col,1.);
}`;
const PUSH_2 = PUSH_COMMON + /* glsl */`
void main(){
  vec2 uv=vUv, c=pC(), d=uv-c; float r=length(d*vec2(aspect,1.));
  float rmax=length(max(c,1.-c)*vec2(aspect,1.)), Ro=pRo(rmax);
  float mB=p>.34?1.-smoothstep(Ro*.55,Ro,r):0.;
  float b2=mix(pBA()*(1.-smoothstep(.7,.86,p)),pBB(),mB)/8.;
  vec3 acc=vec3(0.);
  for(int i=0;i<8;i++){ float t=(float(i)+.5)/8.-.5; acc+=texture2D(tT,mir(c+d/(1.+b2*t))).rgb; }
  gl_FragColor=vec4(acc*.125,1.);
}`;

/* ---------- iris: a round aperture opens from the focus point ---------- */
const IRIS = /* glsl */`
void main(){
  vec2 uv=vUv, c=focus(), asp=vec2(aspect,1.);
  vec2 q=(uv-c)*asp; float r=length(q); vec2 dir=q/max(r,1e-5);
  float rmax=length(max(c,1.-c)*asp), aa=1.5/res.y;
  float e=mix(p*p,p*p*(3.-2.*p),.6);
  float R=(rmax+.2)*e-2.*aa;
  // eight blades: a little polygonal while stopped down, round once open
  float ang=atan(q.y,q.x), seg=6.2832/8., a8=mod(ang+p*1.4,seg)-seg*.5;
  float poly=cos(seg*.5)/cos(a8);
  float Rt=R*mix(1.,poly*1.04,.4*(1.-smoothstep(0.,.4,R/rmax)));
  float d=r-Rt;
  float envB=1.-smoothstep(.86,1.,p), env=smoothstep(0.,.06,p)*envB;
  // the edge bends both pictures like the rim of a lens, a little differently per colour
  float big=smoothstep(.04,.45,R);
  vec2 oA=dir/asp*exp(-max(d,0.)/.07)*.05*env*big;
  vec2 oB=dir/asp*exp(min(d,0.)/.06)*.035*env*big;
  vec3 ca=vec3(texture2D(tA,uv-oA*.8).r,texture2D(tA,uv-oA).g,texture2D(tA,uv-oA*1.2).b);
  vec3 cb=vec3(texture2D(tB,mir(uv+oB*.8)).r,texture2D(tB,mir(uv+oB)).g,texture2D(tB,mir(uv+oB*1.2)).b);
  ca*=1.-.55*exp(-max(d,0.)/.05)*env;
  cb*=1.+.25*exp(min(d,0.)/.05)*env;
  vec3 col=mix(ca,cb,1.-smoothstep(-aa,aa,d));
  float th=max(1.2/res.y,.0019);
  float rim=exp(-d*d/(th*th)), halo=exp(-abs(d)/.012)*(d<0.?.16:.08);
  float rI=smoothstep(0.,.1,p)*envB*(.7+.3*cos(ang-2.2));
  col+=(vec3(1.,.82,.62)*8.*rim+HOT*(8.*rim+2.2*halo))*rI;
  // the first glint, before it opens
  float gl=smoothstep(0.,.1,p)*(1.-smoothstep(.12,.32,p));
  col+=(HOT*5.*exp(-r/.03)+vec3(1.,.85,.7)*8.*exp(-r/.008)+HOT*3.*exp(-abs(q.y)/.004)*exp(-abs(q.x)/.14))*gl;
  gl_FragColor=vec4(col,1.);
}`;

/* ---------- dots: A breaks into a halftone grid, the dots shrink to points of light, and grow back as B ---------- */
const DOTS = /* glsl */`
void main(){
  vec2 uv=vUv, asp=vec2(aspect,1.), q=(uv-.5)*asp;
  float m=min(aspect,1.), rc=.5*length(asp), W=.16;
  float bell=1.-abs(2.*p-1.); bell=bell*bell*(3.-2.*bell);
  float fine=max(m/110.,3./res.y), pitch=fine*pow(m/13./fine,bell);     // fine at both ends, coarse mid-move
  mat2 rot=mat2(.896,.444,-.444,.896);                                  // a halftone screen angle
  vec2 g=rot*q/pitch, base=floor(g-.5);
  float px=1./(res.y*pitch);
  float plp=sat(p*(1.+W)-W*length(q)/rc);
  vec3 exact=plp<.5?texture2D(tA,uv).rgb:texture2D(tB,uv).rgb;
  vec3 col=vec3(0.), halo=vec3(0.); float cov=0., best=1e9;
  for(int i=0;i<4;i++){
    vec2 cc=base+vec2(float(i&1),float(i>>1))+.5;
    vec2 cq=(cc*pitch)*rot;
    vec2 cuv=cq/asp+.5;
    float cl=sat(p*(1.+W)-W*length(cq)/rc);           // the middle of the frame goes first
    float sw=smoothstep(.46,.54,cl);
    vec3 cs=vec3(0.);
    if(sw<1.) cs+=texture2D(tA,cuv).rgb*(1.-sw);
    if(sw>0.) cs+=texture2D(tB,cuv).rgb*sw;
    float h=abs(2.*cl-1.);                             // 1 at either end, 0 mid-move
    float lf=mix(.5,1.,sqrt(sat(luma(cs)*1.6)));       // halftone: bright cells keep bigger dots
    float rmin=max(.07,1.6*px);
    float rad=mix(rmin,.76,smoothstep(.1,.9,h));
    rad=max(rad*mix(1.,lf,1.-smoothstep(.7,.95,h)),rmin);
    float dist=length(g-cc);
    float cv=1.-smoothstep(rad-px,rad+px,dist);
    float pt=1.-smoothstep(.1,.5,h);
    // a separate dot is one flat colour; as dots touch they turn back into windows on the picture
    vec3 dc=mix(cs,exact,smoothstep(.34,.6,rad))*min(pow(.62/min(rad,.62),.9),6.)*(1.+.6*pt*(1.-sat(dist/rad)))+vec3(1.,.72,.5)*.3*pt;
    halo+=dc*exp(-max(dist-rad,0.)/.2)*.1*pt;
    if(cv>0.&&dist<best){ best=dist; col=dc; cov=cv; }
  }
  gl_FragColor=vec4(mix(exact,mix(halo,col,cov),smoothstep(0.,.05,min(plp,1.-plp))),1.);
}`;

/* ---------- whip: a hard pan to the right, smeared ---------- */
const WHIP_COMMON = /* glsl */`
float wE(float x){ return x<.5?16.*x*x*x*x*x:1.-16.*pow(1.-x,5.); }
float wV(float x){ return 80.*pow(min(x,1.-x),4.); }
float wO(float x){ float t=sat((x-.68)/.32), s=sin(3.14159*t); return .014*s*s*(1.-t); }   // the landing runs a little long and comes back
const float PAN=1.25, SHUT=.085;                                                           // pan length in frame widths, shutter as a share of the move
vec2 wBlur(){ float e=wE(p), v=wV(p), sn=sin(3.14159*e), cn=cos(3.14159*e); return vec2(PAN*v*SHUT,.03*2.*sn*cn*3.14159*v*SHUT); }
`;
const WHIP_1 = WHIP_COMMON + /* glsl */`
void main(){
  // like a cut hidden in a real whip pan: A pans away, B pans in, and the swap happens inside the fastest part of the smear
  vec2 uv=vUv; float e=wE(p), v=wV(p), sn=sin(3.14159*e);
  float x=PAN*(e+wO(p)), yo=.03*sn*sn;
  vec2 L=wBlur();
  float skew=(uv.y-.5)*.014*v;                      // rolling-shutter lean
  float j=ign(gl_FragCoord.xy), cut=smoothstep(.43,.57,p);
  vec3 acc=vec3(0.); float ws=0.;
  for(int i=0;i<12;i++){
    float t=(float(i)+j)/12.-.5;
    vec2 s=vec2(uv.x+x+skew+t*L.x,uv.y+yo+t*L.y);
    vec3 c=fract((float(i)*7.+.5)/12.+j*.618)<cut?texture2D(tB,mir(vec2(s.x-PAN,s.y))).rgb:texture2D(tA,mir(s)).rgb;
    float w=1.+2.*max(luma(c)-.7,0.);                // highlights streak further
    acc+=c*w; ws+=w;
  }
  gl_FragColor=vec4(acc/ws,1.);
}`;
const WHIP_2 = WHIP_COMMON + /* glsl */`
void main(){
  vec2 L=wBlur()/12.*1.5;
  vec3 acc=vec3(0.);
  for(int i=0;i<12;i++){
    float t=(float(i)+.5)/12.-.5;
    acc+=texture2D(tT,mir(vUv+t*L)).rgb*(1.+vec3(1.,0.,-1.)*t*1.6);
  }
  gl_FragColor=vec4(acc/12.,1.);
}`;

/* ---------- ripple: a shock ring from the centre, B inside it, a soft second ring behind ---------- */
const RIPPLE = /* glsl */`
float rD(float r,float R1,float R2,float w1,float a1,float a2){
  float xi=(r-R1)/w1;
  float h=xi>0.?exp(-xi*xi*5.):exp(xi*1.3)*cos(xi*4.2);          // a sharp front with a ringing tail
  float x2=(r-R2)/.13;
  return a1*h-a2*x2*exp(-x2*x2)*1.6;                             // plus one soft swell
}
float rE(float t){ t=sat(t); return t*t*(3.-2.*t); }
void main(){
  vec2 uv=vUv, asp=vec2(aspect,1.), q=(uv-.5)*asp; float r=length(q); vec2 off=q/max(r,1e-5)/asp;
  float rmax=.5*length(asp);
  float tail=1.-smoothstep(.88,1.,p), env=smoothstep(0.,.1,p)*tail;
  float R1=(rmax+.34)*rE(p/.86);
  float R2=(rmax+.34)*rE((p-.2)/.8);
  float w1=.035+.035*p;
  float a1=.055*env*(1.-.4*p), a2=.03*smoothstep(.2,.34,p)*tail;
  float D=rD(r,R1,R2,w1,a1,a2), slope=(rD(r+.004,R1,R2,w1,a1,a2)-D)/.004;
  float xi=(r-R1)/w1;
  float mB=1.-smoothstep(-.4,-.05,xi);
  vec3 col=vec3(0.);
  if(mB<1.) col+=vec3(texture2D(tA,mir(uv-off*D*.85)).r,texture2D(tA,mir(uv-off*D)).g,texture2D(tA,mir(uv-off*D*1.15)).b)*(1.-mB);
  if(mB>0.) col+=vec3(texture2D(tB,mir(uv-off*D*.85)).r,texture2D(tB,mir(uv-off*D)).g,texture2D(tB,mir(uv-off*D*1.15)).b)*mB;
  col*=clamp(1.-.5*slope,.6,1.7);                                // the bend focuses and spreads the light
  // the front catches a little light, unevenly round the ring, with a soft wake inside it
  float lit=.45+1.1*vnoise(q/max(r,1e-5)*1.7+vec2(3.+p*2.,7.));
  col+=HOT*(.3*exp(-xi*xi*30.)+.09*exp(min(xi,0.)*1.3)*step(xi,0.))*lit*env*(1.-.5*p);
  float x2=(r-R2)/.13;
  col+=HOT*1.5*a2*exp(-x2*x2*2.5)*lit;                           // the second ring is only a faint swell
  gl_FragColor=vec4(col,1.);
}`;

/* ---------- flash: the frame burns out from the focus point, holds, and B comes out of the glare ---------- */
const FLASH = /* glsl */`
void main(){
  vec2 uv=vUv, c=focus(), asp=vec2(aspect,1.), q=(uv-c)*asp; float r=length(q);
  float rmax=length(max(c,1.-c)*asp);
  // X is how hot the glare is here: about 3 reads as orange, 30 as white hot
  float u=sat(p/.46), d=sat((p-.52)/.48);
  float Xc=p<.49?28.*u*u*u:28.*(1.-d)*(1.-d)*exp(-4.*d);
  float Rg=rmax*(p<.49?.03+.4*u*u:.43+.5*d);
  float X=Xc*exp(-pow(r/Rg,.9));
  X+=exp(-abs(q.y)/(.003+.0035*sqrt(Xc)))*exp(-abs(q.x)/(.1+.02*Xc))*min(Xc,14.)*.7;      // a lens streak through the point
  float bl=.2*sat(Xc/10.), j=ign(gl_FragCoord.xy), sw=smoothstep(.45,.53,p);
  vec3 acc=vec3(0.); float ws=0.;
  for(int i=0;i<8;i++){
    vec2 s=c+(uv-c)*(1.-bl*(float(i)+j)/8.);                 // the picture streams away from the light
    vec3 k=vec3(0.);
    if(sw<1.) k+=texture2D(tA,s).rgb*(1.-sw);
    if(sw>0.) k+=texture2D(tB,s).rgb*sw;
    float w=1.+2.*max(luma(k)-.6,0.);
    acc+=k*w; ws+=w;
  }
  gl_FragColor=vec4(acc/ws*(1.+.6*X)*exp(-X/1.8)+HOT*X+vec3(1.,.8,.5)*max(X-10.,0.)*.5,1.);    // the picture overexposes, then the glare swallows it
}`;

/* ---------- ember: A cools to ash, cracks into flakes with glowing edges, and the flakes fall away ---------- */
const EMBER = /* glsl */`
const float EL=.24, ED=.05, KF=4.2;     // a flake's fall and how long its cracks take to open, in units of p; how far it falls, in cells
vec2 eSite(vec2 id){ return id+.5+(hash22(id)-.5)*.7; }
float eRel(vec2 id,float rows){        // when a cell lets go: low and patchy first
  float n=.5+.25*sin(id.x*.37+1.3*sin(id.y*.21))+.25*sin(id.y*.31+1.7*sin(id.x*.17+2.));
  return .24+.48*sat(.5*n+.32*(id.y/rows)+.18*hash12(id+7.3));
}
float eEdge(vec2 x,vec2 id){           // distance from x to the border of id's cell, positive inside
  vec2 s0=eSite(id); float m=9.;
  for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ if(i==0&&j==0) continue;
    vec2 s1=eSite(id+vec2(float(i),float(j)));
    m=min(m,dot(.5*(s0+s1)-x,normalize(s1-s0))); }
  return m;
}
void main(){
  vec2 uv=vUv, asp=vec2(aspect,1.); float cs=sqrt(aspect)/34., rows=1./cs;
  vec2 g=uv*asp/cs, ig=floor(g);
  float hit=0., edge=9., glow=0., tauH=-1., shade=1., vein=0., heat=0.; vec2 uvo=uv;
  // flakes already falling, from this cell and the rows above it
  for(int k=0;k<6;k++) for(int s=-1;s<=1;s++){
    if(hit>.5) continue;
    vec2 id=ig+vec2(float(s),float(k));
    float tau=p-eRel(id,rows);
    if(tau<=0.||tau>=EL) continue;
    float f=tau/EL; vec2 rn=hash22(id+19.7), s0=eSite(id);
    vec2 l=g-s0-vec2((rn.x-.5)*.9*f,-KF*f*f);
    if(dot(l,l)>1.2) continue;
    float an=(rn.y-.5)*6.*f, ca=cos(an), sa=sin(an);
    l=vec2(ca*l.x+sa*l.y,-sa*l.x+ca*l.y);
    float e=eEdge(s0+l,id)-.05-.6*f*f*f;                     // it crumbles from its edges as it falls
    float ht=.2+1.8*rn.x*rn.x*rn.x;                             // a few flakes are still hot, most are nearly out
    if(e>0.){ hit=1.; edge=e; tauH=tau; uvo=(s0+l)*cs/asp; shade=.7+.6*rn.x; heat=ht; }
    else glow=max(glow,exp(e/.07)*(1.-smoothstep(0.,.5,f))*ht);
  }
  // the cell this pixel rests in, if it has not let go yet
  if(hit<.5){
    vec2 id0=ig; float md=9.;
    for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ vec2 id=ig+vec2(float(i),float(j)), dd=eSite(id)-g; float d2=dot(dd,dd); if(d2<md){ md=d2; id0=id; } }
    float tau0=p-eRel(id0,rows);
    if(tau0<=0.){
      float open=smoothstep(-ED,0.,tau0), e=eEdge(g,id0);            // cracks open along the cell borders
      float rx=hash22(id0+19.7).x, ht=.2+1.8*rx*rx*rx;
      vein=exp(-e/.022);
      if(tau0<=-ED||e>.05*open){ hit=1.; edge=tau0<=-ED?9.:e-.05*open; tauH=tau0; shade=mix(1.,.7+.6*rx,open); heat=ht; }
      else glow=max(glow,exp((e-.05*open)/.07)*open*ht);
    }
  }
  vec3 col=texture2D(tB,uv).rgb+HOT*1.5*glow;
  if(hit>.5){
    vec3 a=texture2D(tA,uvo).rgb; float la=max(luma(a),0.); vec2 uq=uvo*asp;
    float n1=fbm(uq*34.);
    vec3 ash=vec3(.6,.59,.58)*(pow(la,.8)*mix(.35,.95,n1)+.065*(.3+.7*n1))*shade;
    vec3 c=mix(a,ash,smoothstep(.02,.3,p));
    // the last heat sits in fine veins where it will crack, in patches that drift and die down
    float patchy=smoothstep(.5,.85,vnoise(uq*4.5+vec2(time*.12,0.)))*smoothstep(.55,.85,vnoise(uq*2.4/cs+vec2(0.,time*.5)));
    c+=HOT*(.6+4.*la)*vein*patchy*3.*smoothstep(.03,.25,p)*(1.-.5*smoothstep(.25,.45,p));
    float rimE=tauH>0.?1.-smoothstep(0.,.5*EL,tauH):smoothstep(-ED,0.,tauH);
    c+=(HOT*4.*exp(-edge/.05)+vec3(1.,.7,.4)*2.5*exp(-edge/.018))*rimE*heat;
    c*=1.-.55*sat(tauH/EL);
    col=mix(col,c,smoothstep(0.,1.5/(res.y*cs),edge));
  }
  gl_FragColor=vec4(col,1.);
}`;

/* ---------- burn: a ragged front with a thin hot edge and a char band eats A ---------- */
const BURN = /* glsl */`
void main(){
  vec2 uv=vUv, asp=vec2(aspect,1.), q=uv*asp, o=vec2(.32,.42);
  float dist=length(q-o*asp)/length(max(o,1.-o)*asp);
  float f=dist*.5+fbm(q*2.6+vec2(3.1,7.7))*.5+(fbm(q*11.+vec2(1.7,4.2))-.5)*.07;
  // the front climbs through the field; the first and last tenth also sweep up any stragglers, so both ends are clean
  float x=f-mix(.1,.9,mix(p,p*p*(3.-2.*p),.5))+1.-smoothstep(0.,.1,p)-smoothstep(.9,1.,p);
  float sd=x/max(length(vec2(dFdx(f),dFdy(f)))*res.y,1e-3);      // rough distance to the front, in frame heights
  float env=smoothstep(0.,.06,p)*(1.-smoothstep(.94,1.,p));
  // heat shimmer near the front
  float hz=exp(-abs(x)/.12)*env;
  vec2 wob=(vec2(vnoise(q*14.+vec2(0.,time*3.)),vnoise(q*14.+vec2(31.,-time*3.)))-.5)*.012*hz/asp;
  vec3 a=texture2D(tA,uv+wob).rgb, b=texture2D(tB,uv+wob*.6).rgb;
  // A browns, then chars black as the front nears
  float ch=(1.-smoothstep(0.,.1,x+.03*(fbm(q*40.)-.5)))*smoothstep(0.,.04,p);
  vec3 ac=a*mix(vec3(1.),vec3(.85,.5,.28),smoothstep(0.,.45,ch))*mix(1.,.025,pow(ch,1.5));
  // B just behind the front is still sooty
  vec3 bc=b*(1.-.7*exp(min(x,0.)/.06)*env);
  vec3 col=mix(bc,ac,smoothstep(-.5,.5,sd*res.y));
  // the edge glows unevenly along its length: bright runs, nearly dead runs
  float fl=.25+1.6*pow(vnoise(q*16.+time*1.6),2.);
  float ew=max(1.2/res.y,.0022), edge=exp(-sd*sd/(ew*ew));
  col+=(vec3(1.,.7,.4)*1.2*edge*fl+HOT*(4.5*edge+(sd>0.?.8*exp(-sd/.01)*(1.-smoothstep(.02,.12,x)):.35*exp(sd/.02))))*fl*env;
  gl_FragColor=vec4(col,1.);
}`;

export const TRANSITIONS = {
  scan: make(1.6, SCAN),
  push: make(2.0, PUSH_1, PUSH_2),
  iris: make(1.8, IRIS),
  dots: make(2.2, DOTS),
  whip: make(1.0, WHIP_1, WHIP_2),
  ripple: make(2.0, RIPPLE),
  flash: make(1.6, FLASH),
  ember: make(2.4, EMBER),
  burn: make(2.2, BURN),
};
