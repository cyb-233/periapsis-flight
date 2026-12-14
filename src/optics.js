import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// A dim blue planet below and a narrow warm rim above the horizon are reflected
// across the hull, even where direct light is hidden by the superstructure.
export function createOrbitalLight() {
  const width = 256;
  const height = 128;
  const pixels = new Uint16Array(width * height * 4);
  const direction = new THREE.Vector3();
  const normal = new THREE.Vector3(.36, -.73, -.81).normalize();
  const key = new THREE.Vector3(-.5, .8, -.45).normalize();
  for (let row = 0; row < height; row++) {
    const latitude = Math.PI * ((row + .5) / height - .5);
    for (let col = 0; col < width; col++) {
      const azimuth = Math.PI * 2 * ((col + .5) / width - .5);
      direction.set(Math.cos(azimuth) * Math.cos(latitude), Math.sin(latitude), Math.sin(azimuth) * Math.cos(latitude));
      const planet = THREE.MathUtils.smoothstep(direction.dot(normal), .24, .75);
      const limb = Math.exp(-Math.abs(direction.dot(normal) - .47) * 32);
      const glint = 4 * Math.max(0, direction.dot(key)) ** 27;
      const start = (row * width + col) * 4;
      pixels[start] = THREE.DataUtils.toHalfFloat(.041 + .14 * planet + .46 * limb + glint);
      pixels[start + 1] = THREE.DataUtils.toHalfFloat(.063 + .26 * planet + .88 * limb + glint * .87);
      pixels[start + 2] = THREE.DataUtils.toHalfFloat(.103 + .57 * planet + 1.72 * limb + glint * .71);
      pixels[start + 3] = THREE.DataUtils.toHalfFloat(1);
    }
  }
  const map = new THREE.DataTexture(pixels, width, height, THREE.RGBAFormat, THREE.HalfFloatType);
  map.mapping = THREE.EquirectangularReflectionMapping;
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

const fullScreen = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0., 1.);
  }
`;

const reduceLight = /* glsl */ `
  uniform sampler2D source;
  uniform vec2 stepUV;
  uniform bool threshold;
  varying vec2 vUv;
  vec3 tap(vec2 offset) {
    vec3 light = texture2D(source, vUv + stepUV * offset).rgb;
    if (threshold) {
      float brightness = max(light.r, max(light.g, light.b));
      return min(light, vec3(9.)) * smoothstep(.65, 1.9, brightness);
    }
    return light;
  }
  void main() {
    vec3 sampleSum = tap(vec2(-.7, -.7)) + tap(vec2(.7, -.7))
                   + tap(vec2(-.7, .7)) + tap(vec2(.7, .7));
    gl_FragColor = vec4(.25 * sampleSum, 1.);
  }
`;

const composite = /* glsl */ `
  uniform sampler2D frame;
  uniform sampler2D hullDepth;
  uniform vec2 clipping;
  uniform vec2 pixel;
  uniform float pixelAngle;
  uniform sampler2D fine;
  uniform sampler2D soft;
  uniform sampler2D wide;
  uniform sampler2D veil;
  uniform sampler2D haze;
  uniform vec2 sunUV;
  uniform float aspect;
  uniform float time;
  varying vec2 vUv;
  float noise(vec2 p) {
    return fract(52.982 * fract(dot(p, vec2(.06711, .00584))));
  }
  float depthAt(vec2 uv) {
    float value = texture2D(hullDepth, uv).x;
    return clipping.x / (1. - value * (1. - clipping.x / clipping.y));
  }
  // Opposite slopes cancel on a flat surface, even on a steeply banked hull.
  // Discard large depth jumps so the planet and sky don't cast contact shadows.
  float slope(vec2 uv, float z, float footprint) {
    float dz = (z - depthAt(uv)) / footprint;
    return dz * inversesqrt(dz * dz + 1.) * (1. - smoothstep(3., 9., dz));
  }
  float crevice(vec2 offset, float z) {
    float radius = length(offset) * pixelAngle * z;
    vec2 delta = offset * pixel;
    return max(0., slope(vUv + delta, z, radius) + slope(vUv - delta, z, radius) - .09);
  }
  float contactShadow() {
    float z = depthAt(vUv);
    if (z > 3200.) return 1.;
    float shade = crevice(vec2(2., 0.), z) + crevice(vec2(0., 2.), z)
      + crevice(vec2(4., 4.), z) + crevice(vec2(-4., 4.), z);
    return 1. - min(.58, shade * .177);
  }
  void main() {
    vec3 color = texture2D(frame, vUv).rgb * contactShadow();
    vec3 bloom = texture2D(fine, vUv).rgb * .095 + texture2D(soft, vUv).rgb * .17
               + texture2D(wide, vUv).rgb * .24 + texture2D(veil, vUv).rgb * .29
               + texture2D(haze, vUv).rgb * .34;
    color += bloom * vec3(.63, .74, .94);
    vec2 offset = vUv - .5;
    if (sunUV.x > 0. && sunUV.x < 1. && sunUV.y > 0. && sunUV.y < 1.) {
      vec2 axis = sunUV - .5;
      vec2 ray = (vUv - sunUV) * vec2(aspect, 1.);
      float visible = smoothstep(.22, 1.04, texture2D(soft, sunUV).r);
      visible *= 1. - smoothstep(.43, .5, max(abs(axis.x), abs(axis.y)));
      float streak = exp(-abs(ray.y) * 320. - abs(ray.x) * 6.5);
      float iris = atan(ray.y, ray.x) * 6.;
      float rays = pow(abs(cos(iris)), 44.) * exp(-length(ray) * 38.);
      vec2 ghost = (offset + axis * .82) * vec2(aspect, 1.);
      float ghostMask = max(0., 1. - length(ghost) * 11.);
      color += visible * (vec3(.53, .254, .089) * (streak + .68 * rays)
          + vec3(.011, .024, .025) * ghostMask * ghostMask);
    }
    color *= 1. - .41 * dot(offset, offset);
    gl_FragColor = vec4(color, 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragColor.rgb += (noise(gl_FragCoord.xy + fract(time) * 31.) - .5) * .009;
  }
`;

// Filter highlights through successively smaller render targets. All ship
// lights and the sun share the same depth-tested image before the optical pass.
export function createOptics(renderer, sunDirection) {
  const supported = renderer.extensions.has('EXT_color_buffer_float');
  if (!supported) return {
    resize() {},
    draw(scene, camera) { renderer.render(scene, camera); },
  };
  const target = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType),
    samples: 2,
  });
  const layers = Array.from({ length: 5 }, () =>
    new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }));
  const down = new THREE.ShaderMaterial({
    uniforms: { source: { value: null }, stepUV: { value: new THREE.Vector2() }, threshold: { value: true } },
    vertexShader: fullScreen, fragmentShader: reduceLight, depthTest: false, depthWrite: false,
  });
  const output = new THREE.ShaderMaterial({
    uniforms: {
      frame: { value: target.texture },
      hullDepth: { value: target.depthTexture }, clipping: { value: new THREE.Vector2() },
      pixel: { value: new THREE.Vector2() }, pixelAngle: { value: 0 },
      fine: { value: layers[0].texture }, soft: { value: layers[1].texture },
      wide: { value: layers[2].texture }, veil: { value: layers[3].texture }, haze: { value: layers[4].texture },
      sunUV: { value: new THREE.Vector2() }, aspect: { value: 1 }, time: { value: 0 },
    },
    vertexShader: fullScreen, fragmentShader: composite, depthTest: false, depthWrite: false,
  });
  const quad = new FullScreenQuad(down);
  const projected = new THREE.Vector3();
  const size = new THREE.Vector2();

  function resize() {
    renderer.getDrawingBufferSize(size);
    target.setSize(size.x, size.y);
    output.uniforms.pixel.value.set(1 / size.x, 1 / size.y);
    for (const layer of layers) {
      size.multiplyScalar(.5).ceil();
      layer.setSize(size.x, size.y);
    }
  }

  function draw(scene, camera, time) {
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    quad.material = down;
    let source = target;
    for (const layer of layers) {
      down.uniforms.source.value = source.texture;
      down.uniforms.stepUV.value.set(1 / source.width, 1 / source.height);
      down.uniforms.threshold.value = source === target;
      renderer.setRenderTarget(layer);
      quad.render(renderer);
      source = layer;
    }
    projected.copy(sunDirection).multiplyScalar(2000).add(camera.position).project(camera);
    output.uniforms.sunUV.value.set(projected.z < 1 ? projected.x * .5 + .5 : -1, projected.y * .5 + .5);
    output.uniforms.aspect.value = camera.aspect;
    output.uniforms.time.value = time;
    output.uniforms.clipping.value.set(camera.near, camera.far);
    output.uniforms.pixelAngle.value = 2 / (target.height * camera.projectionMatrix.elements[5]);
    quad.material = output;
    renderer.setRenderTarget(null);
    quad.render(renderer);
  }
  return { resize, draw };
}
