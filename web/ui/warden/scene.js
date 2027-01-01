// Draws the warden with three.js. He, his clothes and the air around him are all grains of dust.
import {
  BoxGeometry, BufferAttribute, BufferGeometry, Color, Euler, InstancedBufferAttribute, InstancedMesh,
  LinearSRGBColorSpace, Matrix4, Mesh, PerspectiveCamera, Points, Scene, ShaderMaterial, SphereGeometry, Vector2, Vector3, Vector4, WebGLRenderer, WebGLRenderTarget,
} from "three";
import { drawing } from "../dom.js";
import { EFFECTS, dice, dust, globe, solid } from "./figure.js";

const FOV = 24;
const TAN = Math.tan((FOV * Math.PI) / 360);
const WIDTH = 74;
const BOTTOM = -52;
const FRONT = 20; // how far his face stands in front of the middle
const CROWN = 27; // the top of the picture when he wears no hat
const RETREAT = 0.35; // for a tall hat the camera goes back this part of the way, for the rest he sinks
const PIVOT = [0, -14, -2];
const AIR_TOP = 60; // px, about the height of the header
const PLANET = { x: 0, y: -13, z: 0, radius: 33 };
const GRAINS = 60_000;
const MOTES = 7_000;
const GRAINS_EACH = 10; // on every cube of his clothes: the same on all of them, or one thing would look finer than another
const FAINT = 0.62; // how much a thing in the air holds back, see clothes.js
const FRAME_DOTS = 9; // along an edge of the box around it
export const FALL = 230; // cubes per second squared
const LUMP = 2; // cubes: what breaks falls into pieces of this size...
const SPREAD = 0.62; // ...that fly so far, 1 was all over the page
const FINE = 760; // px: a picture of him is drawn at least this high and then made smaller, or the grains would run together

/** The window without its scroll bar: what a canvas over the whole page really covers. */
const windowSize = () => [document.documentElement.clientWidth, document.documentElement.clientHeight];

const effectUniforms = EFFECTS.map((name) => `uniform float ${name};`).join(" ");

const poseShader = /* glsl */ `
  uniform vec3 uHead; // yaw, pitch, roll
  uniform vec3 uBody;
  uniform float uBreath, uTime, uPixels, uDanger, uLight;
  uniform vec3 uBlue, uDangerColor, uInk;
  ${effectUniforms}

  mat3 turn(vec3 a) {
    float cy = cos(a.x), sy = sin(a.x), cx = cos(a.y), sx = sin(a.y), cz = cos(a.z), sz = sin(a.z);
    mat3 yaw = mat3(cy, 0., -sy, 0., 1., 0., sy, 0., cy);
    mat3 pitch = mat3(1., 0., 0., 0., cx, sx, 0., -sx, cx);
    mat3 roll = mat3(cz, sz, 0., -sz, cz, 0., 0., 0., 1.);
    return yaw * pitch * roll;
  }

  // The shoulders stay, the head turns, the neck twists in between.
  float follow(float height) { return smoothstep(-30., -13., height); }
  mat3 poseTurn(float share) { return turn(mix(uBody, uHead, share)); }
  vec3 pose(vec3 place, float share, mat3 rotation) {
    vec3 pivot = vec3(${PIVOT.map((value) => value.toFixed(1)).join(", ")});
    vec3 moved = rotation * (place - pivot) + pivot;
    moved.y += uBreath * mix(0.45, 1., share);
    moved.z += uBreath * (1. - share) * 0.6;
    return moved;
  }
`;

const dustVertex = /* glsl */ `
  attribute vec3 aSeed;
  attribute vec4 aSpot; // the same grain on the globe, and what it is there
  uniform float uWave, uSpin, uTilt, uMorph, uClear, uWhole, uForm, uVeil;
  uniform vec2 uAir, uTall; // the ends of the window in his world: left and right, low and high
  uniform vec4 uMark; // the chosen place on the globe, and how bright it is
  uniform vec3 uWaveAt, uLamp;
  varying vec4 vColor;
  ${poseShader}

  void main() {
    float share = follow(position.y);
    mat3 rotation = poseTurn(share);
    vec3 facing = rotation * normal;
    // Most grains lie on him, a few hang in the air next to him.
    vec3 place = position + normal * (pow(aSeed.y, 9.) * 2.2 + (aSeed.z - 0.5) * 0.4);
    float fade = 1.;
    float extra = 0.; // light added by what he is doing
    float cold = 0.;  // and how blue it is

    // A ring that runs from the touched point.
    if (uWave > 0.) {
      float gap = (distance(position, uWaveAt) - uWave * 90.) / 4.;
      float ring = exp(-gap * gap) * (1. - pow(uWave, 5.)); // bright until the end of him
      place += normal * ring * 2.4;
      extra += ring * 0.8;
      cold = max(cold, ring);
    }
    // Speaking: rings run from the middle of his face.
    if (ripple > 0.) {
      float away = distance(position, vec3(0., 5., 17.));
      float ring = pow(0.5 + 0.5 * sin(away * 0.55 - uTime * 3.4), 6.) * exp(-away / 30.) * ripple;
      place += normal * ring * 1.6;
      extra += ring * 0.75;
      cold = max(cold, ring);
    }
    // Scanning: a line of light goes up and down.
    if (scan > 0.) {
      float line = mix(-46., 24., 0.5 - 0.5 * cos(uTime * 0.9));
      float gap = (position.y - line) / 1.1;
      float bar = exp(-gap * gap) + 0.28 * exp(-abs(gap) / 7.);
      place += normal * exp(-gap * gap) * 0.8 * scan;
      extra += bar * scan * (0.45 + 0.6 * aSeed.x);
      cold = max(cold, bar * scan);
    }
    // Reading: lines of text slide over his face.
    if (read > 0.) {
      float row = floor(position.y / 2.6);
      float inside = step(0.5, fract(position.y / 2.6));
      float word = step(0.42, fract(sin(floor((position.x + uTime * (3. + mod(row, 3.) * 1.6)) / 3.1) * 12.9 + row * 78.2) * 43758.5));
      float text = inside * word * smoothstep(-30., -8., position.y) * read;
      extra += text * 0.55 * (0.4 + aSeed.x);
      cold = max(cold, text * 0.8);
    }

    // Where the arms lie against the chest, and the light on the chest: the body goes on below the neck.
    float arm = (abs(position.x) - 21.5 - (position.y + 50.) * 0.06) / 0.55;
    float below = smoothstep(-39., -49., position.y) * step(0., position.z);
    extra += below * exp(-arm * arm) * 0.5 * aSeed.x;
    extra += smoothstep(-26., -40., position.y) * 0.07 * aSeed.x;

    // A new page: he comes apart into a whirl of grains and is put together again.
    if (uMorph > 0.) {
      float t = clamp(uMorph * 1.5 - aSeed.y * 0.5, 0., 1.);
      float lift = sin(t * 3.14159);
      float round = lift * (aSeed.z - 0.35) * 0.9;
      place += normal * lift * (0.8 + 5. * aSeed.x * aSeed.x);
      place.xz = mat2(cos(round), sin(round), -sin(round), cos(round)) * place.xz;
      place.y += lift * (aSeed.z - 0.5) * 5.;
      fade *= 1. - lift * 0.55;
      cold = max(cold, lift * step(0.6, aSeed.z));
    }

    // Limits: one side of him is not covered and drifts off.
    if (scatter > 0.) {
      float side = smoothstep(-3., 24., position.x + (aSeed.x - 0.5) * 16.) * scatter;
      float gone = fract(aSeed.y * 5. + uTime * 0.09 * (0.5 + aSeed.z));
      place += side * gone * vec3(14. + aSeed.x * 9., 3. + sin(aSeed.z * 30. + uTime) * 4., (aSeed.z - 0.5) * 14.);
      fade *= 1. - side * smoothstep(0.25, 1., gone);
      extra += side * 0.08 * aSeed.x;
      cold = max(cold, side * 0.5);
    }
    // Working: the crown gives off sparks.
    if (stream > 0.) {
      float up = step(0.88, aSeed.z) * smoothstep(-6., 10., position.y) * stream;
      float rise = fract(aSeed.x * 9. + uTime * 0.42 * (0.6 + aSeed.y));
      place.y += up * rise * 15.;
      place.x *= 1. + up * rise * 0.2;
      fade *= 1. - up * rise;
      extra += up * 0.35;
      cold = max(cold, up);
    }

    // Dressed in a whole set: a few grains rise from him like sparks, and his outline is softer and wider.
    if (uWhole > 0.) {
      float spark = step(0.982, aSeed.z) * uWhole;
      float rise = fract(aSeed.x * 7. + uTime * 0.12 * (0.5 + aSeed.y));
      place += normal * spark * rise * 9.;
      place.y += spark * rise * 13.;
      place.x += spark * sin(uTime * 0.9 + aSeed.x * 40.) * rise * 2.;
      fade *= 1. - spark * rise * rise;
      extra += spark * (0.75 + 0.25 * sin(uTime * 3. + aSeed.y * 50.));
      cold = max(cold, spark);
    }

    vec3 world = pose(place, share, rotation);
    vec3 toEye = normalize(cameraPosition - world);
    float rim = pow(1. - clamp(dot(facing, toEye), 0., 1.), 2.3 - uWhole * 0.6);
    float lamp = pow(clamp(dot(facing, uLamp), 0., 1.), 5.);
    float twinkle = 0.82 + 0.18 * sin(uTime * 2.2 + aSeed.y * 60.);
    float glow = (0.05 + rim * (0.12 + 1.05 * aSeed.x * aSeed.x) + lamp * 0.34 * aSeed.x) * twinkle + extra;
    glow *= 1. - sleep * 0.45;
    glow += uDanger * 0.3 * aSeed.x;
    // On a white page he is drawn like an engraving: more grains where it is darker.
    glow += uLight * (0.2 + 0.32 * aSeed.x);
    float blue = max(smoothstep(-0.3, 0.6, facing.x), cold);
    float behind = step(facing.z, -0.35);

    // The grains fly over and become the Earth.
    float flight = smoothstep(0., 1., clamp(globe * 1.8 - aSeed.y * 0.8, 0., 1.));
    if (flight > 0.) {
      float cs = cos(uSpin), sn = sin(uSpin);
      vec3 n = vec3(aSpot.x * cs + aSpot.z * sn, aSpot.y, aSpot.z * cs - aSpot.x * sn);
      n = vec3(n.x, n.y * cos(uTilt) - n.z * sin(uTilt), n.y * sin(uTilt) + n.z * cos(uTilt));
      vec3 earth = vec3(${[PLANET.x, PLANET.y, PLANET.z].map((value) => value.toFixed(1)).join(", ")}) + n * (${PLANET.radius.toFixed(1)} + (aSpot.w > 1.5 ? aSeed.x * 2.4 : 0.));
      vec3 swing = vec3(cos(aSeed.x * 6.28), sin(aSeed.z * 6.28), sin(aSeed.x * 12.)) * sin(flight * 3.14159) * 16.;
      world = mix(world, earth, flight) + swing;
      float day = aSpot.w > 1.5 ? 1. : aSpot.w > 0.5 ? 0.3 + 0.5 * aSeed.x : 0.1;
      day += (1. - abs(n.z)) * 0.18;
      day *= n.z > 0. ? 1. : 0.16 * uClear;
      // Rings run out from the chosen place.
      float gone = distance(aSpot.xyz, uMark.xyz);
      float wave = pow(0.5 + 0.5 * cos(gone * 42. - uTime * 4.), 4.) * exp(-gone * 9.) * uMark.w;
      day += wave * 1.4 * step(0., n.z);
      glow = mix(glow, day + uLight * 0.12, flight);
      blue = mix(blue, max(aSpot.w > 1.5 ? 1. : 0.25 * step(aSpot.w, 0.5), min(wave * 3., 1.)), flight);
      fade = mix(fade, 1., flight);
      behind *= 1. - flight;
    }

    // A page without him: his grains lie over the whole window, most of them in long slow waves, and gather again later.
    float loose = smoothstep(0., 1., clamp(dust * 1.7 - aSeed.x * 0.7, 0., 1.));
    if (loose > 0.) {
      float wide = uAir.y - uAir.x, high = uTall.y - uTall.x;
      float own = fract(aSeed.x * 91.7 + aSeed.z * 13.3); // where along the window
      float layer = floor(fract(aSeed.y * 47.1) * 4.);    // which wave
      float drift = fract(own + uTime * (0.0016 + 0.0011 * layer));
      float at = drift * 6.28318;
      // Two shapes, so that they regroup from one such page to the next: a sea along the bottom, or a stream across.
      float sea = 0.05 + 0.055 * layer + 0.035 * sin(at * (1. + layer) + uTime * 0.21 + layer * 1.9) + 0.022 * sin(at * 3. - uTime * 0.17 + layer);
      float river = 1.02 - 0.92 * drift + 0.09 * sin(at * 1.5 + layer * 0.7 + uTime * 0.13) + 0.035 * (layer - 1.5);
      float thick = aSeed.z - 0.5;
      float line = mix(sea + thick * abs(thick) * 0.2, river + thick * abs(thick) * 0.42, uForm);
      float stray = step(0.86, fract(aSeed.z * 31.7)); // the others are anywhere
      // A veil: all of them are anywhere, thin and even, so the words of a full page stay readable.
      line = mix(line, fract(aSeed.y * 17.9 + sin(uTime * 0.05 + aSeed.x * 40.) * 0.012), max(stray, smoothstep(0., 1., clamp(uVeil * 1.5 - aSeed.y * 0.5, 0., 1.))));
      vec3 spread = vec3(uAir.x + wide * (drift * 1.04 - 0.02), uTall.x + high * line, -20.);
      float lift = sin(loose * 3.14159);
      vec3 swing = vec3(cos(aSeed.y * 6.28), sin(aSeed.z * 6.28), 0.) * lift * 12.;
      world = mix(world, spread, loose) + swing;
      float soft = 0.5 * (0.1 + 0.62 * pow(aSeed.x, 3.)) * (0.72 + 0.28 * sin(at * 5. - uTime * 0.6 + layer)) * twinkle;
      // Under the words in the middle it is quieter.
      soft *= mix(1., 0.6, uForm) * mix(1., 0.55, stray) * mix(1., 0.5, uVeil);
      glow = mix(glow, soft + uLight * 0.1, loose);
      blue = mix(blue, 0.35 + 0.65 * step(1.5, layer), loose);
      fade = mix(fade, 1., loose);
      behind *= 1. - loose;
    }

    vec3 color = mix(uInk, uBlue, clamp(blue, 0., 1.));
    color = mix(color, uDangerColor, uDanger);
    vec4 seen = viewMatrix * vec4(world, 1.);
    float bright = clamp(glow, 0., 1.);
    float size = 0.13 + 0.15 * bright + 0.1 * step(0.94, aSeed.z) + flight * step(1.5, aSpot.w) * 0.16;
    vColor = vec4(color, bright * fade);
    gl_Position = projectionMatrix * seen;
    gl_PointSize = max(size * uPixels / -seen.z, 1.);
    if (behind > 0.5 || fade * bright < 0.012) gl_Position = vec4(2., 2., 2., 1.);
  }
`;

const plainFragment = /* glsl */ `
  varying vec4 vColor;
  void main() { gl_FragColor = vColor; }
`;

const solidVertex = /* glsl */ `
  varying float vAlpha;
  ${poseShader}
  void main() {
    float share = follow(position.y);
    vAlpha = 1. - smoothstep(0., 0.35, max(globe, dust));
    vAlpha *= 1. - scatter * smoothstep(0., 18., position.x);
    gl_Position = projectionMatrix * viewMatrix * vec4(pose(position, share, poseTurn(share)), 1.);
  }
`;

const solidFragment = /* glsl */ `
  varying float vAlpha;
  uniform vec3 uPage;
  void main() {
    if (vAlpha < 0.02) discard;
    gl_FragColor = vec4(uPage, vAlpha);
  }
`;

// The inside of the globe: it hides what is behind, and the far side of the Earth.
const coreVertex = /* glsl */ `
  varying vec3 vSide;
  void main() {
    vSide = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }
`;
const coreFragment = /* glsl */ `
  uniform vec3 uPage, uBlue;
  uniform float globe;
  varying vec3 vSide;
  void main() {
    float edge = pow(1. - clamp(vSide.z, 0., 1.), 3.);
    gl_FragColor = vec4(mix(uPage, uBlue, edge * 0.3), smoothstep(0.55, 1., globe));
  }
`;

// The air: loose dust that gathers into rings, a halo or a rising stream.
const moteVertex = /* glsl */ `
  attribute vec4 aSeed;
  varying vec4 vColor;
  uniform vec2 uAir; // the left and the right end of the window in his world
  ${poseShader}

  void main() {
    float wander = uTime * (0.4 + aSeed.w);
    vec3 air = vec3(mix(uAir.x, uAir.y, aSeed.x), mix(-60., 40., pow(aSeed.y, 1.5)), -42. + aSeed.z * 60.);
    air += vec3(sin(wander * 0.31 + aSeed.y * 50.), cos(wander * 0.23 + aSeed.x * 50.), sin(wander * 0.19)) * 5.;
    float low = smoothstep(5., -55., air.y);
    float glow = (0.05 + 0.28 * low) * (0.4 + aSeed.w) * (0.75 + 0.25 * sin(uTime * 1.3 + aSeed.x * 80.));
    float blue = aSeed.w;
    vec3 place = air;

    // Two belts that guard his head.
    float second = step(0.5, aSeed.w);
    float angle = aSeed.x * 6.28318 + uTime * (second > 0.5 ? -0.42 : 0.34);
    float belt = 27. + (aSeed.z - 0.5) * (second > 0.5 ? 2. : 5.);
    vec3 ring = vec3(cos(angle) * belt, (aSeed.y - 0.5) * 1.6, sin(angle) * belt);
    float lean = second > 0.5 ? -0.42 : 0.3;
    ring = vec3(ring.x * cos(lean) - ring.y * sin(lean), ring.x * sin(lean) + ring.y * cos(lean) + ring.z * 0.16, ring.z);
    ring.y += 3.;
    float dash = step(0.24, fract(aSeed.x * 18.));
    float here = clamp(orbit * 1.6 - aSeed.y * 0.6, 0., 1.);
    here = here * here * (3. - 2. * here);
    place = mix(place, ring, here);
    glow = mix(glow, (0.35 + 0.6 * aSeed.y) * dash, here);

    // A round frame for the portrait.
    // It is made of squares, two rows of them, and each square of grains. Lights run along it.
    float cells = 84.;
    float cell = floor(aSeed.x * cells);
    float row = step(0.6, aSeed.z);
    float turnAngle = (cell + 0.5 * row) / cells * 6.28318 + uTime * 0.05;
    vec3 frame = vec3(cos(turnAngle), sin(turnAngle), 0.) * (29. + row * 2.2) + vec3(0., 1., -14.);
    frame.xy += (vec2(fract(aSeed.x * cells), aSeed.y) - 0.5) * (1.3 - row * 0.5);
    here = clamp(halo * 1.6 - aSeed.y * 0.6, 0., 1.);
    here = here * here * (3. - 2. * here);
    place = mix(place, frame, here);
    float run = fract(cell / cells * 3. - uTime * 0.16 * (1. - 2. * row));
    glow = mix(glow, (0.22 + 0.75 * run * run * run) * (1. - row * 0.35), here);
    blue = mix(blue, 0.5 + 0.5 * sin(turnAngle + 0.6), here);

    // While something runs, the air streams up past him.
    float rise = fract(aSeed.y + uTime * 0.16 * (0.5 + aSeed.w));
    vec3 flow = vec3((aSeed.x - 0.5) * mix(92., 46., rise), mix(-56., 36., rise), -8. - aSeed.z * 26.);
    place = mix(place, flow, stream);
    glow = mix(glow, 0.32 * sin(rise * 3.14159) * (0.3 + aSeed.w), stream);

    // Asleep: slow breath rises from him.
    place.y += sleep * sin(uTime * 0.4 + aSeed.x * 20.) * 3.;
    glow += uLight * glow * 0.5;

    vec3 color = mix(uInk, uBlue, smoothstep(0.25, 0.75, blue));
    color = mix(color, uDangerColor, uDanger);
    vec4 seen = viewMatrix * vec4(place, 1.);
    float gathered = max(orbit, halo);
    vColor = vec4(color, clamp(glow, 0., 1.));
    gl_Position = projectionMatrix * seen;
    gl_PointSize = max((0.16 + 0.16 * aSeed.w + gathered * 0.12) * uPixels / -seen.z, 1.);
  }
`;

// The light on cloth, for its solid cubes and for the grains on them.
const clothShader = /* glsl */ `
  attribute vec4 aLook;   // tone, openness (to 255), ring (1 the collar ring, 2 what it covers), random (to 255)
  attribute vec3 aFacing; // direction of the surface
  attribute vec3 aFolded; // the same three for the folded thing: where, what, which way
  attribute vec4 aFoldedLook;
  attribute vec3 aFoldedFacing;
  attribute float aRank;  // when it sets out, see ORDER in clothes.js
  uniform mat4 uLoose, uHome; // the two ends of the stream: in the hand or in the air, and on him
  uniform float uFlow;    // below 0 no stream, 0 all loose, 1 all on him
  uniform float uFaint, uScatter, uWrap;
  uniform float uFolded;  // 1: folded while it is loose
  uniform float uOn, uMorph; // 1: it is on him, so it comes apart with him when the page turns
  uniform vec3 uArc;
  uniform vec3 uShadow[TONES];
  uniform vec3 uLit[TONES];
  uniform float uRing;
  uniform float uBroken; // seconds since it broke, below 0 it is whole
  uniform float uLasts;  // seconds until nothing is left of it
  uniform vec3 uHit, uSpeed; // where it touched the edge of the window, and how fast it was
  uniform vec3 uRoom;    // the left, the right and the lower edge
  ${poseShader}

  float chance(vec3 at) { return fract(sin(dot(at, vec3(12.99, 78.23, 37.72))) * 43758.55); }
  // Where a piece of a broken thing is by now, from where it was: no piece remembers anything. number: which piece it is;
  // radius: half its height; left: how much there still is of it.
  vec3 apart(vec3 from, vec3 number, float radius, float dusty, out float left) {
    const float FALL = ${FALL.toFixed(1)};
    float t = uBroken;
    vec3 luck = vec3(chance(number), chance(number + 7.1), chance(number + 3.7));
    float hard = length(uSpeed);
    // It flies on as it flew, a little slower, and away from where it was hit.
    vec3 speed = uSpeed * (0.45 + 0.5 * luck.x) + (luck - 0.5) * (12. + hard * 0.3);
    speed += normalize(from - uHit + (luck - 0.5) * 6. + vec3(0., 0.01, 0.)) * (14. + hard * 0.34) * (0.3 + luck.y) * (1. + dusty * 0.6);
    speed *= ${SPREAD};
    speed.z *= 0.35;
    vec3 at = from;
    at.xz += speed.xz * (1. - exp(-1.4 * t)) / 1.4;
    at.x = at.x > uRoom.y ? uRoom.y - (at.x - uRoom.y) * 0.4 : at.x < uRoom.x ? uRoom.x + (uRoom.x - at.x) * 0.4 : at.x;
    // Down to the floor and up again, every time less.
    float ground = uRoom.z + radius * length(modelMatrix[0].xyz);
    float high = max(from.y - ground, 0.);
    float up = speed.y;
    at.y = ground;
    for (int i = 0; i < 4; i++) {
      float lands = (up + sqrt(up * up + 2. * FALL * high)) / FALL;
      if (t < lands) {
        at.y += high + up * t - 0.5 * FALL * t * t;
        break;
      }
      t -= lands;
      up = (FALL * lands - up) * (0.28 + 0.3 * luck.z);
      high = 0.;
    }
    left = 1. - smoothstep(0.5 + 0.3 * luck.y, 0.72 + 0.28 * luck.y, uBroken / uLasts * (1. + dusty * 0.7));
    return at;
  }
  vec3 lumpOf(vec3 cell) { return floor((cell + 0.5) / LUMP); }
  mat3 tumble(vec3 number) {
    vec3 spin = (vec3(chance(number + 1.3), chance(number + 5.9), chance(number + 9.2)) - 0.5) * 16. * (1. - exp(-1.8 * uBroken));
    return turn(spin);
  }
  // A place on a lump: the lump flies as one, turns over and over, and its place goes with it.
  vec3 onLump(vec3 place, vec3 lump, out float left) {
    vec3 middle = (modelMatrix * vec4((lump + 0.5) * LUMP - 0.5, 1.)).xyz;
    vec3 at = apart(middle, lump, LUMP * 0.45, 0., left);
    return at + tumble(lump) * (place - middle) * left;
  }

  // How much of a grain or cube is there at all.
  float present(vec4 look) {
    float size = look.z > 1.5 ? 1. - uRing : look.z > 0.5 ? uRing : 1.;
    return size * (1. - smoothstep(0., 0.4, max(globe, dust)));
  }
  vec3 facingOf(mat4 m, vec3 way) {
    return mat3(normalize(m[0].xyz), normalize(m[1].xyz), normalize(m[2].xyz)) * way;
  }
  float flown(float rank) { return clamp(uFlow * 1.6 - rank * 0.6, 0., 1.); }
  vec3 cloth(vec3 soft, vec4 look) {
    float open = look.y / 255.;
    float light = smoothstep(-0.5, 1., dot(soft, normalize(vec3(-0.72, 0.5, 0.52)))) * mix(0.4, 1., open);
    int tone = int(look.x + 0.5);
    vec3 color = mix(uShadow[tone], uLit[tone], clamp(light, 0., 1.));
    float edge = pow(1. - clamp(soft.z, 0., 1.), 2.2);
    color = mix(color, uBlue, edge * clamp(soft.x + 0.35, 0., 1.) * open * 0.7);
    color = mix(color, uInk, uLight * edge * 0.55); // white things need an outline on a white page
    return mix(color, uDangerColor * (0.4 + light * 0.7), uDanger * 0.55);
  }
`;

const cubeVertex = /* glsl */ `
  varying vec3 vColor;
  uniform vec3 uPage;
  ${clothShader}
  void main() {
    mat4 at = modelMatrix;
    // In the air there are only grains: solid cubes would show the thing as a dark shape over what is behind it.
    float size = 1. - clamp(uFaint / ${FAINT.toFixed(2)}, 0., 1.);
    bool folded = uFolded > 0.5;
    if (uFlow >= 0.) {
      // All solid cubes go before the grains leave and come back when they have landed, so the thing is never in two pieces.
      at = uFlow < 0.5 ? uLoose : uHome;
      folded = folded && uFlow < 0.5;
      size *= uFlow < 0.5 ? (1. - smoothstep(0., 0.12, uFlow)) * (1. - uScatter) : smoothstep(0.9, 1., uFlow);
    }
    if (uMorph > 0.) size *= 1. - uOn * smoothstep(0., 0.12, uMorph) * (1. - smoothstep(0.86, 1., uMorph));
    vec4 look = folded ? aFoldedLook : aLook;
    vec3 cell = folded ? aFolded : instanceMatrix[3].xyz;
    size *= present(look);
    vColor = mix(uPage, cloth(facingOf(at, folded ? aFoldedFacing : aFacing), look), mix(0.5, 0.6, uLight) * (1. - uFaint * 0.6));
    if (uBroken >= 0.) {
      // Lumps of it, and single cubes that came off. Nothing covers them now, so they have the full colour.
      float left;
      vec3 lump = lumpOf(cell);
      vec3 place = (at * vec4(cell, 1.)).xyz;
      bool alone = chance(cell) > 0.72;
      vec3 number = alone ? cell : lump;
      place = alone ? apart(place, cell, 0.5, 0., left) : onLump(place, lump, left);
      vColor = cloth(tumble(number) * facingOf(at, folded ? aFoldedFacing : aFacing), look) * mix(1.15, 1., uLight);
      gl_Position = projectionMatrix * viewMatrix * vec4(place + tumble(number) * mat3(at) * position * size * left, 1.);
      return;
    }
    gl_Position = projectionMatrix * viewMatrix * at * vec4(cell + position * size * 0.96, 1.);
  }
`;
const cubeFragment = /* glsl */ `
  varying vec3 vColor;
  void main() { gl_FragColor = vec4(vColor, 1.); }
`;

const grainVertex = /* glsl */ `
  attribute float aSeed;
  varying vec4 vColor;
  ${clothShader}
  void main() {
    float folded = step(0.5, uFolded);
    vec3 from = mix(position, aFolded, folded); // as it is while it is loose
    vec3 looseFacing = mix(aFacing, aFoldedFacing, folded);
    vec4 look = folded > 0.5 ? aFoldedLook : aLook;
    float own = aLook.w / 255.;
    vec3 soft = facingOf(modelMatrix, looseFacing);
    vec3 world = (modelMatrix * vec4(from, 1.)).xyz;
    float scale = length(modelMatrix[0].xyz);
    float there = 1. - uFaint * 0.55;
    float shine = 0.42 + 0.58 * aSeed;
    if (uFlow >= 0.) {
      float t = flown(aRank + (own - 0.5) * 0.14);
      if (t > 0.5) look = aLook;
      // A scarf lands at its knot and runs around the neck from there. A chain (uWrap 2) lands in front and runs both ways.
      float wrap = uWrap > 1.5 ? 1. : uWrap * (1. - uScatter);
      float round = atan(position.x, position.z + 2.);
      float along = mix(uWrap > 1.5 ? 0. : -0.5, round, smoothstep(0.45, 1., t));
      vec3 tied = vec3(sin(along), 0., cos(along)) * length(position.xz + vec2(0., 2.)) + vec3(0., position.y, -2.);
      vec3 home = (uHome * vec4(mix(position, tied, wrap), 1.)).xyz;
      vec3 wild = vec3(sin(aSeed * 41. + uTime), cos(own * 53. + uTime * 0.8), sin(own * 29.)) * uScatter * 9. * (1. - t);
      float way = smoothstep(0., mix(1., 0.6, min(uWrap, 1.)), t);
      float bow = sin(t * 3.14159);
      world = mix((uLoose * vec4(from, 1.)).xyz, home, way) + bow * uArc + wild;
      world += vec3(sin(aSeed * 60.), cos(aSeed * 47.), sin(own * 38.)) * bow * 2.2;
      soft = normalize(mix(facingOf(uLoose, looseFacing), facingOf(uHome, aFacing), t) + vec3(0., 0., 0.001 + bow * 0.6));
      scale = mix(length(uLoose[0].xyz), length(uHome[0].xyz), t);
      there *= mix(1., smoothstep(0., 0.5, t), uScatter);
    }
    if (uBroken >= 0.) {
      // Most of the grains stay on the lumps, the others are dust.
      float left;
      world = aSeed > 0.7 ? apart(world, vec3(aSeed, own, aSeed * own) * 90., 0.2, 1., left) : onLump(world, lumpOf(from - looseFacing * 0.8), left);
      there *= left;
      soft.z = abs(soft.z); // what was behind may be seen now
    }
    // A new page: his clothes come apart with him, in the same whirl.
    if (uMorph > 0. && uOn > 0.5) {
      float t = clamp(uMorph * 1.5 - own * 0.5, 0., 1.);
      float lift = sin(t * 3.14159);
      float round = lift * (aSeed - 0.35) * 0.9;
      world += soft * lift * (0.8 + 5. * aSeed * aSeed);
      world.xz = mat2(cos(round), sin(round), -sin(round), cos(round)) * world.xz;
      world.y += lift * (fract(own * 7.) - 0.5) * 5.;
      there *= 1. - lift * 0.55;
      soft = normalize(soft + vec3(0., 0., lift));
    }
    there *= present(look);
    vec4 seen = viewMatrix * vec4(world, 1.);
    vColor = vec4(cloth(soft, look) * mix(0.75 + 0.5 * aSeed, 1., uLight), shine * there);
    gl_Position = projectionMatrix * seen;
    gl_PointSize = max((0.24 + 0.2 * aSeed) * scale * uPixels / -seen.z, 1.);
    if (soft.z < -0.3 || there < 0.02) gl_Position = vec4(2., 2., 2., 1.);
  }
`;

// A box of dots around a thing that drifts by. The rarer the thing, the more its box glows and beats.
const frameVertex = /* glsl */ `
  varying vec4 vColor;
  uniform float uFaint;
  uniform vec4 uKind;  // its colour, and how strong the box is
  uniform vec2 uPulse; // beats per second, and how deep they are
  uniform float uRainbow;
  ${poseShader}
  void main() {
    vec4 seen = viewMatrix * modelMatrix * vec4(position, 1.);
    float scale = length(modelMatrix[0].xyz);
    float corner = step(1.45, abs(position.x) + abs(position.y) + abs(position.z));
    vec3 color = mix(uKind.rgb, uInk, corner * 0.5);
    float along = dot(position, vec3(1., 1.4, 0.8));
    color = mix(color, 0.55 + 0.45 * cos(6.283 * (uTime * 0.12 + along * 0.3 + vec3(0., 0.33, 0.67))), uRainbow);
    float beat = 1. - uPulse.y * (0.5 + 0.5 * cos(6.28318 * uPulse.x * uTime));
    vColor = vec4(color, (0.5 + 0.5 * corner) * uKind.a * beat * (1. - uFaint * 0.4) * (1. - smoothstep(0., 0.4, max(globe, dust))) * smoothstep(0., 3., scale));
    gl_Position = projectionMatrix * seen;
    gl_PointSize = max((0.34 + 0.3 * corner) * uPixels / -seen.z, 1.);
  }
`;

const seedOf = ({ x, y, z }) => Math.abs(Math.sin(x * 12.99 + y * 78.23 + z * 37.72) * 43758.55) % 1;

export function createScene(canvas, tones, world) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "low-power" });
  renderer.setClearColor(0x000000, 0);
  // The shaders write the colours as they are to be seen. Said here, or three.js would build every shader once more for picture().
  renderer.outputColorSpace = LinearSRGBColorSpace;
  const scene = new Scene();
  const camera = new PerspectiveCamera(FOV, 1, 10, 2000);
  const colors = () => Array.from({ length: tones }, () => new Color());
  const uniforms = {
    uHead: { value: new Vector3() },
    uBody: { value: new Vector3() },
    uBreath: { value: 0 },
    uTime: { value: 0 },
    uSpin: { value: 0 },
    uTilt: { value: 0 },
    uClear: { value: 0 },
    uMark: { value: new Vector4(0, 0, 1, 0) },
    uDanger: { value: 0 },
    uLight: { value: 0 },
    uWave: { value: 0 },
    uWhole: { value: 0 },
    uMorph: { value: 0 },
    uWaveAt: { value: new Vector3(0, 0, 16) },
    uLamp: { value: new Vector3(0, 0, 1) },
    uPixels: { value: 1 },
    uBlue: { value: new Color() },
    uInk: { value: new Color() },
    uPage: { value: new Color() },
    uDangerColor: { value: new Color() },
    uShadow: { value: colors() },
    uLit: { value: colors() },
    uRing: { value: 1 },
    uBroken: { value: -1 },
    uLasts: { value: 1 },
    uHit: { value: new Vector3() },
    uSpeed: { value: new Vector3() },
    uRoom: { value: new Vector3() },
    uFlow: { value: -1 },
    uFaint: { value: 0 },
    uScatter: { value: 0 },
    uWrap: { value: 0 },
    uFolded: { value: 0 },
    uOn: { value: 0 },
    uAir: { value: new Vector2(-75, 75) },
    uTall: { value: new Vector2(-52, 40) },
    uForm: { value: 0 },
    uVeil: { value: 0 },
    uKind: { value: new Vector4(1, 1, 1, 1) },
    uPulse: { value: new Vector2() },
    uRainbow: { value: 0 },
    uArc: { value: new Vector3() },
    uLoose: { value: new Matrix4() },
    uHome: { value: new Matrix4() },
    ...Object.fromEntries(EFFECTS.map((name) => [name, { value: 0 }])),
  };
  const shader = (vertexShader, fragmentShader, extra = {}) =>
    new ShaderMaterial({ uniforms, vertexShader, fragmentShader, ...extra });
  const seeThrough = { transparent: true, depthWrite: false };
  const add = (Kind, geometry, material, order) => {
    const part = new Kind(geometry, material);
    part.frustumCulled = false; // the shader moves it
    part.renderOrder = order;
    scene.add(part);
    return part;
  };

  // --- Him ---
  const figure = solid();
  const bodyGeometry = new BufferGeometry();
  bodyGeometry.setAttribute("position", new BufferAttribute(new Float32Array(figure.places), 3));
  bodyGeometry.setIndex(figure.faces);
  const his = [add(Mesh, bodyGeometry, shader(solidVertex, solidFragment, { transparent: true }), 1)];

  const amount = innerWidth < 760 ? GRAINS / 2 : GRAINS;
  const specks = dust(amount);
  const dustGeometry = new BufferGeometry();
  dustGeometry.setAttribute("position", new BufferAttribute(specks.places, 3));
  dustGeometry.setAttribute("normal", new BufferAttribute(specks.normals, 3));
  dustGeometry.setAttribute("aSeed", new BufferAttribute(specks.seeds, 3));
  dustGeometry.setAttribute("aSpot", new BufferAttribute(globe(amount, world), 4));
  his.push(add(Points, dustGeometry, shader(dustVertex, plainFragment, seeThrough), 3));

  const core = add(Mesh, new SphereGeometry(PLANET.radius - 0.4, 64, 40), shader(coreVertex, coreFragment, { transparent: true }), 2);
  core.position.set(PLANET.x, PLANET.y, PLANET.z);

  // --- The air around him ---
  const random = dice(3);
  const moteGeometry = new BufferGeometry();
  moteGeometry.setAttribute("position", new BufferAttribute(new Float32Array(MOTES * 3), 3));
  moteGeometry.setAttribute("aSeed", new BufferAttribute(Float32Array.from({ length: MOTES * 4 }, random), 4));
  add(Points, moteGeometry, shader(moteVertex, plainFragment, seeThrough), 2);

  // --- His clothes ---
  const cube = new BoxGeometry(1, 1, 1);
  const defines = { TONES: tones, LUMP: LUMP.toFixed(1) };
  const cubeMaterial = shader(cubeVertex, cubeFragment, { defines });
  const grainMaterial = shader(grainVertex, plainFragment, { defines, ...seeThrough });
  const frameMaterial = shader(frameVertex, plainFragment, seeThrough);
  /** dots: along an edge. */
  function boxOf(dots) {
    const geometry = new BufferGeometry();
    const edges = [];
    for (let i = 0; i <= dots; i++) {
      const along = i / dots - 0.5;
      for (const a of [-0.5, 0.5]) for (const b of [-0.5, 0.5]) edges.push(along, a, b, a, along, b, a, b, along);
    }
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(edges), 3));
    return geometry;
  }
  const frameGeometry = boxOf(FRAME_DOTS);
  // The graphics card needs up to half a second to build these shaders. It does so aside, before the first thing is seen.
  const samples = new Scene();
  samples.add(new InstancedMesh(cube, cubeMaterial, 0), new Points(frameGeometry, grainMaterial), new Points(frameGeometry, frameMaterial));
  const ready = renderer.compileAsync(samples, camera);

  // --- The camera ---
  let box = { left: 0, top: 0, width: 1, height: 1 }; // his place on the page
  let top = CROWN;
  let distance = 1;
  let shown = "";
  let wanted = null; // colours on their way

  function frameCamera() {
    const aspect = box.width / box.height;
    distance = Math.max((CROWN + (top - CROWN) * RETREAT - BOTTOM) / 2 / TAN, WIDTH / 2 / (TAN * aspect)) + FRONT;
    camera.aspect = aspect;
    // His lower edge is the lower edge of the picture, however narrow it is, or a little below it under a tall hat.
    const half = (distance - FRONT) * TAN;
    camera.position.set(0, Math.max(BOTTOM + half, top - half), distance);
    camera.setViewOffset(box.width, box.height, -box.left, -box.top, ...windowSize());
    camera.updateMatrixWorld();
  }

  const euler = new Euler();
  const back = new Matrix4().makeTranslation(-PIVOT[0], -PIVOT[1], -PIVOT[2]);

  /** What one thing has for itself. Written into the shared uniforms just before each of its parts is drawn. */
  const ownState = () => ({
    flow: -1, faint: 0, scatter: 0, wrap: 0, folded: false, thin: false, on: false, arc: new Vector3(), loose: new Matrix4(), home: new Matrix4(),
    broken: -1, lasts: 1, hit: new Vector3(), speed: new Vector3(), room: new Vector3(),
  });
  function owned(part, state) {
    part.frustumCulled = false;
    part.matrixAutoUpdate = false;
    part.onBeforeRender = (_renderer, _scene, _camera, geometry, material) => {
      uniforms.uFlow.value = state.flow;
      uniforms.uFaint.value = state.faint;
      uniforms.uScatter.value = state.scatter;
      uniforms.uWrap.value = state.wrap;
      uniforms.uFolded.value = state.folded ? 1 : 0;
      uniforms.uOn.value = state.on ? 1 : 0;
      uniforms.uArc.value = state.arc;
      uniforms.uLoose.value = state.loose;
      uniforms.uHome.value = state.home;
      uniforms.uBroken.value = state.broken;
      uniforms.uLasts.value = state.lasts;
      uniforms.uHit.value = state.hit;
      uniforms.uSpeed.value = state.speed;
      uniforms.uRoom.value = state.room;
      material.uniformsNeedUpdate = true;
      // A thing that is seen small needs only a third of its grains.
      if (material === grainMaterial) {
        geometry.setDrawRange(0, state.thin ? Math.ceil(geometry.attributes.position.count / 3) : Infinity);
      }
    };
  }

  function writeLook(look, at, { tone, open, ring }, own) {
    look[at] = tone;
    look[at + 1] = open * 255;
    look[at + 2] = ring;
    look[at + 3] = own * 255;
  }
  function writeFacing(facing, at, normal) {
    for (let axis = 0; axis < 3; axis++) facing[at + axis] = normal[axis] * 127;
  }
  const bytes = (values) => new Uint8Array(values);
  const ways = (values) => new Int8Array(values); // directions, 127 = 1

  const AHEAD = [0, 0, 1];
  /**
   * Which way the grains of each cube lie. A thin thing such as the rim of glasses looks to the side all along, so its
   * front would be bare cubes: every other grain lies there, unless another cube is in front.
   */
  function sidesOf(cubes) {
    const at = (x, y, z) => ((x + 128) * 256 + y + 128) * 256 + z + 128;
    const taken = new Set(cubes.map(({ x, y, z }) => at(x, y, z)));
    return cubes.map(({ x, y, z, normal }) => (normal[2] < 0.8 && !taken.has(at(x, y, z + 1)) ? AHEAD : normal));
  }
  const THIN = /^(glasses|nose|earrings)\./;

  /** Grains strewn over the front of the cubes. `folded`: for every cube the one it is while the thing is folded. */
  function strew(cubes, folded, rank, thin) {
    const each = innerWidth < 760 ? GRAINS_EACH / 2 : GRAINS_EACH;
    const roll = dice(cubes.length);
    const total = cubes.length * each;
    // One grain for every cube, then the next for every cube: any first part of them covers the whole thing.
    const states = [cubes, folded].map((list) => ({
      list, fronts: thin ? sidesOf(list) : null, place: new Float32Array(total * 3), look: bytes(total * 4), facing: ways(total * 4),
    }));
    const seed = new Float32Array(total);
    const ranks = new Float32Array(total);
    const own = cubes.map(rank);
    let i = 0;
    for (let k = 0; k < each; k++) {
      for (let number = 0; number < cubes.length; number++) {
        const x = (roll() - 0.5) * 1.7;
        const y = (roll() - 0.5) * 1.7;
        const z = (roll() - 0.5) * 1.7;
        const high = 0.62 + roll() ** 6 * 1.1;
        const chance = roll();
        for (const { list, fronts, place, look, facing } of states) {
          const item = list[number];
          const normal = fronts && k % 2 ? fronts[number] : item.normal;
          const [a, b, c] = normal;
          const lift = high - (x * a + y * b + z * c);
          place[i * 3] = item.x + x + a * lift;
          place[i * 3 + 1] = item.y + y + b * lift;
          place[i * 3 + 2] = item.z + z + c * lift;
          writeLook(look, i * 4, item, chance);
          writeFacing(facing, i * 4, normal);
        }
        ranks[i] = own[number];
        seed[i++] = roll();
      }
    }
    const [worn, loose] = states;
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(worn.place, 3));
    geometry.setAttribute("aLook", new BufferAttribute(worn.look, 4));
    geometry.setAttribute("aFacing", new BufferAttribute(worn.facing, 4, true));
    geometry.setAttribute("aFolded", new BufferAttribute(loose.place, 3));
    geometry.setAttribute("aFoldedLook", new BufferAttribute(loose.look, 4));
    geometry.setAttribute("aFoldedFacing", new BufferAttribute(loose.facing, 4, true));
    geometry.setAttribute("aSeed", new BufferAttribute(seed, 1));
    geometry.setAttribute("aRank", new BufferAttribute(ranks, 1));
    return geometry;
  }

  // Tens of thousands of grains take a while to strew, so it is done once for each thing, before it is needed.
  const patterns = new Map();
  const home = new Map(); // which pattern a mesh is made from
  /** shape: { worn, folded }, two lists of cubes. Every cube has a place in both, so one can turn into the other. */
  function patternOf(name, shape, rank) {
    if (patterns.has(name)) return patterns.get(name);
    const count = Math.max(shape.worn.length, shape.folded.length);
    const [cubes, folded] = [shape.worn, shape.folded].map((list) =>
      Array.from({ length: count }, (_, i) => list[Math.floor((i * list.length) / count)]),
    );
    const geometry = cube.clone();
    const places = new InstancedBufferAttribute(new Float32Array(count * 16), 16);
    const matrix = new Matrix4();
    cubes.forEach((item, i) => matrix.makeTranslation(item.x, item.y, item.z).toArray(places.array, i * 16));
    for (const [prefix, list] of [["a", cubes], ["aFolded", folded]]) {
      const look = bytes(count * 4);
      const facing = ways(count * 4);
      list.forEach((item, i) => {
        writeLook(look, i * 4, item, seedOf(item));
        writeFacing(facing, i * 4, item.normal);
      });
      geometry.setAttribute(`${prefix}Look`, new InstancedBufferAttribute(look, 4));
      geometry.setAttribute(`${prefix}Facing`, new InstancedBufferAttribute(facing, 4, true));
    }
    geometry.setAttribute("aFolded", new InstancedBufferAttribute(Float32Array.from(folded.flatMap(({ x, y, z }) => [x, y, z])), 3));
    geometry.setAttribute("aRank", new InstancedBufferAttribute(Float32Array.from(cubes, rank), 1));
    const pattern = { geometry, places, count, grains: strew(cubes, folded, rank, THIN.test(name)), spare: [] };
    patterns.set(name, pattern);
    return pattern;
  }

  function setPose(pose, ring) {
    uniforms.uHead.value.set(...pose.head);
    uniforms.uBody.value.set(...pose.body);
    uniforms.uBreath.value = pose.breath;
    uniforms.uTime.value = pose.time;
    uniforms.uSpin.value = pose.spin;
    uniforms.uTilt.value = pose.tilt;
    uniforms.uClear.value = pose.seeThrough ? 1 : 0;
    uniforms.uMark.value.set(...pose.mark);
    uniforms.uDanger.value = pose.danger;
    uniforms.uWave.value = pose.wave;
    uniforms.uMorph.value = pose.morph;
    uniforms.uWhole.value = pose.whole;
    uniforms.uForm.value = pose.form;
    uniforms.uVeil.value = pose.veil;
    uniforms.uWaveAt.value.set(...pose.waveAt);
    uniforms.uLamp.value.set(...pose.lamp).normalize();
    uniforms.uRing.value = ring ? 1 : 0;
    for (const name of EFFECTS) uniforms[name].value = pose.effects[name];
  }

  /** What the target holds, as a picture on a canvas of its own. The colours in it are already multiplied by their alpha. */
  function readTarget(target, width, height) {
    const raw = new Uint8Array(width * height * 4);
    renderer.readRenderTargetPixels(target, 0, 0, width, height, raw);
    const image = new ImageData(width, height);
    const { data } = image;
    const line = width * 4;
    for (let y = 0; y < height; y++) {
      const start = (height - 1 - y) * line; // the first line is the lowest
      data.set(raw.subarray(start, start + line), y * line);
    }
    for (let at = 3; at < data.length; at += 4) {
      const alpha = data[at];
      if (alpha === 0 || alpha === 255) continue;
      for (let i = at - 3; i < at; i++) data[i] = (data[i] * 255) / alpha;
    }
    const sheet = drawing(width, height);
    sheet.getContext("2d").putImageData(image, 0, 0);
    return sheet;
  }

  return {
    planet: PLANET,
    /** Settled once the shaders of his clothes are built. */
    ready,
    /** The colour of the light on him, as it is just now. */
    get lamp() {
      return uniforms.uBlue.value;
    },
    /**
     * A still picture of him, painted into the context over what is there. things: { name, shape, rank, onHead } of all he
     * wears there; palette: see setPalette; highest: the top of it. The page shows nothing of it.
     */
    picture(context, things, { palette, pose, highest, ring }) {
      const { width: wide, height: high } = context.canvas;
      const times = Math.max(1, FINE / high);
      const [width, height] = [Math.round(wide * times), Math.round(high * times)];
      const target = new WebGLRenderTarget(width, height, { samples: 4 });
      const lens = new PerspectiveCamera(FOV, width / height, 10, 2000);
      const away = Math.max((Math.max(highest, CROWN) - BOTTOM) / 2 / TAN, WIDTH / 2 / (TAN * lens.aspect)) + FRONT;
      lens.position.set(0, BOTTOM + (away - FRONT) * TAN, away);

      const lamps = [uniforms.uBlue, uniforms.uInk, uniforms.uPage, uniforms.uDangerColor].map(({ value }) => value);
      const colours = [...lamps, ...uniforms.uShadow.value, ...uniforms.uLit.value];
      const before = { colours: colours.map((color) => color.clone()), light: uniforms.uLight.value, pixels: uniforms.uPixels.value, wanted };
      const others = scene.children.filter((part) => part.visible && !his.includes(part));
      for (const part of others) part.visible = false;
      const worn = things.map(({ name, shape, rank, onHead }) => {
        const mesh = this.addCloth(name, shape, rank);
        this.poseMatrix(pose, onHead ? 1 : 0, mesh.matrix);
        mesh.matrixWorldNeedsUpdate = true;
        return mesh;
      });
      this.setPalette(palette, true);
      setPose(pose, ring);
      uniforms.uPixels.value = height / (2 * TAN);
      try {
        renderer.setRenderTarget(target);
        renderer.clear();
        renderer.render(scene, lens);
        context.imageSmoothingQuality = "high";
        context.drawImage(readTarget(target, width, height), 0, 0, wide, high);
      } finally {
        renderer.setRenderTarget(null);
        target.dispose();
        for (const mesh of worn) this.removeCloth(mesh);
        for (const part of others) part.visible = true;
        colours.forEach((color, i) => color.copy(before.colours[i]));
        uniforms.uLight.value = before.light;
        uniforms.uPixels.value = before.pixels;
        wanted = before.wanted;
      }
    },
    /** Gets a thing ready, so that the frame in which it is needed does not have to. */
    prepare: patternOf,
    /**
     * A piece of clothing. The caller moves it by writing to mesh.matrix, and changes what else is its own
     * in mesh.userData, see ownState.
     */
    addCloth(name, shape, rank) {
      const pattern = patternOf(name, shape, rank);
      const { geometry, places, count, grains, spare } = pattern;
      // The graphics card keeps something for every mesh there ever was, so those taken off are used again.
      const used = spare.pop();
      if (used) {
        Object.assign(used.userData, ownState());
        used.matrix.identity();
        used.visible = true; // it may have shrunk to nothing before
        scene.add(used);
        return used;
      }
      const mesh = new InstancedMesh(geometry, cubeMaterial, 0);
      mesh.instanceMatrix = places;
      mesh.count = count;
      mesh.userData = ownState();
      home.set(mesh, pattern);
      const cover = new Points(grains, grainMaterial);
      cover.renderOrder = 4;
      mesh.add(cover);
      owned(mesh, mesh.userData);
      owned(cover, mesh.userData);
      scene.add(mesh);
      return mesh;
    },
    removeCloth(mesh) {
      if (!mesh.parent) return;
      scene.remove(mesh);
      home.get(mesh).spare.push(mesh);
    },
    /** An empty box of dots with sides of length 1. The caller moves it and tells its colour in userData, see KINDS in clothes.js. */
    addFrame(dots) {
      const frame = new Points(dots ? boxOf(dots) : frameGeometry, frameMaterial);
      frame.frustumCulled = false;
      frame.matrixAutoUpdate = false;
      frame.renderOrder = 2;
      frame.userData = { faint: 0, color: uniforms.uInk.value, strength: 1, beat: [0, 0], rainbow: 0 };
      frame.onBeforeRender = (_renderer, _scene, _camera, _geometry, material) => {
        const { faint, color, strength, beat, rainbow } = frame.userData;
        const { r, g, b } = color ?? uniforms.uInk.value;
        uniforms.uFaint.value = faint;
        uniforms.uKind.value.set(r, g, b, strength);
        uniforms.uPulse.value.set(...beat);
        uniforms.uRainbow.value = rainbow;
        material.uniformsNeedUpdate = true;
      };
      scene.add(frame);
      return frame;
    },
    /** The colours he will have. They are there at once the first time, later step() brings them. */
    setPalette({ shadow, lit, blue, danger, ink, page, light }, atOnce) {
      const pair = (uniform, color) => [uniform.value, new Color().setRGB(...color)];
      wanted = {
        light: light ? 1 : 0,
        colors: [
          ...shadow.map((color, i) => [uniforms.uShadow.value[i], new Color().setRGB(...color)]),
          ...lit.map((color, i) => [uniforms.uLit.value[i], new Color().setRGB(...color)]),
          pair(uniforms.uBlue, blue), pair(uniforms.uInk, ink), pair(uniforms.uPage, page), pair(uniforms.uDangerColor, danger),
        ],
      };
      if (atOnce) this.fade(1);
    },
    /** One step towards the wanted colours; true while there is something left to do. */
    fade(share) {
      if (!wanted) return false;
      const { light, colors: pairs } = wanted;
      uniforms.uLight.value += (light - uniforms.uLight.value) * share;
      for (const [now, goal] of pairs) now.lerp(goal, share);
      if (Math.abs(light - uniforms.uLight.value) > 0.004 || pairs.some(([now, goal]) => Math.abs(now.r - goal.r) + Math.abs(now.g - goal.g) + Math.abs(now.b - goal.b) > 0.01)) return true;
      uniforms.uLight.value = light;
      for (const [now, goal] of pairs) now.copy(goal);
      wanted = null;
      return false;
    },
    /** area: his box on the page; highest: the top of the picture. */
    place(area, highest) {
      box = area;
      top = Math.max(highest, CROWN);
      frameCamera();
      const [width, height] = windowSize();
      uniforms.uAir.value.set(this.toWorld(0, 0, -20).x, this.toWorld(width, 0, -20).x);
      uniforms.uTall.value.set(this.toWorld(0, height, -20).y, this.toWorld(0, 0, -20).y);
      const ratio = Math.min(devicePixelRatio || 1, 2);
      uniforms.uPixels.value = (box.height * ratio) / (2 * TAN);
      const size = `${width}:${height}:${ratio}`;
      if (size === shown) return;
      shown = size;
      renderer.setPixelRatio(ratio);
      renderer.setSize(width, height, false);
    },
    /** The point of the page where a point of his world is seen; size = pixels per cube there. */
    toPage({ x, y, z }) {
      const size = box.height / 2 / (TAN * (distance - z));
      return {
        x: box.left + box.width / 2 + x * size,
        y: box.top + box.height / 2 - (y - camera.position.y) * size,
        size,
      };
    },
    /** The point of his world at depth z under a point of the page. */
    toWorld(x, y, z) {
      const size = box.height / 2 / (TAN * (distance - z));
      return new Vector3(
        (x - box.left - box.width / 2) / size,
        camera.position.y - (y - box.top - box.height / 2) / size,
        z,
      );
    },
    /** Where his part of the page begins; the words are on the left of it. */
    get wordsEnd() {
      return box.left;
    },
    /** The part of the window where things may fly, at depth z. On a narrow page it is his box. */
    air(z) {
      const [width, height] = windowSize();
      const from = this.toWorld(...(width > 860 ? [0, AIR_TOP] : [0, box.top]), z);
      const to = this.toWorld(width, height, z);
      return { left: from.x, right: to.x, low: to.y, high: from.y };
    },
    /** The same movement as pose() in the shader, for a rigid part: share 1 = head, 0 = shoulders. */
    poseMatrix(pose, share, target) {
      const angles = share ? pose.head : pose.body;
      euler.set(angles[1], angles[0], angles[2], "YXZ");
      return target
        .makeRotationFromEuler(euler)
        .multiply(back)
        .premultiply(new Matrix4().makeTranslation(
          PIVOT[0],
          PIVOT[1] + pose.breath * (share ? 1 : 0.45),
          PIVOT[2] + pose.breath * (share ? 0 : 0.6),
        ));
    },
    draw(pose, ring) {
      setPose(pose, ring);
      core.visible = !pose.seeThrough && pose.effects.globe > 0.55;
      renderer.render(scene, camera);
    },
  };
}
