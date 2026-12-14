import * as THREE from 'three';
import planetDayUrl from './assets/planet-day.webp?inline';
import planetCloudsUrl from './assets/planet-clouds.webp?inline';
import planetNightUrl from './assets/planet-night.webp?inline';
import galaxyUrl from './assets/galaxy.webp?inline';
import moonUrl from './assets/moon.webp?inline';

export const SUN_DIRECTION = new THREE.Vector3(-0.39, 0.118, -1.0).normalize();

const PLANET_POSITION = new THREE.Vector3(3500, -5890, -7580);
const PLANET_RADIUS = 6320;
const MOON_POSITION = new THREE.Vector3(-10100, 2380, -18400);
const MOON_RADIUS = 1430;

function randomSequence(seed) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function createSky(scene, loader) {
  const galaxy = loadImage(loader, galaxyUrl, false);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 36, 24), new THREE.ShaderMaterial({
    uniforms: { sunDirection: { value: SUN_DIRECTION }, galaxy: { value: galaxy } },
    side: THREE.BackSide,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    vertexShader: /* glsl */ `
      varying vec3 vDirection;
      void main() {
        vDirection = position;
        vec4 projected = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
        gl_Position = vec4(projected.xy, projected.w, projected.w);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 sunDirection;
      uniform sampler2D galaxy;
      varying vec3 vDirection;
      void main() {
        vec3 ray = normalize(vDirection);
        vec3 pole = normalize(vec3(-0.37, 0.91, 0.11));
        vec3 east = normalize(cross(vec3(-0.13, 0.0, -1.0), pole));
        vec3 center = cross(pole, east);
        vec2 uv = vec2(atan(dot(ray, east), dot(ray, center)) * 0.159155,
                       asin(clamp(dot(ray, pole), -1.0, 1.0)) * 0.31831) + 0.5;
        vec3 stars = texture2D(galaxy, uv).rgb;
        stars *= stars;
        float density = dot(stars, vec3(0.4, 0.42, 0.18));
        float warm = smoothstep(0.045, 0.36, density);
        vec3 haze = mix(vec3(0.035, 0.094, 0.18), vec3(0.19, 0.147, 0.115), warm);
        vec3 color = vec3(0.00065, 0.0014, 0.0035) + stars * haze * 0.85;
        float angle = length(ray - sunDirection);
        float disk = 1.0 - smoothstep(0.0103, 0.0118, angle);
        float halo = 2.0 * exp(-angle * 88.0) + 0.084 * exp(-angle * 14.0);
        color += vec3(1.0, 0.52, 0.23) * halo;
        color += vec3(1.0, 0.82, 0.61) * 0.006 / (0.003 + angle * angle * 26.0);
        color += vec3(2.0, 1.73, 1.62) * disk;
        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
      }
    `,
  }));
  dome.name = 'Deep Star Maps • galactic background';
  dome.renderOrder = -1000;
  dome.frustumCulled = false;
  scene.add(dome);

  const random = randomSequence(231004);
  const starCount = 15800;
  const positions = new Float32Array(starCount * 3);
  const starColors = new Float32Array(starCount * 3);
  const sizes = new Float32Array(starCount);
  const intensities = new Float32Array(starCount);
  const galacticAxis = new THREE.Vector3(-0.37, 0.91, 0.11).normalize();
  const galacticOrientation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), galacticAxis);
  const star = new THREE.Vector3();
  const tint = new THREE.Color();

  for (let index = 0; index < starCount; index += 1) {
    const inBand = index > 9900;
    const longitude = random() * Math.PI * 2;
    const latitude = inBand ? (random() + random() + random() - 1.5) * 0.22 : (random() * 2 - 1);
    const width = Math.sqrt(1 - latitude * latitude);
    star.set(Math.cos(longitude) * width, latitude, Math.sin(longitude) * width);
    if (inBand) star.applyQuaternion(galacticOrientation);
    star.toArray(positions, index * 3);

    const colorClass = random();
    tint.setHex(colorClass > 0.77 ? 0x9ac5ff : colorClass < 0.17 ? 0xffcb9c : 0xd9ebff);
    tint.toArray(starColors, index * 3);

    const magnitude = random() ** 4;
    sizes[index] = 1.18 + 2.17 * magnitude ** 1.6;
    intensities[index] = (0.24 + 0.76 * magnitude) * (inBand ? 0.83 : 1);
  }

  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  starGeometry.setAttribute('starColor', new THREE.BufferAttribute(starColors, 3));
  starGeometry.setAttribute('diameter', new THREE.BufferAttribute(sizes, 1));
  starGeometry.setAttribute('intensity', new THREE.BufferAttribute(intensities, 1));
  const starMaterial = new THREE.ShaderMaterial({
    uniforms: { pixelRatio: { value: 1 } },
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    vertexShader: /* glsl */ `
      attribute vec3 starColor;
      attribute float diameter;
      attribute float intensity;
      uniform float pixelRatio;
      varying vec3 vColor;
      varying float vIntensity;
      void main() {
        vec4 projected = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
        gl_Position = vec4(projected.xy, projected.w, projected.w);
        gl_PointSize = diameter * pixelRatio;
        vIntensity = intensity;
        vColor = starColor;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vIntensity;
      void main() {
        float r = length(gl_PointCoord - 0.5) * 2.0;
        float starAlpha = exp(-3.1 * r * r) * (1.0 - smoothstep(0.69, 1.0, r));
        gl_FragColor = vec4(vColor, starAlpha * vIntensity);
        #include <colorspace_fragment>
      }
    `,
  });
  const field = new THREE.Points(starGeometry, starMaterial);
  field.name = 'Distant stars';
  field.frustumCulled = false;
  field.renderOrder = -900;
  scene.add(field);
  return starMaterial.uniforms.pixelRatio;
}

const globeVertex = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPosition;
  varying vec3 vWorldNormal;
  void main() {
    vUv = uv;
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPosition = worldPosition.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

function loadImage(loader, url, isColor) {
  const texture = loader.load(url);
  if (isColor) texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}

function createPlanet(scene, loader) {
  const day = loadImage(loader, planetDayUrl, true);
  const cloud = loadImage(loader, planetCloudsUrl, false);
  const night = loadImage(loader, planetNightUrl, true);
  const uniforms = {
    sunDirection: { value: SUN_DIRECTION },
    dayTexture: { value: day },
    cloudTexture: { value: cloud },
    nightTexture: { value: night },
    cloudDrift: { value: 0 },
  };
  const surface = new THREE.Mesh(new THREE.SphereGeometry(PLANET_RADIUS, 144, 96), new THREE.ShaderMaterial({
    uniforms,
    vertexShader: globeVertex,
    fragmentShader: /* glsl */ `
      uniform vec3 sunDirection;
      uniform sampler2D dayTexture;
      uniform sampler2D cloudTexture;
      uniform sampler2D nightTexture;
      uniform float cloudDrift;
      varying vec2 vUv;
      varying vec3 vWorldPosition;
      varying vec3 vWorldNormal;
      void main() {
        vec3 n = normalize(vWorldNormal);
        vec3 eye = normalize(cameraPosition - vWorldPosition);
        float muSun = dot(n, sunDirection);
        float muEye = max(0.0, dot(n, eye));
        float twilight = smoothstep(-0.24, 0.19, muSun);
        float sunlight = pow(max(muSun, 0.0), 0.62);
        vec3 albedo = texture2D(dayTexture, vUv).rgb;
        vec2 cloudUv = vUv + vec2(cloudDrift, 0.0);
        float lowCloud = texture2D(cloudTexture, cloudUv).r;
        float thinCloud = texture2D(cloudTexture, cloudUv + vec2(0.0009, -0.0014)).r;
        float cloudShadow = smoothstep(0.08, 0.85, texture2D(cloudTexture, cloudUv + vec2(-0.0021, 0.0028)).r);
        float cloudAlpha = smoothstep(0.055, 0.92, lowCloud);
        float water = smoothstep(0.0028, 0.008, albedo.b - albedo.r) * (1.0 - smoothstep(0.09, 0.20, albedo.r));
        float halfAngle = max(0.0, dot(n, normalize(sunDirection + eye)));
        float oceanGlint = (pow(halfAngle, 26.0) * 0.045 + pow(halfAngle, 200.0) * 0.17) * water;
        vec3 ocean = vec3(0.005, 0.017, 0.042);
        vec3 softAlbedo = mix(albedo * vec3(1.08, 1.1, 1.1), albedo + ocean, water * 0.67);
        vec3 direct = mix(vec3(1.0, 0.71, 0.47), vec3(1.0, 0.97, 0.91), smoothstep(0.0, 0.40, muSun));
        vec3 shadedLand = softAlbedo * (vec3(0.053, 0.082, 0.16) + sunlight * direct * (2.13 - cloudShadow * 0.60));
        shadedLand += direct * oceanGlint * sunlight;
        vec3 cityMap = texture2D(nightTexture, vUv).rgb;
        // Break the broad nighttime emissions into stable, surface-locked lights.
        vec2 cell = floor(vUv * vec2(54000., 27000.));
        vec3 seed = fract(vec3(cell.xyx) * vec3(.1031, .1030, .0973));
        seed += dot(seed, seed.yzx + 33.33);
        float lamp = fract((seed.x + seed.y) * seed.z);
        float detail = 1.0 - smoothstep(.87, 2.9, length(fwidth(vUv * vec2(54000., 27000.))));
        float cityLights = pow(max(0.0, cityMap.r - cityMap.b * 0.63 - 0.022), 0.84);
        cityLights *= mix(.45, .088 + 2.3 * pow(lamp, 9.), detail);
        shadedLand += vec3(1.0, 0.51, 0.19) * cityLights * (1.0 - twilight) * 1.17;
        float cloudRelief = clamp((lowCloud - thinCloud) * 0.71 + 1.0, 0.72, 1.20);
        vec3 cloudLight = vec3(0.027, 0.048, 0.083) + sunlight * direct * 0.78 * cloudRelief;
        cloudLight += vec3(0.072, 0.106, 0.17) * twilight * (0.32 + 0.4 * lowCloud);
        vec3 sceneColor = mix(shadedLand, cloudLight, cloudAlpha * 0.94);
        float airColumn = pow(1.0 - muEye, 2.8);
        float sunset = (1.0 - smoothstep(0.0, 0.18, abs(muSun))) * smoothstep(0.0, 0.7, airColumn);
        sceneColor += vec3(0.49, 0.13, 0.032) * sunset;
        float blueHaze = (0.028 + 0.87 * airColumn) * twilight;
        vec3 limbColor = mix(vec3(0.12, 0.23, 0.44), vec3(0.056, 0.31, 0.72), smoothstep(-0.08, 0.5, muSun));
        sceneColor = mix(sceneColor, limbColor, clamp(blueHaze, 0.0, 0.76));
        gl_FragColor = vec4(sceneColor, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  }));
  surface.name = 'Earth • MODIS land, weather, VIIRS night lights';
  surface.position.copy(PLANET_POSITION);
  surface.rotation.set(0, -1.06, -0.31);
  scene.add(surface);

  const airRadius = PLANET_RADIUS * 1.055;
  const atmosphere = new THREE.Mesh(new THREE.SphereGeometry(airRadius, 128, 80), new THREE.ShaderMaterial({
    uniforms: {
      planetCenter: { value: PLANET_POSITION },
      planetRadius: { value: PLANET_RADIUS },
      airRadius: { value: airRadius },
      sunDirection: { value: SUN_DIRECTION },
    },
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: globeVertex,
    fragmentShader: /* glsl */ `
      uniform vec3 planetCenter;
      uniform vec3 sunDirection;
      uniform float planetRadius;
      uniform float airRadius;
      varying vec3 vWorldPosition;
      void main() {
        vec3 ray = normalize(vWorldPosition - cameraPosition);
        vec3 start = cameraPosition - planetCenter;
        float nearAxis = -dot(ray, start);
        vec3 tangent = start + nearAxis * ray;
        float tangentLength2 = dot(tangent, tangent);
        float halfChord = sqrt(max(0.0, airRadius * airRadius - tangentLength2));
        float segmentStart = max(0.0, nearAxis - halfChord);
        float segmentLength = max(0.0, nearAxis + halfChord - segmentStart);
        float stepSize = segmentLength / 7.0;
        float rayleighDepth = 0.0;
        float aerosolDepth = 0.0;
        for (int i = 0; i < 7; i++) {
          vec3 section = start + ray * (segmentStart + (float(i) + 0.5) * stepSize);
          float dist = length(section);
          float elevation = max(0.0, (dist - planetRadius) / planetRadius);
          float horizon = dot(section / dist, sunDirection) + sqrt(max(0.0, 1.0 - pow(planetRadius / dist, 2.0)));
          float illumination = smoothstep(-0.06, 0.17, horizon);
          rayleighDepth += exp(-elevation * 142.0) * illumination * stepSize;
          aerosolDepth += exp(-elevation * 365.0) * illumination * stepSize;
        }
        float cosScatter = dot(ray, sunDirection);
        float rayleighPhase = 0.68 + 0.32 * cosScatter * cosScatter;
        float aerosolPhase = 0.12 / pow(max(0.16, 1.25 - cosScatter), 1.45);
        float blueAlpha = 1.0 - exp(-rayleighDepth / (planetRadius * 0.14));
        float warmAlpha = 1.0 - exp(-aerosolDepth / (planetRadius * 0.16));
        vec3 rayleigh = vec3(0.066, 0.35, 0.94) * rayleighPhase;
        vec3 aerosol = vec3(1.0, 0.74, 0.47) * aerosolPhase;
        gl_FragColor = vec4(rayleigh + aerosol * warmAlpha, blueAlpha * 0.75);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  }));
  atmosphere.name = 'Earth • illuminated atmospheric limb';
  atmosphere.position.copy(PLANET_POSITION);
  scene.add(atmosphere);

  return (time) => {
    surface.rotation.y = -0.32 + time * 0.00033;
    uniforms.cloudDrift.value = time * -0.000022;
  };
}

function createMoon(scene, loader) {
  const surface = loadImage(loader, moonUrl, true);
  const moon = new THREE.Mesh(new THREE.SphereGeometry(MOON_RADIUS, 64, 48), new THREE.ShaderMaterial({
    uniforms: { surface: { value: surface }, sunDirection: { value: SUN_DIRECTION } },
    vertexShader: globeVertex,
    fragmentShader: /* glsl */ `
      uniform sampler2D surface;
      uniform vec3 sunDirection;
      varying vec2 vUv;
      varying vec3 vWorldPosition;
      varying vec3 vWorldNormal;
      void main() {
        vec3 normal = normalize(vWorldNormal);
        vec3 eye = normalize(cameraPosition - vWorldPosition);
        float muSun = max(0.0, dot(normal, sunDirection));
        float muEye = max(0.02, dot(normal, eye));
        float regolith = muSun / (muSun + muEye);
        vec3 albedo = texture2D(surface, vUv).rgb;
        gl_FragColor = vec4(albedo * (0.091 + 2.45 * regolith) * vec3(0.96, 0.95, 0.96), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  }));
  moon.name = 'Moon • LRO surface mosaic';
  moon.position.copy(MOON_POSITION);
  moon.rotation.set(0.04, 1.43, 0.18);
  scene.add(moon);
}

function makeRockGeometry(phase) {
  const geometry = new THREE.IcosahedronGeometry(1, 5);
  const positions = geometry.attributes.position;
  const shades = new Float32Array(positions.count * 3);
  const position = new THREE.Vector3();
  const baseColor = new THREE.Color(0x645b57);
  const accentColor = new THREE.Color(0xa79e94);
  const color = new THREE.Color();
  const craterDirection = new THREE.Vector3(0.66, 0.15, 0.735).normalize();

  for (let i = 0; i < positions.count; i += 1) {
    position.fromBufferAttribute(positions, i);
    const { x, y, z } = position;
    const shape = Math.sin(x * 5.7 + phase) * Math.cos(y * 6.2 + phase) * Math.sin(z * 4.5 - phase);
    const chips = Math.cos(x * 19 + z * 10) * Math.sin(y * 14 + phase) * Math.cos(z * 11 + y * 7);
    const crater = Math.max(0, (position.dot(craterDirection) - 0.8) * 4);
    const radius = 0.84 + shape * 0.18 + chips * 0.09 - 0.22 * crater;
    position.multiplyScalar(radius);
    positions.setXYZ(i, position.x, position.y, position.z);
    color.copy(baseColor).lerp(accentColor, 0.40 + 0.25 * shape + 0.15 * chips);
    color.toArray(shades, i * 3);
  }

  geometry.setAttribute('color', new THREE.BufferAttribute(shades, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

function createDebris(scene, obstacles) {
  const random = randomSequence(3802);
  const rocky = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
  const group = new THREE.Group();
  group.name = 'Kestrel debris field';
  scene.add(group);
  const parts = [];
  const transform = new THREE.Object3D();
  const asteroidTint = new THREE.Color();
  const fixedRocks = [
    [1260, -425, -1610, 23], [1474, -610, -1870, 30], [1045, -144, -1020, 35],
    [-714, 257, -1470, 24], [-684, -300, -1010, 26], [-980, 390, -1412, 34],
    [1640, -740, -2240, 62], [1410, -974, -2020, 52], [-860, -380, -920, 16],
    [850, 370, -1850, 24], [1520, 430, -3250, 31], [-1540, -550, -2640, 66],
  ];

  for (let variant = 0; variant < 4; variant += 1) {
    const geometry = makeRockGeometry(variant * 1.6 + 0.28);
    const count = 17;
    const field = new THREE.InstancedMesh(geometry, rocky, count);
    field.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    field.frustumCulled = false;
    const rockRadius = geometry.boundingSphere.radius + geometry.boundingSphere.center.length();
    const rocks = [];

    for (let i = 0; i < count; i += 1) {
      const fixed = fixedRocks[variant * 3 + i];
      const largeForeground = i < 3;
      const side = random() < 0.78 ? 1 : -1;
      const distance = 1350 + random() ** 0.64 * 4800;
      const across = (side > 0 ? 880 : 815) + random() * (560 + distance * 0.33);
      const vertical = (random() - 0.5) * (250 + distance * 0.58) - side * across * 0.38;
      const point = largeForeground ? new THREE.Vector3(fixed[0], fixed[1], fixed[2]) : new THREE.Vector3(side * across, vertical, -distance);
      const scale = largeForeground ? fixed[3] : 2.8 + random() ** 2.8 * 26 + distance * 0.001;
      const dimensions = new THREE.Vector3(scale * (1.0 + random() * 0.67), scale * (0.61 + random() * 0.38), scale * (0.79 + random() * 0.56));
      const angles = new THREE.Euler(random() * 6, random() * 6, random() * 6);
      rocks.push({ position: point, scale: dimensions, angles, rate: (random() - 0.5) * 0.13 });
      const brightness = 0.59 + random() * 0.34;
      asteroidTint.setRGB(brightness * (0.91 + random() * 0.14), brightness, brightness * (0.93 + random() * 0.13));
      field.setColorAt(i, asteroidTint);
      obstacles.push({
        position: point,
        radius: rockRadius * Math.max(dimensions.x, dimensions.y, dimensions.z),
        label: '轨道碎石',
        labelKey: 'object.debris',
      });
    }

    parts.push({ field, rocks });
    group.add(field);
  }

  return (time) => {
    for (const { field, rocks } of parts) {
      rocks.forEach(({ position, scale, angles, rate }, i) => {
        transform.position.copy(position);
        transform.scale.copy(scale);
        transform.rotation.set(angles.x + time * rate * 0.71, angles.y + time * rate, angles.z + time * rate * 0.32);
        transform.updateMatrix();
        field.setMatrixAt(i, transform.matrix);
      });
      field.instanceMatrix.needsUpdate = true;
    }
  };
}

// Sparse local particles provide parallax at cruise speed. Both ends of each
// exposure are projected in 3D, so a lateral burn produces sideways streaks.
function createDust(scene) {
  const random = randomSequence(19503);
  const points = [];
  const age = [];
  for (let i = 0; i < 580; i++) {
    const x = random() * 360, y = random() * 360, z = random() * 360;
    points.push(x, y, z, x, y, z);
    age.push(0, 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geometry.setAttribute('age', new THREE.Float32BufferAttribute(age, 1));
  const uniforms = { velocity: { value: new THREE.Vector3() } };
  const dust = new THREE.LineSegments(geometry, new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform vec3 velocity;
      attribute float age;
      varying float light;
      void main() {
        vec3 offset = mod(position - cameraPosition + 180., 360.) - 180.;
        float range = length(offset);
        float speed = smoothstep(38., 205., length(velocity));
        light = (1. - age) * speed * smoothstep(19., 45., range) * (1. - smoothstep(98., 175., range));
        vec3 ray = offset + velocity * (.014 * age);
        gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * ray, 1.);
      }
    `,
    fragmentShader: /* glsl */ `
      varying float light;
      void main() {
        gl_FragColor = vec4(.55, .74, 1., light * .27);
        #include <colorspace_fragment>
      }
    `,
  }));
  dust.frustumCulled = false;
  dust.name = 'Orbital dust';
  scene.add(dust);
  return (velocity) => {
    dust.visible = !!velocity && velocity.lengthSq() > 38 * 38;
    if (dust.visible) uniforms.velocity.value.copy(velocity);
  };
}

export function createWorld(scene) {
  const loadManager = new THREE.LoadingManager();
  const ready = new Promise((resolve) => { loadManager.onLoad = resolve; });
  const loader = new THREE.TextureLoader(loadManager);
  const starPixelRatio = createSky(scene, loader);
  const spinPlanet = createPlanet(scene, loader);
  createMoon(scene, loader);
  const obstacles = [
    { position: PLANET_POSITION, radius: PLANET_RADIUS, label: '伊奥斯地表', labelKey: 'object.planet' },
    { position: MOON_POSITION, radius: MOON_RADIUS, label: '卫星表面', labelKey: 'object.moon' },
  ];
  const spinDebris = createDebris(scene, obstacles);
  const dust = createDust(scene);
  spinDebris(0);

  return {
    obstacles,
    ready,
    update(time, velocity, pixelRatio) {
      starPixelRatio.value = pixelRatio;
      dust(velocity);
      spinPlanet(time);
      spinDebris(time);
    },
  };
}
