// Draws the warden with three.js: his body is squares over a black solid, his clothes are cubes.
import {
  BoxGeometry, BufferAttribute, BufferGeometry, Color, Euler, InstancedBufferAttribute, InstancedMesh,
  Matrix4, Mesh, PerspectiveCamera, Points, Scene, ShaderMaterial, Vector3, WebGLRenderer,
} from "three";
import { dust, solid } from "./figure.js";

const FOV = 24;
const TAN = Math.tan((FOV * Math.PI) / 360);
const WIDTH = 71;
const BOTTOM = -52;
const FRONT = 20; // how far his face stands in front of the middle
const CROWN = 27; // the top of the picture when he wears no hat
const PIVOT = [0, -14, -2];

/** The window without its scroll bar: what a canvas over the whole page really covers. */
const windowSize = () => [document.documentElement.clientWidth, document.documentElement.clientHeight];

const poseShader = /* glsl */ `
  uniform vec3 uHead; // yaw, pitch, roll
  uniform vec3 uBody;
  uniform float uBreath;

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
  attribute float aSeed;
  uniform float uPixels, uDanger, uWave;
  uniform vec3 uWaveAt, uBlue, uDangerColor, uLamp;
  varying vec4 vColor;
  ${poseShader}

  void main() {
    float share = follow(position.y);
    mat3 rotation = poseTurn(share);
    vec3 facing = rotation * normal;
    vec3 place = position;

    // A ring of raised squares that runs from the touched point.
    float ring = 0.;
    if (uWave > 0.) {
      float gap = (distance(place, uWaveAt) - uWave * 75.) / 4.;
      ring = exp(-gap * gap) * (1. - uWave);
      place += normal * ring * 1.6;
    }
    vec4 seen = viewMatrix * vec4(pose(place, share, rotation), 1.);
    vec3 toEye = normalize(-seen.xyz); // the camera never turns, so world and view directions match

    float rim = pow(1. - clamp(dot(facing, toEye), 0., 1.), 2.6);
    float lamp = pow(clamp(dot(facing, uLamp), 0., 1.), 5.);
    float glow = rim * (0.35 + 0.9 * aSeed) + lamp * 0.3 * aSeed + 0.035 + ring * 0.8;
    float side = smoothstep(-0.25, 0.55, facing.x);
    vec3 color = mix(vec3(0.95, 0.96, 1.), uBlue, max(side, ring * 0.7));
    color = mix(color, uDangerColor, uDanger);
    glow += uDanger * 0.25 * aSeed;

    // Towards the bottom he falls apart into loose squares.
    float left = clamp((position.y + 53. - aSeed * 14.) / 3., 0., 1.);
    float size = (0.2 + 0.32 * clamp(glow, 0., 1.)) * left;
    vColor = vec4(color, clamp(glow, 0., 1.));
    gl_Position = projectionMatrix * seen;
    gl_PointSize = left > 0. ? max(size * uPixels / -seen.z, 1.) : 0.;
    if (left <= 0. || facing.z < -0.35) gl_Position = vec4(2., 2., 2., 1.);
  }
`;

const dustFragment = /* glsl */ `
  varying vec4 vColor;
  void main() { gl_FragColor = vColor; }
`;

const solidVertex = /* glsl */ `
  varying vec3 vPlace;
  ${poseShader}
  void main() {
    vPlace = position;
    float share = follow(position.y);
    gl_Position = projectionMatrix * viewMatrix * vec4(pose(position, share, poseTurn(share)), 1.);
  }
`;

const solidFragment = /* glsl */ `
  varying vec3 vPlace;
  void main() {
    vec2 cell = floor(vPlace.xy);
    float seed = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
    if (cell.y + 52. < seed * 12.) discard;
    gl_FragColor = vec4(0.012, 0.013, 0.018, 1.);
  }
`;

// Clothes are rigid: their whole movement is in modelMatrix.
const clothVertex = /* glsl */ `
  attribute vec4 aLook;   // tone, openness, ring (1 the collar ring, 2 what it covers), random
  attribute vec3 aFacing; // direction of the surface
  uniform vec3 uShadow[TONES];
  uniform vec3 uLit[TONES];
  uniform vec3 uBlue, uDangerColor;
  uniform float uDanger, uRing;
  varying vec3 vColor;
  varying vec2 vUv;

  void main() {
    vUv = uv;
    vec3 cell = instanceMatrix[3].xyz;
    float seed = aLook.w;
    vec3 size = vec3(1.);
    if (aLook.z > 1.5) size *= 1. - uRing;
    else if (aLook.z > 0.5) size *= uRing;
    // Suits fall apart at the bottom together with him.
    size *= floor(clamp((cell.y + 54. - seed * 9.) / 3., 0., 1.) * 3.) / 3.;

    mat3 rotation = mat3(normalize(modelMatrix[0].xyz), normalize(modelMatrix[1].xyz), normalize(modelMatrix[2].xyz));
    vec3 soft = rotation * aFacing;
    vec3 flat_ = rotation * normal;
    vec3 sun = normalize(vec3(-0.72, 0.5, 0.52));
    float light = dot(soft, sun) * 0.62 + dot(flat_, sun) * 0.38;
    light = smoothstep(-0.55, 1., light) * mix(0.45, 1., aLook.y);
    light = clamp(light + (seed - 0.5) * 0.09, 0., 1.);

    int tone = int(aLook.x + 0.5);
    vec3 color = mix(uShadow[tone], uLit[tone], light);
    float edge = pow(1. - clamp(soft.z, 0., 1.), 2.5) * clamp(soft.x + 0.35, 0., 1.);
    color = mix(color, uBlue, edge * aLook.y * 0.6);
    vColor = mix(color, uDangerColor * (0.35 + light * 0.7), uDanger * 0.55);
    gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(cell + position * size, 1.);
  }
`;

const clothFragment = /* glsl */ `
  varying vec3 vColor;
  varying vec2 vUv;
  void main() {
    vec2 border = min(vUv, 1. - vUv);
    vec2 blur = fwidth(vUv);
    float line = 1. - smoothstep(0.03, 0.03 + max(blur.x, blur.y) * 1.2, min(border.x, border.y));
    float visible = clamp(1.4 - max(blur.x, blur.y) * 4., 0., 1.);
    gl_FragColor = vec4(clamp(vColor, 0., 1.) * (1. - line * visible * 0.25), 1.);
  }
`;

const seedOf = ({ x, y, z }) => Math.abs(Math.sin(x * 12.99 + y * 78.23 + z * 37.72) * 43758.55) % 1;

export function createScene(canvas, tones) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "low-power" });
  renderer.setClearColor(0x000000, 0);
  const scene = new Scene();
  const camera = new PerspectiveCamera(FOV, 1, 10, 2000);
  const colors = () => Array.from({ length: tones }, () => new Color());
  const uniforms = {
    uHead: { value: new Vector3() },
    uBody: { value: new Vector3() },
    uBreath: { value: 0 },
    uDanger: { value: 0 },
    uWave: { value: 0 },
    uWaveAt: { value: new Vector3(0, 0, 16) },
    uLamp: { value: new Vector3(0, 0, 1) },
    uPixels: { value: 1 },
    uBlue: { value: new Color() },
    uDangerColor: { value: new Color() },
    uShadow: { value: colors() },
    uLit: { value: colors() },
    uRing: { value: 1 },
  };

  // --- Him ---
  const shape = solid();
  const bodyGeometry = new BufferGeometry();
  bodyGeometry.setAttribute("position", new BufferAttribute(new Float32Array(shape.places), 3));
  bodyGeometry.setIndex(shape.faces);
  const bodyMaterial = new ShaderMaterial({ uniforms, vertexShader: solidVertex, fragmentShader: solidFragment });
  const specks = dust();
  const dustGeometry = new BufferGeometry();
  dustGeometry.setAttribute("position", new BufferAttribute(new Float32Array(specks.places), 3));
  dustGeometry.setAttribute("normal", new BufferAttribute(new Float32Array(specks.normals), 3));
  dustGeometry.setAttribute("aSeed", new BufferAttribute(new Float32Array(specks.seeds), 1));
  const dustMaterial = new ShaderMaterial({
    uniforms, vertexShader: dustVertex, fragmentShader: dustFragment, transparent: true, depthWrite: false,
  });
  for (const part of [new Mesh(bodyGeometry, bodyMaterial), new Points(dustGeometry, dustMaterial)]) {
    part.frustumCulled = false; // the shader moves it
    scene.add(part);
  }

  // --- His clothes ---
  const cube = new BoxGeometry(1, 1, 1);
  const clothMaterial = new ShaderMaterial({
    defines: { TONES: tones }, uniforms, vertexShader: clothVertex, fragmentShader: clothFragment,
  });

  // --- The camera ---
  let box = { left: 0, top: 0, width: 1, height: 1 }; // his place on the page
  let top = CROWN;
  let distance = 1;
  let shown = "";

  function frameCamera(wide) {
    const aspect = box.width / box.height;
    distance = Math.max((top - BOTTOM) / 2 / TAN, WIDTH / 2 / (TAN * aspect)) + FRONT;
    camera.aspect = aspect;
    camera.position.set(0, (top + BOTTOM) / 2, distance);
    if (wide) camera.setViewOffset(box.width, box.height, -box.left, -box.top, ...windowSize());
    else camera.clearViewOffset();
    camera.updateMatrixWorld();
  }

  const euler = new Euler();
  const back = new Matrix4().makeTranslation(-PIVOT[0], -PIVOT[1], -PIVOT[2]);

  return {
    /** A new piece of clothing. The caller moves it by writing to mesh.matrix. */
    addCloth(cubes) {
      const geometry = cube.clone();
      const mesh = new InstancedMesh(geometry, clothMaterial, cubes.length);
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
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      scene.add(mesh);
      return mesh;
    },
    removeCloth(mesh) {
      scene.remove(mesh);
      mesh.geometry.dispose();
      mesh.dispose();
    },
    setPalette({ shadow, lit, blue, danger }) {
      shadow.forEach((color, i) => uniforms.uShadow.value[i].setRGB(...color));
      lit.forEach((color, i) => uniforms.uLit.value[i].setRGB(...color));
      uniforms.uBlue.value.setRGB(...blue);
      uniforms.uDangerColor.value.setRGB(...danger);
    },
    /** area: his box on the page; wide: the canvas covers the window; highest: the top of the picture. */
    place(area, wide, highest) {
      box = area;
      top = Math.max(highest, CROWN);
      frameCamera(wide);
      const [width, height] = wide ? windowSize() : [box.width, box.height];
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
      uniforms.uDanger.value = pose.danger;
      uniforms.uWave.value = pose.wave;
      uniforms.uWaveAt.value.set(...pose.waveAt);
      uniforms.uLamp.value.set(...pose.lamp).normalize();
      uniforms.uRing.value = ring ? 1 : 0;
      renderer.render(scene, camera);
    },
    destroy() {
      for (const item of [bodyGeometry, bodyMaterial, dustGeometry, dustMaterial, cube, clothMaterial, renderer]) {
        item.dispose();
      }
    },
  };
}
