import * as THREE from 'three'

const TAU = Math.PI * 2
const clamp01 = (value: number) => Math.max(0, Math.min(1, value))
const ease = (value: number) => value * value * (3 - 2 * value)
const ramp = (time: number, start: number, end: number) => ease(clamp01((time - start) / (end - start)))
const fract = (value: number) => value - Math.floor(value)
const random = (index: number) => fract(Math.sin(index * 127.1 + 311.7) * 43758.5453)

interface Palette {
  zenith: string
  horizon: string
  cloud: string
  key: string
  bounce: string
  keyPower: number
  fillPower: number
}

export interface CinematicLightingKey extends Palette { at: number }

/** A data-only lighting track. Times are milliseconds, like Stage's camera and actor tracks. */
export const cinematicLighting: readonly CinematicLightingKey[] = [
  { at: 0, zenith: '#182944', horizon: '#d38f73', cloud: '#433265', key: '#f5af81', bounce: '#6989bd', keyPower: 2.5, fillPower: 1.75 },
  { at: 6500, zenith: '#162846', horizon: '#a97d81', cloud: '#4d4479', key: '#f3b197', bounce: '#6485c2', keyPower: 2.15, fillPower: 1.8 },
  { at: 12000, zenith: '#14213b', horizon: '#466188', cloud: '#41345c', key: '#98b1eb', bounce: '#506b9e', keyPower: 1.42, fillPower: 1.8 },
  { at: 18000, zenith: '#0b162c', horizon: '#344869', cloud: '#293054', key: '#839dcc', bounce: '#536f98', keyPower: 1.13, fillPower: 1.65 },
  { at: 25300, zenith: '#111b36', horizon: '#495375', cloud: '#3c385c', key: '#91a9df', bounce: '#647ba5', keyPower: 1.34, fillPower: 1.72 },
  { at: 28900, zenith: '#284370', horizon: '#e3a47a', cloud: '#825b73', key: '#ffd3a2', bounce: '#7e9ecc', keyPower: 2.9, fillPower: 1.87 },
  { at: 34000, zenith: '#35476b', horizon: '#f0a778', cloud: '#8c647a', key: '#ffd5a1', bounce: '#9bb4da', keyPower: 3.1, fillPower: 1.92 },
  { at: 40000, zenith: '#182944', horizon: '#d38f73', cloud: '#433265', key: '#f5af81', bounce: '#6989bd', keyPower: 2.5, fillPower: 1.75 },
]

export interface CinematicEffectControls {
  /** Rain, storm clouds, haze and lightning. 0 disables, 1 is the designed intensity. */
  weather?: number
  /** Aperture, practical light, sparks and restoration rings. */
  portalStrength?: number
}

const control = (value: number | undefined) => Number.isFinite(value) ? Math.max(0, Math.min(2, value!)) : 1

/** Absolute-time sampling is shared by preview, scrubbing and offline renders. */
export function sampleCinematicEffects(time: number, controls: CinematicEffectControls = {}) {
  const weather = control(controls.weather), portalStrength = control(controls.portalStrength)
  const at = Number.isFinite(time) ? Math.max(0, time) : 0
  const seconds = at / 1000
  const loss = ramp(at, 12000, 14600)
  const recovery = ramp(at, 25500, 29400)
  const instability = ramp(at, 7400, 9000) * (1 - ramp(at, 13300, 14600))
  const storm = ramp(at, 11100, 16000) * (1 - ramp(at, 25200, 29500))
  const pulse = Math.max(0, Math.sin(seconds * 13.7) * Math.cos(seconds * 7.3))
  const energy = clamp01(.84 - .82 * loss + .98 * recovery - instability * (.14 + pulse * .58))
  const surge = ramp(at, 25700, 26800) * (1 - ramp(at, 28500, 31100))
  const flash = (center: number, width: number) => ease(clamp01(1 - Math.abs(at - center) / width))
  return {
    seconds, recovery, portalStrength,
    energy: energy * portalStrength, instability: instability * portalStrength, storm: storm * weather, surge: surge * portalStrength,
    flash: weather * (.32 * flash(10400, 240) + .46 * flash(13200, 300)) + portalStrength * .65 * flash(26700, 520),
  }
}

type EffectSample = ReturnType<typeof sampleCinematicEffects>
type Effect = { draw(sample: EffectSample): void; dispose(): void }

const skyFragment = /* glsl */ `
  varying vec3 vDirection;
  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  uniform vec3 uCloud;
  uniform float uTime;
  uniform float uStorm;
  uniform float uFlash;
  float hash(vec2 p){
    p = fract(p * vec2(123.34,456.21));
    p += dot(p,p+45.32);
    return fract(p.x*p.y);
  }
  float noise(vec2 p){
    vec2 i=floor(p),f=fract(p);
    f=f*f*(3.0-2.0*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.0),f.x),f.y);
  }
  void main(){
    vec3 dir=normalize(vDirection);
    float y=max(dir.y,0.0);
    float h=smoothstep(-0.06,0.70,dir.y);
    vec3 sky=mix(uHorizon,uZenith,h);
    vec3 sunDir=normalize(vec3(-0.75,0.19,-0.72));
    float sun=max(dot(dir,sunDir),0.0);
    sky+=uHorizon*(pow(sun,9.0)*0.23+pow(sun,110.0)*(0.32-uStorm*0.22));
    vec2 uv=dir.xz/(0.38+y*2.2)*6.7+vec2(uTime*0.026,-uTime*0.012);
    float cloud=noise(uv)*0.59+noise(uv*2.41+7.0)*0.27+noise(uv*5.13+11.0)*0.14;
    float veil=smoothstep(0.41-uStorm*0.12,0.78,cloud)*smoothstep(-0.04,0.11,dir.y)*(1.0-smoothstep(0.55,0.96,y));
    sky=mix(sky,uCloud*(0.52+cloud*0.50),veil*(0.48+uStorm*0.40));
    vec2 cell=floor(vec2(atan(dir.z,dir.x)*202.0,dir.y*266.0));
    vec2 starUV=fract(vec2(atan(dir.z,dir.x)*202.0,dir.y*266.0))-.5;
    float star=(1.0-smoothstep(0.025,0.14,length(starUV)))*step(0.993,hash(cell));
    sky+=vec3(.30,.38,.50)*star*smoothstep(.11,.52,y)*(1.0-veil)*(1.0-uStorm*.62);
    sky+=vec3(.09,.15,.26)*uFlash;
    gl_FragColor=vec4(sky,1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

/** Gradient sky, distance haze and a three-point light rig. The scene's own key remains the shadow caster. */
function createSkyAndLighting(scene: THREE.Scene, group: THREE.Group, track: readonly CinematicLightingKey[], portal: THREE.Vector3) {
  const attachedKey = scene.children.find(child => child instanceof THREE.DirectionalLight)
  const attachedFill = scene.children.find(child => child instanceof THREE.HemisphereLight)
  const key = attachedKey ?? new THREE.DirectionalLight()
  const fill = attachedFill ?? new THREE.HemisphereLight()
  if (!attachedKey) group.add(key)
  if (!attachedFill) group.add(fill)
  const keyColor = key.color.clone(), groundColor = fill.groundColor.clone(), fillColor = fill.color.clone()
  const keyPosition = key.position.clone(), keyIntensity = key.intensity, fillIntensity = fill.intensity
  key.position.set(-14, 17, 8)
  const rim = new THREE.DirectionalLight('#69bae2', 1.25)
  rim.position.set(9, 9, -13); group.add(rim)
  const practical = new THREE.PointLight('#83f4e8', 26, 17, 2)
  practical.position.copy(portal); practical.position.y += .1; practical.position.z += .92; group.add(practical)
  const front = new THREE.DirectionalLight('#8faad8', .48)
  front.position.set(7, 5, 13); group.add(front)

  const oldFog = scene.fog
  const fog = new THREE.Fog('#807891', 23, 86)
  scene.fog = fog
  const geometry = new THREE.SphereGeometry(115, 20, 12)
  const uniforms = {
    uZenith: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uCloud: { value: new THREE.Color() },
    uTime: { value: 0 }, uStorm: { value: 0 }, uFlash: { value: 0 },
  }
  const material = new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, depthWrite: false, depthTest: false,
    vertexShader: `varying vec3 vDirection;void main(){vDirection=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
    fragmentShader: skyFragment,
  })
  const sky = new THREE.Mesh(geometry, material)
  sky.renderOrder = -10000; sky.frustumCulled = false; group.add(sky)
  const keys = track.map(row => ({
    at: row.at, zenith: new THREE.Color(row.zenith), horizon: new THREE.Color(row.horizon), cloud: new THREE.Color(row.cloud),
    key: new THREE.Color(row.key), bounce: new THREE.Color(row.bounce), keyPower: row.keyPower, fillPower: row.fillPower,
  })).sort((a, b) => a.at - b.at)
  const defaults = new THREE.Color('#c2cce0'), dawn = new THREE.Color('#ffd5a2')
  return {
    draw(sample: EffectSample) {
      const { seconds, storm, flash, recovery, energy, portalStrength } = sample
      const milliseconds = seconds * 1000
      let index = 0
      while (index < keys.length - 1 && keys[index + 1]!.at <= milliseconds) index++
      const a = keys[index]!, b = keys[index + 1] ?? a
      const amount = a === b ? 0 : ramp(milliseconds, a.at, b.at)
      uniforms.uZenith.value.copy(a.zenith).lerp(b.zenith, amount)
      uniforms.uHorizon.value.copy(a.horizon).lerp(b.horizon, amount)
      uniforms.uCloud.value.copy(a.cloud).lerp(b.cloud, amount)
      uniforms.uTime.value = seconds; uniforms.uStorm.value = clamp01(storm); uniforms.uFlash.value = flash
      fog.color.copy(uniforms.uHorizon.value).lerp(uniforms.uZenith.value, .55)
      fog.near = 24 - 6 * storm; fog.far = 93 - 17 * storm
      key.color.copy(a.key).lerp(b.key, amount)
      key.intensity = THREE.MathUtils.lerp(a.keyPower, b.keyPower, amount) + flash * 1.7
      fill.color.copy(defaults).lerp(dawn, recovery * .28)
      fill.groundColor.copy(a.bounce).lerp(b.bounce, amount)
      fill.intensity = THREE.MathUtils.lerp(a.fillPower, b.fillPower, amount)
      rim.intensity = .74 + energy * .74 + flash * .6
      practical.intensity = 15 * portalStrength + 39 * energy + 19 * sample.surge
      front.intensity = .42 + .3 * storm
    },
    dispose() {
      geometry.dispose(); material.dispose()
      if (scene.fog === fog) scene.fog = oldFog
      key.color.copy(keyColor); key.position.copy(keyPosition); key.intensity = keyIntensity
      fill.color.copy(fillColor); fill.groundColor.copy(groundColor); fill.intensity = fillIntensity
    },
  } satisfies Effect
}

const portalFragment = /* glsl */ `
  varying vec2 vUv;
  uniform float uTime;
  uniform float uEnergy;
  uniform float uFault;
  uniform float uSurge;
  uniform float uRecovery;
  float band(float r,float center,float width){return 1.0-smoothstep(0.0,width,abs(r-center));}
  void main(){
    vec2 p=(vUv-.5)*2.0;
    float r=length(p), a=atan(p.y,p.x), t=uTime;
    float w=sin(a*5.0+t*2.3+r*15.0)*.44+sin(a*9.0-t*1.4-r*13.0)*.24;
    float edge=1.0-smoothstep(.86,1.0,r);
    float iris=pow(clamp(1.0-r,0.0,1.0),1.6);
    float threads=pow(.5+.5*cos(a*3.0-r*13.0+w*2.0+t*1.4),8.0);
    float shaft=exp(-abs(p.x+.10*sin(p.y*8.0-t))*18.0)*pow(1.0-smoothstep(0.0,.96,abs(p.y)),1.5);
    float arc=band(r,.92+.014*sin(a*19.0+t*5.0),.035)*
      (.22+.78*pow(.5+.5*cos(a*3.0+t*.9),3.0));
    float runes=band(r,.81,.018)*smoothstep(.72,.97,cos(a*23.0+t*.41));
    float pulse=band(r,fract(t*.54)*.94,.035)*(1.0-r)*uSurge;
    float fault=uFault*band(r,.62+w*.13,.04)*pow(.5+.5*cos(a*19.0-t*18.0),8.0);
    float veils=edge*(iris*.18 + threads*.17*sqrt(r) + shaft*.21);
    vec3 tint=mix(vec3(.055,.68,.76),vec3(.18,.89,.65),uRecovery);
    vec3 rgb=mix(tint,vec3(.72,1.0,.96),clamp(threads*.3+arc*.7+shaft*.7,0.0,1.0));
    rgb=mix(rgb,vec3(.71,.38,1.0),uFault*.69);
    float alpha=(veils+arc*.61+runes*.44+pulse*.68)*uEnergy+fault*.8;
    gl_FragColor=vec4(rgb,alpha*(1.0-smoothstep(.96,1.0,r)));
    #include <colorspace_fragment>
  }
`

function createPortal(group: THREE.Group, center: THREE.Vector3, radius: number) {
  const uniforms = { uTime: { value: 0 }, uEnergy: { value: 1 }, uFault: { value: 0 }, uSurge: { value: 0 }, uRecovery: { value: 0 } }
  const geometry = new THREE.PlaneGeometry(2 * radius, 2 * radius)
  const material = new THREE.ShaderMaterial({
    uniforms, side: THREE.DoubleSide, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    vertexShader: `varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
    fragmentShader: portalFragment,
  })
  const aperture = new THREE.Mesh(geometry, material)
  aperture.position.copy(center); aperture.renderOrder = 4; group.add(aperture)

  const ringGeometry = new THREE.TorusGeometry(radius * .96, .032, 5, 72)
  const rings = Array.from({ length: 2 }, () => new THREE.Mesh(ringGeometry, new THREE.MeshBasicMaterial({
    color: '#6deffc', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
  })))
  rings.forEach(ring => { ring.position.copy(center); ring.position.z += .09; group.add(ring) })
  const shardGeometry = new THREE.OctahedronGeometry(.14)
  const shardMaterial = new THREE.MeshStandardMaterial({ color: '#a0f6f2', emissive: '#39c9de', emissiveIntensity: 1.5, roughness: .35, metalness: .38 })
  const shards = new THREE.InstancedMesh(shardGeometry, shardMaterial, 17)
  shards.instanceMatrix.setUsage(THREE.DynamicDrawUsage); shards.frustumCulled = false; group.add(shards)
  const carrier = new THREE.Object3D()
  return {
    draw(sample: EffectSample) {
      const { seconds, energy, instability, surge, recovery } = sample
      uniforms.uTime.value = seconds; uniforms.uEnergy.value = energy; uniforms.uFault.value = clamp01(instability)
      uniforms.uSurge.value = surge; uniforms.uRecovery.value = recovery
      aperture.visible = energy > 0 || instability > 0
      rings.forEach((ring, i) => {
        ring.visible = surge > .008
        const wave = fract(seconds * .69 + i * .5)
        ring.scale.setScalar(.65 + wave * 1.45)
        ring.material.opacity = surge * (1 - wave) * .50
      })
      shards.visible = energy >= .055 || instability > .04
      shardMaterial.emissiveIntensity = .08 + energy * 2.15
      for (let i = 0; i < shards.count; i++) {
        const phase = i * TAU / shards.count + seconds * (.27 + .24 * instability)
        const r = radius * (.78 + .18 * Math.sin(phase * 3 + i)) + surge * .32
        carrier.position.set(center.x + Math.cos(phase) * r, center.y + Math.sin(phase) * r, center.z + .24 + Math.sin(phase * 2.2) * .53)
        carrier.rotation.set(phase * 1.7, seconds * 1.8 + i, phase * -.64)
        const size = (.37 + random(i + 11) * 1.26) * (.60 + .40 * energy)
        carrier.scale.set(size, size * 1.52, size); carrier.updateMatrix(); shards.setMatrixAt(i, carrier.matrix)
      }
      shards.instanceMatrix.needsUpdate = true
    },
    dispose() {
      geometry.dispose(); material.dispose(); shardGeometry.dispose(); shardMaterial.dispose(); shards.dispose()
      ringGeometry.dispose(); rings.forEach(ring => ring.material.dispose())
    },
  } satisfies Effect
}

/** The broken circuit fragment links the close-up repair gesture to the final surge. */
function createRepairCore(group: THREE.Group, center: THREE.Vector3) {
  const object = new THREE.Group()
  object.name = 'Repair circuit core'
  group.add(object)
  const geometry = new THREE.OctahedronGeometry(.30)
  const material = new THREE.MeshStandardMaterial({
    color: '#d3b279', roughness: .29, metalness: .65, emissive: '#ffc467', emissiveIntensity: .8,
  })
  const core = new THREE.Mesh(geometry, material)
  core.scale.set(1, 1.36, 1); object.add(core)
  const orbitGeometry = new THREE.TorusGeometry(.43, .019, 5, 40)
  const orbitMaterial = new THREE.MeshBasicMaterial({ color: '#ffcb7a', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
  const orbit = new THREE.Mesh(orbitGeometry, orbitMaterial)
  orbit.rotation.x = -.8; object.add(orbit)
  const home = new THREE.Vector3(-.65, 1.9, -4.25)
  return {
    draw({ seconds, portalStrength }: EffectSample) {
      const time = seconds * 1000
      const rise = ramp(time, 25350, 26200)
      const presence = ramp(time, 17400, 18000) * (1 - ramp(time, 25900, 26400))
      object.visible = presence > .001 && portalStrength > 0
      if (!object.visible) return
      object.position.copy(home).lerp(center, rise)
      object.position.y += .10 * Math.sin(seconds * 4) * (1 - rise)
      object.scale.setScalar(presence * Math.min(1.25, Math.sqrt(portalStrength)))
      core.rotation.set(.4 + seconds * .68, seconds * 1.3, .5)
      orbit.rotation.y = seconds * .80; orbit.rotation.z = seconds * 1.1
      orbitMaterial.opacity = (.34 + .25 * rise) * presence * Math.min(portalStrength, 1.45)
      material.emissiveIntensity = (.28 + .15 * Math.sin(seconds * 9) + 1.6 * rise) * portalStrength
    },
    dispose() { geometry.dispose(); material.dispose(); orbitGeometry.dispose(); orbitMaterial.dispose() },
  } satisfies Effect
}

function createParticles(group: THREE.Group, center: THREE.Vector3) {
  const count = 152
  const positions = new Float32Array(count * 3), alpha = new Float32Array(count), size = new Float32Array(count)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage))
  geometry.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1).setUsage(THREE.DynamicDrawUsage))
  geometry.setAttribute('aSize', new THREE.BufferAttribute(size, 1))
  const seeds = Array.from({ length: count }, (_, i) => {
    size[i] = 6 + random(i * 7 + 6) * 15
    return [random(i * 7 + 2), random(i * 7 + 3), random(i * 7 + 4), random(i * 7 + 5)] as const
  })
  const material = new THREE.ShaderMaterial({
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    uniforms: { uRecovery: { value: 0 }, uFault: { value: 0 } },
    vertexShader: `
      attribute float aAlpha;attribute float aSize;varying float vAlpha;
      void main(){vAlpha=aAlpha;vec4 p=modelViewMatrix*vec4(position,1.0);gl_PointSize=clamp(aSize*18.0/max(1.0,-p.z),1.0,44.0);gl_Position=projectionMatrix*p;}
    `,
    fragmentShader: `
      varying float vAlpha;uniform float uFault;uniform float uRecovery;
      void main(){
        float d=length(gl_PointCoord-.5)*2.0;
        float light=pow(max(0.0,1.0-d),2.0);
        vec3 color=mix(vec3(.17,.74,.87),vec3(1.0,.67,.30),uRecovery*.62);
        color=mix(color,vec3(.74,.41,1.0),uFault*.75);
        gl_FragColor=vec4(mix(color,vec3(1.0),light*.76),light*vAlpha);
        #include <colorspace_fragment>
      }
    `,
  })
  const points = new THREE.Points(geometry, material); points.frustumCulled = false; points.renderOrder = 5; group.add(points)
  const rainPosition = new Float32Array(64 * 6), rainGeometry = new THREE.BufferGeometry()
  rainGeometry.setAttribute('position', new THREE.BufferAttribute(rainPosition, 3).setUsage(THREE.DynamicDrawUsage))
  const rainMaterial = new THREE.LineBasicMaterial({ color: '#a9c3ea', transparent: true, depthWrite: false })
  const rain = new THREE.LineSegments(rainGeometry, rainMaterial)
  rain.frustumCulled = false; group.add(rain)
  return {
    draw(sample: EffectSample) {
      const { seconds, energy, instability, surge, recovery, storm } = sample
      material.uniforms.uRecovery!.value = recovery
      material.uniforms.uFault!.value = clamp01(instability)
      for (let i = 0; i < count; i++) {
        const [u, v, w, q] = seeds[i]!, p = fract(seconds * (.14 + v * .17) + u), ambient = i >= 108
        const phase = w * TAU + seconds * (.40 + v * .39) + p * (1.4 + surge * 2)
        const radius = (.32 + p) * (1.1 + q * 2.17) * (1 + surge * 1.2)
        positions[i * 3] = ambient ? 27 * (u - .5) + Math.sin(seconds * .7 + i) : center.x + Math.cos(phase) * radius
        positions[i * 3 + 1] = ambient ? .5 + p * 5.4 : center.y + (p - .58) * (4.3 + surge * 6.4) + .4 * Math.sin(phase)
        positions[i * 3 + 2] = ambient ? (v - .5) * 24 : center.z + .32 + Math.sin(phase) * radius + surge * p * 3
        alpha[i] = Math.sin(p * Math.PI) * (ambient ? .18 - storm * .09 : .44 * energy + surge * .31 + .3 * instability)
      }
      geometry.attributes.position!.needsUpdate = true; geometry.attributes.aAlpha!.needsUpdate = true
      rain.visible = storm > .035; rainMaterial.opacity = .19 * storm
      if (rain.visible) {
        for (let i = 0; i < 64; i++) {
          const [u, v, w, q] = seeds[i]!, p = fract(w - seconds * (.84 + q * .3))
          const x = (u - .5) * 36 + p * 4, y = p * 18, z = (v - .67) * 33
          const index = i * 6
          rainPosition[index] = x; rainPosition[index + 1] = y; rainPosition[index + 2] = z
          rainPosition[index + 3] = x - .11 - q * .05; rainPosition[index + 4] = y - .40 - q * .18; rainPosition[index + 5] = z + .04
        }
        rainGeometry.attributes.position!.needsUpdate = true
      }
    },
    dispose() { geometry.dispose(); material.dispose(); rainGeometry.dispose(); rainMaterial.dispose() },
  } satisfies Effect
}

export interface CinematicEffectsOptions {
  portal?: { center: readonly [number, number, number]; radius: number }
  /** Include the story-specific prop near the hero. Off by default for custom portals. */
  repairCore?: boolean
  lighting?: readonly CinematicLightingKey[]
}

/** Lightweight cinematic stage kit: deterministic scrubbing, no runtime textures or post-processing dependencies. */
export function createCinematicEffects(scene: THREE.Scene, options: CinematicEffectsOptions = {}) {
  const { portal = { center: [0, 5, -5.52], radius: 2.08 }, lighting = cinematicLighting } = options
  const root = new THREE.Group()
  root.name = 'Cinematic weather & portal'
  scene.add(root)
  const center = new THREE.Vector3(...portal.center)
  const effects = [
    createSkyAndLighting(scene, root, lighting.length ? lighting : cinematicLighting, center),
    createPortal(root, center, portal.radius),
    ...(options.repairCore ?? !options.portal ? [createRepairCore(root, center)] : []),
    createParticles(root, center),
  ]
  let disposed = false
  return {
    draw(time: number, controls?: CinematicEffectControls) {
      if (disposed) return
      const sample = sampleCinematicEffects(time, controls)
      effects.forEach(effect => effect.draw(sample))
    },
    dispose() {
      if (disposed) return
      disposed = true
      root.removeFromParent()
      effects.forEach(effect => effect.dispose())
    },
  }
}
