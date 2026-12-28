// Draws the warden with three.js. He, his clothes and the air around him are all grains of dust.
import {
  BoxGeometry, BufferAttribute, BufferGeometry, Color, Euler, InstancedBufferAttribute, InstancedMesh,
  Matrix4, Mesh, PerspectiveCamera, Points, Scene, ShaderMaterial, Vector3, WebGLRenderer,
} from "three";
import { dice, dust, globe, solid } from "./figure.js";

const FOV = 24;
const TAN = Math.tan((FOV * Math.PI) / 360);
const WIDTH = 74;
const BOTTOM = -52;
const FRONT = 20; // how far his face stands in front of the middle
const CROWN = 27; // the top of the picture when he wears no hat
const PIVOT = [0, -14, -2];
const GRAINS = 56_000;
const MOTES = 5_200;

/** Everything a mood can switch on, each from 0 to 1. warden.js says which mood uses what. */
export const EFFECTS = ["globe", "orbit", "scan", "scatter", "stream", "ripple", "read", "halo", "sleep"];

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
  float follow(float height) { return clamp((height + 28.) / 12., 0., 1.); }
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
  uniform float uWave, uSpin;
  uniform vec3 uWaveAt, uLamp;
  varying vec4 vColor;
  ${poseShader}

  void main() {
    float share = follow(position.y);
    mat3 rotation = poseTurn(share);
    vec3 facing = rotation * normal;
    // Most grains lie on him, a few hang in the air next to him.
    vec3 place = position + normal * (pow(aSeed.y, 9.) * 3.6 + (aSeed.z - 0.5) * 0.4);
    float fade = 1.;
    float extra = 0.; // light added by what he is doing
    float cold = 0.;  // and how blue it is

    // A ring that runs from the touched point.
    if (uWave > 0.) {
      float gap = (distance(position, uWaveAt) - uWave * 75.) / 4.;
      float ring = exp(-gap * gap) * (1. - uWave);
      place += normal * ring * 2.4;
      extra += ring * 0.8;
      cold = max(cold, ring);
    }
    // Speaking: rings run from where a mouth would be.
    if (ripple > 0.) {
      float away = distance(position, vec3(0., -3., 14.));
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

    // The lower edge blows away: grains sink, spread and go out.
    float low = smoothstep(-28., -56., position.y + (aSeed.x - 0.5) * 16.);
    float trip = fract(aSeed.z * 7. + uTime * 0.045 * (0.6 + aSeed.y));
    place.x += low * (place.x * trip * 0.55 + sin(uTime * 0.5 + aSeed.y * 40.) * 1.6);
    place.y -= low * low * trip * 13.;
    place.z += low * (aSeed.y - 0.5) * 18. * trip;
    fade *= 1. - low * mix(0.35, 1., trip);

    // Limits: one side of him is not covered and drifts off.
    if (scatter > 0.) {
      float side = smoothstep(-3., 24., position.x + (aSeed.x - 0.5) * 16.) * scatter;
      float gone = fract(aSeed.y * 5. + uTime * 0.09 * (0.5 + aSeed.z));
      place += side * gone * vec3(26. + aSeed.x * 14., 5. + sin(aSeed.z * 30. + uTime) * 8., (aSeed.z - 0.5) * 24.);
      fade *= 1. - side * smoothstep(0.25, 1., gone);
      extra += side * 0.18 * aSeed.x;
      cold = max(cold, side * 0.5);
    }
    // Working: the crown gives off sparks.
    if (stream > 0.) {
      float up = step(0.8, aSeed.z) * smoothstep(-6., 10., position.y) * stream;
      float rise = fract(aSeed.x * 9. + uTime * 0.42 * (0.6 + aSeed.y));
      place.y += up * rise * 24.;
      place.x *= 1. + up * rise * 0.35;
      fade *= 1. - up * rise;
      extra += up * 0.7;
      cold = max(cold, up);
    }

    vec3 world = pose(place, share, rotation);
    vec3 toEye = normalize(cameraPosition - world);
    float rim = pow(1. - clamp(dot(facing, toEye), 0., 1.), 2.3);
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
      const float tilt = 0.38;
      n = vec3(n.x, n.y * cos(tilt) - n.z * sin(tilt), n.y * sin(tilt) + n.z * cos(tilt));
      vec3 earth = vec3(0., -13., 0.) + n * (33. + (aSpot.w > 1.5 ? aSeed.x * 2.4 : 0.));
      vec3 swing = vec3(cos(aSeed.x * 6.28), sin(aSeed.z * 6.28), sin(aSeed.x * 12.)) * sin(flight * 3.14159) * 16.;
      world = mix(world, earth, flight) + swing;
      float day = aSpot.w > 1.5 ? 1. : aSpot.w > 0.5 ? 0.3 + 0.5 * aSeed.x : 0.1;
      day += (1. - abs(n.z)) * 0.18;
      day *= n.z > 0. ? 1. : 0.16;
      glow = mix(glow, day + uLight * 0.12, flight);
      blue = mix(blue, aSpot.w > 1.5 ? 1. : 0.25 * step(aSpot.w, 0.5), flight);
      fade = mix(fade, 1., flight);
      behind *= 1. - flight;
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
    vAlpha = smoothstep(-47., -31., position.y) * (1. - smoothstep(0., 0.35, globe));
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

// The air: loose dust that gathers into rings, a halo or a rising stream.
const moteVertex = /* glsl */ `
  attribute vec4 aSeed;
  varying vec4 vColor;
  ${poseShader}

  void main() {
    float wander = uTime * (0.4 + aSeed.w);
    vec3 air = vec3((aSeed.x - 0.5) * 150., mix(-60., 40., pow(aSeed.y, 1.5)), -42. + aSeed.z * 60.);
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
    float turnAngle = aSeed.x * 6.28318 + uTime * 0.12;
    float reach = 29. + (aSeed.z < 0.7 ? floor(aSeed.y * 3.) * 0.7 : 3. + aSeed.y * 7. * aSeed.w);
    vec3 frame = vec3(cos(turnAngle) * reach, 1. + sin(turnAngle) * reach, -14.);
    here = clamp(halo * 1.6 - aSeed.y * 0.6, 0., 1.);
    here = here * here * (3. - 2. * here);
    place = mix(place, frame, here);
    float arc = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(turnAngle * 2. - uTime * 0.9), 2.);
    glow = mix(glow, arc * (aSeed.z < 0.7 ? 0.9 : 0.4), here);
    blue = mix(blue, 0.5 + 0.5 * sin(turnAngle + 0.6), here);

    // While something runs, the air streams up past him.
    float rise = fract(aSeed.y + uTime * 0.16 * (0.5 + aSeed.w));
    vec3 flow = vec3((aSeed.x - 0.5) * mix(92., 46., rise), mix(-56., 36., rise), -8. - aSeed.z * 26.);
    place = mix(place, flow, stream);
    glow = mix(glow, 0.6 * sin(rise * 3.14159) * (0.3 + aSeed.w), stream);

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
  attribute vec4 aLook;   // tone, openness, ring (1 the collar ring, 2 what it covers), random
  attribute vec3 aFacing; // direction of the surface
  uniform vec3 uShadow[TONES];
  uniform vec3 uLit[TONES];
  uniform float uRing;
  ${poseShader}

  // How much of a grain or cube is there at all.
  float present(float height) {
    float size = aLook.z > 1.5 ? 1. - uRing : aLook.z > 0.5 ? uRing : 1.;
    return size * (1. - smoothstep(0., 0.4, globe));
  }
  vec3 facingOf(mat4 m) {
    return mat3(normalize(m[0].xyz), normalize(m[1].xyz), normalize(m[2].xyz)) * aFacing;
  }
  vec3 cloth(vec3 soft) {
    float light = smoothstep(-0.5, 1., dot(soft, normalize(vec3(-0.72, 0.5, 0.52)))) * mix(0.4, 1., aLook.y);
    int tone = int(aLook.x + 0.5);
    vec3 color = mix(uShadow[tone], uLit[tone], clamp(light, 0., 1.));
    float edge = pow(1. - clamp(soft.z, 0., 1.), 2.2);
    color = mix(color, uBlue, edge * clamp(soft.x + 0.35, 0., 1.) * aLook.y * 0.7);
    color = mix(color, uInk, uLight * edge * 0.55); // white things need an outline on a white page
    return mix(color, uDangerColor * (0.4 + light * 0.7), uDanger * 0.55);
  }
`;

const cubeVertex = /* glsl */ `
  varying vec3 vColor;
  uniform vec3 uPage;
  ${clothShader}
  void main() {
    vec3 cell = instanceMatrix[3].xyz;
    float size = present(cell.y) * step(-46. + aLook.w * 8., cell.y);
    vColor = mix(uPage, cloth(facingOf(modelMatrix)), mix(0.2, 0.5, uLight));
    gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(cell + position * size * 0.96, 1.);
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
    vec3 place = position;
    float low = smoothstep(-32., -56., place.y + (aLook.w - 0.5) * 14.);
    float trip = fract(aSeed * 7. + uTime * 0.045 * (0.6 + aLook.w));
    place.x += low * place.x * trip * 0.5;
    place.y -= low * low * trip * 12.;
    vec3 soft = facingOf(modelMatrix);
    vec4 seen = viewMatrix * modelMatrix * vec4(place, 1.);
    float scale = length(modelMatrix[0].xyz);
    float there = present(place.y) * (1. - low * mix(0.3, 1., trip));
    float shine = 0.42 + 0.58 * aSeed;
    vColor = vec4(cloth(soft) * mix(0.75 + 0.5 * aSeed, 1., uLight), shine * there);
    gl_Position = projectionMatrix * seen;
    gl_PointSize = max((0.24 + 0.2 * aSeed) * scale * uPixels / -seen.z, 1.);
    if (soft.z < -0.3 || there < 0.02) gl_Position = vec4(2., 2., 2., 1.);
  }
`;

// A cage of dots around a thing that drifts by.
const cageVertex = /* glsl */ `
  varying vec4 vColor;
  ${poseShader}
  void main() {
    vec4 seen = viewMatrix * modelMatrix * vec4(position, 1.);
    float scale = length(modelMatrix[0].xyz);
    float corner = step(1.45, abs(position.x) + abs(position.y) + abs(position.z));
    vColor = vec4(mix(uBlue, uInk, corner), (0.45 + 0.5 * corner) * (1. - globe) * smoothstep(0., 3., scale));
    gl_Position = projectionMatrix * seen;
    gl_PointSize = max((0.3 + 0.25 * corner) * uPixels / -seen.z, 1.);
  }
`;

const seedOf = ({ x, y, z }) => Math.abs(Math.sin(x * 12.99 + y * 78.23 + z * 37.72) * 43758.55) % 1;

export function createScene(canvas, tones, world) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "low-power" });
  renderer.setClearColor(0x000000, 0);
  const scene = new Scene();
  const camera = new PerspectiveCamera(FOV, 1, 10, 2000);
  const colors = () => Array.from({ length: tones }, () => new Color());
  const uniforms = {
    uHead: { value: new Vector3() },
    uBody: { value: new Vector3() },
    uBreath: { value: 0 },
    uTime: { value: 0 },
    uSpin: { value: 0 },
    uDanger: { value: 0 },
    uLight: { value: 0 },
    uWave: { value: 0 },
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
    ...Object.fromEntries(EFFECTS.map((name) => [name, { value: 0 }])),
  };
  const shader = (vertexShader, fragmentShader, extra = {}) =>
    new ShaderMaterial({ uniforms, vertexShader, fragmentShader, ...extra });
  const grains = { transparent: true, depthWrite: false };
  const garbage = [renderer];
  const add = (Kind, geometry, material, order) => {
    const part = new Kind(geometry, material);
    part.frustumCulled = false; // the shader moves it
    part.renderOrder = order;
    scene.add(part);
    garbage.push(geometry, material);
  };

  // --- Him ---
  const shape = solid();
  const bodyGeometry = new BufferGeometry();
  bodyGeometry.setAttribute("position", new BufferAttribute(new Float32Array(shape.places), 3));
  bodyGeometry.setIndex(shape.faces);
  add(Mesh, bodyGeometry, shader(solidVertex, solidFragment, { transparent: true }), 1);

  const count = innerWidth < 760 ? GRAINS / 2 : GRAINS;
  const specks = dust(count);
  const dustGeometry = new BufferGeometry();
  dustGeometry.setAttribute("position", new BufferAttribute(specks.places, 3));
  dustGeometry.setAttribute("normal", new BufferAttribute(specks.normals, 3));
  dustGeometry.setAttribute("aSeed", new BufferAttribute(specks.seeds, 3));
  dustGeometry.setAttribute("aSpot", new BufferAttribute(globe(count, world), 4));
  add(Points, dustGeometry, shader(dustVertex, plainFragment, grains), 3);

  // --- The air around him ---
  const random = dice(3);
  const moteGeometry = new BufferGeometry();
  moteGeometry.setAttribute("position", new BufferAttribute(new Float32Array(MOTES * 3), 3));
  moteGeometry.setAttribute("aSeed", new BufferAttribute(Float32Array.from({ length: MOTES * 4 }, random), 4));
  add(Points, moteGeometry, shader(moteVertex, plainFragment, grains), 2);

  // --- His clothes ---
  const cube = new BoxGeometry(1, 1, 1);
  const defines = { TONES: tones };
  const cubeMaterial = shader(cubeVertex, cubeFragment, { defines });
  const grainMaterial = shader(grainVertex, plainFragment, { defines, ...grains });
  const cageMaterial = shader(cageVertex, plainFragment, grains);
  const cageGeometry = new BufferGeometry();
  const EDGE = 9;
  const edges = [];
  for (let i = 0; i <= EDGE; i++) {
    const along = i / EDGE - 0.5;
    for (const a of [-0.5, 0.5]) for (const b of [-0.5, 0.5]) edges.push(along, a, b, a, along, b, a, b, along);
  }
  cageGeometry.setAttribute("position", new BufferAttribute(new Float32Array(edges), 3));
  garbage.push(cube, cubeMaterial, grainMaterial, cageMaterial, cageGeometry);

  // --- The camera ---
  let box = { left: 0, top: 0, width: 1, height: 1 }; // his place on the page
  let top = CROWN;
  let distance = 1;
  let shown = "";

  function frameCamera() {
    const aspect = box.width / box.height;
    distance = Math.max((top - BOTTOM) / 2 / TAN, WIDTH / 2 / (TAN * aspect)) + FRONT;
    camera.aspect = aspect;
    camera.position.set(0, (top + BOTTOM) / 2, distance);
    camera.setViewOffset(box.width, box.height, -box.left, -box.top, ...windowSize());
    camera.updateMatrixWorld();
  }

  const euler = new Euler();
  const back = new Matrix4().makeTranslation(-PIVOT[0], -PIVOT[1], -PIVOT[2]);

  /** Grains strewn over the front of the cubes. */
  function strew(cubes) {
    const each = Math.min(36, Math.max(7, Math.round((innerWidth < 760 ? 15_000 : 30_000) / cubes.length)));
    const roll = dice(cubes.length);
    const total = cubes.length * each;
    // One grain for every cube, then the next for every cube: any first part of them covers the whole thing.
    const place = new Float32Array(total * 3);
    const look = new Float32Array(total * 4);
    const facing = new Float32Array(total * 3);
    const seed = new Float32Array(total);
    let i = 0;
    for (let k = 0; k < each; k++) {
      for (const item of cubes) {
        const n = item.normal;
        const away = [roll() - 0.5, roll() - 0.5, roll() - 0.5].map((value) => value * 1.7);
        const up = away[0] * n[0] + away[1] * n[1] + away[2] * n[2];
        const lift = 0.62 + roll() ** 6 * 1.1 - up;
        place.set([item.x + away[0] + n[0] * lift, item.y + away[1] + n[1] * lift, item.z + away[2] + n[2] * lift], i * 3);
        look.set([item.tone, item.open, item.ring, roll()], i * 4);
        facing.set(n, i * 3);
        seed[i++] = roll();
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(place, 3));
    geometry.setAttribute("aLook", new BufferAttribute(look, 4));
    geometry.setAttribute("aFacing", new BufferAttribute(facing, 3));
    geometry.setAttribute("aSeed", new BufferAttribute(seed, 1));
    return geometry;
  }

  return {
    /** A new piece of clothing. The caller moves it by writing to mesh.matrix. */
    addCloth(cubes) {
      const geometry = cube.clone();
      const mesh = new InstancedMesh(geometry, cubeMaterial, cubes.length);
      const look = new Float32Array(cubes.length * 4);
      const facing = new Float32Array(cubes.length * 3);
      const matrix = new Matrix4();
      cubes.forEach((item, i) => {
        look.set([item.tone, item.open, item.ring, seedOf(item)], i * 4);
        facing.set(item.normal, i * 3);
        mesh.setMatrixAt(i, matrix.makeTranslation(item.x, item.y, item.z));
      });
      geometry.setAttribute("aLook", new InstancedBufferAttribute(look, 4));
      geometry.setAttribute("aFacing", new InstancedBufferAttribute(facing, 3));
      const cover = new Points(strew(cubes), grainMaterial);
      cover.renderOrder = 4;
      mesh.add(cover);
      for (const part of [mesh, cover]) {
        part.frustumCulled = false;
        part.matrixAutoUpdate = false;
      }
      scene.add(mesh);
      return mesh;
    },
    /** A thing that is seen small needs only a third of its grains. */
    thinCloth(mesh, thin) {
      const { geometry } = mesh.children[0];
      geometry.setDrawRange(0, thin ? Math.ceil(geometry.attributes.position.count / 3) : Infinity);
    },
    removeCloth(mesh) {
      scene.remove(mesh);
      mesh.children[0].geometry.dispose();
      mesh.geometry.dispose();
      mesh.dispose();
    },
    /** An empty cage of dots with sides of length 1. */
    addCage() {
      const cage = new Points(cageGeometry, cageMaterial);
      cage.frustumCulled = false;
      cage.matrixAutoUpdate = false;
      cage.renderOrder = 2;
      scene.add(cage);
      return cage;
    },
    removeCage(cage) {
      scene.remove(cage);
    },
    setPalette({ shadow, lit, blue, danger, ink, page, light }) {
      shadow.forEach((color, i) => uniforms.uShadow.value[i].setRGB(...color));
      lit.forEach((color, i) => uniforms.uLit.value[i].setRGB(...color));
      uniforms.uBlue.value.setRGB(...blue);
      uniforms.uInk.value.setRGB(...ink);
      uniforms.uPage.value.setRGB(...page);
      uniforms.uLight.value = light ? 1 : 0;
      uniforms.uDangerColor.value.setRGB(...danger);
    },
    /** area: his box on the page; highest: the top of the picture. */
    place(area, highest) {
      box = area;
      top = Math.max(highest, CROWN);
      frameCamera();
      const [width, height] = windowSize();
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
    /** From the left side of his box to the right side of the window, at depth z. */
    span(z) {
      return [this.toWorld(box.left, 0, z).x, this.toWorld(windowSize()[0], 0, z).x];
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
      uniforms.uHead.value.set(...pose.head);
      uniforms.uBody.value.set(...pose.body);
      uniforms.uBreath.value = pose.breath;
      uniforms.uTime.value = pose.time;
      uniforms.uSpin.value = pose.spin;
      uniforms.uDanger.value = pose.danger;
      uniforms.uWave.value = pose.wave;
      uniforms.uWaveAt.value.set(...pose.waveAt);
      uniforms.uLamp.value.set(...pose.lamp).normalize();
      uniforms.uRing.value = ring ? 1 : 0;
      for (const name of EFFECTS) uniforms[name].value = pose.effects[name];
      renderer.render(scene, camera);
    },
    destroy() {
      for (const item of garbage) item.dispose();
    },
  };
}
