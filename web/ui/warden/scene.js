// Draws the warden with three.js: one InstancedMesh, all movement in the vertex shader.
import {
  BoxGeometry, Color, InstancedBufferAttribute, InstancedMesh, Matrix4,
  PerspectiveCamera, Scene, ShaderMaterial, Vector2, Vector3, WebGLRenderer,
} from "three";

const FOV = 24;
const WIDTH = 71;
const BOTTOM = -52;

const vertexShader = /* glsl */ `
  attribute vec4 aLook;   // tone, openness, kind (0 fixed, 1 eye, 2 pupil), random
  attribute vec4 aFacing; // direction of the surface, follow
  uniform vec3 uShadow[TONES];
  uniform vec3 uLit[TONES];
  uniform vec3 uHead;     // yaw, pitch, roll
  uniform vec3 uBody;
  uniform vec2 uGaze;
  uniform float uBlink, uBreath, uDanger, uDark, uWave;
  uniform vec3 uWaveAt, uDangerColor, uRim;
  varying vec3 vColor;
  varying vec2 vUv;

  mat3 turn(vec3 a) {
    float cy = cos(a.x), sy = sin(a.x), cx = cos(a.y), sx = sin(a.y), cz = cos(a.z), sz = sin(a.z);
    mat3 yaw = mat3(cy, 0., -sy, 0., 1., 0., sy, 0., cy);
    mat3 pitch = mat3(1., 0., 0., 0., cx, sx, 0., -sx, cx);
    mat3 roll = mat3(cz, sz, 0., -sz, cz, 0., 0., 0., 1.);
    return yaw * pitch * roll;
  }

  void main() {
    vUv = uv;
    vec3 cell = instanceMatrix[3].xyz;
    float follow = aFacing.w, seed = aLook.w, kind = aLook.z;
    vec3 size = vec3(1.);

    // The bust dissolves into loose cubes at the bottom.
    size *= floor(clamp((cell.y + 54. - seed * 9.) / 3., 0., 1.) * 3.) / 3.;
    // Neck rows spread when he looks up; taller cubes leave no slits.
    if (follow > 0. && follow < 1.) size.y *= 1.5;
    if (kind > 0.) {
      if (kind > 1.) cell.xy += uGaze;
      cell.y = 1. + (cell.y - 1.) * uBlink;
      size.y *= uBlink;
    }

    // A ring of raised cubes that runs from the touched point.
    float ring = 0.;
    if (uWave > 0. && kind < 1.) {
      float gap = (distance(cell, uWaveAt) - uWave * 75.) / 5.;
      ring = exp(-gap * gap) * (1. - uWave);
      cell += aFacing.xyz * ring * 1.8;
      size *= 1. + ring * 0.7; // no gaps between the raised cubes
    }

    vec3 angles = mix(uBody, uHead, follow);
    mat3 rotation = turn(angles);
    vec3 pivot = vec3(0., -14., -2.);
    vec3 place = rotation * (cell + position * size - pivot) + pivot;
    float chest = 1. - follow;
    place.y += uBreath * mix(1., 0.45, chest);
    place.z += uBreath * chest * 0.6;

    vec3 soft = rotation * aFacing.xyz;
    vec3 flat_ = rotation * normal;
    vec3 sun = normalize(vec3(-0.72, 0.5, 0.52));
    float light = dot(soft, sun) * 0.62 + dot(flat_, sun) * 0.38;
    light = smoothstep(-0.55, 1., light) * mix(0.5, 1., aLook.y);
    light = clamp(light + (seed - 0.5) * 0.09 + ring * 0.4, 0., 1.);

    int tone = int(aLook.x + 0.5);
    float along = clamp(light * 0.75 + (cell.y + 40.) / 70. * 0.3 - 0.05, 0., 1.);
    vec3 color = mix(uShadow[tone], uLit[tone], along);
    if (kind < 1.) {
      color *= mix(mix(0.5, 0.58, uDark), 1.06, light);
      color += pow(light, 3.) * 0.2;
      // A thin light from behind keeps the shadow side readable.
      float edge = pow(1. - clamp(soft.z, 0., 1.), 2.5) * clamp(soft.x + 0.35, 0., 1.);
      color = mix(color, uRim, edge * aLook.y * mix(0.22, 0.6, uDark));
    }
    color = mix(color, uRim, ring * 0.65);
    vColor = mix(color, uDangerColor * (0.45 + light * 0.75), uDanger * (kind > 0. ? 0. : 0.8));
    gl_Position = projectionMatrix * viewMatrix * vec4(place, 1.);
  }
`;

const fragmentShader = /* glsl */ `
  varying vec3 vColor;
  varying vec2 vUv;
  void main() {
    vec2 border = min(vUv, 1. - vUv);
    vec2 blur = fwidth(vUv);
    float line = 1. - smoothstep(0.03, 0.03 + max(blur.x, blur.y) * 1.2, min(border.x, border.y));
    float visible = clamp(1.4 - max(blur.x, blur.y) * 4., 0., 1.);
    gl_FragColor = vec4(clamp(vColor, 0., 1.) * (1. - line * visible * 0.2), 1.);
  }
`;

export function createScene(canvas, toneCount) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "low-power" });
  renderer.setClearColor(0x000000, 0);
  const scene = new Scene();
  const camera = new PerspectiveCamera(FOV, 1, 10, 2000);
  const colors = () => Array.from({ length: toneCount }, () => new Color());
  const uniforms = {
    uShadow: { value: colors() },
    uLit: { value: colors() },
    uHead: { value: new Vector3() },
    uBody: { value: new Vector3() },
    uGaze: { value: new Vector2() },
    uBlink: { value: 1 },
    uBreath: { value: 0 },
    uDanger: { value: 0 },
    uDark: { value: 0 },
    uWave: { value: 0 },
    uWaveAt: { value: new Vector3(0, 0, 16) },
    uDangerColor: { value: new Color() },
    uRim: { value: new Color() },
  };
  const material = new ShaderMaterial({ defines: { TONES: toneCount }, uniforms, vertexShader, fragmentShader });
  let geometry;
  let mesh;
  let top = 26;
  let size = [1, 1];

  function frameCamera() {
    const [width, height] = size;
    const tan = Math.tan((FOV * Math.PI) / 360);
    const tall = top - BOTTOM;
    camera.aspect = width / height;
    // 20 = how far the face stands in front of the middle.
    const distance = Math.max(tall / 2 / tan, WIDTH / 2 / (tan * camera.aspect)) + 20;
    camera.position.set(0, (top + BOTTOM) / 2, distance);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  return {
    setCubes(cubes) {
      if (mesh) {
        scene.remove(mesh);
        mesh.dispose();
        geometry.dispose();
      }
      geometry = new BoxGeometry(1, 1, 1);
      const look = new Float32Array(cubes.length * 4);
      const facing = new Float32Array(cubes.length * 4);
      mesh = new InstancedMesh(geometry, material, cubes.length);
      mesh.frustumCulled = false; // the shader moves the cubes
      const matrix = new Matrix4();
      let highest = 0;
      cubes.forEach((cube, i) => {
        const seed = Math.abs(Math.sin(cube.x * 12.99 + cube.y * 78.23 + cube.z * 37.72) * 43758.55) % 1;
        look.set([cube.tone, cube.open, cube.kind, seed], i * 4);
        facing.set([...cube.normal, cube.follow], i * 4);
        mesh.setMatrixAt(i, matrix.makeTranslation(cube.x, cube.y, cube.z));
        highest = Math.max(highest, cube.y);
      });
      geometry.setAttribute("aLook", new InstancedBufferAttribute(look, 4));
      geometry.setAttribute("aFacing", new InstancedBufferAttribute(facing, 4));
      scene.add(mesh);
      top = highest + 4;
      frameCamera();
    },
    setPalette(palette) {
      palette.shadow.forEach((color, i) => uniforms.uShadow.value[i].setRGB(...color));
      palette.lit.forEach((color, i) => uniforms.uLit.value[i].setRGB(...color));
      uniforms.uDangerColor.value.setRGB(...palette.danger);
      uniforms.uRim.value.setRGB(...palette.rim);
      uniforms.uDark.value = palette.dark ? 1 : 0;
    },
    resize(width, height) {
      size = [width, height];
      renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
      renderer.setSize(width, height, false);
      frameCamera();
    },
    /** Middle and radius of the head, in shares of the canvas. */
    headArea() {
      const middle = new Vector3(0, 2, 0).project(camera);
      const side = new Vector3(18, 2, 0).project(camera);
      return {
        x: (middle.x + 1) / 2,
        y: (1 - middle.y) / 2,
        radius: (side.x - middle.x) / 2, // share of the width
      };
    },
    draw(pose) {
      uniforms.uHead.value.set(pose.headYaw, pose.headPitch, pose.headRoll);
      uniforms.uBody.value.set(pose.bodyYaw, 0, pose.bodyRoll);
      uniforms.uGaze.value.set(pose.gazeX, pose.gazeY);
      uniforms.uBlink.value = pose.blink;
      uniforms.uBreath.value = pose.breath;
      uniforms.uDanger.value = pose.danger;
      uniforms.uWave.value = pose.wave;
      if (pose.waveAt) uniforms.uWaveAt.value.set(...pose.waveAt);
      renderer.render(scene, camera);
    },
    destroy() {
      mesh?.dispose();
      geometry?.dispose();
      material.dispose();
      renderer.dispose();
    },
  };
}
