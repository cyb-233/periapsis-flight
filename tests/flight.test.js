import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { createFlight, FLIGHT_WAYPOINTS } from '../src/flight.js';

const dt = 1 / 120;

test('distance includes the return trip, and the peak survives braking', () => {
  const { state, step, reset } = createFlight();
  for (const speed of [40, -40]) {
    state.velocity.z = speed;
    for (let i = 0; i < 120; i++) step(dt);
  }
  assert.ok(state.position.length() < 1e-7);
  assert.ok(Math.abs(state.traveled - 80) < 1e-7);
  assert.ok(Math.abs(state.elapsed - 2) < 1e-7);
  step(dt, { brake: true });
  assert.ok(state.velocity.length() < state.peakSpeed);
  assert.equal(state.peakSpeed, 40);
  reset('free');
  assert.deepEqual([state.elapsed, state.traveled, state.peakSpeed], [0, 0, 0]);
});

test('braking estimate agrees with simulated stopping distance to one time step', () => {
  const { state, step, getTelemetry } = createFlight();
  state.velocity.z = -136;
  const expected = getTelemetry().brakingDistance;
  for (let i = 0; i < 250; i++) step(dt, { brake: true });
  assert.equal(state.velocity.length(), 0);
  assert.ok(Math.abs(expected - state.traveled) <= dt * 136);
});

test('only forward crossings count, and docking freezes the flight log', () => {
  const { state, step } = createFlight();
  const [outer, inner, berth] = FLIGHT_WAYPOINTS;
  state.position.copy(outer.position);
  state.position.z -= .05;
  state.velocity.z = 20;
  step(dt);
  assert.equal(state.missionStage, 0);
  for (const gate of [outer, inner]) {
    state.position.copy(gate.position);
    state.position.z += .05;
    state.velocity.z = -20;
    step(dt);
  }
  assert.equal(state.missionStage, 2);
  state.position.copy(berth.position);
  state.velocity.z = -5;
  step(dt);
  assert.ok(state.docked);
  const elapsed = state.elapsed;
  const traveled = state.traveled;
  step(dt);
  assert.deepEqual([state.elapsed, state.traveled], [elapsed, traveled]);
});

test('reject capture for excess speed or roll and report the cause', () => {
  for (const [speed, roll, reason] of [[6, 0, 'brake'], [4, 13, 'align']]) {
    const { state, step, getTelemetry } = createFlight();
    state.missionStage = 2;
    state.position.copy(FLIGHT_WAYPOINTS[2].position);
    state.orientation.setFromAxisAngle(new Vector3(0, 0, 1), roll * Math.PI / 180);
    state.velocity.z = -speed;
    step(dt);
    assert.equal(state.docked, false);
    assert.equal(getTelemetry().warningKey, 'warning.' + reason);
  }
});

test('moving traffic can hit a stationary player at relative speed', () => {
  const { state, step, getTelemetry } = createFlight();
  const scout = { position: new Vector3(70, 0, 0), velocity: new Vector3(-80, 0, 0), radius: 7 };
  step(dt, {}, [scout]);
  assert.equal(getTelemetry().warningKey, 'warning.collision');
  scout.position.x = 14.6;
  step(dt, {}, [scout]);
  assert.ok(state.crashed);
  assert.equal(state.impactSpeed, 80);
  assert.equal(state.traveled, 0);
});
