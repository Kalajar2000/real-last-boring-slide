// trtest: a throwaway bright test card for judging transitions. Not part of the talk.
export default {
  id: 'trtest', title: 'Transition test', enterWith: 'fade',
  grade: { bloom: 0.5, vignette: 0.3 },
  beats: [{ kicker: 'Transition test', head: 'Bright test card.', body: 'Colour fields, a grid, fine lines and a few bright spots.', chip: null, dur: 2, hold: 3 }],
  create(ctx) {
    const P = ctx.pass(/* glsl */`
      uniform float uT,uAsp;
      vec3 pal(float t){ return .5+.5*cos(6.2832*(t+vec3(0.,.33,.67))); }
      void main(){
        vec2 uv=vUv; vec2 q=(uv-.5)*vec2(uAsp,1.); float r=length(q);
        // big colour fields
        vec3 c=pal(uv.x*.85+uv.y*.4+.05*sin(uT*.4));
        c=mix(c,pal(r*1.3+.55),.35);
        c=toLin(c)*.8+.03;
        // checker and grid lines
        vec2 g=q*10.; vec2 f=abs(fract(g)-.5);
        c*=mix(.62,1.,mod(floor(g.x)+floor(g.y),2.));
        c=mix(c,vec3(.01),smoothstep(.465,.49,max(f.x,f.y)));
        // rings round the middle
        float ring=1.-smoothstep(0.,.06,abs(fract(r*7.-uT*.05)-.5)-.4);
        c=mix(c,vec3(.9,.86,.8),ring*.55*(1.-smoothstep(.2,.62,r)));
        // a band of fine vertical lines and a band of diagonal hatch
        float fine=step(.5,fract(uv.x*uAsp*90.));
        c=mix(c,vec3(.85*fine+.02),step(abs(uv.y-.82),.035));
        float hatch=step(.5,fract((q.x+q.y)*38.));
        c=mix(c,mix(vec3(.02,.03,.05),vec3(.2,.6,.9),hatch),step(abs(uv.y-.16),.03));
        // a few spots bright enough to bloom
        vec2 cell=floor(q*2.5+.5), dq=q*2.5+.5-cell-.5;
        float spot=(1.-smoothstep(.07,.09,length(dq)))*step(.55,hash12(cell+3.));
        c=mix(c,vec3(5.,4.2,3.4),spot);
        gl_FragColor=vec4(c,1.);
      }`, { uT: 0, uAsp: 1.78 });
    return {
      update(s) { P.u.uT.value = s.t; P.u.uAsp.value = s.aspect; },
      render(target) { P.render(target); },
    };
  },
};
