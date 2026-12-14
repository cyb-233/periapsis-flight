import * as THREE from 'three';

// A tile of recessed hull plates. Both ship classes use the same finish at
// different scales, so the fleet shares one texture and three materials.
function hullPlates() {
  const size = 256;
  const pixels = new Uint8Array(size * size * 4);
  let seed = 1472;
  function random() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }
  for (let row = 0; row < 6; row++) {
    const top = Math.floor(size * row / 6);
    const bottom = Math.floor(size * (row + 1) / 6);
    let left = 0;
    while (left < size) {
      const right = Math.min(size, left + 22 + Math.floor(random() * 68));
      const shade = 212 + random() * 37;
      const hatch = random() < .15;
      for (let y = top; y < bottom; y++) {
        for (let x = left; x < right; x++) {
          const seam = x === left || y === top;
          const lip = x === left + 1 || y === top + 1;
          const inset = hatch && x > left + 4 && x < right - 4 && y > top + 4 && y < top + 10;
          const value = seam ? 114 : lip ? 254 : inset ? 174 : shade + (random() - .5) * 7;
          const pixel = (y * size + x) * 4;
          pixels[pixel] = value;
          pixels[pixel + 1] = value;
          pixels[pixel + 2] = value;
          pixels[pixel + 3] = 255;
        }
      }
      left = right;
    }
  }
  const texture = new THREE.DataTexture(pixels, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

function makeMaterials() {
  const panels = hullPlates();
  const skin = new THREE.MeshStandardMaterial({
    vertexColors: true, metalness: .36, roughness: .56, map: panels,
    bumpMap: panels, bumpScale: .032,
  });
  const lights = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const glow = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    vertexColors: true,
    vertexShader: /* glsl */ `
      attribute float radius;
      varying vec2 vOffset;
      varying vec3 vTint;
      void main() {
        mat4 transform = modelViewMatrix;
        #ifdef USE_INSTANCING
          transform = transform * instanceMatrix;
        #endif
        vec4 center = transform * vec4(position, 1.);
        vec2 offset = uv * 2. - 1.;
        center.xy += offset * radius * length(transform[0].xyz);
        gl_Position = projectionMatrix * center;
        vOffset = offset;
        vTint = color;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vOffset;
      varying vec3 vTint;
      void main() {
        float r = dot(vOffset, vOffset);
        float halo = .35 * exp(-5.8 * r) + .51 * exp(-21. * r);
        float flare = exp(-12. * abs(vOffset.y) - 2.5 * abs(vOffset.x));
        gl_FragColor = vec4(vTint, (halo + .34 * flare) * (1. - smoothstep(.54, 1., r)));
        #include <colorspace_fragment>
      }
    `,
  });
  return { skin, lights, glow };
}

// Work in ship coordinates, accumulating surfaces by material. Baking the
// bevels and engine faces keeps the draw count independent of panel count.
function assembly(name, materials, textureSize) {
  const surface = { positions: [], colors: [], uvs: [] };
  const light = { positions: [], colors: [], uvs: [] };
  const flares = { positions: [], colors: [], uvs: [], radii: [] };
  const normal = new THREE.Vector3();
  const edge = new THREE.Vector3();
  const tint = new THREE.Color();

  function triangle(a, b, c, color, lit = false) {
    const batch = lit ? light : surface;
    normal.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    edge.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
    normal.cross(edge);
    const side = Math.abs(normal.x) > Math.abs(normal.y);
    const end = Math.abs(normal.z) > Math.max(Math.abs(normal.x), Math.abs(normal.y));
    tint.setHex(color);
    for (const point of [a, b, c]) {
      batch.positions.push(...point);
      batch.colors.push(tint.r, tint.g, tint.b);
      const u = side && !end ? point[1] : point[0];
      const v = end ? point[1] : point[2];
      batch.uvs.push(u / textureSize, v / textureSize);
    }
  }

  function quad(a, b, c, d, color, lit = false) {
    triangle(a, b, c, color, lit);
    triangle(a, c, d, color, lit);
  }

  // Rings run from bow to stern. Each station can shift its center to form
  // swept wings, knuckled shoulders, and canted radiator fins.
  function shell(color, stations, lit = false) {
    const bevel = [
      [-.68, 1], [-1, .40], [-1, -.48], [-.68, -1],
      [.68, -1], [1, -.48], [1, .40], [.68, 1],
    ];
    function crossSection([z, x, y, halfWidth, halfHeight]) {
      return bevel.map(([u, v]) => [x + u * halfWidth, y + v * halfHeight, z]);
    }
    let front = crossSection(stations[0]);
    for (let k = 1; k < front.length - 1; k++) triangle(front[0], front[k + 1], front[k], color, lit);
    for (let i = 1; i < stations.length; i++) {
      const aft = crossSection(stations[i]);
      for (let j = 0; j < front.length; j++) {
        const k = (j + 1) % front.length;
        quad(front[j], front[k], aft[k], aft[j], color, lit);
      }
      front = aft;
    }
    for (let k = 1; k < front.length - 1; k++) triangle(front[0], front[k], front[k + 1], color, lit);
  }

  function box(color, x, y, z, width, height, depth, lit = false) {
    const left = x - width / 2;
    const right = x + width / 2;
    const top = y + height / 2;
    const base = y - height / 2;
    const fore = z - depth / 2;
    const aft = z + depth / 2;
    const a = [left, base, fore], b = [right, base, fore];
    const c = [right, top, fore], d = [left, top, fore];
    const e = [left, base, aft], f = [right, base, aft];
    const g = [right, top, aft], h = [left, top, aft];
    quad(a, d, c, b, color, lit);
    quad(e, f, g, h, color, lit);
    quad(a, e, h, d, color, lit);
    quad(b, c, g, f, color, lit);
    quad(d, h, g, c, color, lit);
    quad(a, b, f, e, color, lit);
  }

  function halo(x, y, z, radius, color) {
    tint.setHex(color);
    for (const pair of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) {
      flares.positions.push(x, y, z);
      flares.colors.push(tint.r, tint.g, tint.b);
      flares.uvs.push(...pair);
      flares.radii.push(radius);
    }
  }

  function drive(x, y, z, radius, warm = false) {
    const shade = warm ? 0xff994c : 0x3eafff;
    const core = warm ? 0xffe4ad : 0xcaf7ff;
    const segments = radius > 1 ? 16 : 10;
    const rim = [
      [-1.2, .85, 0x394658], [-.62, 1.10, 0x526273], [-.28, 1.1, 0x27303c],
      [-.05, 1, 0x9ca7af], [0, .82, 0x17212d], [-.15, .72, shade], [-.18, .56, core],
    ];
    function profile(angle) {
      return rim.map(([depth, r]) => [
        x + Math.cos(angle) * r * radius, y + Math.sin(angle) * r * radius, z + depth * radius,
      ]);
    }
    let a = profile(0);
    for (let i = 1; i <= segments; i++) {
      const b = profile(i / segments * Math.PI * 2);
      for (let j = 0; j < rim.length - 1; j++) {
        quad(a[j], b[j], b[j + 1], a[j + 1], rim[j][2], j >= 5);
      }
      triangle(a.at(-1), b.at(-1), [x, y, z - radius * .18], core, true);
      a = b;
    }
    halo(x, y, z + radius * .3, radius * 3.4, shade);
  }

  function build() {
    const group = new THREE.Group();
    group.name = name;
    for (const [batch, material] of [[surface, materials.skin], [light, materials.lights], [flares, materials.glow]]) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(batch.positions, 3));
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(batch.colors, 3));
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(batch.uvs, 2));
      if (batch.radii) geometry.setAttribute('radius', new THREE.Float32BufferAttribute(batch.radii, 1));
      else geometry.computeVertexNormals();
      geometry.computeBoundingSphere();
      group.add(new THREE.Mesh(geometry, material));
    }
    return group;
  }
  return { shell, box, drive, halo, build };
}

const porcelain = 0xbec8cf;
const steel = 0x6f8393;
const carbon = 0x26323f;
const black = 0x111e2b;
const rust = 0xb95732;
const brass = 0xe6a859;
const glass = 0x23415b;
const ivoryLamp = 0xffda97;
const iceLamp = 0xacf6ff;

function createCorvette(materials) {
  const { shell, box, drive, halo, build } = assembly('Kestrel • escort corvette', materials, 15);
  shell(carbon, [
    [-47, 0, .25, 1.5, 1.1], [-38, 0, .4, 4.7, 3.1], [-18, 0, 0, 6.7, 4.5],
    [6, 0, 0, 7.6, 5.2], [27, 0, -.5, 8, 5.2], [39, 0, -.4, 6.1, 4.4], [43, 0, -.4, 4.4, 3.8],
  ]);
  shell(porcelain, [
    [-47.4, 0, 1, 1.25, .61], [-37.5, 0, 2.25, 4.75, 1.62],
    [-19, 0, 2.94, 6.2, 2.01], [3, 0, 3.48, 6.6, 2.1], [16, 0, 3.66, 6.7, 1.8],
  ]);
  shell(steel, [
    [-42, 0, -.7, 1.8, .75], [-27, 0, -2.92, 4.85, 1.55],
    [4, 0, -3.38, 6.4, 2.05], [30, 0, -3.94, 5.04, 1.61], [36, 0, -2.8, 4.5, 1.6],
  ]);
  shell(rust, [
    [-45.5, 0, 1.89, .38, .23], [-37.4, 0, 3.74, .6, .28],
    [-19, 0, 4.78, .75, .3], [-9.2, 0, 5.16, .8, .24],
  ]);
  shell(steel, [
    [-21, 0, 4.27, 2.5, .9], [-10, 0, 5.25, 3.5, 1.65],
    [3, 0, 5.4, 3.82, 1.65], [13.1, 0, 4.95, 3.9, 1.24],
  ]);
  // Recessed forward bridge with a continuous bronze sunshade.
  shell(glass, [
    [-11.5, 0, 6.5, 2.18, .55], [-5.8, 0, 7.27, 3.15, 1.31],
    [1.95, 0, 7.38, 3.27, 1.35], [5.9, 0, 6.38, 3.32, .81],
  ]);
  shell(porcelain, [
    [-8, 0, 8.18, 2.8, .24], [-4, 0, 8.66, 3.42, .46], [3, 0, 8.63, 3.56, .48],
    [8, 0, 6.89, 3.76, .51],
  ]);
  box(steel, 0, 4, 27, 8.2, 2.8, 22);
  box(black, 0, 5.38, 26, 6.9, .31, 15);
  for (let i = 0; i < 12; i++) {
    box(i % 4 ? steel : porcelain, 0, 5.69, 19.1 + i * 1.24, 6.7, .5, .52);
  }
  for (const s of [-1, 1]) {
    // Two separated swept roots join the drive booms to the central keel.
    shell(steel, [
      [-13, s * 5.28, .6, 1.3, 1.19], [-2, s * 8.4, .2, 3.4, 1.88],
      [11, s * 10.1, .1, 5.75, 1.73], [15, s * 10.3, .3, 4.86, 1.49],
    ]);
    shell(porcelain, [
      [-11, s * 5.86, 1.5, .95, .31], [-1, s * 8.88, 2.0, 2.18, .49],
      [10, s * 10.22, 1.9, 5.06, .56], [12.5, s * 10.82, 1.79, 4.26, .47],
    ]);
    shell(carbon, [
      [18.8, s * 9, -1.0, 4.4, .95], [25, s * 9, -.61, 4.34, 1.56],
      [33, s * 9.6, -.36, 3.74, .78],
    ]);
    shell(carbon, [
      [2, s * 11.5, .72, 1.1, 1], [10.5, s * 11.5, .2, 3.35, 2.21],
      [30.5, s * 11.5, .12, 3.68, 3.41], [39.6, s * 11.5, 0, 3.04, 2.86],
    ]);
    shell(porcelain, [
      [5.4, s * 11.5, 1.78, 1.26, .82], [15.3, s * 11.5, 2.42, 3.6, 1.07],
      [29.1, s * 11.5, 2.89, 3.7, 1.08], [37.4, s * 11.5, 2.7, 2.9, .64],
    ]);
    shell(rust, [
      [22.4, s * 11.5, 2.95, 3.74, 1.12], [25.2, s * 11.5, 2.97, 3.74, 1.12],
    ]);
    // Canted heat fins rise above the machinery, and continue below the pod.
    shell(steel, [
      [21.1, s * 13.43, 3.3, .45, .64], [30.85, s * 14.38, 5.38, .83, 3.55],
      [38, s * 14.14, 5.34, .62, 3.53], [39.6, s * 14.4, 7.49, .46, 1.05],
    ]);
    shell(brass, [
      [30.9, s * 14.39, 8.8, .61, .18], [38, s * 14.18, 8.78, .56, .21],
    ]);
    shell(carbon, [
      [21, s * 12.28, -1.61, .72, .83], [31.2, s * 13.3, -4.65, .66, 3.25],
      [36.8, s * 13.61, -5.38, .51, 2.62],
    ]);
    box(black, s * 6.9, 2.15, -10, .48, 1.38, 20.8);
    for (let i = 0; i < 13; i++) {
      box(i % 4 === 0 ? iceLamp : ivoryLamp, s * 7.19, 2.37, -19 + i * 1.48, .1, .31, .8, true);
    }
    for (let i = 0; i < 5; i++) {
      box(porcelain, s * 6.78, -1.54, -15.9 + i * 5.06, 1.44, 1.75, 4.5);
      box(black, s * 10.0, 3.79, 28 + i * 1.12, 1.54, .33, .48);
    }
    for (let i = 0; i < 9; i++) {
      box(steel, s * 14.91, -.32, 17.5 + i * 2.18, .78, 1.31, 1.18);
      box(i % 3 ? iceLamp : ivoryLamp, s * 15.33, .06, 17.5 + i * 2.18, .06, .16, .71, true);
    }
    box(iceLamp, s * 3.28, 7.73, -.47, .16, .35, 6.51, true);
    box(carbon, s * 4.65, 4.04, 23, 1.57, 1.32, 16.01);
    box(brass, s * 4.75, 4.75, 20.79, .71, .32, 10.56);
    drive(s * 11.5, 0, 42, 2.8);
    drive(s * 4.96, -.6, 42.4, 1.39, true);
    halo(s * 14.35, 9.1, 36, 1.3, s === -1 ? 0xff623a : 0x68e4b7);
  }
  box(black, 0, -4.48, 2, 2.75, 1.6, 26);
  box(rust, 0, -5.43, 6.1, 2.1, .57, 17.75);
  drive(0, -.4, 46.4, 3.65);
  return build();
}

function createScout(materials) {
  const { shell, box, drive, halo, build } = assembly('Swift • pathfinder', materials, 4.1);
  shell(carbon, [
    [-7.6, 0, .24, .37, .39], [-3.6, 0, .28, 1.17, .86],
    [1.8, 0, 0, 1.66, 1.17], [5.44, 0, -.28, 1.42, .74],
  ]);
  shell(porcelain, [
    [-7.63, 0, .34, .31, .31], [-3.8, 0, .79, 1.1, .58],
    [.65, 0, .8, 1.5, .69], [4.9, 0, .45, 1.11, .48],
  ]);
  shell(glass, [
    [-4.9, 0, 1.1, .45, .18], [-2.9, 0, 1.44, .94, .74],
    [-.52, 0, 1.43, 1.04, .91], [1.56, 0, .99, .98, .37],
  ]);
  shell(brass, [
    [-2.1, 0, 2.16, .61, .09], [-.49, 0, 2.29, .78, .09],
    [.63, 0, 1.81, .77, .1],
  ]);
  for (const s of [-1, 1]) {
    // The high-mounted folding tips give the scout a broad gull-wing profile.
    shell(steel, [
      [-3.61, s * 1.07, .13, .18, .15], [.52, s * 3.99, -.27, 3.61, .27],
      [4.11, s * 4.59, -.52, 4.24, .28], [5.11, s * 6.67, -.71, 1.98, .16],
    ]);
    shell(porcelain, [
      [-3.3, s * 1.07, .21, .23, .11], [.68, s * 4.01, -.01, 3.53, .18],
      [3.51, s * 4.56, -.19, 4.1, .14], [4.76, s * 7.26, -.5, 1.27, .13],
    ]);
    shell(rust, [
      [-.12, s * 5.52, .11, .52, .12], [1.85, s * 6.31, .08, .69, .12],
      [4.67, s * 7.24, -.37, .56, .1],
    ]);
    shell(carbon, [
      [.83, s * 7.31, .02, .28, .27], [3.2, s * 8.28, .64, .41, 1.05],
      [5.06, s * 8.52, .69, .28, 1.4], [6.37, s * 8.93, 1.73, .18, .41],
    ]);
    shell(brass, [
      [3.34, s * 8.38, 1.7, .32, .11], [5, s * 8.6, 2.08, .32, .12],
      [6.37, s * 8.96, 2.13, .16, .11],
    ]);
    shell(carbon, [
      [-2.24, s * 2.3, .3, .42, .3], [.21, s * 2.72, .21, 1.01, 1.06],
      [4.5, s * 3.0, .01, 1.15, 1.12], [5.89, s * 3.0, 0, .93, .89],
    ]);
    shell(porcelain, [
      [-1.96, s * 2.35, .61, .41, .19], [.72, s * 2.77, .98, 1.03, .48],
      [3.68, s * 2.94, .93, 1.01, .48], [5.52, s * 3, .68, .83, .29],
    ]);
    for (let i = 0; i < 4; i++) {
      box(black, s * 2.92, 1.44 - i * .01, 1.44 + .49 * i, 1.02, .15, .19);
    }
    box(iceLamp, s * 1.26, .44, -1.19, .11, .16, 1.15, true);
    box(iceLamp, s * 8.75, 1.92, 5.85, .17, .13, .83, true);
    drive(s * 3, 0, 6.65, .89);
    halo(s * 8.9, 2, 6.04, .91, s < 0 ? 0xff6842 : 0x79fcdc);
  }
  drive(0, -.27, 5.79, .55, true);
  return build();
}

export function createEscortTemplates() {
  const materials = makeMaterials();
  return { corvette: createCorvette(materials), scout: createScout(materials) };
}
