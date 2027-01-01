// Fixed shader sources. Documents supply uniforms only. The same sky function
// lights the visible hemisphere and the single-pass reflection fallback.
export const daylight = `
uniform vec3 envSun, envLight, envSky, envHorizon;
uniform float envAngle, envWind, envRain, envCover;

float envHash(vec2 p) {
  vec3 q = fract(p.xyx * vec3(.1031,.1030,.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float envNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(envHash(i), envHash(i+vec2(1,0)), f.x),
             mix(envHash(i+vec2(0,1)), envHash(i+vec2(1,1)), f.x), f.y);
}
float envCloud(vec2 p) {
  mat2 turn = mat2(1.65,1.25,-1.25,1.65);
  float d = .54 * envNoise(p);
  p = turn*p + 12.8;
  d += .27 * envNoise(p);
  p = turn*p + 31.4;
  d += .13 * envNoise(p);
  return d + .06 * envNoise(turn*p);
}
vec3 envDay(vec3 ray) {
  float height = max(ray.y, 0.);
  float alignment = clamp(dot(ray,envSun),0.,1.);
  vec3 air = mix(envHorizon,envSky,smoothstep(-.06,.64,ray.y));
  vec3 sun = envLight*(pow(alignment,9.)*.17 + pow(alignment,210.)*.55
                 + smoothstep(.99971,.99993,alignment)*2.);
  vec2 uv = ray.xz * (2.1/(.09 + height));
  vec2 flow = envWind*vec2(sin(envAngle),.53*cos(envAngle));
  float density = envCloud(uv + flow*1.12);
  float mask = smoothstep(.76,.98,density + envCover*.76) *
    smoothstep(.005,.18,height) * smoothstep(0.,.18,envCover);
  vec3 shade = mix(envHorizon,vec3(.32,.39,.50),.36+.54*envRain);
  vec3 rim = .72*envHorizon + .54*envLight*(.34+alignment);
  vec3 cloud = mix(rim,shade,smoothstep(.29,.84,density));
  return mix(air + sun,cloud,mask) * (1.-.36*envRain);
}
`

export const skyVertex = `
varying vec3 skyDirection;
void main(){
  skyDirection = position;
  // Camera-centred even in the reflected view. Write at the far plane.
  vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
  gl_Position = clip.xyww;
}`
export const skyFragment =
  daylight +
  `
varying vec3 skyDirection;
void main(){
  gl_FragColor = vec4(envDay(normalize(skyDirection)), 1.);
  #include <colorspace_fragment>
}`

export const waterVertex = `
  #include <worldpos_vertex>
  vec4 envPoint = vec4(transformed, 1.);
  #ifdef USE_INSTANCING
    envPoint = instanceMatrix * envPoint;
  #endif
  envWorld = (modelMatrix * envPoint).xyz;
`
export const waterFragment =
  daylight +
  `
varying vec3 envWorld;
uniform sampler2D envImage;
uniform mat4 envMirror;
uniform float envPlanar, envRipples, envReflect;
vec3 envWater(vec3 base) {
  vec3 eye = normalize(cameraPosition - envWorld);
  vec2 p = envWorld.xz;
  float t = envAngle;
  // Short capillary waves ride longer swells. Integer harmonics close the loop.
  float nearWave = 1.-smoothstep(.035,.23,length(fwidth(p)));
  vec2 slope = vec2(sin(dot(p,vec2(.9,2.1))+3.*t),cos(dot(p,vec2(-1.1,2.6))-4.*t));
  slope += .48*vec2(cos(dot(p,vec2(5.,-3.))-7.*t),sin(dot(p,vec2(4.2,7.8))+8.*t));
  slope += nearWave*.42*vec2(sin(dot(p,vec2(-11.,16.))+13.*t),cos(dot(p,vec2(7.,25.))-15.*t));
  slope *= envRipples*(.032+.055*envWind+.028*envRain);
  vec3 normal = normalize(vec3(slope.x,1.,slope.y));
  vec3 bounce = reflect(-eye,normal);
  vec3 radiance;
  if (envPlanar > .5) {
    vec4 proj = envMirror * vec4(envWorld,1.);
    vec2 uv = .5 + .5*proj.xy/max(.0001,proj.w) + slope*.19;
    radiance = texture2D(envImage, clamp(uv,.001,.999)).rgb;
  } else {
    radiance = envDay(bounce);
  }
  float incidence = 1.-clamp(dot(eye,normal),0.,1.);
  float fresnel = .17 + .83*pow(incidence,3.);
  float sparkle = pow(max(dot(bounce,envSun),0.),440.);
  return mix(base,radiance,envReflect*fresnel) + envReflect * envLight * sparkle * 1.6;
}
`

export const rainVertex = `
uniform float envWind, turns;
attribute float endPoint;
void main() {
  vec3 p = position;
  float fall = fract(p.y - turns);
  p.y = (fall-.5)*14. + endPoint*.18;
  p.x -= p.y * envWind * .22;
  gl_Position = projectionMatrix * viewMatrix * vec4(cameraPosition+p,1.);
}`
