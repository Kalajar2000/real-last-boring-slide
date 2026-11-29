// title: the counter's pen trace. Each rod pull lifts the line, it levels off, and the last pull never levels off.
import { CONTENT } from '../content.js';
import { ss, ease } from '../engine/kit.js';

export default {
  id: 'title', title: 'Going Critical', enterWith: 'fade',
  grade: { bloom: 0.9, halation: 0.35, vignette: 0.5, grain: 0.05, contrast: 1.08 },
  beats: [{ ...CONTENT.title[0], delay: 0.3, dur: 5.5, hold: 3 }],
  create(ctx) {
    const P = ctx.pass(/* glsl */`
      uniform float uP,uT,uAsp,uPortrait;
      // the trace: five pulls that level off, then one that does not
      float trace(float x){ float y=.0; for(int i=0;i<5;i++){ float x0=.06+float(i)*.135; y+=(.018+.012*float(i))*(1.-exp(-max(x-x0,0.)/.03)); }
        y+=.0016*(exp(max(x-.74,0.)/.052)-1.); return y; }
      void main(){
        vec2 uv=vUv; vec2 q=vec2(uv.x,(uv.y-.2)/.78);
        if(uPortrait>.5) q=vec2(uv.x,(uv.y-.52)/.4);
        vec3 c=vec3(.0028,.0024,.002);
        // chart paper: faint ruled grid, drifting like paper under the pen
        vec2 g=vec2(uv.x*uAsp,uv.y)*vec2(22.,22.)+vec2(uT*.35,0.);
        vec2 gl=abs(fract(g)-.5); float grid=smoothstep(.485,.5,max(gl.x,gl.y)); vec2 g5=abs(fract(g/5.)-.5); float major=smoothstep(.494,.5,max(g5.x,g5.y));
        c+=vec3(.9,.8,.7)*(.0035*grid+.008*major)*smoothstep(1.2,.2,length(uv-.5));
        float x=q.x, head=uP*1.08;
        float y=trace(x), dy=(trace(x+.002)-y)/.002;
        float d=abs(q.y-y)/sqrt(1.+dy*dy*.6);
        float on=step(x,head)*smoothstep(0.,.02,x);
        float core=smoothstep(.0045,.0008,d), glow=exp(-d*55.)*.5+exp(-d*14.)*.12;
        vec3 ink=mix(vec3(1.,.45,.2),HOT,smoothstep(.0,.5,q.y));
        c+=ink*(core*2.6+glow)*on*(1.+2.5*smoothstep(.72,1.,x));
        // the pen head
        vec2 hp=vec2(head,trace(head)); float hd=length((q-hp)*vec2(uAsp,1.));
        c+=vec3(1.,.8,.6)*exp(-hd*90.)*3.*step(head,1.02)*step(.01,uP);
        // "1" line: where it stops levelling off
        float kline=smoothstep(.0022,.0006,abs(q.y-trace(.74)-.004))*step(.5,fract(uv.x*uAsp*26.))*.05;
        c+=vec3(1.,.9,.8)*kline*smoothstep(.55,.8,uP);
        gl_FragColor=vec4(c,1.);
      }`, { uP: 0, uT: 0, uAsp: 1.78, uPortrait: 0 });
    return {
      update(s) { P.u.uP.value = ease.inOut(s.p[0]) * ss(0, 0.4, s.enter); P.u.uT.value = s.t; P.u.uAsp.value = s.aspect; P.u.uPortrait.value = s.portrait ? 1 : 0;
        ctx.audio.set({ geiger: 2 + 60 * Math.pow(s.p[0], 4), hum: 0.15 + 0.5 * s.p[0] }); },
      render(target) { P.render(target); },
    };
  },
};
