import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import manifest from '../../assets/manifest.json';

/** assets/manifest.json: asset id → file under assets/ (written by pipeline/optimize.ts). */
type Manifest = Record<string, { file: string; tris?: number }>;

const urls = import.meta.glob('/assets/models/*.glb', {
  query: '?url',
  import: 'default',
  eager: true,
}) as Record<string, string>;

export type Models = Map<string, THREE.Object3D>;

/** Loads every model in the manifest. A missing or broken one is skipped: the caller draws a box. */
export async function loadModels(
  onProgress?: (done: number, total: number) => void,
): Promise<Models> {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const out: Models = new Map();
  const entries = Object.entries(manifest as Manifest);
  let done = 0;
  const tick = () => onProgress?.(++done, entries.length);
  await Promise.all(
    entries.map(async ([id, m]) => {
      const url = urls[`/assets/${m.file}`];
      try {
        if (!url) return console.warn(`model ${id}: ${m.file} not found`);
        const gltf = await loader.loadAsync(url);
        gltf.scene.animations = gltf.animations; // rigged characters (guests) keep their clips here
        out.set(id, gltf.scene);
      } catch (e) {
        console.warn(`model ${id} failed`, e);
      } finally {
        tick();
      }
    }),
  );
  return out;
}

/** A copy with its own materials, so fading one station does not fade the others. */
export function cloneModel(src: THREE.Object3D): { root: THREE.Object3D; meshes: THREE.Mesh[] } {
  const root = src.clone(true);
  const meshes: THREE.Mesh[] = [];
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.material = (o.material as THREE.Material).clone();
    (o.material as THREE.Material).transparent = true;
    meshes.push(o);
  });
  return { root, meshes };
}

/**
 * Recolors the strongly colored parts of a textured material (the red sauce bottle, the soda panel)
 * to `color`; grey steel stays as it is. Used for station variants that share one model.
 */
/** Returns the tint colour: set it later to recolour without a recompile. */
export function tintSaturated(mat: THREE.MeshStandardMaterial, color: THREE.ColorRepresentation) {
  const uTint = { value: new THREE.Color(color) };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTint = uTint;
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform vec3 uTint;
vec3 kr_rgb2hsv(vec3 c) {
  vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0);
  vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));
  vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));
  float d = q.x - min(q.w, q.y);
  return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + 1e-10)), d / (q.x + 1e-10), q.x);
}
vec3 kr_hsv2rgb(vec3 c) {
  vec3 p = abs(fract(c.xxx + vec3(1.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0);
  return c.z * mix(vec3(1.0), clamp(p - 1.0, 0.0, 1.0), c.y);
}`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
{
  vec3 hsv = kr_rgb2hsv(diffuseColor.rgb);
  vec3 t = kr_rgb2hsv(uTint);
  float w = smoothstep(0.35, 0.6, hsv.y);
  // Keep the shading (value) relative to the brightest part, take hue and saturation from the tint.
  vec3 shifted = kr_hsv2rgb(vec3(t.x, t.y, clamp(hsv.z * t.z / 0.6, 0.0, 1.0)));
  diffuseColor.rgb = mix(diffuseColor.rgb, shifted, w);
}`,
      );
  };
  mat.customProgramCacheKey = () => 'tint'; // the colour is a uniform, so one program fits all
  return uTint.value;
}
