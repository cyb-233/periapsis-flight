import { Euler, MathUtils, Quaternion, Vector3 } from 'three';

const stageData = [
  {
    position: new Vector3(-310, 60, -950),
    radius: 55,
    label: '抵达外侧进场点',
    objectiveKey: 'objective.outer',
    objective: '对准导航标记，飞入外侧进场环。',
  },
  {
    position: new Vector3(-310, 60, -1260),
    radius: 25,
    label: '进入对接走廊',
    objectiveKey: 'objective.inner',
    objective: '沿对接轴飞过内侧进场环，提前制动。',
  },
  {
    position: new Vector3(-310, 60, -1539),
    radius: 3.25,
    label: '对接泊位',
    objectiveKey: 'objective.berth',
    objective: '保持在对接轴附近，接近泊位后减速并切入精细控制。',
  },
];

export const FLIGHT_WAYPOINTS = stageData.map(({ position, radius, label }) => ({
  position: position.clone(),
  radius,
  label,
}));

const berth = new Vector3(-310, 60, -1542);
const dockOrientation = new Quaternion();
const forward = new Vector3(0, 0, -1);
const up = new Vector3(0, 1, 0);
const dockSpeedLimit = 5;
const dockAlignmentLimit = 12;
const collisionRadius = 7.4;
const brakeAcceleration = 68;
const precisionSpeed = 4.4;
const warningMessages = {
  'warning.collision': '前方碰撞风险 · 制动或避让',
  'warning.missedGate': '已越过进场环。返回环外侧，再向空间站方向穿过',
  'warning.brake': '现在制动，将对接速度降至 5 m/s 以下',
  'warning.align': '校正飞船姿态，与对接轴平行',
  'warning.offset': '横移或升降，靠近走廊中心',
};

function axis(value) {
  return Number.isFinite(value) ? MathUtils.clamp(value, -1, 1) : 0;
}

function moveToward(value, target, limit) {
  return value + MathUtils.clamp(target - value, -limit, limit);
}

function reduceSpeed(velocity, targetSpeed, acceleration, dt) {
  const speed = velocity.length();
  if (speed > targetSpeed) {
    velocity.multiplyScalar(Math.max(targetSpeed, speed - acceleration * dt) / speed);
  }
}

// Intersection along the entire movement, including the time of first contact.
function sphereImpact(start, movement, center, radius) {
  const x = start.x - center.x;
  const y = start.y - center.y;
  const z = start.z - center.z;
  const c = x * x + y * y + z * z - radius * radius;
  if (c <= 0) return 0;

  const a = movement.lengthSq();
  const b = x * movement.x + y * movement.y + z * movement.z;
  const discriminant = b * b - a * c;
  if (a === 0 || b >= 0 || discriminant < 0) return Infinity;

  const contact = c / (-b + Math.sqrt(discriminant));
  return contact <= 1 ? contact : Infinity;
}

const relativeMovement = new Vector3();
function firstContact(position, movement, obstacles, duration) {
  let time = Infinity;
  let obstacle = null;
  for (const candidate of obstacles) {
    const travel = candidate.velocity
      ? relativeMovement.copy(movement).addScaledVector(candidate.velocity, -duration)
      : movement;
    const contact = sphereImpact(
      position, travel, candidate.position, candidate.radius + collisionRadius,
    );
    if (contact < time) {
      time = contact;
      obstacle = candidate;
    }
  }
  return { time, obstacle };
}

function passesGate(position, movement, gate) {
  if (movement.z >= 0) return false;
  const time = (gate.position.z - position.z) / movement.z;
  if (time < 0 || time > 1) return false;
  const x = position.x + movement.x * time - gate.position.x;
  const y = position.y + movement.y * time - gate.position.y;
  return x * x + y * y <= gate.radius * gate.radius;
}

export function createFlight() {
  const state = {
    position: new Vector3(),
    orientation: new Quaternion(),
    velocity: new Vector3(),
    angularVelocity: new Vector3(),
    mode: 'mission',
    assist: true,
    precision: false,
    throttle: 0,
    strafe: 0,
    vertical: 0,
    boost: false,
    brake: false,
    traveled: 0,
    peakSpeed: 0,
    elapsed: 0,
    missionStage: 0,
    docked: false,
    crashed: false,
    impactSpeed: 0,
    impactObject: '',
    impactObjectKey: '',
    lastEvent: '',
  };

  const movement = new Vector3();
  const localVelocity = new Vector3();
  const heading = new Vector3();
  const shipUp = new Vector3();
  const rotation = new Euler(0, 0, 0, 'YXZ');
  const rotationDelta = new Quaternion();
  const inverse = new Quaternion();
  const warningMovement = new Vector3();
  const displayTarget = new Vector3();
  const targetOffset = new Vector3();
  let collisionWarning = false;

  function reset(mode = state.mode) {
    state.position.set(0, 0, 0);
    state.orientation.identity();
    state.velocity.set(0, 0, 0);
    state.angularVelocity.set(0, 0, 0);
    state.mode = mode === 'free' ? 'free' : 'mission';
    state.assist = true;
    state.precision = false;
    state.throttle = 0;
    state.strafe = 0;
    state.vertical = 0;
    state.boost = false;
    state.brake = false;
    state.traveled = 0;
    state.peakSpeed = 0;
    state.elapsed = 0;
    state.missionStage = 0;
    state.docked = false;
    state.crashed = false;
    state.impactSpeed = 0;
    state.impactObject = '';
    state.impactObjectKey = '';
    state.lastEvent = '';
    collisionWarning = false;
  }

  function toggleAssist() {
    state.assist = !state.assist;
    return state.assist;
  }

  function dockAlignment() {
    heading.copy(forward).applyQuaternion(state.orientation);
    shipUp.copy(up).applyQuaternion(state.orientation);
    return MathUtils.radToDeg(Math.max(heading.angleTo(forward), shipUp.angleTo(up)));
  }

  function dockingReady() {
    return state.velocity.lengthSq() <= dockSpeedLimit * dockSpeedLimit &&
      state.velocity.z <= 0.5 && dockAlignment() <= dockAlignmentLimit;
  }

  function updateAngularVelocity(dt, inputs) {
    const angularVelocity = state.angularVelocity;
    const pitch = axis(inputs.pitch);
    const yaw = axis(inputs.yaw);
    const roll = axis(inputs.roll);
    if (state.assist || state.precision || state.brake) {
      const rate = state.precision ? 0.31 : 0.84;
      const response = state.precision ? 12 : 7;
      const blend = 1 - Math.exp(-response * dt);
      angularVelocity.x = MathUtils.lerp(angularVelocity.x, pitch * rate, blend);
      angularVelocity.y = MathUtils.lerp(angularVelocity.y, yaw * rate, blend);
      angularVelocity.z = MathUtils.lerp(angularVelocity.z, roll * rate * 1.22, blend);
    } else {
      // With the attitude assist off, angular momentum persists between thruster burns.
      angularVelocity.x += 1.6 * pitch * dt;
      angularVelocity.y += 1.6 * yaw * dt;
      angularVelocity.z += 1.95 * roll * dt;
      angularVelocity.clampLength(0, 1.48);
    }
    rotation.set(angularVelocity.x * dt, angularVelocity.y * dt, angularVelocity.z * dt);
    rotationDelta.setFromEuler(rotation);
    state.orientation.multiply(rotationDelta).normalize();
  }

  function updateVelocity(dt) {
    if (state.brake) {
      reduceSpeed(state.velocity, 0, brakeAcceleration, dt);
      return;
    }

    const previousSpeed = state.velocity.length();
    inverse.copy(state.orientation).invert();
    localVelocity.copy(state.velocity).applyQuaternion(inverse);
    const transverseAcceleration = state.precision ? 4.6 : 19;
    const forwardAcceleration = state.precision ? 3.8 : state.boost ? 84 : 31;
    const reverseAcceleration = state.precision ? 3.8 : 25;

    // Basic flight assist cancels sideslip. The fore/aft axis still coasts.
    if (state.assist || state.precision) {
      const counterThrust = (state.precision ? 7.8 : 23) * dt;
      if (state.strafe === 0) localVelocity.x = moveToward(localVelocity.x, 0, counterThrust);
      if (state.vertical === 0) localVelocity.y = moveToward(localVelocity.y, 0, counterThrust);
    }

    localVelocity.x += state.strafe * transverseAcceleration * dt;
    localVelocity.y += state.vertical * transverseAcceleration * dt;
    localVelocity.z -= state.throttle *
      (state.throttle < 0 ? reverseAcceleration : forwardAcceleration) * dt;
    state.velocity.copy(localVelocity).applyQuaternion(state.orientation);

    // Counter-thrust limits speed gradually when leaving boost or arming precision.
    if (state.precision) {
      state.velocity.clampLength(0, Math.max(precisionSpeed, previousSpeed - 30 * dt));
    } else if (state.assist) {
      const speedLimit = state.boost ? 285 : 164;
      state.velocity.clampLength(0, Math.max(speedLimit, previousSpeed - 36 * dt));
    }
  }

  function updateMission() {
    if (state.mode !== 'mission') return;

    const stage = stageData[state.missionStage];
    if (!stage) return;

    if (state.missionStage < stageData.length - 1) {
      if (!passesGate(state.position, movement, stage)) return;
      state.missionStage++;
      state.lastEvent = state.missionStage === 1 ? '外侧进场点通过' : '进入最终对接航段';
    } else if (sphereImpact(state.position, movement, stage.position, stage.radius) < Infinity && dockingReady()) {
      state.missionStage++;
      state.docked = true;
      state.throttle = 0;
      state.strafe = 0;
      state.vertical = 0;
      state.boost = false;
      state.brake = false;
      state.velocity.set(0, 0, 0);
      state.angularVelocity.set(0, 0, 0);
      state.lastEvent = '对接锁定';
      collisionWarning = false;
    }
  }

  function step(dt, inputs = {}, obstacles = []) {
    if (!Number.isFinite(dt) || dt <= 0 || state.crashed) return;
    if (state.docked) {
      const blend = 1 - Math.exp(-2.6 * dt);
      state.position.lerp(berth, blend);
      state.orientation.slerp(dockOrientation, blend);
      return;
    }

    state.elapsed += dt;
    state.precision = Boolean(inputs.precision);
    state.brake = Boolean(inputs.brake);
    state.throttle = state.brake ? 0 : axis(inputs.thrust);
    state.strafe = state.brake ? 0 : axis(inputs.strafe);
    state.vertical = state.brake ? 0 : axis(inputs.vertical);
    state.boost = Boolean(inputs.boost && !state.precision && state.throttle > 0);
    updateAngularVelocity(dt, inputs);
    updateVelocity(dt);

    state.peakSpeed = Math.max(state.peakSpeed, state.velocity.length());
    movement.copy(state.velocity).multiplyScalar(dt);
    const contact = firstContact(state.position, movement, obstacles, dt);
    if (contact.obstacle) {
      // Keep the player outside the solid surface in the impact frame.
      const backoff = 0.04 / Math.max(movement.length(), 0.04);
      const fraction = Math.max(0, contact.time - backoff);
      state.position.addScaledVector(movement, fraction);
      state.traveled += movement.length() * fraction;
      state.crashed = true;
      state.impactSpeed = contact.obstacle.velocity
        ? state.velocity.distanceTo(contact.obstacle.velocity) : state.velocity.length();
      state.impactObject = contact.obstacle.label ?? contact.obstacle.name ?? '障碍物';
      state.impactObjectKey = contact.obstacle.labelKey ?? '';
      state.velocity.set(0, 0, 0);
      state.angularVelocity.set(0, 0, 0);
      state.throttle = 0;
      state.strafe = 0;
      state.vertical = 0;
      state.boost = false;
      state.brake = false;
      state.lastEvent = '碰撞';
      collisionWarning = false;
      return;
    }

    updateMission();
    state.traveled += movement.length();
    state.position.add(movement);

    if (!state.docked) {
      const lookAhead = Math.max(2.1, state.velocity.length() / (2 * brakeAcceleration) + 0.45);
      warningMovement.copy(state.velocity).multiplyScalar(lookAhead);
      const prediction = firstContact(state.position, warningMovement, obstacles, lookAhead);
      collisionWarning = Boolean(prediction.obstacle);
    } else {
      collisionWarning = false;
    }
  }

  function getTelemetry() {
    const completed = state.docked;
    const stage = state.mode === 'free' ? stageData[2] : stageData[state.missionStage];
    displayTarget.copy(completed ? berth : stage.position);
    targetOffset.copy(displayTarget).sub(state.position);
    const speed = state.velocity.length();
    const distance = targetOffset.length();
    const dockOffsetX = state.position.x - berth.x;
    const dockOffsetY = state.position.y - berth.y;
    const corridorOffset = Math.hypot(dockOffsetX, dockOffsetY);
    const brakingDistance = speed * speed / (2 * brakeAcceleration);
    const alignment = dockAlignment();
    const ready = dockingReady();
    const finalApproach = state.mode === 'mission' && state.missionStage === 2;
    let warningKey = collisionWarning ? 'warning.collision' : '';
    const missedGate = state.mode === 'mission' && state.missionStage < 2 &&
      state.position.z < stage.position.z - 2;
    if (!warningKey && missedGate) warningKey = 'warning.missedGate';
    if (!warningKey && finalApproach) {
      if (distance < Math.max(60, brakingDistance + 25) && speed > dockSpeedLimit) {
        warningKey = 'warning.brake';
      } else if (distance < 60 && alignment > dockAlignmentLimit) {
        warningKey = 'warning.align';
      } else if (distance < 60 && corridorOffset > stage.radius) {
        warningKey = 'warning.offset';
      }
    }

    return {
      speed,
      distance,
      target: displayTarget,
      targetRadius: stage?.radius ?? 0,
      closingSpeed: distance > 0 ? state.velocity.dot(targetOffset) / distance : 0,
      missionStage: state.missionStage,
      stageLabel: completed ? '对接完成' : state.mode === 'free' ? '自由飞行' : stage.label,
      objective: completed
        ? '飞船已与空间站完成对接。'
        : state.mode === 'free' ? '自由探索轨道空域，导航标记指向空间站。' : stage.objective,
      objectiveKey: completed ? 'objective.complete' : state.mode === 'free' ? 'objective.free' : stage.objectiveKey,
      alignment,
      corridorOffset,
      dockOffsetX,
      dockOffsetY,
      brakingDistance,
      dockingReady: finalApproach && ready && corridorOffset <= stage.radius,
      dockSpeedLimit,
      dockAlignmentLimit,
      warning: warningMessages[warningKey] ?? '',
      warningKey,
      mode: state.mode,
    };
  }

  return { state, step, reset, toggleAssist, getTelemetry };
}
