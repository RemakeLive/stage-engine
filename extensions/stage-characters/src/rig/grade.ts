// Fixed final-pass presets adapted from Stage Assets, scripts/hanami/grade.mjs
// at 7d2476c (MIT, copyright 2026 nglmercer). No shader source in the catalog.
// Stage 3D supports a bounded final pass, not arbitrary imported vertex
// programs. Work in linear colour. Stage applies the final sRGB conversion.
function grade(pixel: boolean){
  return {version:1,name:pixel?'Hanami · cut paper':'Hanami · early light',varying:'st',
    fragment:`in vec2 st;
out vec4 result;
uniform sampler2D colortex0;
uniform sampler2D depthtex0;
uniform float viewWidth;
uniform float viewHeight;
uniform float near;
uniform float far;
float distanceAt(vec2 q){
  return near*far/(far-texture(depthtex0,q).r*(far-near));
}
float shade(vec2 p,float z){
  float delta=z-distanceAt(p);
  return smoothstep(.025,.12,delta)*(1.-smoothstep(.17,.65,delta));
}
void main(){
  vec2 px=1./vec2(viewWidth,viewHeight);
  float d=distanceAt(st);
  vec3 c=texture(colortex0,st).rgb;
  vec2 a=px*vec2(2.5,1.25),b=px*vec2(-1.25,2.5);
  float occlusion=shade(st+a,d)+shade(st-a,d)+shade(st+b,d)+shade(st-b,d);
  c*=1.-.045*occlusion;
  float l=dot(c,vec3(.2126,.7152,.0722));
  ${pixel?`// Keep texel edges sharp. Warm sunlit tops and cool the shadows.
  c*=mix(vec3(.94,1.02,1.09),vec3(1.09,1.045,.97),smoothstep(.09,.72,l));
  c=mix(vec3(l),c,1.105);`:`// Subpixel edge softening and a small diffusion halo on bright petals.
  vec3 fringe=vec3(0.);
  for(int i=0;i<6;i++){
    float angle=1.04719755*float(i);
    vec2 v=vec2(cos(angle),sin(angle))*px;
    fringe+=.12*texture(colortex0,st+v*.76).rgb;
    fringe+=.0466667*texture(colortex0,st+v*3.7).rgb;
  }
  c=mix(c,fringe,.28)+.09*max(fringe-vec3(.54),vec3(0.));
  c*=mix(vec3(.89,.985,1.09),vec3(1.07,1.025,.96),smoothstep(.04,.7,l));
  c=mix(vec3(l),c,1.07);`}
  c=mix(c,vec3(.96,.83,.76),.09*smoothstep(10.,38.,d));
  vec2 r=st-.5;
  c*=1.-.19*dot(r,r);
  result=vec4(max(c,vec3(0.)),1.);
}`}
}

const diffusion = grade(false)
const paper = grade(true)

export function resolveGrade(value: unknown) {
  const { preset, name } = value as Record<string, unknown>
  if ((preset !== 'diffusion' && preset !== 'paper') || typeof name !== 'string' || name.length > 100 ||
    Object.keys(value as object).length !== 2) throw Error('Unknown color grade')
  return { ...(preset === 'paper' ? paper : diffusion), name }
}

// Legacy JSON includes a fragment string. Accept only an exact match to
// one of the built-ins, including its version and varying declaration.
export function trustedGrade(value: unknown): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const data = value as Record<string, unknown>
  return Object.keys(data).length === 4 && data.version === 1 && data.varying === 'st' &&
    typeof data.name === 'string' && data.name.length <= 100 &&
    (data.fragment === diffusion.fragment || data.fragment === paper.fragment)
}
