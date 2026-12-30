/**
 * The 3D match stage.
 *
 * Draws the same `TopDownScene` snapshot the 2D renderer draws, so the engine
 * and the match screen do not know which one is running. No game rules here.
 */
import { reflector } from 'three/tsl';
import * as THREE from 'three/webgpu';

import { createRng } from '@/engine/rng';

import type { Figure, TopDownEffects, TopDownScene } from '../topdownScene';
import type { Ambience } from './ambience';
import { LOOKS } from './ambience';
import { createAimRibbon } from './aim';
import type { AimRibbon } from './aim';
import { Athlete3D, bodyKey } from './athlete3d';
import { BALL_DISPLAY_SCALE, BALL_RADIUS, createBall } from './ball';
import { FOV_DEGREES } from './camera';
import type { Shot } from './camera';
import { createCrowd } from './crowd';
import type { Crowd } from './crowd';
import { createGoal } from './goal';
import type { Goal } from './goal';
import { FLOODLIGHT_TOWERS } from './layout';
import { createPost } from './post';
import type { Post } from './post';
import type { ActionName } from './poses';
import { QUALITY } from './quality';
import type { QualityLevel, QualityProfile } from './quality';
import { Sky, disposeTree } from './sky';
import { createStadium } from './stadium';
import type { ClubColours, Stadium } from './stadium';
import { cloudSurface, turfSurface } from './textures';
import { createTurf } from './turf';
import type { TurfOptions } from './turf';
import { createRain } from './weather';
import type { Rain } from './weather';

export interface StageOptions {
  readonly ambience: Ambience;
  readonly quality: QualityLevel;
  readonly home: ClubColours;
  readonly away: ClubColours;
  /** What the advertising boards say. */
  readonly boards: readonly string[];
  /** Skips WebGPU even where it exists. For previews of the fallback path. */
  readonly forceWebGL?: boolean;
}

/** The same faces turn up every match. */
const CROWD_SEED = 1914;
const CALM = 0.12;
/** Half a frame of open shutter, at 60fps, as film would have. */
const SHUTTER = 0.5;
const REFERENCE_FRAME = 1 / 60;

/** Half the width of the area around the ball that receives crisp shadows. */
const SHADOW_REACH = 30;

export class StageRenderer {
  private readonly options: StageOptions;
  private readonly profile: QualityProfile;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(FOV_DEGREES, 1, 0.3, 900);
  private readonly disposables: { dispose(): void }[] = [];

  private renderer: THREE.WebGPURenderer | null = null;
  private post: Post | null = null;
  private sky: Sky | null = null;
  private goal: Goal | null = null;
  private stadium: Stadium | null = null;
  private crowd: Crowd | null = null;
  private rain: Rain | null = null;
  private aim: AimRibbon | null = null;
  /** Bodies by role, kept between frames and rebuilt when the man changes. */
  private readonly athletes = new Map<string, Athlete3D>();
  private excitement = CALM;
  private lastFrameAt = 0;
  /** Below 1 on slow frames, which would otherwise blur more just for being slow. */
  private frameRatio = 1;
  private ball: THREE.Mesh | null = null;
  private key: THREE.DirectionalLight | null = null;
  private destroyed = false;
  private keyDirection = new THREE.Vector3(0, 1, 0);

  constructor(options: StageOptions) {
    this.options = options;
    this.profile = QUALITY[options.quality];
  }

  /**
   * Resolves false if the stage was destroyed while the GPU was starting up,
   * which React's StrictMode does on every mount.
   */
  async init(container: HTMLElement, width: number, height: number, dpr: number): Promise<boolean> {
    const renderer = new THREE.WebGPURenderer({
      antialias: false,
      forceWebGL: this.options.forceWebGL ?? false,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(dpr, this.profile.maxPixelRatio));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    await renderer.init();
    if (this.destroyed) {
      void renderer.dispose();
      return false;
    }

    this.renderer = renderer;
    this.build(renderer);
    this.setAspect(width, height);

    renderer.domElement.style.display = 'block';
    container.appendChild(renderer.domElement);
    return true;
  }

  private build(renderer: THREE.WebGPURenderer): void {
    const { ambience } = this.options;
    const look = LOOKS[ambience.time];
    const clouds = cloudSurface();
    const blades = turfSurface();

    this.sky = new Sky(look, ambience.rain, clouds);
    const environment = this.sky.bakeEnvironment(renderer);
    this.scene.environment = environment.texture;
    this.scene.environmentIntensity = look.environmentIntensity;
    this.scene.add(this.sky.dome);

    const { home, away, boards } = this.options;
    this.stadium = createStadium(look, home, boards);
    this.crowd = createCrowd(this.profile.crowd, home, away, createRng(CROWD_SEED));
    this.goal = createGoal();
    this.aim = createAimRibbon();
    this.ball = createBall();
    this.scene.add(
      createTurf({ blades, patches: clouds, wetness: ambience.rain, reflection: this.createMirror() }),
      this.stadium.group,
      this.crowd.mesh,
      this.goal.group,
      this.aim.mesh,
      this.ball,
    );
    if (ambience.rain > 0) {
      this.rain = createRain(ambience.rain, this.profile.rainDrops, 0.5 + look.floodlights * 0.9);
      this.scene.add(this.rain.group);
    }
    this.addLights();

    this.post = createPost({
      renderer,
      scene: this.scene,
      camera: this.camera,
      look,
      rain: ambience.rain,
      quality: this.profile,
      noise: clouds,
      drift: this.sky.drift,
    });
    this.disposables.push(clouds, blades, environment, this.post);
  }

  /** A true mirror of the scene for standing water, or null when it is not worth it. */
  private createMirror(): TurfOptions['reflection'] {
    if (this.options.ambience.rain === 0 || !this.profile.planarReflection) return null;

    const mirror = reflector({ resolutionScale: this.profile.reflectionScale, bounces: false });
    mirror.target.rotateX(-Math.PI / 2);
    this.scene.add(mirror.target);
    const straight = mirror.uvNode;
    return (ripple) => {
      mirror.uvNode = straight?.add(ripple) ?? null;
      return mirror.rgb;
    };
  }

  private addLights(): void {
    const look = LOOKS[this.options.ambience.time];
    const floodlit = look.floodlights >= 0.5;

    const key = new THREE.DirectionalLight(
      floodlit ? '#eef4ff' : look.celestialColour,
      floodlit ? 2.6 * look.floodlights : look.celestialIntensity * (1 - this.options.ambience.rain * 0.7),
    );
    this.keyDirection = floodlit
      ? new THREE.Vector3(...FLOODLIGHT_TOWERS[0]!).normalize()
      : new THREE.Vector3(...look.celestial).normalize();
    key.castShadow = true;
    key.shadow.mapSize.setScalar(this.profile.shadowMapSize);
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.03;
    key.shadow.radius = floodlit ? 3 : 2;
    const frustum = key.shadow.camera;
    frustum.left = frustum.bottom = -SHADOW_REACH;
    frustum.right = frustum.top = SHADOW_REACH;
    frustum.near = 1;
    frustum.far = 160;
    this.key = key;
    this.scene.add(key, key.target);

    if (!floodlit) return;
    // The other three banks fill in, which is what kills hard contrast at night.
    for (const tower of FLOODLIGHT_TOWERS.slice(1)) {
      const fill = new THREE.DirectionalLight('#e4edff', 0.85 * look.floodlights);
      fill.position.set(...tower);
      this.scene.add(fill);
    }
  }

  resize(width: number, height: number): void {
    this.renderer?.setSize(width, height);
    this.setAspect(width, height);
  }

  private setAspect(width: number, height: number): void {
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  /** Draws one frame, as seen from `shot`. */
  render(scene: TopDownScene, shot: Shot, effects?: TopDownEffects): void {
    if (!this.renderer || !this.post) return;

    this.aimCamera(shot, effects);

    this.placeFigures(scene);
    this.ball?.position.set(
      scene.ball.x,
      BALL_RADIUS * BALL_DISPLAY_SCALE + scene.ballHeight,
      scene.ball.y,
    );
    const hit = effects?.netImpact;
    this.goal?.bulge({ x: hit?.at.x ?? 0, y: scene.ballHeight + 0.4, z: -1.6 }, (hit?.strength ?? 0) * 0.9);

    // The shadow box travels with the action, snapped so edges do not crawl.
    const cx = Math.round(scene.focus.x);
    const cz = Math.round(scene.focus.y - 8);
    this.key?.target.position.set(cx, 0, cz);
    this.key?.position.set(cx, 0, cz).addScaledVector(this.keyDirection, 80);

    this.animate(scene, effects);
    this.post.shutter(effects && effects.trail.length > 0 ? SHUTTER * this.frameRatio : 0);
    this.post.flash(effects?.flash ?? 0);
    this.post.render();
  }

  private placeFigures(scene: TopDownScene): void {
    const seconds = performance.now() / 1000;
    const seen = new Set<string>();
    const place = (slot: string, figure: Figure, fallback: ActionName) => {
      seen.add(slot);
      let athlete = this.athletes.get(slot);
      if (athlete?.key !== bodyKey(figure)) {
        athlete?.dispose();
        athlete = new Athlete3D(figure, {
          gloves: slot === 'keeper',
          wetness: this.options.ambience.rain,
          phase: this.athletes.size * 1.7,
        });
        this.athletes.set(slot, athlete);
        this.scene.add(athlete.root);
      }
      athlete.place(figure, figure.action ?? { name: fallback, time: seconds });
    };

    place('player', scene.player, 'idle');
    place('keeper', scene.keeper, 'keeper');
    scene.teammates.forEach((figure, i) => place(`mate-${String(i)}`, figure, 'idle'));
    scene.defenders.forEach((figure, i) => place(`defender-${String(i)}`, figure, 'ready'));

    for (const [slot, athlete] of this.athletes) {
      if (seen.has(slot)) continue;
      athlete.dispose();
      this.athletes.delete(slot);
    }
  }

  /** Things that live on their own clock, whatever the match is doing. */
  private animate(scene: TopDownScene, effects?: TopDownEffects): void {
    const seconds = performance.now() / 1000;
    const delta = Math.min(0.1, seconds - this.lastFrameAt);
    this.lastFrameAt = seconds;
    this.frameRatio = Math.min(1, REFERENCE_FRAME / Math.max(delta, 1e-3));

    // A goal lifts the crowd at once; they take a few seconds to sit down.
    const goal = effects?.netImpact ? 1 : CALM;
    const settle = goal > this.excitement ? 1 : 1 - Math.exp(-delta * 0.55);
    this.excitement += (goal - this.excitement) * settle;

    this.stadium?.update(seconds);
    this.crowd?.update(seconds, this.excitement);
    this.aim?.update(scene.ball, scene.aim, seconds);
    this.rain?.update(seconds, scene.focus.x, scene.focus.y - 6);
    if (this.sky) this.sky.drift.value = seconds * 0.0012;
  }

  private aimCamera(shot: Shot, effects?: TopDownEffects): void {
    this.camera.position.set(...shot.position);
    this.camera.position.x += effects?.shakeX ?? 0;
    this.camera.position.y += effects?.shakeY ?? 0;
    this.camera.lookAt(...shot.target);
  }

  destroy(): void {
    this.destroyed = true;
    for (const athlete of this.athletes.values()) athlete.dispose();
    disposeTree(this.scene);
    for (const item of this.disposables) item.dispose();
    void this.renderer?.dispose();
    this.renderer?.domElement.remove();
    this.renderer = null;
    this.post = null;
  }
}
