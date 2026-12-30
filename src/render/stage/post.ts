/**
 * From raw light to a finished picture.
 *
 * Order matters and follows a real camera: the air glows (haze), the shutter
 * is open while things move (motion blur), light scatters in the lens (bloom),
 * the exposure is set, the film is graded, and only then does the frame get
 * its vignette and grain.
 */
import { agxToneMapping, dot, float, int, mix, mrt, output, pass, renderOutput, rtt, saturation, screenUV, smoothstep, uniform, vec3, vec4, velocity } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { film } from 'three/addons/tsl/display/FilmNode.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { motionBlur } from 'three/addons/tsl/display/MotionBlur.js';
import * as THREE from 'three/webgpu';

import type { Look } from './ambience';
import { hazeNode } from './haze';
import type { QualityProfile } from './quality';

export interface Post {
  render(): void;
  /** A burst of white when a goal goes in, 0..1. */
  flash(amount: number): void;
  /** How long the shutter stays open, 0..1. Only a ball in flight earns it. */
  shutter(amount: number): void;
  dispose(): void;
}

export interface PostOptions {
  readonly renderer: THREE.WebGPURenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.Camera;
  readonly look: Look;
  readonly rain: number;
  readonly quality: QualityProfile;
  readonly noise: THREE.Texture;
  readonly drift: THREE.UniformNode<'float'>;
}

/** Longest motion trail, as a fraction of the screen. */
const MAX_SMEAR = 0.014;
const HAZE_RESOLUTION = 0.5;
/** Bright enough to bloom: lamps and LEDs, not a white shirt in the sun. */
const BLOOM_THRESHOLD = 1.5;

export function createPost(options: PostOptions): Post {
  const { renderer, scene, camera, look, rain, quality, noise, drift } = options;
  const flash = uniform(0);
  const shutter = uniform(0);

  const scenePass = pass(scene, camera, { samples: 4 });
  if (quality.motionBlur) scenePass.setMRT(mrt({ output, velocity }));
  const depth = scenePass.getTextureNode('depth');
  let beauty: THREE.Node<'vec4'> = scenePass.getTextureNode('output');

  if (quality.ambientOcclusion) {
    // Normals are rebuilt from depth, which saves writing another target.
    const occlusion = ao(depth, null as unknown as THREE.Node, camera);
    occlusion.resolutionScale = 0.5;
    occlusion.radius.value = 0.6;
    beauty = vec4(beauty.rgb.mul(mix(float(1), occlusion.getTextureNode().r, 0.75)), 1);
  }

  if (quality.volumetricSteps > 0) {
    const haze = rtt(
      hazeNode({ camera, depth, look, rain, noise, drift, steps: quality.volumetricSteps }),
      null, null,
      { type: THREE.HalfFloatType, resolutionScale: HAZE_RESOLUTION },
    );
    beauty = vec4(beauty.rgb.mul(haze.a).add(haze.rgb), 1);
  }

  if (quality.motionBlur) {
    // Capped, so a camera cut or a dropped frame smears a little, not a lot.
    const raw = scenePass.getTextureNode('velocity').xy.mul(shutter).toVar();
    const motion = raw.mul(float(MAX_SMEAR).div(raw.length().max(MAX_SMEAR)));
    beauty = motionBlur(rtt(beauty, null, null, { type: THREE.HalfFloatType }), motion, int(11));
  }

  let light: THREE.Node<'vec3'> = beauty.rgb;
  if (quality.bloom) light = light.add(bloom(beauty, 0.3, 0.6, BLOOM_THRESHOLD).rgb);

  // Grade in display space: cool shadows, warm highlights, a touch of colour.
  const mapped = agxToneMapping(light, float(look.exposure * 1.55)) as unknown as THREE.Node<'vec3'>;
  const contrast = mix(mapped, smoothstep(0, 1, mapped), 0.42);
  const luma = dot(contrast, vec3(0.2126, 0.7152, 0.0722));
  const tint = mix(vec3(...look.shadowTint), vec3(...look.highlightTint), smoothstep(0.08, 0.7, luma));
  const graded = saturation(contrast.mul(tint), float(look.saturation * (1 - rain * 0.12)));

  const vignette = smoothstep(1.05, 0.35, screenUV.sub(0.5).length().mul(1.25)).mul(0.42).add(0.58);
  const finished = mix(graded.mul(vignette), vec3(0.92, 1, 0.95), flash.mul(0.35));

  const pipeline = new THREE.RenderPipeline(renderer);
  pipeline.outputColorTransform = false;
  pipeline.outputNode = film(
    renderOutput(vec4(finished, 1), THREE.NoToneMapping, THREE.SRGBColorSpace),
    float(0.045),
  );

  return {
    render: () => pipeline.render(),
    flash: (amount) => {
      flash.value = amount;
    },
    shutter: (amount) => {
      shutter.value = amount;
    },
    dispose: () => pipeline.dispose(),
  };
}
