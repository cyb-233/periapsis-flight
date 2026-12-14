import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

const TAU = Math.PI * 2
const Z = new THREE.Vector3(0, 0, 1)
const Y = new THREE.Vector3(0, 1, 0)
const STATION_ORIGIN = new THREE.Vector3(-310, 60, -1700)

const surface = (color, metalness = 0.35, roughness = 0.56) =>
  new THREE.MeshStandardMaterial({ color, metalness, roughness })

const luminous = (color, intensity = 2.1) =>
  new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: intensity, roughness: 0.32 })

function put(parent, geometry, material, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.set(x, y, z)
  parent.add(mesh)
  return mesh
}

function box(parent, material, x, y, z, w, h, d) {
  return put(parent, new THREE.BoxGeometry(w, h, d), material, x, y, z)
}

function plate(parent, material, x, y, z, w, h, d, bevel = 0.035) {
  return put(parent, new RoundedBoxGeometry(w, h, d, 1, bevel), material, x, y, z)
}

function drum(parent, material, x, y, z, frontRadius, rearRadius, length, sides = 12, open = false) {
  const geometry = new THREE.CylinderGeometry(rearRadius, frontRadius, length, sides, 1, open)
  geometry.rotateX(Math.PI / 2)
  return put(parent, geometry, material, x, y, z)
}

function hoop(parent, material, x, y, z, radius, tube, segments = 48) {
  return put(parent, new THREE.TorusGeometry(radius, tube, 8, segments), material, x, y, z)
}

function strut(parent, material, start, end, width, depth = width) {
  const direction = new THREE.Vector3().subVectors(end, start)
  const mesh = box(parent, material, ...start.clone().lerp(end, 0.5).toArray(), width, direction.length(), depth)
  mesh.quaternion.setFromUnitVectors(Y, direction.normalize())
  return mesh
}

function hullSection(parent, material, rings, offsetX = 0) {
  const crossSection = [
    [0.72, 1], [-0.72, 1], [-1, 0.46], [-1, -0.45],
    [-0.68, -1], [0.68, -1], [1, -0.45], [1, 0.46],
  ]
  const positions = []
  const indices = []
  const n = crossSection.length

  for (const [z, width, height, centerY] of rings) {
    for (const [x, y] of crossSection) positions.push(x * width, y * height + centerY, z)
  }

  for (let row = 0; row < rings.length - 1; row++) {
    for (let column = 0; column < n; column++) {
      const a = row * n + column
      const b = row * n + (column + 1) % n
      indices.push(a, b, b + n, a, b + n, a + n)
    }
  }

  const end = positions.length / 3 - n
  for (let i = 1; i < n - 1; i++) {
    indices.push(0, i + 1, i, end, end + i, end + i + 1)
  }

  const indexed = new THREE.BufferGeometry()
  indexed.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  indexed.setIndex(indices)
  const geometry = indexed.toNonIndexed()
  indexed.dispose()
  geometry.computeVertexNormals()
  const vertices = geometry.attributes.position
  const uvs = new Float32Array(vertices.count * 2)
  const halfWidth = Math.max(...rings.map(([, width]) => width))
  const nearZ = rings[0][0]
  const spanZ = rings.at(-1)[0] - nearZ
  const minY = Math.min(...rings.map(([, , height, center]) => center - height))
  const maxY = Math.max(...rings.map(([, , height, center]) => center + height))
  const normals = geometry.attributes.normal
  for (let i = 0; i < vertices.count; i++) {
    const lateral = (vertices.getY(i) - minY) / (maxY - minY)
    // The sidewalls and end caps need separate projections to keep the paint
    // and panel seams from stretching into bands on vertical surfaces.
    uvs[i * 2] = Math.abs(normals.getX(i)) > .93 ? lateral : vertices.getX(i) / (2 * halfWidth) + .5
    uvs[i * 2 + 1] = Math.abs(normals.getZ(i)) > .93 ? lateral : (vertices.getZ(i) - nearZ) / spanZ
  }
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  return put(parent, geometry, material, offsetX)
}

function wing(parent, material, outline, top, thickness) {
  const shape = new THREE.Shape()
  outline.forEach(([x, z], index) => {
    if (index === 0) shape.moveTo(x, -z)
    else shape.lineTo(x, -z)
  })
  shape.closePath()
  const bevel = Math.min(0.035, thickness / 4)
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: thickness - bevel * 2, bevelEnabled: true,
    bevelSegments: 1, bevelThickness: bevel, bevelSize: bevel,
  })
  geometry.rotateX(-Math.PI / 2)
  const { position, uv } = geometry.attributes
  geometry.computeBoundingBox()
  const { min, max } = geometry.boundingBox
  for (let i = 0; i < position.count; i++) {
    uv.setXY(i, (position.getX(i) - min.x) / (max.x - min.x), (position.getZ(i) - min.z) / (max.z - min.z))
  }
  return put(parent, geometry, material, 0, top - thickness + bevel, 0)
}

function batch(parent) {
  parent.updateMatrixWorld(true)
  const inverse = parent.matrixWorld.clone().invert()
  const groups = new Map()

  // These builders add one-level static meshes to a Group. Moving assemblies
  // and transparent effects keep their own transforms and are batched apart.
  for (const mesh of [...parent.children]) {
    if (!mesh.isMesh || mesh.material.transparent) continue
    const material = mesh.material
    const geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone()
    geometry.applyMatrix4(inverse.clone().multiply(mesh.matrixWorld))
    if (!groups.has(material)) groups.set(material, [])
    groups.get(material).push(geometry)
    mesh.removeFromParent()
    mesh.geometry.dispose()
  }

  for (const [material, geometries] of groups) {
    put(parent, mergeGeometries(geometries), material)
    geometries.forEach(geometry => geometry.dispose())
  }
}

function canvasTexture(width, height, draw) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  draw(canvas.getContext('2d'), width, height)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

function hullSkin() {
  return canvasTexture(768, 1024, (ctx, width, height) => {
    let seed = 28943
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      return seed / 4294967296
    }

    const image = ctx.createImageData(width, height)
    for (let y = 0; y < height; y++) {
      const sternStain = 55 * Math.exp(-y / 75)
      for (let x = 0; x < width; x++) {
        const edge = Math.abs(2 * x / width - 1)
        const scale = 230 - sternStain * (0.5 + 0.5 * edge) - 29 * edge ** 4
        const value = scale + 3 * Math.sin(x * 0.148 + y * 0.021) + (random() - 0.5) * 23
        const i = (y * width + x) * 4
        image.data[i] = value
        image.data[i + 1] = value + 1.5
        image.data[i + 2] = value + 3.4
        image.data[i + 3] = 255
      }
    }
    ctx.putImageData(image, 0, 0)

    const plate = (points, shade) => {
      ctx.beginPath()
      points.forEach(([x, y], index) => {
        if (index === 0) ctx.moveTo(x * width, y * height)
        else ctx.lineTo(x * width, y * height)
      })
      ctx.closePath()
      ctx.fillStyle = shade
      ctx.fill()
      ctx.lineWidth = 4.8
      ctx.strokeStyle = 'rgba(33,38,42,.69)'
      ctx.stroke()
      ctx.lineWidth = 1.3
      ctx.strokeStyle = 'rgba(248,246,237,.69)'
      ctx.stroke()
      for (const [x, y] of points) {
        ctx.fillStyle = 'rgba(35,49,53,.72)'
        ctx.fillRect(x * width - 3, y * height - 3, 6, 6)
      }
    }
    for (const side of [-1, 1]) {
      const mirror = points => points.map(([x, y]) => [0.5 + side * x, y])
      plate(mirror([[0.19, 0.022], [0.356, 0.022], [0.427, 0.085], [0.39, 0.195], [0.147, 0.195], [0.124, 0.108]]), 'rgba(65,75,82,.21)')
      plate(mirror([[0.145, 0.214], [0.411, 0.214], [0.399, 0.425], [0.145, 0.425]]), 'rgba(242,247,236,.32)')
      plate(mirror([[0.135, 0.447], [0.399, 0.447], [0.389, 0.587], [0.153, 0.706], [0.117, 0.598]]), 'rgba(59,80,99,.18)')
      plate(mirror([[0.118, 0.724], [0.242, 0.662], [0.266, 0.710], [0.14, 0.829], [0.032, 0.905], [0.028, 0.805]]), 'rgba(87,96,94,.11)')
      plate(mirror([[.19, .061], [.26, .061], [.29, .089], [.29, .149], [.19, .149]]), 'rgba(218,223,224,.36)')
      plate(mirror([[.167, .273], [.215, .273], [.215, .4], [.167, .4]]), 'rgba(26,35,44,.23)')
      for (let i = 0; i < 16; i++) {
        const x = (0.5 + side * (i % 2 ? .34 : .15)) * width
        const y = (0.061 + Math.floor(i / 2) * .107) * height
        ctx.fillStyle = i % 3 ? 'rgba(11,20,24,.52)' : 'rgba(138,44,23,.79)'
        ctx.fillRect(x, y, side * 17, 3.8)
        ctx.fillStyle = 'rgba(64,66,61,.54)'
        for (let row = 0; row < 3; row++) ctx.fillRect(x, y + 6 + row * 2.7, side * (9 + random() * 15), 1.3)
      }
      for (let i = 0; i < 13; i++) {
        const x = (0.5 + side * (0.2 + i * 0.017)) * width
        ctx.fillStyle = 'rgba(49,58,55,.42)'
        ctx.fillRect(x, height * 0.205, 2.6, 2.6)
      }
    }

    // Paint erosion follows the hull's long axis. These strokes are fixed to the
    // surface, so they stay consistent across all camera and lighting changes.
    for (let i = 0; i < 290; i++) {
      const x = random() * width
      const y = random() * height
      const length = 24 + random() * 113
      const streak = ctx.createLinearGradient(x, y, x, y - length)
      streak.addColorStop(0, 'rgba(38,37,34,.12)')
      streak.addColorStop(1, 'rgba(37,36,34,0)')
      ctx.fillStyle = streak
      ctx.fillRect(x, y - length, 2 + random() * 9, length)
    }
    for (let i = 0; i < 2100; i++) {
      const x = random() * width
      const y = random() * height
      ctx.fillStyle = i % 3 === 0 ? 'rgba(42,54,51,.48)' : 'rgba(255,255,255,.46)'
      ctx.fillRect(x, y, 0.4 + random() * 3.2, 1.6 + random() * 11)
    }
  })
}

function lettering(parent, label, x, y, z, width, height, orientation, ink = '#192b34') {
  const map = canvasTexture(512, 128, (ctx, w, h) => {
    ctx.font = '700 92px "SF Mono", Menlo, "PingFang SC", monospace'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = ink
    ctx.fillText(label, w / 2, h / 2 + 5, w - 12)
  })
  const material = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 })
  const mesh = put(parent, new THREE.PlaneGeometry(width, height), material, x, y, z)
  if (orientation === 'top') mesh.rotation.x = -Math.PI / 2
  return mesh
}

function exhaust(parent, position, direction, radius, length) {
  const mainDrive = radius > 0.5
  const assembly = new THREE.Group()
  assembly.position.copy(position)
  assembly.quaternion.setFromUnitVectors(Z, direction)
  parent.add(assembly)

  const geometry = new THREE.CylinderGeometry(radius * 0.12, radius, length, 24, 16, true)
  geometry.rotateX(Math.PI / 2)
  geometry.translate(0, 0, length / 2)

  const material = new THREE.ShaderMaterial({
    uniforms: { power: { value: 0 }, clock: { value: 0 } },
    vertexShader: `
      varying vec2 tubeUV;
      varying float facing;
      uniform float clock;
      void main() {
        tubeUV = uv;
        vec3 p = position;
        p.xy *= 1.0 + 0.045 * sin(uv.y * 15.0 - clock * 7.) * uv.y;
        vec4 eye = modelViewMatrix * vec4(p, 1.);
        facing = abs(dot(normalize(-eye.xyz), normalize(normalMatrix * normal)));
        gl_Position = projectionMatrix * eye;
      }
    `,
    fragmentShader: `
      uniform float power;
      uniform float clock;
      varying vec2 tubeUV;
      varying float facing;

      void main() {
        float d = tubeUV.y;
        float flow = 0.9 + 0.1 * sin(d * 44. - clock * 26. + sin(tubeUV.x * 50.265));
        float channel = 0.86 + 0.14 * cos(tubeUV.x * 113.1);
        float flare = pow(max(0., 1. - d), 1.65) * flow * channel;
        float density = (0.19 + 0.81 * smoothstep(0., 0.64, facing));
        vec3 color = mix(vec3(0.055, 0.34, 1.), vec3(0.74, 0.97, 1.), exp(-d * 6.5));
        gl_FragColor = vec4(color, flare * power * density * .88);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  })
  const jet = put(assembly, geometry, material)

  const bloom = new THREE.Sprite(new THREE.SpriteMaterial({
    map: exhaustGlow(),
    color: 0x35aaff,
    blending: THREE.AdditiveBlending,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  }))
  bloom.position.z = radius * 0.52
  assembly.add(bloom)
  let streak
  if (mainDrive) {
    streak = new THREE.Sprite(bloom.material.clone())
    streak.position.z = radius * 0.22
    streak.material.color.set(0x79beff)
    assembly.add(streak)
  }

  return {
    update(power, time) {
      assembly.visible = power > 0.015
      material.uniforms.power.value = power
      material.uniforms.clock.value = time
      jet.scale.z = 0.12 + power * 0.96
      bloom.scale.setScalar(radius * (4.1 + power * 2.3))
      bloom.material.opacity = Math.min(.75, power * .58 + (mainDrive ? .26 : 0))
      if (streak) {
        streak.scale.set(radius * (5 + 4.5 * power), radius * .35, 1)
        streak.material.opacity = .16 + .29 * power
      }
    },
  }
}

function stabilizer(parent, side, materials) {
  const { frame, red, ceramic, titanium, navigationWhite } = materials
  // Each airfoil cants outward from the nacelle, with a thin spar along its trailing edge.
  function panel(material, outline, thickness) {
    const shape = new THREE.Shape(outline.map(([z, y]) => new THREE.Vector2(z, y)))
    const geometry = new THREE.ExtrudeGeometry(shape, {
      bevelEnabled: true, bevelSize: 0.017, bevelThickness: 0.017, bevelSegments: 1, depth: thickness,
    })
    geometry.translate(0, 0, -thickness / 2)
    geometry.rotateY(-Math.PI / 2)
    const { position } = geometry.attributes
    for (let i = 0; i < position.count; i++) {
      position.setX(i, position.getX(i) + side * (3.91 + 0.53 * position.getY(i)))
    }
    geometry.computeVertexNormals()
    put(parent, geometry, material)
  }
  panel(frame, [[1.42, .14], [2.35, .63], [4.01, 2.29], [4.87, 2.28], [4.64, .14]], .22)
  panel(ceramic, [[1.68, .24], [2.46, .64], [3.84, 2.04], [4.67, 2.04], [4.48, .35]], .24)
  panel(red, [[3.32, 1.53], [3.87, 2.05], [4.69, 2.05], [4.63, 1.53]], .255)
  panel(titanium, [[3.16, 1.37], [3.22, 1.43], [4.6, 1.43], [4.59, 1.37]], .27)
  panel(frame, [[2.05, .34], [2.63, .65], [3.36, 1.23], [3.08, .38]], .275)
  strut(parent, titanium, new THREE.Vector3(side * 4.11, .34, 4.68),
    new THREE.Vector3(side * 5.08, 2.17, 4.88), .13, .13)
  box(parent, navigationWhite, side * 5.10, 2.29, 4.8, .20, .056, .14)
}

function driveNozzle(parent, x, materials) {
  const { black, frame, titanium, copper, equipment, reactor, plasmaCore } = materials
  const y = -.33
  // The hot emitter sits several centimetres behind the armored lip. Open
  // cylinders leave the inner vanes and inner skirt visible from the chase view.
  drum(parent, black, x, y, 5.975, .95, .85, .63, 30)
  drum(parent, equipment, x, y, 6.19, .95, 1.01, .19, 32, true)
  drum(parent, frame, x, y, 6.35, 1.01, .97, .28, 32, true)
  drum(parent, copper, x, y, 6.56, .94, .89, .12, 32, true)
  drum(parent, black, x, y, 6.55, .85, .785, .49, 32, true)
  hoop(parent, titanium, x, y, 6.63, .89, .044, 36)
  hoop(parent, frame, x, y, 6.79, .808, .045, 36)
  hoop(parent, copper, x, y, 6.775, .765, .016, 36)
  drum(parent, plasmaCore, x, y, 6.345, .505, .505, .03, 32)
  hoop(parent, reactor, x, y, 6.412, .586, .089, 36)
  hoop(parent, equipment, x, y, 6.436, .48, .025, 32)
  drum(parent, frame, x, y, 6.447, .27, .19, .14, 20)
  drum(parent, reactor, x, y, 6.531, .142, .142, .018, 20)
  for (let index = 0; index < 24; index++) {
    const angle = index * TAU / 24
    const c = Math.cos(angle)
    const s = Math.sin(angle)
    const rib = (material, radial, z, w, h, d) => {
      const part = box(parent, material, x + c * radial, y + s * radial, z, w, h, d)
      part.rotation.z = angle
      return part
    }
    rib(index % 3 === 0 ? titanium : equipment, .72, 6.54, .085, .09, .39)
    rib(index % 2 ? frame : equipment, .961, 6.16, .101, .16, .85)
    rib(titanium, .995, 6.405, .057, .105, .14)
    if (index % 3 === 0) rib(copper, 1.017, 5.994, .086, .146, .24)
  }
}

let glowTexture
function exhaustGlow() {
  if (glowTexture) return glowTexture
  glowTexture = canvasTexture(128, 128, (ctx, w, h) => {
    const gradient = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2)
    gradient.addColorStop(0, 'rgba(255,255,255,1)')
    gradient.addColorStop(0.16, 'rgba(255,255,255,.7)')
    gradient.addColorStop(0.46, 'rgba(255,255,255,.19)')
    gradient.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, w, h)
  })
  return glowTexture
}

export function createShip() {
  const object = new THREE.Group()
  const fixed = new THREE.Group()
  object.name = 'Yuangui 07 survey shuttle'
  object.add(fixed)

  const ceramic = surface(0xd6d7cc, 0.30, .49)
  const panelCeramic = ceramic.clone()
  panelCeramic.map = hullSkin()
  panelCeramic.bumpMap = panelCeramic.map
  panelCeramic.bumpScale = .012
  const lightTrim = surface(0xb4bbb8, 0.58, 0.37)
  const equipment = surface(0x737e83, 0.54, 0.5)
  const frame = surface(0x39404a, 0.57, 0.45)
  const black = surface(0x101723, 0.21, 0.67)
  const titanium = surface(0x9eaab0, 0.62, 0.38)
  const red = surface(0xb53123, 0.27, 0.54)
  red.map = panelCeramic.map
  const copper = surface(0xaa6850, 0.6, 0.43)
  const canopy = surface(0x102131, 0.58, 0.18)
  canopy.emissive.set(0x103343)
  canopy.emissiveIntensity = 0.47

  const engines = []
  const jets = []
  const reactor = luminous(0x72d8ff, 1.1)
  const plasmaCore = luminous(0x198cfe, 0.69)
  const navigationWhite = luminous(0xcce8ef, 2.1)
  const navigationRed = luminous(0xff452a, 1.7)
  const navigationGreen = luminous(0x67f9bd, 1.7)

  hullSection(fixed, frame, [
    [-7.35, 0.77, 0.34, -0.01], [-6.05, 1.47, 0.56, -0.12],
    [-3.8, 1.95, 0.97, -0.32], [1.8, 2.22, 1.02, -0.32],
    [4.35, 2.09, 0.86, -0.39], [5.25, 1.52, 0.47, -0.45],
  ])
  hullSection(fixed, panelCeramic, [
    [-7.38, 0.61, 0.17, 0.15], [-6.07, 1.38, 0.36, 0.25],
    [-3.78, 1.91, 0.52, 0.46], [1.72, 2.18, 0.52, 0.56],
    [4.25, 2.02, 0.44, 0.49], [5.35, 1.54, 0.23, 0.13],
  ])
  hullSection(fixed, equipment, [
    [-2.85, 0.62, 0.15, 1.01], [-1.7, 0.84, 0.28, 1.16],
    [3.68, 0.8, 0.25, 1.12], [4.49, 0.56, 0.14, 0.86],
  ])
  hullSection(fixed, frame, [
    [-6.45, 0.55, 0.14, 0.56], [-5.24, 0.98, 0.29, 0.86],
    [-3.29, 1.24, 0.43, 1.04], [-2.38, 1.11, 0.31, 0.99],
  ])
  hullSection(fixed, canopy, [
    [-6.34, 0.45, 0.04, 0.71], [-5.17, 0.87, 0.19, 1.01],
    [-3.37, 1.11, 0.31, 1.18], [-2.48, 0.95, 0.16, 1.18],
  ])
  const cabinCover = box(fixed, lightTrim, 0, 1.478, -3.12, 1.55, 0.035, 0.19)
  cabinCover.rotation.x = 0.08
  strut(fixed, ceramic, new THREE.Vector3(0, 0.76, -6.29), new THREE.Vector3(0, 1.48, -3.35), 0.10)
  box(fixed, copper, 0, 0.45, -7.22, 0.86, 0.09, 0.19)
  box(fixed, navigationWhite, 0, 0.48, -7.27, 0.26, 0.10, 0.11)
  box(fixed, black, 0, -0.98, -4.21, 0.68, 0.31, 0.89)
  box(fixed, navigationWhite, 0, -1.11, -4.66, 0.22, 0.12, 0.02)

  for (const side of [-1, 1]) {
    const dogleg = new THREE.Vector3(side * .89, 1.11, -5.18)
    strut(fixed, equipment, new THREE.Vector3(side * .42, .764, -6.35), dogleg, .067)
    strut(fixed, equipment, dogleg, new THREE.Vector3(side * 1.06, 1.305, -3.35), .076)
    const sill = plate(fixed, titanium, side * 1.416, .882, -3.41, .11, .068, 1.74)
    sill.rotation.y = -side * .18
    const stripe = plate(fixed, red, side * 1.088, .721, -5.174, .24, .071, 1.47)
    stripe.rotation.y = -side * .215
    stripe.rotation.x = -.164
    for (let i = 0; i < 4; i++) {
      const z = -3.77 + .72 * i
      const x = side * (1.953 + .036 * i)
      plate(fixed, equipment, x, -.09, z, .119, .438, .648)
      box(fixed, frame, x + side * .059, -.086, z, .042, .238, .497)
      box(fixed, lightTrim, x + side * .08, -.151, z, .047, .048, .385)
    }
    const outerWing = [
      [1.54, -3.7], [3.2, -1.75], [5.09, 2.08], [5.46, 4.34],
      [4.8, 5.02], [2.02, 4.30], [1.61, 2.7],
    ].map(([x, z]) => [side * x, z])
    wing(fixed, frame, outerWing, -0.07, 0.44)
    wing(fixed, panelCeramic, [
      [1.84, -3.23], [3.03, -1.44], [4.9, 2.23], [5.21, 4.24],
      [4.68, 4.83], [2.06, 4.1],
    ].map(([x, z]) => [side * x, z]), 0.043, 0.135)
    wing(fixed, red, [
      [4.04, .69], [4.8, 2.23], [5.15, 4.19], [4.67, 4.78],
      [4.32, 4.56], [4.68, 4.13],
    ].map(([x, z]) => [side * x, z]), 0.058, 0.02)

    const x = side * 3.28
    hullSection(fixed, frame, [
      [-2.19, 0.49, 0.40, -0.30], [-0.80, 0.90, 0.77, -0.33],
      [4.00, 1.05, 0.91, -0.33], [5.50, 0.95, 0.87, -0.33],
      [6.24, 0.91, 0.79, -0.33],
    ], x)
    hullSection(fixed, panelCeramic, [
      [-2.04, 0.44, 0.18, 0.02], [-0.92, 0.83, 0.37, 0.29],
      [3.73, 0.99, 0.32, 0.56], [4.81, 0.87, 0.23, 0.54],
      [5.06, 0.83, 0.14, 0.42],
    ], x)
    hullSection(fixed, red, [
      [3.04, 1.005, .361, .54], [3.74, 1.014, .35, .555], [4.16, .984, .32, .544],
    ], x)
    hullSection(fixed, red, [
      [2.73, .98, .36, .536], [2.885, .982, .36, .536],
    ], x)
    hullSection(fixed, equipment, [
      [4.97, .852, .23, .4], [5.28, .81, .27, .35], [5.91, .78, .26, .3],
    ], x)
    // Inspection hatches and exposed heat exchangers between the shell and the drive nozzles.
    for (const offset of [-.59, .59]) {
      const rail = plate(fixed, lightTrim, x + offset, .854, 1.52, .082, .075, 2.68, .012)
      rail.rotation.x = -.047
      const service = plate(fixed, equipment, x + offset * .61, .612, 5.49, .24, .104, .79)
      service.rotation.x = .11
    }
    for (let index = 0; index < 6; index++) {
      const z = 5.14 + index * .145
      box(fixed, black, x, .645 - index * .012, z, .36, .085, .098)
      box(fixed, titanium, x, .699 - index * .012, z - .038, .39, .043, .042)
    }
    for (const sign of [-1, 1]) {
      const mountX = x + sign * .92
      plate(fixed, equipment, mountX, -.33, 3.95, .31, .67, 2.75, .075)
      plate(fixed, frame, mountX + sign * .14, -.31, 3.98, .087, .49, 2.41)
      for (let index = 0; index < 4; index++) {
        box(fixed, titanium, mountX + sign * .178, -.33, 3.41 + .44 * index, .108, .18, .25)
      }
    }
    driveNozzle(fixed, x, { black, frame, titanium, copper, equipment, reactor, plasmaCore })
    engines.push(exhaust(object, new THREE.Vector3(x, -.33, 6.78), Z, .68, 6.25))

    const intake = plate(fixed, frame, x, .763, 1.22, 1.02, .14, 2.53, .045)
    intake.rotation.x = -.046
    for (let slat = 0; slat < 10; slat++) {
      const z = 0.18 + slat * 0.23
      const deckY = 0.657 + (z + 0.92) * (0.223 / 4.65)
      box(fixed, black, x, deckY + 0.119, z, 0.81, 0.105, 0.187)
      box(fixed, titanium, x, deckY + 0.159, z - .049, 0.83, .076, .041).rotation.x = .36
    }
    for (let index = 0; index < 3; index++) {
      const z = -1.16 + index * 1.38
      box(fixed, equipment, side * 2.04, 0.22, z, 0.41, 0.47, 1.03)
      box(fixed, lightTrim, side * 2.11, 0.364, z + 0.05, 0.36, 0.23, 0.81)
      box(fixed, black, side * 2.29, 0.215, z + 0.02, 0.033, 0.20, 0.79)
    }
    stabilizer(fixed, side, { frame, red, ceramic, titanium, navigationWhite })
    hullSection(fixed, frame, [
      [1.11, .27, .08, 1.03], [1.39, .324, .12, 1.03], [3.99, .279, .19, .942],
      [4.52, .22, .17, .725], [4.87, .172, .102, .588],
    ], side * 1.16)
    const hatch = plate(fixed, panelCeramic, side * 1.165, 1.136, 2.63, .536, .112, 2.38)
    hatch.rotation.x = .012
    const recognitionBand = plate(fixed, red, side * 1.165, 1.189, 3.26, .545, .049, .66, .012)
    recognitionBand.rotation.x = .012
    const rearCap = plate(fixed, lightTrim, side * 1.138, .93, 4.33, .443, .15, .77)
    rearCap.rotation.x = .423
    for (let index = 0; index < 3; index++) {
      const hinge = box(fixed, equipment, side * 1.17, 1.207, 2.14 + index * .19, .32, .065, .08)
      hinge.rotation.x = .065
    }
    // Raised side rails and braided conduit read as separate layers at grazing angles.
    for (const offset of [-.083, .083]) {
      const start = new THREE.Vector3(side * (1.76 + offset), .777, 2.04)
      const end = new THREE.Vector3(side * (1.665 + offset), .783, 4.18)
      strut(fixed, offset > 0 ? copper : titanium, start, end, .072)
    }
    for (let i = 0; i < 4; i++) {
      plate(fixed, frame, side * (1.768 - .03 * i), .832, 2.29 + .55 * i, .35, .079, .12, .018)
    }
    box(fixed, black, side * 5.16, 0.08, 4.29, 0.36, 0.23, 0.51)
    box(fixed, side === -1 ? navigationRed : navigationGreen, side * 5.269, 0.112, 4.42, 0.115, 0.117, 0.21)
    box(fixed, navigationWhite, side * 4.91, 0.055, 4.848, 0.2, 0.09, 0.08)

    for (const z of [-5.48, 3.12]) {
      const xPos = side * (z < 0 ? 1.68 : 4.46)
      box(fixed, copper, xPos, -0.27, z, 0.21, 0.29, 0.55)
      jets.push({ axis: 'side', sign: -side, effect: exhaust(object,
        new THREE.Vector3(xPos + side * 0.115, -0.27, z), new THREE.Vector3(side, 0, 0), 0.14, 1.05) })
    }
    jets.push({ axis: 'vertical', sign: 1, effect: exhaust(object,
      new THREE.Vector3(x, -1.22, 3.7), new THREE.Vector3(0, -1, 0), 0.17, 1.14) })
    jets.push({ axis: 'vertical', sign: -1, effect: exhaust(object,
      new THREE.Vector3(side * 1.4, 1.08, 1.65), Y, 0.13, 1.03) })
    jets.push({ axis: 'brake', sign: 1, effect: exhaust(object,
      new THREE.Vector3(x, -0.34, -2.2), new THREE.Vector3(0, 0, -1), 0.24, 1.36) })
  }

  plate(fixed, black, 0, 1.385, 1.48, 1.33, .125, 2.5)
  for (let index = 0; index < 7; index++) {
    const fin = box(fixed, equipment, 0, 1.50, .52 + index * .32, 1.12, .12, .16)
    fin.rotation.x = .48
    box(fixed, titanium, 0, 1.582, .49 + index * .32, 1.12, .028, .05)
  }
  plate(fixed, red, 0, 1.37, 3.11, 1.28, 0.09, .34)
  plate(fixed, titanium, 0, 1.42, 3.42, 0.6, 0.2, 0.36)
  strut(fixed, titanium, new THREE.Vector3(0, 1.48, 3.5), new THREE.Vector3(-0.045, 2.13, 3.12), 0.066)
  const beacon = put(fixed, new THREE.SphereGeometry(0.085, 8, 6), navigationWhite, -0.045, 2.14, 3.12)
  beacon.scale.y = 0.72
  plate(fixed, frame, 0, -.18, 5.32, 2.37, 1.04, .52, .14)
  plate(fixed, black, 0, -.176, 5.595, 1.94, .67, .105)
  plate(fixed, equipment, 0, -.131, 5.654, 1.68, .453, .067)
  plate(fixed, lightTrim, 0, -.093, 5.696, 1.53, .329, .033)
  lettering(fixed, '远轨 · 07', 0, -.094, 5.72, 1.4, .29, 'front')
  lettering(fixed, 'YG–07', -1.17, 1.214, 1.824, .435, .337, 'top')
  lettering(fixed, '07', 1.17, 1.214, 1.824, .462, .337, 'top')
  for (const side of [-1, 1]) {
    plate(fixed, titanium, side * 1.079, -.159, 5.575, .141, .72, .15)
    plate(fixed, frame, side * 1.285, -.14, 5.247, .404, .653, .52)
    plate(fixed, red, side * 1.292, -.03, 5.513, .282, .351, .097)
    box(fixed, black, side * 1.158, .298, 5.481, .48, .163, .154)
    box(fixed, navigationWhite, side * 1.158, .302, 5.564, .28, .05, .025)
    for (const y of [-.405, .136]) {
      drum(fixed, copper, side * 1.078, y, 5.67, .058, .06, .086, 8)
      drum(fixed, black, side * 1.078, y, 5.722, .031, .031, .022, 8)
    }
    const lid = plate(fixed, frame, side * .7, .677, 4.97, .77, .14, .79, .04)
    lid.rotation.x = .46
    for (let i = 0; i < 4; i++) {
      const bar = box(fixed, lightTrim, side * .7, .898 - i * .077, 4.754 + i * .15, .65, .06, .084)
      bar.rotation.x = .46
    }
  }
  plate(fixed, black, 0, -.58, 5.544, 1.53, .26, .18)
  for (let i = -5; i <= 5; i++) {
    box(fixed, titanium, .124 * i, -.579, 5.65, .038, .22, .055)
  }
  batch(fixed)
  for (const mesh of fixed.children) {
    if (mesh.material.transparent) continue
    mesh.castShadow = true
    mesh.receiveShadow = true
  }

  return {
    object,
    update({ throttle = 0, boost = false, brake = false, strafe = 0, vertical = 0, time = 0 } = {}) {
      const power = 0.13 + 0.71 * Math.max(0, throttle) + (boost ? 0.34 : 0)
      const pulse = 0.98 + Math.sin(time * 29) * 0.02
      const reverse = brake ? 1 : Math.max(0, -throttle) * 0.79
      reactor.emissiveIntensity = 1.2 + power * 3.6
      plasmaCore.emissiveIntensity = .55 + power * 2.1
      navigationWhite.emissiveIntensity = (time % 2.45 < 0.18) ? 2.95 : 1.22
      for (const engine of engines) engine.update(power * pulse, time)
      for (const { axis, sign, effect } of jets) {
        const force = axis === 'side' ? strafe : axis === 'vertical' ? vertical : reverse
        effect.update(Math.max(0, sign * force) * 0.84, time)
      }
    },
  }
}

function arrayCellMaterial() {
  const map = canvasTexture(512, 1024, (ctx, width, height) => {
    ctx.fillStyle = '#6a6879'
    ctx.fillRect(0, 0, width, height)
    const countX = 4
    const countY = 12
    const cellW = width / countX
    const cellH = height / countY
    for (let row = 0; row < countY; row++) {
      for (let col = 0; col < countX; col++) {
        const x = col * cellW
        const y = row * cellH
        const tone = 4 * Math.sin(col * 14.07 + row * 17.23)
        const gradient = ctx.createLinearGradient(x, y, x + cellW, y + cellH)
        gradient.addColorStop(0, `rgb(${16+tone},${28+tone},${61+tone})`)
        gradient.addColorStop(0.4, `rgb(${21+tone},${38+tone},${73+tone})`)
        gradient.addColorStop(1, `rgb(${11+tone},${18+tone},${45+tone})`)
        ctx.fillStyle = gradient
        ctx.fillRect(x + 2, y + 2, cellW - 4, cellH - 4)
        ctx.fillStyle = 'rgba(163,198,225,.22)'
        for (let i = 1; i < 16; i++) ctx.fillRect(x + 3, y + i * cellH / 16, cellW - 6, 0.65)
        ctx.fillStyle = 'rgba(210,204,163,.52)'
        ctx.fillRect(x + cellW / 2, y + 3, 1.15, cellH - 6)
      }
    }
  })

  return new THREE.MeshStandardMaterial({
    map, color: 0xffffff, metalness: 0.37, roughness: 0.39,
    emissive: 0x0b1022, emissiveIntensity: 0.86,
  })
}

function addTruss(parent, beam, inner, start, end, radius, sections) {
  const span = new THREE.Vector3().subVectors(end, start)
  const axis = span.clone().normalize()
  const reference = Math.abs(axis.dot(Y)) > 0.9 ? Z : Y
  const a = new THREE.Vector3().crossVectors(axis, reference).normalize().multiplyScalar(radius)
  const b = new THREE.Vector3().crossVectors(axis, a).normalize().multiplyScalar(radius)
  const corners = [a.clone().add(b), a.clone().negate().add(b), a.clone().negate().sub(b), a.clone().sub(b)]
  const width = radius * 0.23
  for (const corner of corners) {
    strut(parent, beam, start.clone().add(corner), end.clone().add(corner), width)
  }
  for (let section = 0; section < sections; section++) {
    const line = start.clone().addScaledVector(span, section / sections)
    const next = start.clone().addScaledVector(span, (section + 1) / sections)
    corners.forEach((corner, i) => {
      const adjacent = corners[(i + 1) % corners.length]
      strut(parent, inner, line.clone().add(corner), line.clone().add(adjacent), width * 0.62)
      const [first, second] = section % 2 === 0 ? [corner, adjacent] : [adjacent, corner]
      strut(parent, inner, line.clone().add(first), next.clone().add(second), width * 0.55)
    })
  }
  corners.forEach((corner, i) => {
    strut(parent, beam, end.clone().add(corner), end.clone().add(corners[(i + 1) % corners.length]), width)
  })
}

function addSolarWing(parent, cellMaterial, frame, border, side, x, y, z) {
  const panel = new THREE.Group()
  panel.position.set(x, y, z)
  panel.rotation.y = side * 0.20
  panel.rotation.x = Math.sign(y) * 0.10
  parent.add(panel)

  const columns = 2
  const rows = 3
  const width = 16
  const height = 18.6
  for (let col = 0; col < columns; col++) {
    const xOffset = (col - (columns - 1) / 2) * (width + 1.25)
    for (let row = 0; row < rows; row++) {
      const yOffset = (row - (rows - 1) / 2) * (height + 1)
      box(panel, frame, xOffset, yOffset, 0, width + 0.85, height + 0.85, 0.79)
      box(panel, border, xOffset, yOffset, 0, width + 0.39, height + 0.39, 0.92)
      const plane = new THREE.PlaneGeometry(width, height)
      put(panel, plane, cellMaterial, xOffset, yOffset, 0.487)
      put(panel, plane.clone(), cellMaterial, xOffset, yOffset, -0.487).rotation.y = Math.PI
    }
  }
  box(panel, frame, 0, 0, -1.35, 2.1, 63, 2.0)
  box(panel, border, 0, 0, 0.87, 1.28, 63, 1.05)
  batch(panel)

  return panel
}

export function createStation() {
  const physical = []
  const object = new THREE.Group()
  object.name = 'K-07 orbital relay station'
  object.position.copy(STATION_ORIGIN)
  const fixed = new THREE.Group()
  const habitat = new THREE.Group()
  habitat.position.z = -36
  habitat.rotation.z = 0.16
  object.add(fixed, habitat)

  const hull = surface(0xaeb4a9, 0.31, 0.68)
  const hullBright = surface(0xd6d3c1, 0.22, 0.58)
  const foil = surface(0x9d7441, 0.49, 0.56)
  const amber = surface(0xdc9329, 0.25, 0.56)
  const titanium = surface(0x82979a, 0.52, 0.53)
  const beam = surface(0x4b5a61, 0.46, 0.6)
  const dark = surface(0x171e24, 0.21, 0.73)
  const tunnel = dark.clone()
  tunnel.side = THREE.BackSide
  const window = luminous(0x93cce5, 0.75)
  const warmWindow = luminous(0xf3d6a0, 0.77)
  const workLight = luminous(0xc3e5f7, 2.45)
  const red = luminous(0xff593b, 2.4)
  const approach = luminous(0x20d982, 2.3)
  const array = arrayCellMaterial()

  const obstacle = (x, y, z, radius) => {
    physical.push({
      position: new THREE.Vector3(x, y, z).add(STATION_ORIGIN),
      radius,
      label: 'K-07 中继站',
      labelKey: 'object.station',
    })
  }

  // Thrust and guidance are centered on the fixed forebody. Its approach
  // plane is local Z=150. No collision volume extends forward of that plane.
  drum(fixed, dark, 0, 0, -75, 25, 17, 88, 20)
  drum(fixed, hull, 0, 0, -50, 18, 22, 52, 14)
  drum(fixed, titanium, 0, 0, -52, 21, 21, 28, 12)
  drum(fixed, foil, 0, 0, -68, 23.25, 23.25, 20, 12)
  drum(fixed, hullBright, 0, 0, -28, 25, 28, 29, 16)
  drum(fixed, dark, 0, 0, -10, 29, 29, 7, 16)
  drum(fixed, hull, 0, 0, 8, 28.8, 28.8, 30, 16)
  drum(fixed, hullBright, 0, 0, 30, 28.8, 18.5, 14, 16)
  drum(fixed, foil, 0, 0, 40, 17.7, 16, 6, 16)
  drum(fixed, dark, 0, 0, 72, 11.6, 11.6, 69, 16)
  drum(fixed, hull, 0, 0, 68.5, 15.5, 15.5, 49, 12, true)
  drum(fixed, titanium, 0, 0, 95, 16.1, 12.2, 9, 12)
  drum(fixed, foil, 0, 0, 111, 11.8, 11.8, 25, 16)
  drum(fixed, hullBright, 0, 0, 127, 11.9, 9.4, 11, 16, true)
  drum(fixed, beam, 0, 0, 136.1, 9.4, 11.78, 7.4, 16, true)
  drum(fixed, titanium, 0, 0, 144.6, 12.3, 12.3, 9.2, 24, true)

  for (const z of [-82, -59, -36, -14, 9, 30]) {
    obstacle(0, 0, z, z < -50 ? 25 : 30)
  }
  for (let index = 0; index < 9; index++) {
    const z = 52 + index * 9.8
    obstacle(0, 0, z, 15.1)
  }

  for (const z of [50.5, 65.2, 82.4, 87.4, 103.6, 119.2]) {
    hoop(fixed, beam, 0, 0, z, z < 93 ? 15.56 : 11.85, 0.64)
  }
  box(fixed, dark, 0, 18.3, 70.8, 23.4, 4.8, 14.5)
  box(fixed, hull, 0, 19.2, 75.9, 22.5, 4.2, 5.65)
  lettering(fixed, 'K–07', 0, 19.2, 78.77, 19.6, 3.58, 'front')
  box(fixed, warmWindow, 0, 16.5, 87.7, 8.6, 1.02, 2.0)
  put(fixed, new THREE.RingGeometry(7.82, 12.3, 48), dark, 0, 0, 149.16)
  for (let i = 0; i < 16; i++) {
    const angle = (i + 0.5) / 16 * TAU
    const c = Math.cos(angle)
    const s = Math.sin(angle)
    for (const z of [-10, -4.5, 16.8]) {
      const porthole = box(fixed, i % 5 === 0 ? warmWindow : window, c * 28.37, s * 28.37, z, 0.32, 3.7, 1.6)
      porthole.rotation.z = angle
    }
    const casing = box(fixed, i % 4 === 0 ? foil : hullBright, c * 15.33, s * 15.33, 71.6, 1.45, 5.9, 11.8)
    casing.rotation.z = angle
    const pipe = box(fixed, titanium, c * 12.8, s * 12.8, 109, 0.72, 1.05, 28.8)
    pipe.rotation.z = angle
    const section = new THREE.RingGeometry(8.0, 12.28, 2, 1, i * TAU / 16 + 0.012, TAU / 16 - 0.024)
    put(fixed, section, i % 2 === 0 ? amber : dark, 0, 0, 149.26)
    for (const radius of [8.53, 11.63]) {
      drum(fixed, titanium, radius * c, radius * s, 149.36, 0.12, 0.12, 0.14, 6)
    }
  }

  drum(fixed, tunnel, 0, 0, 139.6, 7.7, 7.7, 16.6, 24, true)
  drum(fixed, beam, 0, 0, 132.4, 7.56, 7.56, 1.9, 24)
  hoop(fixed, titanium, 0, 0, 133.38, 6.32, 0.43)
  hoop(fixed, foil, 0, 0, 133.61, 5.38, 0.23)
  drum(fixed, hull, 0, 0, 133.68, 5.32, 5.28, 0.36, 16)
  box(fixed, dark, 0, 0, 133.88, 0.22, 10.18, 0.22)
  for (const side of [-1, 1]) {
    box(fixed, beam, side * 2.26, 0.08, 134.0, 2.74, 4.23, 0.31)
    box(fixed, hullBright, side * 2.27, 0.08, 134.17, 2.4, 3.96, 0.12)
    box(fixed, dark, side * 2.24, 0.97, 134.25, 1.42, 0.48, 0.15)
    box(fixed, workLight, side * 2.24, 0.97, 134.33, 1.08, 0.17, 0.027)
    for (const y of [-2.43, 2.44]) {
      box(fixed, foil, side * 4.05, y, 134.02, 0.8, 0.7, 1.13)
    }
  }
  hoop(fixed, hullBright, 0, 0, 149.03, 12.25, 0.61)
  hoop(fixed, titanium, 0, 0, 148.8, 7.88, 0.28)
  for (let i = 0; i < 4; i++) {
    const angle = i * TAU / 4
    const c = Math.cos(angle)
    const s = Math.sin(angle)
    const block = box(fixed, beam, c * 12.1, s * 12.1, 147.1, 3.1, 3.6, 4.7)
    const lamp = box(fixed, approach, c * 12.8, s * 12.8, 149.50, 1.3, 2.1, 0.20)
    block.rotation.z = lamp.rotation.z = angle
    obstacle(c * 12.0, s * 12.0, 145.7, 3.6)
  }
  for (let i = 0; i < 16; i++) {
    const angle = (i + 0.52) / 16 * TAU
    const lamp = box(fixed, workLight, 7.5 * Math.cos(angle), 7.5 * Math.sin(angle), 145.3, 0.22, 0.82, 2.8)
    lamp.rotation.z = angle
  }

  for (const side of [-1, 1]) {
    const p = (x, y, z) => new THREE.Vector3(side * x, y, z)
    addTruss(fixed, titanium, beam, p(25, 0, -12), p(218, 0, -12), 4.2, 15)
    for (let x = 36; x < 219; x += 9.5) obstacle(side * x, 0, -12, 7.5)

    for (const x of [128, 168, 208]) {
      box(fixed, foil, side * x, 0, -12, 12, 9.5, 8.7)
      for (const y of [-37, 37]) {
        addTruss(fixed, titanium, beam, p(x, 0, -12), p(x, y, -12), 1.9, 4)
        const panel = addSolarWing(fixed, array, dark, titanium, side, side * x, y * 1.33, -11)
        panel.updateMatrix()
        for (const col of [-8.5, 8.5]) {
          for (let row = -24; row <= 24; row += 8) {
            const point = new THREE.Vector3(col, row, 0).applyMatrix4(panel.matrix)
            obstacle(point.x, point.y, point.z, 9.8)
          }
        }
      }
    }
    box(fixed, hull, side * 224, 0, -12, 10, 10, 7.6)
    box(fixed, red, side * 229.2, 0, -9.5, 0.8, 1.0, 1.9)
    obstacle(side * 225, 0, -12, 8.3)

    const mastStart = p(19, 11, -72)
    const mastTop = p(33, 48, -88)
    addTruss(fixed, titanium, beam, mastStart, mastTop, 1.6, 4)
    const dish = put(fixed, new THREE.SphereGeometry(8.6, 28, 12, 0, TAU, 0, Math.PI * 0.48),
      hullBright, mastTop.x, mastTop.y, mastTop.z)
    dish.rotation.set(0.71, 0.23, side * 0.38)
    dish.scale.y = 0.29
    strut(fixed, titanium, mastTop, mastTop.clone().add(p(1.6, 6.2, 5.6)), 0.46)
    const lampPos = mastTop.clone().add(p(1.6, 6.2, 5.6))
    put(fixed, new THREE.SphereGeometry(0.56, 10, 8), workLight, ...lampPos.toArray())
    obstacle(mastTop.x, mastTop.y, mastTop.z, 9.2)

    // Two cantilevered service tanks and a foil-covered bus on each side.
    for (const angle of [0.46, -0.72]) {
      const x = side * Math.cos(angle) * 32
      const y = Math.sin(angle) * 32
      drum(fixed, hull, x, y, -54, 5.6, 5.6, 50, 12)
      drum(fixed, hullBright, x, y, -28, 5.6, 2.4, 4.2, 12)
      for (const z of [-72, -48, -31]) drum(fixed, foil, x, y, z, 5.9, 5.9, 1.95, 12)
      for (const z of [-66, -46, -27]) obstacle(x, y, z, 9.2)
    }
  }

  const ringRadius = 83
  hoop(habitat, beam, 0, 0, -2, ringRadius, 7.35, 108)
  hoop(habitat, hull, 0, 0, 0.97, ringRadius - 3.35, 3.9, 108)
  hoop(habitat, titanium, 0, 0, 2.3, ringRadius + 4.9, 1.07, 106)
  hoop(habitat, dark, 0, 0, -6.6, ringRadius - 3.7, 1.33, 102)

  for (let i = 0; i < 30; i++) {
    const angle = i * TAU / 30
    const c = Math.cos(angle)
    const s = Math.sin(angle)
    const module = box(habitat, i % 5 === 0 ? foil : hullBright, c * ringRadius, s * ringRadius, 0.6, 13.5, 14.7, 12.9)
    module.rotation.z = angle
    const belt = box(habitat, dark, c * (ringRadius + 0.7), s * (ringRadius + 0.7), 7.05, 5.4, 10.35, 0.51)
    belt.rotation.z = angle
    for (let light = -1; light <= 1; light++) {
      const pane = box(habitat, i % 3 === 0 ? warmWindow : window,
        c * (ringRadius + 0.7) - s * light * 2.9, s * (ringRadius + 0.7) + c * light * 2.9,
        7.32, 2.35, 1.64, 0.32)
      pane.rotation.z = angle
    }
    if (i % 5 === 0) {
      const start = new THREE.Vector3(22 * c, 22 * s, -3)
      const end = new THREE.Vector3(75.3 * c, 75.3 * s, -3)
      addTruss(habitat, titanium, beam, start, end, 2.5, 5)
      // Spokes need individual moving bounds, added just below.
    }
  }

  const spokes = []
  for (let index = 0; index < 6; index++) {
    for (const radius of [34, 50, 66]) {
      const obstacleIndex = physical.length
      obstacle(0, 0, -39, 8.3)
      spokes.push({ index: obstacleIndex, angle: index * TAU / 6, radius })
    }
  }
  for (let i = 0; i < 48; i++) {
    const angle = i * TAU / 48
    obstacle(Math.cos(angle) * ringRadius, Math.sin(angle) * ringRadius, -38, 10.9)
  }

  batch(fixed)
  batch(habitat)

  function update(_dt, time = 0) {
    habitat.rotation.z = 0.16 + time * 0.028
    for (const { index, angle, radius } of spokes) {
      const theta = angle + habitat.rotation.z
      physical[index].position.x = STATION_ORIGIN.x + Math.cos(theta) * radius
      physical[index].position.y = STATION_ORIGIN.y + Math.sin(theta) * radius
    }
    const pulse = Math.pow(Math.max(0, Math.sin(time * 2.25)), 3)
    red.emissiveIntensity = 0.5 + 3.8 * pulse
  }

  update(0)
  return { object, obstacles: physical, update }
}
