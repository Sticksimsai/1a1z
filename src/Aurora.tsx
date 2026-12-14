import { useEffect, useRef } from 'react';

const FRAG = `precision highp float; uniform vec2 r; uniform float t; uniform vec2 m; uniform float k;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1.,0.)),f.x),mix(h(i+vec2(0.,1.)),h(i+vec2(1.,1.)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n(p);p=p*2.02+vec2(1.7,9.2);a*=.5;}return s;}
void main(){vec2 p=(gl_FragCoord.xy-.5*r)/r.y; float tt=t*.055;
 vec2 q=vec2(fbm(p*1.1+vec2(tt,0.)),fbm(p*1.1+vec2(5.2,tt*1.3)));
 vec2 w=p+.95*q+m*.1; float al=w.x*.86+w.y*.5, ac=-w.x*.5+w.y*.86;
 float fl=fbm(vec2(al*.55-tt*1.6,ac*6.5));
 float env=smoothstep(.34,.7,fbm(vec2(al*.45+tt*.8,ac*1.25+3.)));
 float glow=smoothstep(.3,.9,fbm(vec2(al*.3-tt,ac*.8+7.)));
 vec3 c1=vec3(1.,.40,.08),c2=vec3(.96,.16,.42),c3=vec3(.20,.16,.95);
 vec3 col=mix(c1,c2,smoothstep(.3,.75,q.x)); col=mix(col,c3,smoothstep(.5,.9,q.y)*.9);
 float v=pow(fl,2.2)*env*5.2+glow*env*.5;
 float mask=mix(1.,smoothstep(.02,.62,length(p*vec2(.7,1.35)-vec2(0.,.08))),k);
 col*=v*mask; col+=(h(gl_FragCoord.xy+t)-.5)*.035;
 gl_FragColor=vec4(col,1.);}`;

/** Slow ribbons of ember-coloured light. `hole` keeps the centre dark so a headline stays readable. */
export default function Aurora({ hole = 1, className = '' }: { hole?: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current; if (!cv) return; const gl = cv.getContext('webgl', { antialias: false, alpha: false }); if (!gl) { cv.classList.add('nogl'); return; }
    const mk = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const pr = gl.createProgram()!; gl.attachShader(pr, mk(gl.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}')); gl.attachShader(pr, mk(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { cv.classList.add('nogl'); return; } gl.useProgram(pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(pr, 'a'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const uR = gl.getUniformLocation(pr, 'r'), uT = gl.getUniformLocation(pr, 't'), uM = gl.getUniformLocation(pr, 'm'), uK = gl.getUniformLocation(pr, 'k');
    let raf = 0, live = true, mx = 0, my = 0, tx = 0, ty = 0; const t0 = performance.now() - Math.random() * 60000;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const size = () => { const s = 0.5; cv.width = Math.max(2, cv.clientWidth * s); cv.height = Math.max(2, cv.clientHeight * s); gl.viewport(0, 0, cv.width, cv.height); };
    const draw = () => { mx += (tx - mx) * 0.03; my += (ty - my) * 0.03; gl.uniform2f(uR, cv.width, cv.height); gl.uniform1f(uT, (performance.now() - t0) / 1000); gl.uniform2f(uM, mx, my); gl.uniform1f(uK, hole); gl.drawArrays(gl.TRIANGLES, 0, 3); if (live && !still) raf = requestAnimationFrame(draw); };
    const move = (e: PointerEvent) => { tx = e.clientX / innerWidth - 0.5; ty = 0.5 - e.clientY / innerHeight; };
    const io = new IntersectionObserver(([e]) => { live = e.isIntersecting; cancelAnimationFrame(raf); if (live) raf = requestAnimationFrame(draw); }); io.observe(cv);
    size(); draw(); addEventListener('resize', size); addEventListener('pointermove', move, { passive: true });
    return () => { live = false; cancelAnimationFrame(raf); io.disconnect(); removeEventListener('resize', size); removeEventListener('pointermove', move); };
  }, [hole]);
  return <canvas ref={ref} className={`aurora ${className}`} aria-hidden="true" />;
}
