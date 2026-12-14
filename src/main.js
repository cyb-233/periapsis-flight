import * as THREE from 'three';
import { createFlight, FLIGHT_WAYPOINTS } from './flight.js';
import { createShip, createStation } from './models.js';
import { createWorld, SUN_DIRECTION } from './world.js';
import { createFleet } from './fleet.js';
import { createFlybyCamera, flybyDuration } from './flyby.js';
import { createOptics, createOrbitalLight } from './optics.js';
import { createInput } from './input.js';
import { createHud } from './hud.js';
import { createAudio } from './audio.js';
import { createLocale } from './locale.js';
import './style.css';

const get = (id) => document.getElementById(id);
const simulator = get('simulator');
const viewport = get('viewport');
const help = get('controls');
const result = get('flight-result');
const languageButton = get('language');
const soundButton = get('sound');
const { t } = createLocale(languageButton);
const download = get('offline');
if (import.meta.env.PROD && /^https?:$/.test(location.protocol)) {
  if (document.querySelector('meta[name="standalone"]')) download.href = location.href;
  download.hidden = false;
}

function updateSoundLabel() {
  soundButton.textContent = t(soundButton.getAttribute('aria-pressed') === 'true' ? 'sound.on' : 'sound.off');
}

languageButton.addEventListener('click', updateSoundLabel);
updateSoundLabel();
simulator.hidden = false;

function createFlightScene(renderer) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x03050a);
  const optics = createOptics(renderer, SUN_DIRECTION);
  scene.environment = createOrbitalLight();
  scene.environmentIntensity = .88;
  scene.add(new THREE.HemisphereLight(0xb5c8ee, 0x60799b, .59));
  const sun = new THREE.DirectionalLight(0xffe0be, 3.28);
  sun.position.copy(SUN_DIRECTION).multiplyScalar(100);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.normalBias = .015;
  sun.shadow.bias = -.00034;
  Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 81, far: 121 });
  sun.shadow.camera.updateProjectionMatrix();
  scene.add(sun, sun.target);
  const bounce = new THREE.DirectionalLight(0x9fc5ff, .78);
  bounce.position.set(3.2, 2.7, 2.9);
  scene.add(bounce);

  const world = createWorld(scene);
  const station = createStation();
  const ship = createShip();
  const scenery = [...world.obstacles, ...station.obstacles];
  const fleet = createFleet(scene, scenery);
  const obstacles = [...scenery, ...fleet.obstacles];
  const flybyCamera = createFlybyCamera();
  scene.add(station.object, ship.object);
  const engineLight = new THREE.PointLight(0x389fff, 0, 17, 2);
  engineLight.position.set(0, -.18, 7.4);
  ship.object.add(engineLight);

  const gates = FLIGHT_WAYPOINTS.slice(0, 2).map(({ position, radius }, index) => {
    const vertices = [];
    const subdivisions = 72;
    const outer = radius * 1.003;
    for (let i = 0; i < subdivisions; i++) {
      const start = i * 2 * Math.PI / subdivisions;
      const end = (i + .62) * 2 * Math.PI / subdivisions;
      vertices.push(outer * Math.cos(start), outer * Math.sin(start), 0,
        outer * Math.cos(end), outer * Math.sin(end), 0);
      if (i % 9 === 0) {
        vertices.push(outer * Math.cos(start), outer * Math.sin(start), 0,
          (outer - 2.4) * Math.cos(start), (outer - 2.4) * Math.sin(start), 0);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    const material = new THREE.LineBasicMaterial({
      color: index ? 0xb5e0e3 : 0xffc083,
      transparent: true, opacity: .67, depthWrite: false, toneMapped: false,
    });
    const gate = new THREE.LineSegments(geo, material);
    gate.position.copy(position);
    scene.add(gate);
    return gate;
  });

  const camera = new THREE.PerspectiveCamera(54, 1, .35, 90000);
  const cameraViews = [
    { label: 'camera.chase', position: new THREE.Vector3(0, 7.4, 25.5), target: new THREE.Vector3(0, .65, -19), fov: 54 },
    { label: 'camera.close', position: new THREE.Vector3(4.2, 5.4, 15.6), target: new THREE.Vector3(.4, .7, -13), fov: 60 },
    { label: 'camera.fleet', position: new THREE.Vector3(-9, 18, 47), target: new THREE.Vector3(1, -.4, -52), fov: 64 },
    { label: 'camera.side', position: new THREE.Vector3(18, 8.8, 15), target: new THREE.Vector3(0, .1, -9), fov: 53 },
  ];
  const motionReduced = matchMedia('(prefers-reduced-motion: reduce)');
  const cameraRotation = new THREE.Quaternion();
  const orbit = new THREE.Spherical();
  let pointer = null;
  let orbiting = false;
  let orbitZoom = 1;
  let previousX = 0;
  let previousY = 0;
  const canvas = renderer.domElement;

  function releaseOrbit() {
    if (orbiting) cameraSettled = false;
    orbiting = false;
    pointer = null;
    orbitZoom = 1;
  }

  canvas.addEventListener('pointerdown', (event) => {
    if (document.pointerLockElement || pointer !== null) return;
    if (!simulator.classList.contains('clean') && simulator.dataset.mode !== 'ready') return;
    if (event.button !== 0 || help.open) return;
    pointer = event.pointerId;
    canvas.setPointerCapture(pointer);
    previousX = event.clientX;
    previousY = event.clientY;
  });
  canvas.addEventListener('pointermove', (event) => {
    if (pointer !== event.pointerId) return;
    if (!orbiting) {
      if (Math.hypot(event.clientX - previousX, event.clientY - previousY) < 2) return;
      orbit.setFromVector3(localCameraOffset);
      orbit.radius /= orbitZoom;
      orbiting = true;
    }
    orbit.theta -= (event.clientX - previousX) * .006;
    orbit.phi = THREE.MathUtils.clamp(orbit.phi - (event.clientY - previousY) * .006, .08, Math.PI - .08);
    previousX = event.clientX;
    previousY = event.clientY;
  });
  canvas.addEventListener('lostpointercapture', () => { pointer = null; });
  canvas.addEventListener('wheel', (event) => {
    if (help.open || (!simulator.classList.contains('clean') && simulator.dataset.mode !== 'ready')) return;
    if (event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    orbitZoom = THREE.MathUtils.clamp(orbitZoom * Math.exp(event.deltaY * .0014), .82, 3.25);
  }, { passive: false });
  canvas.addEventListener('dblclick', releaseOrbit);
  const ideal = new THREE.Vector3();
  const cameraTarget = new THREE.Vector3();
  const cameraUp = new THREE.Vector3();
  const localCameraOffset = new THREE.Vector3();
  const localLookOffset = new THREE.Vector3();
  const followOffset = new THREE.Vector3();
  const followTarget = new THREE.Vector3();
  const cameraDirection = new THREE.Vector3();
  const obstacleOffset = new THREE.Vector3();
  let viewIndex = 0;
  let width = 1;
  let height = 1;
  let cameraSettled = false;
  let cameraReach = 0;
  let resolutionScale = 1;
  let measuredFrames = 0;
  let frameSeconds = 0;

  function resize() {
    width = viewport.clientWidth;
    height = viewport.clientHeight;
    camera.aspect = width / Math.max(1, height);
    camera.updateProjectionMatrix();
    const pixelCap = Math.sqrt(2700000 / Math.max(1, width * height));
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.65, pixelCap) * resolutionScale);
    renderer.setSize(width, height, false);
    optics.resize();
  }

  // Use a long sample to avoid reacting to a single slow shader compilation.
  function tuneResolution(dt) {
    frameSeconds += dt;
    if (++measuredFrames < 100) return;
    const next = frameSeconds > 3.6 ? Math.max(.72, resolutionScale - .14)
      : frameSeconds < 1.95 ? Math.min(1, resolutionScale + .07) : resolutionScale;
    measuredFrames = 0;
    frameSeconds = 0;
    if (Math.abs(next - resolutionScale) < .01) return;
    resolutionScale = next;
    resize();
  }

  function resetCamera(resetFormation = true, launching = false) {
    if (!launching || orbiting) cameraSettled = false;
    releaseOrbit();
    fleet.wing.reset(resetFormation);
  }

  function nextCamera() {
    releaseOrbit();
    viewIndex = (viewIndex + 1) % cameraViews.length;
    updateCameraLabel();
  }

  function updateCameraLabel() {
    get('camera-label').textContent = t(cameraViews[viewIndex].label);
  }

  function placeCamera(origin, smoothing) {
    cameraDirection.copy(ideal).sub(origin);
    const fullReach = cameraDirection.length();
    cameraDirection.divideScalar(fullReach);
    let safeReach = fullReach;
    for (const { position, radius } of obstacles) {
      obstacleOffset.copy(position).sub(origin);
      const centerDistance = obstacleOffset.dot(cameraDirection);
      if (centerDistance < 0 || centerDistance - radius > safeReach) continue;
      const clearance = radius + 1.0;
      const missSquared = obstacleOffset.lengthSq() - centerDistance * centerDistance;
      if (missSquared >= clearance * clearance) continue;
      const contact = centerDistance - Math.sqrt(clearance * clearance - missSquared);
      safeReach = Math.min(safeReach, Math.max(7.9, contact));
    }
    cameraReach = Math.min(safeReach, THREE.MathUtils.lerp(cameraReach, safeReach, smoothing));
    camera.position.copy(origin).addScaledVector(cameraDirection, cameraReach);
  }

  function render(state, dt, time, mode) {
    if (dt > 0) tuneResolution(dt);
    world.update(time, motionReduced.matches ? null : state.velocity, renderer.getPixelRatio());
    station.update(dt, time);
    fleet.update(state, dt, time);
    sun.target.position.copy(state.position);
    sun.position.copy(state.position).addScaledVector(SUN_DIRECTION, 100);
    ship.object.position.copy(state.position);
    ship.object.quaternion.copy(state.orientation);
    ship.update({ ...state, dt, time });
    const engineEnergy = state.throttle > 0 ? .42 + state.throttle * .58 : .09;
    engineLight.intensity = engineEnergy * (state.boost ? 54 : 23);
    const guided = mode === 'flying' && state.mode === 'mission' && !simulator.classList.contains('clean');
    gates.forEach((gate, index) => {
      gate.visible = guided && state.missionStage === index;
      gate.material.opacity = .64 + Math.sin(time * 2.6) * .09;
    });
    if (mode === 'flyby') {
      flybyCamera(camera, time, fleet.patrolLeader);
      optics.draw(scene, camera, time);
      return;
    }

    const view = cameraViews[viewIndex];
    const smoothing = cameraSettled ? 1 - Math.exp(-7.4 * dt) : 1;
    cameraRotation.slerp(state.orientation, smoothing);
    const cruise = state.velocity.length();
    localCameraOffset.copy(view.position);
    localLookOffset.copy(view.target);
    const portraitFov = 1 - THREE.MathUtils.smoothstep(camera.aspect, .4, .95);
    const aspectOffset = Math.max(0, 1.15 - camera.aspect) * 8;
    localCameraOffset.z += aspectOffset + Math.min(cruise, 285) * .013;
    if (mode === 'ready' && viewIndex === 0) {
      const drift = motionReduced.matches ? 0 : time;
      const landscape = THREE.MathUtils.smoothstep(camera.aspect, .64, 1.3);
      localCameraOffset.set(
        -(5.2 + Math.sin(drift * .114) * 1.45) * landscape,
        8.8 + Math.sin(drift * .163) * .65,
        25.6 + aspectOffset,
      );
      localLookOffset.set(.7 * landscape, -.8 - portraitFov * 4, -46);
    }
    if (orbiting) {
      localCameraOffset.setFromSpherical(orbit);
      localLookOffset.set(0, 0, 0);
    }
    localCameraOffset.multiplyScalar(orbitZoom);
    const cameraBlend = cameraSettled && !motionReduced.matches ? 1 - Math.exp(-(orbiting ? 16 : 6) * dt) : 1;
    followOffset.lerp(localCameraOffset, cameraBlend);
    followTarget.lerp(localLookOffset, cameraBlend);
    ideal.copy(followOffset).applyQuaternion(cameraRotation).add(state.position);
    cameraTarget.copy(followTarget).applyQuaternion(cameraRotation).add(state.position);
    cameraUp.set(0, 1, 0).applyQuaternion(cameraRotation);
    placeCamera(state.position, smoothing);
    camera.up.copy(cameraUp);
    camera.lookAt(cameraTarget);
    const fov = view.fov + portraitFov * 31 + (state.boost ? 4.5 : 0);
    if (Math.abs(fov - camera.fov) > .015) {
      camera.fov = THREE.MathUtils.lerp(camera.fov, fov, cameraSettled ? 1 - Math.exp(-4 * dt) : 1);
      camera.updateProjectionMatrix();
    }
    cameraSettled = true;
    optics.draw(scene, camera, time);
  }

  resize();
  window.addEventListener('resize', resize);
  return {
    camera, render, nextCamera, resetCamera, releaseOrbit, updateCameraLabel, world, fleet,
    dimensions: () => ({ width, height, observing: viewIndex === 3 || orbiting }),
    obstacles,
  };
}

async function boot() {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  } catch {
    get('graphics-error').hidden = false;
    get('start').disabled = true;
    get('free-start').disabled = true;
    return;
  }

  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.13;
  viewport.append(renderer.domElement);
  const scene = createFlightScene(renderer);
  const flight = createFlight();
  const input = createInput();
  const hud = createHud(t, scene.fleet);
  const audio = createAudio();
  const physicsStep = 1 / 120;
  let mode = 'ready';
  let tourTime = 0;
  let precision = false;
  let time = 0;
  let previous = performance.now();
  let accumulator = 0;
  let hudTime = 1;
  let previousStage = 0;
  let restoreFocus;
  let focusRequest = 0;
  let contextLost = false;

  function setMode(newMode) {
    mode = newMode;
    simulator.dataset.mode = mode;
    if (mode !== 'flying' && simulator.classList.contains('clean')) toggleHud();
    input.setActive(mode === 'flying');
    if (mode !== 'result') result.hidden = true;
  }

  function clearFocusRequest() {
    if (focusRequest) cancelAnimationFrame(focusRequest);
    focusRequest = 0;
  }

  function start(kind) {
    const startingFromMenu = mode === 'ready';
    clearFocusRequest();
    if (help.open) help.close();
    flight.reset(kind);
    scene.resetCamera(!startingFromMenu, startingFromMenu);
    precision = false;
    accumulator = 0;
    previousStage = 0;
    setMode('flying');
    audio.cue('launch');
  }

  function mainMenu() {
    clearFocusRequest();
    if (help.open) help.close();
    flight.reset('mission');
    scene.resetCamera();
    precision = false;
    setMode('ready');
    focusRequest = requestAnimationFrame(() => get('start').focus({ preventScroll: true }));
  }

  function showHelp() {
    if (help.open || mode === 'result' || mode === 'flyby') return;
    restoreFocus = document.activeElement;
    input.setActive(false);
    get('dialog-title').textContent = t(mode === 'flying' ? 'help.paused' : 'help.title');
    get('close-controls-label').textContent = t(mode === 'flying' ? 'help.resume' : 'help.back');
    get('reset').hidden = mode !== 'flying';
    get('home').hidden = mode !== 'flying';
    help.showModal();
  }

  function closeHelp() {
    if (!help.open) return;
    help.close();
    input.setActive(mode === 'flying');
    if (restoreFocus instanceof HTMLElement) restoreFocus.focus({ preventScroll: true });
  }

  function updateResultText() {
    const { state } = flight;
    const docked = state.docked;
    get('result-title').textContent = t(docked ? 'result.docked' : 'result.impact');
    get('result-copy').textContent = docked
      ? t('result.dockedDescription')
      : t('result.impactDescription', { object: t(state.impactObjectKey || 'object.unknown') });
    const seconds = Math.floor(state.elapsed + 1e-7);
    const duration = t('result.duration', {
      minutes: Math.floor(seconds / 60),
      seconds: String(seconds % 60).padStart(2, '0'),
    });
    const totals = t('result.totals', {
      distance: Math.round(state.traveled), peak: state.peakSpeed.toFixed(1),
    });
    get('totals').textContent = state.mode === 'mission'
      ? totals + ' · ' + t('result.gates', { count: Math.min(2, state.missionStage) })
      : totals;
    get('result-stats').textContent = docked
      ? t('result.successStats', { duration })
      : t('result.impactStats', { speed: state.impactSpeed.toFixed(1), duration });
  }

  function endFlight() {
    setMode('result');
    audio.cue(flight.state.docked ? 'docked' : 'impact');
    updateResultText();
    result.hidden = false;
    focusRequest = requestAnimationFrame(() => get('retry').focus({ preventScroll: true }));
  }

  get('start').addEventListener('click', () => start('mission'));
  get('free-start').addEventListener('click', () => start('free'));
  function toggleFlyby() {
    if (mode === 'ready') {
      if (get('flyby').disabled) return;
      tourTime = 0;
      scene.resetCamera(false);
      setMode('flyby');
      get('exit-flyby').focus({ preventScroll: true });
    } else if (mode === 'flyby') {
      scene.resetCamera(false);
      setMode('ready');
      refreshLocalizedUi();
      get('flyby').focus({ preventScroll: true });
    }
  }
  get('flyby').addEventListener('click', toggleFlyby);
  get('exit-flyby').addEventListener('click', toggleFlyby);
  get('retry').addEventListener('click', () => start(flight.state.mode));
  get('reset').addEventListener('click', () => start(flight.state.mode));
  get('home').addEventListener('click', mainMenu);
  get('result-home').addEventListener('click', mainMenu);
  get('open-controls').addEventListener('click', showHelp);
  get('close-controls').addEventListener('click', closeHelp);
  get('assist-button').addEventListener('click', () => flight.toggleAssist());
  get('precision-button').addEventListener('click', () => { precision = !precision; });
  soundButton.addEventListener('click', async () => {
    soundButton.disabled = true;
    const enabled = await audio.toggle();
    soundButton.setAttribute('aria-pressed', String(enabled));
    updateSoundLabel();
    soundButton.disabled = false;
  });

  function changeFormation() {
    scene.fleet.wing.cycle();
    refreshLocalizedUi();
  }

  function toggleHud() {
    const clean = simulator.classList.toggle('clean');
    if (document.pointerLockElement) document.exitPointerLock();
    if (!clean) scene.releaseOrbit();
    get('hud-toggle').setAttribute('aria-pressed', String(clean));
  }

  get('formation').addEventListener('click', changeFormation);
  get('camera-switch').addEventListener('click', scene.nextCamera);
  get('hud-toggle').addEventListener('click', toggleHud);

  function refreshLocalizedUi() {
    scene.updateCameraLabel();
    hud.update(flight.state, flight.getTelemetry(), mode, precision, time);
    if (mode === 'result') updateResultText();
  }

  languageButton.addEventListener('click', refreshLocalizedUi);
  refreshLocalizedUi();

  help.addEventListener('cancel', (event) => {
    event.preventDefault();
    closeHelp();
  });
  window.addEventListener('keydown', (event) => {
    if (event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
    if (mode === 'flyby') {
      if (event.code === 'Escape' || event.code === 'KeyT') toggleFlyby();
      return;
    }
    if (!help.open && mode === 'ready' && event.code === 'KeyT') {
      toggleFlyby();
      return;
    }
    if (event.code === 'KeyH' || event.code === 'KeyP') {
      event.preventDefault();
      if (help.open) closeHelp();
      else showHelp();
      return;
    }
    if (help.open || mode === 'result') return;
    if (event.code === 'KeyV') scene.nextCamera();
    if (event.code === 'KeyG') changeFormation();
    if (event.code === 'KeyJ' || (event.code === 'Escape' && simulator.classList.contains('clean'))) toggleHud();
    if (event.code === 'KeyF') flight.toggleAssist();
    if (event.code === 'KeyZ') precision = !precision;
  });
  renderer.domElement.addEventListener('click', async () => {
    if (simulator.classList.contains('clean') || mode !== 'flying' || help.open || !matchMedia('(pointer: fine)').matches) return;
    if (document.pointerLockElement || !renderer.domElement.requestPointerLock) return;
    try {
      await renderer.domElement.requestPointerLock();
    } catch {
      // Arrow-key steering stays available if the browser declines pointer lock.
    }
  });
  renderer.domElement.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    contextLost = true;
    input.setActive(false);
    get('graphics-error').hidden = false;
  });
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    contextLost = false;
    get('graphics-error').hidden = true;
    input.setActive(mode === 'flying' && !help.open);
  });
  function pauseWhenLeaving() {
    input.clear();
    if (mode === 'flying') showHelp();
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pauseWhenLeaving();
  });
  window.addEventListener('blur', pauseWhenLeaving);

  function frame(now) {
    const dt = Math.min(Math.max((now - previous) / 1000, 0), .1);
    previous = now;
    if (contextLost) {
      requestAnimationFrame(frame);
      return;
    }
    const flying = mode === 'flying' && !help.open;
    const settling = mode === 'result' && flight.state.docked;
    if (mode === 'flyby') {
      if (!document.hidden) tourTime += dt;
      if (tourTime >= flybyDuration) toggleFlyby();
    } else if (!help.open) time += dt;
    if (flying || settling) {
      accumulator += dt;
      while (accumulator >= physicsStep) {
        scene.fleet.moveTraffic(time - accumulator);
        flight.step(physicsStep, input.sample(physicsStep, precision), scene.obstacles);
        accumulator -= physicsStep;
      }
      if (flying && (flight.state.docked || flight.state.crashed)) endFlight();
      if (mode === 'flying' && flight.state.missionStage !== previousStage) audio.cue('waypoint');
      previousStage = flight.state.missionStage;
    } else {
      accumulator = 0;
    }

    const telemetry = flight.getTelemetry();
    const { width, height, observing } = scene.dimensions();
    scene.render(flight.state, help.open ? 0 : dt, mode === 'flyby' ? tourTime : time, mode);
    hud.updateProjections(flight.state, telemetry, scene.camera, mode, width, height, observing);
    hudTime += dt;
    if (hudTime > 1 / 20) {
      hud.update(flight.state, telemetry, mode, precision, time);
      audio.update(flight.state, (flying && mode === 'flying') || mode === 'flyby');
      hudTime = 0;
    }
    requestAnimationFrame(frame);
  }

  await scene.world.ready;
  get('start').disabled = false;
  get('free-start').disabled = false;
  get('flyby').disabled = false;
  previous = performance.now();
  requestAnimationFrame(frame);
}

boot().catch((error) => {
  console.error(error);
  get('graphics-error').hidden = false;
  get('start').disabled = true;
  get('free-start').disabled = true;
});
