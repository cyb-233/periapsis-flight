import * as THREE from 'three';
import { createFlagship } from './flagship.js';
import { createEscortTemplates } from './escorts.js';

// Ship centers in station coordinates (meters), then pitch, yaw, roll and scale.
// The port-side approach corridor remains clear from both directions.
const capitalBerths = [
  [216, 46, -762, .13, .62, .32, 1.08],
  [-926, -165, -1560, .04, -.79, .13, .81],
  [795, -470, -2275, -.026, .34, -.16, .89],
];

const escortBerths = [
  [-248, -28, -416, .03, -.62, .07, 1.12],
  [-262, -58, -561, .03, -.62, .07, .92],
  [-330, -133, -703, .03, -.62, .07, .86],
  [-582, -39, -1070, .075, -.67, .08, 1.19],
  [-872, -322, -1396, .01, -.45, .11, 1.42],
  [-1014, -379, -1640, .01, -.45, .11, 1.08],
  [135, -145, -460, .076, .64, -.23, .94],
  [206, -111, -345, .076, .64, -.23, 1.1],
  [514, 131, -814, .09, .69, -.1, 1.06],
  [398, 152, -938, .09, .69, -.1, .92],
  [286, 168, -1062, .09, .69, -.1, .92],
  [530, -172, -1105, -.02, .41, -.19, .97],
  [590, -197, -1270, -.02, .41, -.19, .97],
  [610, -182, -1520, -.02, .41, -.19, 1.16],
  [395, -244, -1730, -.02, .45, -.19, 1.23],
  [-463, 217, -2110, .04, -.28, .06, 1.26],
  [-628, 267, -2350, .04, -.28, .06, 1.12],
  [-794, 319, -2590, .04, -.28, .06, 1.12],
];

function place(object, [x, y, z, pitch, yaw, roll, scale]) {
  object.position.set(x, y, z);
  object.rotation.set(pitch, yaw, roll, 'YXZ');
  object.scale.setScalar(scale);
  object.updateMatrix();
  return object;
}

function instanceShips(scene, template, count, dynamic) {
  const parts = template.children.map(({ geometry, material }) => {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.name = template.name;
    mesh.frustumCulled = !dynamic;
    if (dynamic) mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(mesh);
    return mesh;
  });
  // Each pass (hull, lamps, optical glow) reads the same formation transforms.
  for (const mesh of parts) mesh.instanceMatrix = parts[0].instanceMatrix;
  return parts[0];
}

function addObstacle(obstacles, object, position, radius, labelKey) {
  const body = {
    position: position.clone().applyMatrix4(object.matrix),
    radius: radius * object.scale.x,
    labelKey,
  };
  obstacles.push(body);
  return body;
}

function createTraffic(scene, corvette, obstacles, contacts) {
  const escorts = instanceShips(scene, corvette, escortBerths.length, false);
  const ship = new THREE.Object3D();
  const center = new THREE.Vector3();
  escortBerths.forEach((position, index) => {
    place(ship, position);
    escorts.setMatrixAt(index, ship.matrix);
    contacts.push(ship.position.clone());
    for (let z = -38; z <= 38; z += 12) {
      const radius = z < -22 ? 8 : z < 4 ? 10 : 14;
      addObstacle(obstacles, ship, center.set(0, 0, z), radius, 'object.corvette');
    }
    for (const x of [-11.5, 11.5]) {
      addObstacle(obstacles, ship, center.set(x, 0, 35), 6.7, 'object.corvette');
    }
  });
  escorts.instanceMatrix.needsUpdate = true;
}

const patrols = [
  // Ellipse center, radii, angular rate, departure phase, and number of scouts.
  [-95, 127, -460, 535, 286, .145, -.71, 4],
  [182, -158, -812, 630, 465, -.124, 1.46, 5],
  [-425, -83, -1080, 296, 328, .196, 2.25, 4],
  [197, 216, -1640, 811, 440, -.096, .18, 5],
  [-204, -345, -1840, 453, 395, .131, -1.53, 4],
];

function createPatrols(obstacles, contacts) {
  const pilots = [];
  for (const [x, y, z, rx, rz, rate, phase, count] of patrols) {
    for (let slot = 0; slot < count; slot++) {
      const rank = Math.ceil(slot / 2);
      const flank = slot % 2 === 0 ? 1 : -1;
      const position = new THREE.Vector3();
      const velocity = new THREE.Vector3();
      const collider = { position, velocity, radius: 7.2, labelKey: 'object.scout' };
      obstacles.push(collider);
      contacts.push(position);
      pilots.push({
        position, velocity, x, y: y + rank * 4, z,
        rx: rx + flank * rank * 18, rz: rz + flank * rank * 18, rate,
        phase: phase - Math.sign(rate) * rank * 30 / rx,
      });
    }
  }
  return pilots;
}

function movePatrol(pilot, time) {
  const angle = pilot.phase + pilot.rate * time;
  const sin = Math.sin(angle);
  const cos = Math.cos(angle);
  pilot.position.set(
    pilot.x + pilot.rx * sin,
    pilot.y + 36 * sin * cos,
    pilot.z + pilot.rz * cos,
  );
  pilot.velocity.set(pilot.rx * cos, 36 * (cos * cos - sin * sin), -pilot.rz * sin).multiplyScalar(pilot.rate);
}

function posePatrol(ship, pilot) {
  ship.position.copy(pilot.position);
  const { x, y, z } = pilot.velocity;
  const yaw = Math.atan2(-x, -z);
  const pitch = Math.atan2(y, Math.hypot(x, z));
  ship.rotation.set(pitch, yaw, -.27 * Math.sign(pilot.rate) + .065 * y / (36 * pilot.rate), 'YXZ');
  ship.scale.setScalar(.96);
  ship.updateMatrix();
}

// The escorts fly in the player's rotating local frame. Before docking they
// peel away from the pressure collar and hold outside the approach cylinder.
const wedges = [
  [[-22,-4,-51], [28,-6,-44], [-53,-11,-108], [64,-4,-92]],
  [[-20,-2,-60], [21,-3,-60], [-39,1,-30], [39,1,-30]],
  [[-32,-4,-29], [39,-3,-60], [-65,-11,-62], [82,4,-91]],
];

function createWing(obstacles) {
  const slots = wedges[0].map((initial) => new THREE.Vector3(...initial));
  const desired = new THREE.Vector3();
  const orientation = new THREE.Quaternion();
  const localTurn = new THREE.Quaternion();
  const localEuler = new THREE.Euler();
  const offset = new THREE.Vector3();
  const corrections = slots.map(() => new THREE.Vector3());
  const normal = new THREE.Vector3();
  const planned = new THREE.Vector3();
  let formation = 0;
  let initialized = false;

  function update(ship, state, dt, time, scouts) {
    const response = initialized ? 1 - Math.exp(-dt * 3.25) : 1;
    orientation.slerp(state.orientation, response);
    const stationRange = Math.hypot(state.position.x + 310, state.position.y - 60, state.position.z + 1550);
    const peel = 1 - THREE.MathUtils.smoothstep(stationRange, 100, 355);
    for (let i = 0; i < slots.length; i++) {
      const side = i % 2 ? 1 : -1;
      desired.fromArray(wedges[formation][i]);
      desired.x += side * (peel * (i < 2 ? 76 : 136) + 1.25 * Math.cos(time * .31 + i));
      desired.y += 1.35 * Math.sin(time * .46 + i * 1.9) + peel * (i < 2 ? 42 : -34);
      desired.z += 2.2 * Math.sin(time * .28 + i * 1.72) + peel * (i < 2 ? 109 : 149);
      const slot = slots[i];
      const lateral = (desired.x - slot.x) * .015;
      slot.lerp(desired, initialized ? 1 - Math.exp(-dt * 1.08) : 1);
      offset.copy(slot).applyQuaternion(orientation);
      ship.position.copy(state.position).add(offset);
      // Slide the formation slot away from nearby hulls, then ease back into
      // formation once clear. Keep corrections in world space during rolls.
      const correction = corrections[i];
      if (!initialized) correction.setScalar(0);
      planned.copy(ship.position);
      ship.position.addScaledVector(correction, Math.exp(-dt * 2.5));
      for (const obstacle of obstacles) {
        const clearance = obstacle.radius + 11;
        const distanceSq = ship.position.distanceToSquared(obstacle.position);
        if (distanceSq >= clearance * clearance) continue;
        normal.subVectors(ship.position, obstacle.position).normalize();
        ship.position.addScaledVector(normal, clearance - Math.sqrt(distanceSq));
      }
      correction.subVectors(ship.position, planned);
      const bank = THREE.MathUtils.clamp(lateral + .05 * Math.sin(time * .57 + i) - side * .1, -.53, .53);
      localEuler.set(.016 * Math.sin(time * .56 + i), -.38 * lateral + side * .045, -bank);
      ship.quaternion.copy(orientation).multiply(localTurn.setFromEuler(localEuler));
      ship.scale.setScalar(.69);
      ship.updateMatrix();
      scouts.setMatrixAt(i, ship.matrix);
    }
    initialized = true;
  }
  return {
    update,
    cycle() { formation = (formation + 1) % wedges.length; },
    get formation() { return formation; },
    reset(resetFormation) {
      if (resetFormation) formation = 0;
      initialized = false;
    },
  };
}

export function createFleet(scene, scenery = []) {
  const obstacles = [];
  const contacts = [];
  const carrier = createFlagship();
  const { corvette, scout } = createEscortTemplates();
  for (const [index, berth] of capitalBerths.entries()) {
    const hull = index === 0 ? carrier.object : carrier.object.clone();
    place(hull, berth);
    scene.add(hull);
    contacts.push(hull.position);
    for (const bound of carrier.obstacles) {
      addObstacle(obstacles, hull, bound.position, bound.radius, 'object.carrier');
    }
  }
  createTraffic(scene, corvette, obstacles, contacts);

  const pilots = createPatrols(obstacles, contacts);
  const wing = createWing([...scenery, ...obstacles]);
  const scouts = instanceShips(scene, scout, pilots.length + 4, true);
  const ship = new THREE.Object3D();

  function moveTraffic(time) {
    for (const pilot of pilots) {
      movePatrol(pilot, time);
    }
  }

  function update(state, dt, time) {
    carrier.update(time);
    moveTraffic(time);
    wing.update(ship, state, dt, time, scouts);
    for (let index = 0; index < pilots.length; index++) {
      posePatrol(ship, pilots[index]);
      scouts.setMatrixAt(index + 4, ship.matrix);
    }
    scouts.instanceMatrix.needsUpdate = true;
  }
  moveTraffic(0);
  return { obstacles, contacts, wing, moveTraffic, update, patrolLeader: pilots[0].position };
}
