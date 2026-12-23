import * as THREE from 'three';
// Материал: albedo + упакованная карта (R,G — нормаль, B — шероховатость), затенение углов по расстоянию до краёв стены, крупная грязь по мировым координатам
type Def = { s: number; m?: number; ns?: number; env?: number; ds?: boolean; tint?: number; sheet?: boolean };
export const DEFS: Record<string, Def> = {
  wall_green: { s: 6 }, wall_blue: { s: 6 }, wall_ochre: { s: 6 }, tile_white: { s: 1.2, ns: .8 }, tile_floor: { s: 2, ns: .9 }, lino: { s: 3, tint: 0xb8b4b0 }, concrete: { s: 3 }, ceiling: { s: 3.4 }, wood: { s: 1.1, tint: 0x8f8a86 }, wood_white: { s: 1.3 },
  enamel: { s: 1.4, m: .15 }, metal_green: { s: 1.5, m: .2 }, rust: { s: 1, m: .45, tint: 0xa8a29c }, mattress: { s: 1.1 }, cloth: { s: 1.2, ds: true }, skin: { s: .5 },
};
export const uni = { uTime: { value: 0 }, uDirt: { value: 1 } };
const NOISE = /* glsl */`
float h13(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(mix(h13(i), h13(i + vec3(1,0,0)), f.x), mix(h13(i + vec3(0,1,0)), h13(i + vec3(1,1,0)), f.x), f.y), mix(mix(h13(i + vec3(0,0,1)), h13(i + vec3(1,0,1)), f.x), mix(h13(i + vec3(0,1,1)), h13(i + vec3(1,1,1)), f.x), f.y), f.z); }`;
function rep(s: string, a: string, b: string) { if (!s.includes(a)) throw new Error('Шейдер изменился: нет «' + a.slice(0, 50) + '»'); return s.replace(a, b); }
export function patch(m: THREE.MeshStandardMaterial, o: { edge?: boolean; tri?: number; dirt?: number } = {}) {
  m.onBeforeCompile = sh => {
    sh.uniforms.uDirt = { value: o.dirt ?? .75 };
    sh.vertexShader = rep(sh.vertexShader, '#include <common>', `#include <common>\n${o.edge ? 'attribute vec4 aEdge; varying vec4 vEdge;' : ''} varying vec3 vW; ${o.tri ? 'varying vec3 vRest; varying vec3 vRestN;' : ''}`);
    sh.vertexShader = rep(sh.vertexShader, '#include <project_vertex>', `#include <project_vertex>\n${o.edge ? 'vEdge = aEdge;' : ''} { vec4 wq = vec4(transformed, 1.); \n#ifdef USE_INSTANCING\n wq = instanceMatrix * wq;\n#endif\n vW = (modelMatrix * wq).xyz; } ${o.tri ? 'vRest = position; vRestN = normal;' : ''}`);
    let f = sh.fragmentShader; f = rep(f, '#include <common>', `#include <common>\n${o.edge ? 'varying vec4 vEdge;' : ''} varying vec3 vW; uniform float uDirt; ${o.tri ? 'varying vec3 vRest; varying vec3 vRestN;' : ''}\n${NOISE}`);
    const n = THREE.ShaderChunk.normal_fragment_maps, r = THREE.ShaderChunk.roughnessmap_fragment, d = THREE.ShaderChunk.map_fragment;
    if (o.tri) {
      const T = o.tri.toFixed(2); f = rep(f, '#include <map_fragment>', `vec3 bw = pow(abs(normalize(vRestN)), vec3(4.)); bw /= bw.x + bw.y + bw.z; vec3 rp = vRest * ${T};\n vec4 triN = texture2D(normalMap, rp.zy) * bw.x + texture2D(normalMap, rp.xz) * bw.y + texture2D(normalMap, rp.xy) * bw.z;\n diffuseColor *= texture2D(map, rp.zy) * bw.x + texture2D(map, rp.xz) * bw.y + texture2D(map, rp.xy) * bw.z;`);
      f = rep(f, '#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * triN.b;'); f = rep(f, '#include <normal_fragment_maps>', `{ vec2 q = (triN.xy * 2. - 1.) * normalScale.x; vec3 up = abs(normal.y) < .95 ? vec3(0., 1., 0.) : vec3(1., 0., 0.), tx = normalize(cross(up, normal)); normal = normalize(normal + tx * q.x + cross(normal, tx) * q.y); }`);
    } else if (m.normalMap) { f = rep(f, '#include <normal_fragment_maps>', rep(n, 'vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;', 'vec3 mapN = vec3( texture2D( normalMap, vNormalMapUv ).xy * 2.0 - 1.0, 0. ); mapN.z = sqrt( saturate( 1. - dot( mapN.xy, mapN.xy ) ) );')); f = rep(f, '#include <roughnessmap_fragment>', rep(r, 'texelRoughness.g', 'texelRoughness.b')); f = rep(f, '#include <map_fragment>', d); }
    f = rep(f, '#include <color_fragment>', `#include <color_fragment>\n { float g = vn(vW * .55) * .6 + vn(vW * 1.7 + 9.) * .4; diffuseColor.rgb *= mix(1., smoothstep(.18, .66, g) * .75 + .35, uDirt); float l = dot(diffuseColor.rgb, vec3(.3, .59, .11)); diffuseColor.rgb = mix(vec3(l), diffuseColor.rgb, .74); ${o.edge ? 'vec4 e = 1. - .62 * exp(-max(vEdge, 0.) * vec4(4.2, 4.2, 5., 4.)); diffuseColor.rgb *= e.x * e.y * e.z * e.w;' : ''} }`);
    sh.fragmentShader = f;
  }; m.customProgramCacheKey = () => `p${o.edge ? 1 : 0}${o.tri ?? 0}${m.normalMap ? 1 : 0}`; return m;
}
export class Library {
  tex: Record<string, THREE.Texture> = {}; mats: Record<string, THREE.MeshStandardMaterial> = {}; loaded = 0; total = 0;
  async load(base: string, aniso: number, on: () => void) {
    const L = new THREE.TextureLoader(), jobs: Promise<void>[] = []; const get = (n: string, srgb: boolean) => { this.total++; jobs.push(L.loadAsync(`${base}tex/${n}.webp`).then(t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = aniso; this.tex[n] = t; this.loaded++; on(); })); };
    for (const n of Object.keys(DEFS)) { get(n + '_c', true); get(n + '_n', false); } get('decals', true); get('cookie', false); await Promise.all(jobs); this.tex.decals.wrapS = this.tex.decals.wrapT = this.tex.cookie.wrapS = this.tex.cookie.wrapT = THREE.ClampToEdgeWrapping;
    for (const [n, d] of Object.entries(DEFS)) { const m = new THREE.MeshStandardMaterial({ map: this.tex[n + '_c'], normalMap: this.tex[n + '_n'], roughnessMap: this.tex[n + '_n'], roughness: 1, metalness: d.m ?? 0, vertexColors: true, side: d.ds ? THREE.DoubleSide : THREE.FrontSide }); m.normalScale.setScalar(d.ns ?? 1); m.name = n; if (d.tint) m.color.setHex(d.tint); this.mats[n] = patch(m, { edge: true, dirt: /mattress|cloth|enamel|metal|wood/.test(n) ? .45 : .8 }); }
    const pl = (n: string, c: number, r: number, m = 0, x: Partial<THREE.MeshStandardMaterial> = {}) => { const q = new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, vertexColors: true, ...(x as object) }); q.name = n; this.mats[n] = patch(q, { edge: true, dirt: .35 }); };
    pl('chrome', 0xa8a8a4, .3, .85); pl('black', 0x15140f, .55); pl('rubber', 0x1c1a18, .8); pl('glass', 0x8fa2a4, .12, 0, { transparent: true, opacity: .2, depthWrite: false } as object); pl('brass', 0xa08040, .4, .8); pl('ceramic', 0xd8d2c0, .22); pl('red', 0x8c1f18, .5); pl('paper', 0xb8ae92, .95, 0, { side: THREE.DoubleSide } as object);
    const dm = new THREE.MeshStandardMaterial({ map: this.tex.decals, transparent: true, roughness: .72, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, vertexColors: true }); dm.name = 'decal'; this.mats.decal = dm; const wet = dm.clone(); wet.roughness = .16; wet.name = 'wet'; this.mats.wet = wet;
  }
}
