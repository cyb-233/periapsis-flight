import * as THREE from 'three';

const TAU = Math.PI * 2;
const shell = 0xc1c5c8;
const enamel = 0xe5e2d9;
const steel = 0x81919f;
const slate = 0x485b6a;
const frame = 0x283747;
const voidMetal = 0x111b26;
const brass = 0xbb7134;
const vermilion = 0x9c3926;
const warm = 0xffc885;
const cool = 0xaadcff;

function randomSequence(seed) {
  let n = seed;
  return () => {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0;
    return n / 4294967296;
  };
}

// The same scale of seams, panels and fasteners continues across all the hull sections.
function platingMap() {
  const size = 1024;
  const random = randomSequence(28662);
  const pixels = new Uint8Array(size * size * 4);
  const pixelsPerPlate = 128;
  function paint(x, y, w, h, shade) {
    for (let row = y; row < y + h; row++) {
      for (let col = x; col < x + w; col++) {
        const offset = ((row % size) * size + (col % size)) * 4;
        const value = Math.max(0, Math.min(251, shade + random() * 9 - 5));
        pixels[offset] = value;
        pixels[offset + 1] = value;
        pixels[offset + 2] = value;
        pixels[offset + 3] = 255;
      }
    }
  }
  paint(0, 0, size, size, 111);
  for (let y = 0; y < size; y += pixelsPerPlate) {
    for (let x = 0; x < size; x += pixelsPerPlate) {
      const split = random() < .35 ? 44 + Math.floor(random() * 44) : 128;
      for (const [left, width] of [[x, split], [x + split, 128 - split]]) {
        if (!width) continue;
        const light = 212 + random() * 34;
        paint(left + 1, y + 1, width - 2, 126, light);
        paint(left + 2, y + 2, width - 5, 2, light + 17);
        paint(left + 2, y + 123, width - 3, 4, light - 29);
        for (const dx of [4, width - 7]) {
          for (const dy of [5, 118]) paint(left + dx, y + dy, 2, 2, light - 103);
        }
        for (let i = 0; i < 13; i++) {
          const streakX = left + 3 + Math.floor(random() * (width - 7));
          paint(streakX, y + 2, 1 + Math.floor(random() * 3), 8 + Math.floor(random() * 85), light - random() * 18);
        }
        if (random() < .36) {
          const hatch = 13 + Math.floor(random() * 11);
          paint(left + 11, y + 13, hatch, 33, light - 62);
          paint(left + 13, y + 15, hatch - 4, 28, light - 14);
          paint(left + 16, y + 19, 5, 3, light - 87);
        }
        if (random() < .16) {
          for (let i = 0; i < 6; i++) paint(left + 8, y + 60 + 4 * i, width - 16, 2, light - 105);
        }
      }
    }
  }
  const map = new THREE.DataTexture(pixels, size, size);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return map;
}

// Accumulate flat-shaded plates directly into a single mesh per surface finish.
// Orthogonal UV projection keeps texel density consistent on decks and vertical faces.
function meshBatch() {
  const positions = [];
  const colors = [];
  const uvs = [];
  const indices = [];
  const tint = new THREE.Color();
  const edge = new THREE.Vector3();
  const normal = new THREE.Vector3();
  function polygon(points, color) {
    const [a, b, c] = points;
    normal.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    edge.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
    normal.cross(edge);
    const ax = Math.abs(normal.x);
    const ay = Math.abs(normal.y);
    const az = Math.abs(normal.z);
    const first = positions.length / 3;
    tint.setHex(color);
    for (const [x, y, z] of points) {
      positions.push(x, y, z);
      colors.push(tint.r, tint.g, tint.b);
      const u = ax > ay && ax > az ? y : x;
      const v = az > ax && az > ay ? y : z;
      uvs.push(u / 38, v / 52);
    }
    for (let i = 1; i < points.length - 1; i++) indices.push(first, first + i, first + i + 1);
  }
  function join(a, b, color) {
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length;
      polygon([a[i], a[j], b[j], b[i]], Array.isArray(color) ? color[i] : color);
    }
  }
  function box(color, x, y, z, width, height, depth) {
    const dx = width * .5;
    const dy = height * .5;
    const ring = (at) => [[x + dx, y + dy, at], [x - dx, y + dy, at],
      [x - dx, y - dy, at], [x + dx, y - dy, at]];
    const front = ring(z - depth * .5);
    const rear = ring(z + depth * .5);
    join(front, rear, color);
    polygon(front.reverse(), color);
    polygon(rear, color);
  }
  // Each longitudinal station is [z, x center, y center, half width, half height].
  function loft(color, stations, chamfer = .25) {
    const rings = stations.map(([z, x, y, w, h]) => {
      const dx = w * (1 - chamfer);
      const dy = h * .48;
      return [[x + dx, y + h, z], [x - dx, y + h, z], [x - w, y + dy, z],
        [x - w, y - dy, z], [x - dx, y - h, z], [x + dx, y - h, z],
        [x + w, y - dy, z], [x + w, y + dy, z]];
    });
    for (let i = 1; i < rings.length; i++) join(rings[i - 1], rings[i], color);
    const cap = Array.isArray(color) ? color[3] : color;
    polygon(rings[0].reverse(), cap);
    polygon(rings.at(-1), cap);
  }
  function pipe(color, start, end, radius, rearRadius = radius, count = 8, closed = true) {
    const axis = new THREE.Vector3().subVectors(end, start).normalize();
    const a = new THREE.Vector3(Math.abs(axis.y) > .9 ? 1 : 0, Math.abs(axis.y) > .9 ? 0 : 1, 0);
    const b = new THREE.Vector3().crossVectors(axis, a).normalize();
    a.crossVectors(b, axis);
    const ring = (center, rad) => Array.from({ length: count }, (_, index) => {
      const angle = index / count * TAU;
      return center.clone().addScaledVector(a, rad * Math.cos(angle)).addScaledVector(b, rad * Math.sin(angle)).toArray();
    });
    const r0 = ring(start, radius);
    const r1 = ring(end, rearRadius);
    join(r0, r1, color);
    if (closed) {
      polygon(r0.reverse(), color);
      polygon(r1, color);
    }
  }
  function mesh(material) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return new THREE.Mesh(geometry, material);
  }
  return { box, loft, pipe, mesh };
}

function glowMap() {
  const size = 128;
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const r = Math.hypot(x - 63.5, y - 63.5) / 64;
      const intensity = Math.max(0, 1 - r);
      pixels[i] = pixels[i + 1] = pixels[i + 2] = 255;
      pixels[i + 3] = 255 * intensity ** 2.55;
    }
  }
  const texture = new THREE.DataTexture(pixels, size, size);
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

// Nested translucent cones form a dense hot core with a fainter, wider ion sheath.
function enginePlumes(drives) {
  const nozzle = new THREE.CylinderGeometry(.37, .84, 1, 24, 6, true);
  nozzle.rotateX(Math.PI / 2);
  nozzle.translate(0, 0, .5);
  const material = new THREE.ShaderMaterial({
    uniforms: { clock: { value: 0 } },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    vertexShader: `
      varying vec2 driveUV;
      varying vec3 emission;
      varying float edgeFade;
      void main() {
        driveUV = uv;
        emission = instanceColor;
        mat4 modelView = modelViewMatrix * instanceMatrix;
        vec4 eye = modelView * vec4(position, 1.);
        vec3 radial = normalize(mat3(modelView) * vec3(normal.xy, 0.));
        vec3 axis = normalize(modelView[2].xyz);
        vec3 ray = normalize(eye.xyz);
        edgeFade = min(1., .05 + abs(dot(ray, radial)) + .7 * pow(abs(dot(ray, axis)), 4.));
        gl_Position = projectionMatrix * eye;
      }
    `,
    fragmentShader: `
      varying vec2 driveUV;
      varying vec3 emission;
      varying float edgeFade;
      uniform float clock;
      void main() {
        float jet = 1. - driveUV.y;
        float noise = .93 + .07 * sin(driveUV.x * 87.965 + driveUV.y * 40. - clock * 11.);
        float pulse = .88 + .12 * cos(driveUV.y * 44. - clock * 9.);
        gl_FragColor = vec4(emission, pow(jet, 2.2) * noise * pulse * edgeFade);
      }
    `,
  });
  const plumes = new THREE.InstancedMesh(nozzle, material, drives.length * 2);
  const transform = new THREE.Matrix4();
  drives.forEach(({ x, y, aft, radius }, i) => {
    for (let layer = 0; layer < 2; layer++) {
      const width = radius * (layer ? .67 : 1);
      const length = radius * (layer ? 2.5 : 4.7);
      transform.makeScale(width, width, length).setPosition(x, y, aft + radius * .13);
      plumes.setMatrixAt(i * 2 + layer, transform);
      plumes.setColorAt(i * 2 + layer, new THREE.Color(layer ? 0x93d9ff : 0x347aff));
    }
  });
  return plumes;
}

export function createFlagship() {
  const object = new THREE.Group();
  object.name = 'Peregrine · expedition carrier';
  const obstacles = [];
  const hull = meshBatch();
  const trim = meshBatch();
  const lights = meshBatch();
  const beacons = meshBatch();
  const random = randomSequence(7613);
  const glow = glowMap();
  const mainFlares = [];
  const drives = [];
  const v = (x, y, z) => new THREE.Vector3(x, y, z);
  const bounds = (x, y, z, radius) => obstacles.push({ position: v(x, y, z), radius });
  const shellSides = [shell, enamel, steel, slate, frame, slate, steel, enamel];
  const darkSides = [slate, steel, frame, voidMetal, voidMetal, frame, frame, steel];
  const trimSides = [enamel, steel, slate, slate, slate, slate, slate, steel];

  function flare(x, y, z, width, height, color, opacity) {
    const material = new THREE.SpriteMaterial({
      map: glow, color, transparent: true, depthWrite: false, opacity,
      blending: THREE.AdditiveBlending, toneMapped: false,
    });
    const sprite = new THREE.Sprite(material);
    sprite.position.set(x, y, z);
    sprite.scale.set(width, height, 1);
    object.add(sprite);
    return sprite;
  }

  function vents(x, y, z, width, depth, count) {
    hull.box(frame, x, y, z, width + 1.3, 1.4, depth + 1.5);
    trim.box(voidMetal, x, y + .7, z, width, .6, depth);
    const pitch = depth / count;
    for (let i = 0; i < count; i++) {
      const at = z - depth * .5 + pitch * (.5 + i);
      trim.box(i % 4 === 0 ? steel : slate, x, y + 1.1, at, width - .8, 1.3, pitch * .48);
    }
  }

  function bridgeBand(x, y, z, w, h, d) {
    hull.loft(darkSides, [[z - d * .5, x, y, w * .88, h], [z - d * .23, x, y, w, h],
      [z + d * .5, x, y, w, h]]);
    for (let i = -5; i <= 5; i++) {
      lights.box(i % 3 === 0 ? warm : cool, x + i * w * .148, y, z + d * .5 + .07, w * .103, .83, .25);
    }
    for (const side of [-1, 1]) {
      for (let i = 0; i < 7; i++) {
        lights.box(cool, x + side * w, y, z + d * (.1 * i - .16), .34, .82, d * .068);
      }
    }
  }

  function drive(x, y, aft, radius) {
    drives.push({ x, y, aft, radius });
    const collar = (batch, tint, z0, z1, r0, r1) => batch.pipe(tint,
      v(x, y, aft + z0 * radius), v(x, y, aft + z1 * radius), r0 * radius, r1 * radius, 24);
    collar(hull, steel, -2.1, -1.32, 1.34, 1.27);
    collar(trim, voidMetal, -1.32, -.84, 1.17, 1.13);
    collar(hull, slate, -.84, -.27, 1.22, 1.11);
    collar(trim, steel, -.28, -.06, 1.14, 1.08);
    collar(trim, voidMetal, -.06, .05, 1.02, 1.02);
    collar(lights, 0x488cf4, .05, .095, .9, .9);
    collar(lights, 0xa1edff, .095, .135, .74, .74);
    collar(lights, 0xe0fcff, .135, .15, .53, .53);
    for (let j = 0; j < 16; j++) {
      const dx = Math.cos(j / 16 * TAU);
      const dy = Math.sin(j / 16 * TAU);
      const rib = (scale, station) => v(x + dx * radius * scale, y + dy * radius * scale, aft + station * radius);
      trim.pipe(j % 4 ? frame : brass, rib(1.32, -1.7), rib(1.1, -.1), radius * .081, radius * .047, 4);
    }
    mainFlares.push(flare(x, y, aft + radius * .29, radius * 7.3, radius * 7.3, 0x248aff, .95));
    flare(x, y, aft + radius * .37, radius * 11, radius * .93, 0x58b9ff, .8);
    bounds(x, y, aft - .67 * radius, radius * 1.26);
  }

  // Structural keel, internal logistics spine and stepped underside armor.
  hull.loft(darkSides, [
    [-251, 0, -5, 9, 8], [-208, 0, -5, 20, 16], [-78, 0, -6, 33, 22],
    [62, 0, -7, 44, 25], [137, 0, -5, 45, 21], [162, 0, -8, 31, 12],
  ]);
  hull.loft(shellSides, [
    [-244, 0, -11, 13, 4], [-144, 0, -20, 24, 9], [-62, 0, -23, 29, 10],
    [69, 0, -24, 30, 12], [101, 0, -21, 24, 10], [148, 0, -18, 20, 7],
  ]);
  for (let z = -235; z <= 155; z += 20) {
    bounds(0, -7, z, z < -190 ? 18 : 27.7);
  }
  for (let z = -120; z <= 130; z += 22) {
    hull.box(z === 12 ? vermilion : steel, 0, -31.5, z, 26, 2.8, 17.5);
    trim.box(frame, 0, -33, z, 6, 1.5, 15);
  }

  // Recessed, open stern deck. The bright entrance is set far into the hull.
  hull.box(frame, 0, -10.7, 176, 43, 7, 102);
  hull.box(slate, 0, -7, 190, 41, 1, 79);
  hull.box(voidMetal, 0, 4, 163, 47, 28, 4);
  lights.box(0xf0ac56, 0, 2.6, 166.3, 31, 13.4, 1);
  for (let i = -4; i <= 4; i++) {
    trim.box(slate, 3.32 * i, 2, 166.92, 2.96, 10.5, .6);
    lights.box(i % 2 ? warm : cool, 3.32 * i, 5, 167.3, 2.3, .54, .22);
  }
  hull.box(steel, 0, 16, 160, 54, 7, 31);
  hull.loft(trimSides, [[146, 0, 17, 24, 6], [171, 0, 16, 23, 4], [181, 0, 15, 21, 2]]);
  for (let z = 169; z < 197; z += 6) {
    for (const side of [-1, 1]) {
      trim.box(steel, side * 19, 3.6, z, 1.7, 20, 1.4);
      lights.box(warm, side * 17.94, 1.8, z, .55, 13.3, .65);
      trim.pipe(slate, v(side * 19, 7.5, z), v(side * 14.7, 12, z), 1.02, 1.02, 5);
    }
  }
  for (const side of [-1, 1]) {
    for (let z = 170; z < 226; z += 5.25) {
      lights.box(cool, side * 14.4, -6.38, z, .74, .22, 2.4);
      trim.box(enamel, side * 8.65, -6.38, z, .43, .22, 3.6);
    }
    hull.box(brass, side * 16.2, -6.33, 196, 1.3, .25, 59);
    for (let z = 168; z < 225; z += 12) bounds(side * 10, -11, z, 10);
  }
  flare(0, 2.4, 169, 59, 30, 0xff973a, .72);
  bounds(0, 3, 156, 19);
  bounds(0, 15, 168, 10);

  for (const side of [-1, 1]) {
    const at = (magnitude) => side * magnitude;
    const forwardTip = side < 0 ? -266 : -248;
    const rails = (rows) => rows.map(([z, x, y, w, h]) => [z, at(x), y, w, h]);

    // These raised shells have a continuous recessed service trench at half-height.
    hull.loft(darkSides, rails([
      [forwardTip, 15, 1, 7.5, 6.2], [-202, 22, 0, 14, 11],
      [-94, 31, 0, 20, 13], [-29, 38, 0, 23, 16],
      [74, 43, 0, 26, 18], [163, 45, 0, 25, 17], [228, 44, -1, 23, 14],
    ]));
    const armor = [
      [forwardTip + 2, 15, 5.5, 7.9, 3.2], [-210, 22, 8.1, 15.9, 6.5],
      [-120, 30, 9, 20.5, 8], [-45, 36, 11, 24.5, 10],
      [44, 42, 12, 27.8, 10.6], [130, 45, 12, 28.5, 10.6],
      [189, 45, 10.5, 27.2, 10], [228, 44, 8, 23, 6.4],
    ];
    hull.loft(shellSides, rails(armor));
    hull.loft([steel, steel, slate, steel, shell, steel, slate, steel], rails([
      [forwardTip + 9, 16, -4.5, 9, 3.1], [-192, 23, -8.6, 16, 5.6],
      [-72, 35, -11.5, 22, 8.8], [33, 42, -13, 28.4, 10.2],
      [118, 45, -12.5, 28.5, 10.2], [188, 45, -10.5, 27, 8], [224, 43, -10.4, 23, 5.4],
    ]));
    for (let s = 1; s < armor.length; s++) {
      const [start, cx0, cy0, w0, h0] = armor[s - 1];
      const [end, cx1, cy1, w1, h1] = armor[s];
      const count = Math.ceil((end - start) / 17);
      const point = (f) => [THREE.MathUtils.lerp(start, end, f),
        THREE.MathUtils.lerp(cx0, cx1, f), THREE.MathUtils.lerp(cy0, cy1, f),
        THREE.MathUtils.lerp(w0, w1, f), THREE.MathUtils.lerp(h0, h1, f)];
      for (let i = 0; i < count; i++) {
        const q0 = point((i + .028) / count);
        const q1 = point((i + .972) / count);
        const [z, x, y, width, height] = point((i + .5) / count);
        const armorPlate = (row) => {
          const [pz, px, py, pw, ph] = row;
          return [pz, at(px), py + ph + .3, pw * .72, .83];
        };
        const baseColor = random() < .21 ? 0xa4afb7 : shell;
        hull.loft([baseColor, steel, steel, frame, frame, frame, steel, steel], [armorPlate(q0), armorPlate(q1)], .12);
        if (i === count - 1 || i === 1) {
          const band = (row) => [row[0], at(row[1]), row[2], row[3] + .53, row[4] + .24];
          const j = point((i + .7) / count);
          const k = point((i + .86) / count);
          hull.loft(i === count - 1 && s === 5 ? vermilion : steel, [band(j), band(k)]);
        }
        const outerX = at(x + width - 1.1);
        hull.box(frame, outerX, -1, z, 2.5, 5.1, 13.7);
        for (let j = 0; j < 5; j++) {
          const pz = z + (j - 2) * 2.55;
          trim.box(j % 3 ? steel : slate, outerX + at(1.22), -1, pz, 1.5, random() * 3 + .78, 1.24);
          if (random() > .32) {
            lights.box(random() > .32 ? cool : warm, outerX + at(2.03), -.82, pz, .32, .65, .89);
          }
        }
        if (z > -180) {
          const serviceY = y + height + 1.1;
          const xIn = at(x - width * .47);
          hull.box(slate, xIn, serviceY, z, width * .245, .8, 12.2);
          for (let j = 0; j < 4; j++) {
            hull.box(random() > .45 ? steel : shell, xIn + at((random() - .5) * 2.1),
              serviceY + .6, z + j * 2.74 - 4.4, 2.8 + random() * 2.2, .85 + random(), 1.9);
          }
        }
        const r = Math.max(10, width * .79);
        bounds(at(x), 0, z, r);
        if (width > 15) {
          bounds(at(x + width * .57), 2.4, z, width * .62);
          bounds(at(x - width * .57), 3.1, z, width * .59);
        }
      }
    }
    // Outboard launch sponsons and folded cargo support fins.
    const finStart = side < 0 ? -21 : -62;
    hull.loft(darkSides, rails([
      [finStart - 19, 56, 1, 3.3, 5], [finStart + 15, 67, 2, 8.1, 11],
      [83, 69, 2, 10.2, 13], [149, 67, 1.6, 9, 10.8], [178, 61, .5, 5, 7],
    ]));
    hull.loft(trimSides, rails([
      [finStart, 62, 6, 4, 2.8], [finStart + 38, 70, 11.5, 7.5, 4.1],
      [77, 72, 12.8, 8.6, 5.4], [134, 70, 10, 7.2, 4.7], [160, 68, 7, 4.1, 3],
    ]));
    for (let z = finStart + 23; z < 144; z += 16) {
      bounds(at(69), 3, z, 12.2);
      trim.box(slate, at(77.8), 1, z, 2.8, 14, 11.7);
      trim.box(frame, at(79.14), .9, z, .6, 9.3, 9);
      for (let j = 0; j < 3; j++) {
        trim.box(steel, at(79.65), -2.7 + j * 3.3, z, .67, 1.3, 9.7);
        lights.box(j === 2 ? cool : warm, at(80), -1.68 + j * 3.3, z + 2.1, .24, .42, 2.28);
      }
    }
    for (let i = 0; i < 4; i++) {
      const z = 18 + i * 33;
      hull.loft(darkSides, rails([
        [z - 15, 69, 9, 5, 4], [z, 76, 9, 7.2, 5], [z + 11, 77.3, 8.3, 5.8, 4.3],
      ]));
      hull.loft(trimSides, rails([
        [z - 12, 70, 13.4, 4.6, 2.8], [z + 4, 77, 13, 7.7, 4.5], [z + 10, 77, 12.2, 5.6, 3.3],
      ]));
      hull.box(i === 2 ? vermilion : steel, at(77), 17.25, z + 3, 7.2, .64, 3.33);
      lights.box(cool, at(79.2), 7.6, z + 11.1, 4.6, .59, .33);
      bounds(at(76), 10, z + 4, 9.3);
    }

    // Longitudinal racing stripe inset between the segmented dorsal plates.
    for (const [start, end, y, dx, dy] of [
      [-181, -125, 16.7, 25, 3.4], [-112, -50, 18.5, 31.2, 4.2],
      [-40, 36, 22.9, 37.4, 1.5], [44, 126, 24.2, 42.8, 0], [132, 185, 24.5, 45, -2.0],
    ]) {
      const endX = end < 42 ? dx + 4.25 : dx + 1.55;
      const band = (offset, w, tint) => hull.loft(tint, [
        [start, at(dx + offset), y, w, .25], [end, at(endX + offset), y + dy, w, .25],
      ]);
      band(4.1, 2.45, vermilion);
      band(7.6, .58, brass);
    }
    vents(at(34), 21, -86, 8, 28, 12);
    vents(at(51), 23.85, 150, 13.5, 31.7, 13);
    vents(at(48), 23, 183, 14.2, 11, 5);

    // Faceted engine roots taper to three staggered ion nozzles per shoulder.
    hull.loft(darkSides, rails([
      [174, 45, -1, 26, 16], [210, 45, -1, 26, 18.5], [234, 45, -2, 24, 17],
    ]));
    for (const x of [30, 59]) bounds(at(x), -10, 226, 13.3);
    // Staggered rows follow the flattened belly and protect the deck overhangs.
    bounds(at(43), -11, -72, 13);
    for (let z = -78; z < 106; z += 24) bounds(at(24), -21, z, 15.4);
    for (let z = 27; z < 210; z += 21) bounds(at(56), -11, z, 15);
    for (const [magnitude, y, z, size] of [[35, 3, 254, 10.8], [56, 4.6, 248, 7.4], [51, -10.1, 245, 5.2]]) {
      drive(at(magnitude), y, z, size);
    }
    hull.loft(shellSides, rails([
      [167, 44, 15, 18, 5.7], [199, 45, 17.4, 21.1, 4.6],
      [226, 44, 15.8, 19.3, 4.4], [235, 43, 14.6, 13, 2.9],
    ]));
    for (let n = 0; n < 7; n++) {
      const x = at(30.7 + n * 4.2);
      trim.box(steel, x, 19.9, 218, 2.75, 1.8, 15);
      lights.box(n % 3 ? cool : warm, x, 16.6, 234, 1.52, .48, 1.47);
    }
    for (const z of [forwardTip + 3, 150, 216]) {
      const p = z < 0 ? [at(20), 8.7] : z < 180 ? [at(71), 12.2] : [at(59), 19];
      beacons.box(side < 0 ? 0xff4933 : 0x59ffc3, p[0], p[1], z, 1.12, 1.1, 1.65);
    }
  }

  // Central transfer hall. Dark recesses break the armored spine into discrete decks.
  hull.loft(trimSides, [
    [-215, 0, 8, 5.6, 5.5], [-150, 0, 11, 10.7, 6.1], [-78, 0, 12, 13.7, 8.1],
    [5, 0, 15.2, 16, 8.8], [83, 0, 15, 18, 7.4], [145, 0, 12, 15.6, 6],
  ]);
  for (let z = -130; z < 129; z += 18.5) {
    const y = z < -37 ? 20.2 + (z + 78) * .047 : z < 68 ? 23.5 : 22 - (z - 68) * .055;
    hull.box(slate, 0, y, z, 13, 1.6, 15.7);
    hull.box(steel, 0, y + .95, z, 10.8, 1.3, 14.4);
    trim.box(frame, 0, y + 1.6, z, 4, .9, 10.5);
    for (let i = 0; i < 4; i++) trim.box(brass, 0, y + 2, z + (i - 1.5) * 2.1, 3.2, .6, .81);
  }

  // The command island is stepped to port, leaving the starboard deck unobstructed.
  hull.loft(darkSides, [[-23, -28, 22, 9, 3], [17, -29, 25, 15, 8],
    [74, -31, 26, 14, 9], [121, -30, 22, 11, 3]]);
  hull.loft(shellSides, [[-13, -28, 26.5, 8, 3], [25, -31, 30, 14, 8],
    [67, -33, 31, 11, 7], [99, -33, 28.1, 9, 3.8]]);
  hull.loft(trimSides, [[22, -34, 36, 7, 3], [41, -35, 38, 11, 6.2], [69, -35, 37, 10, 5]]);
  bridgeBand(-35, 42, 48, 14, 2.1, 25);
  hull.box(enamel, -35, 44.6, 49, 29, 1.5, 24.6);
  hull.box(slate, -35, 45.8, 51, 19, 1.28, 17.2);
  hull.box(brass, -35, 46.5, 56, 11, .63, 3.41);
  for (let i = 0; i < 5; i++) {
    const x = -42 + i * 3.4;
    const z = 40 + (i % 3) * 3;
    const height = 49 + (i * 7) % 11;
    trim.pipe(steel, v(x, 44, z), v(x, height, z), .64, .23, 5);
    beacons.box(0xff6743, x, height, z, .72, .61, .72);
  }
  for (let z = 10; z <= 94; z += 16) bounds(-31, 28, z, 12.5);
  bounds(-29, 23, -9, 12);
  bounds(-35, 39, 47, 14.3);
  bounds(-35, 51, 43, 7);

  // Starboard sensor crown, panel banks and inspection lights.
  for (const z of [-24, 32, 73, 108]) {
    hull.box(steel, 33, 24, z, 14, 2.6, 20);
    hull.box(slate, 33, 25.9, z, 12, 1.7, 17.7);
    for (const dx of [-3.2, 3.2]) {
      trim.box(shell, 33 + dx, 27.3, z, 5, 2.3, 12.1);
      trim.box(frame, 33 + dx, 28.6, z, 2.7, .5, 9);
    }
    bounds(33, 20, z, 10.4);
  }
  hull.pipe(slate, v(35, 24, 12), v(35, 28, 12), 10, 9, 16);
  hull.pipe(enamel, v(35, 28, 12), v(35, 31, 12), 8, 6, 16);
  hull.pipe(steel, v(35, 31, 12), v(35, 32, 12), 5, 5, 16);
  bounds(35, 23, 12, 10.5);
  for (let i = 0; i < 14; i++) {
    const z = -45 + i * 13;
    const y = z > 44 ? 24.2 : 22.45 + (z + 45) * .019;
    trim.box(frame, 39, y - .74, z, 1.5, 2, 2.5);
    lights.box(i % 4 === 0 ? warm : cool, 39, y + .42, z, .86, .35, 1.06);
  }

  const map = platingMap();
  const skin = new THREE.MeshStandardMaterial({
    map, bumpMap: map, bumpScale: .18, roughness: .69, metalness: .29, vertexColors: true,
  });
  const hardware = new THREE.MeshStandardMaterial({ roughness: .46, metalness: .45, vertexColors: true });
  const lightBank = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const runningLights = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const plumes = enginePlumes(drives);
  object.add(hull.mesh(skin), trim.mesh(hardware), lights.mesh(lightBank), beacons.mesh(runningLights), plumes);

  function update(time) {
    plumes.material.uniforms.clock.value = time;
    const phase = (time * .67) % 1;
    runningLights.color.setScalar(phase < .065 || (phase > .13 && phase < .2) ? 1.45 : .17);
    mainFlares.forEach((sprite, index) => {
      sprite.material.opacity = .92 + .04 * Math.sin(time * 5.3 + index) + .025 * Math.cos(time * 12.1 + index * .7);
    });
  }
  return { object, obstacles, update };
}
