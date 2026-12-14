import { MathUtils, Quaternion, Vector3 } from 'three';

const stages = ['target.outer', 'target.inner', 'target.berth'];

function rangeText(distance) {
  return distance >= 1000
    ? { value: (distance / 1000).toFixed(2), unit: 'km' }
    : { value: distance < 20 ? distance.toFixed(1) : Math.round(distance).toString(), unit: 'm' };
}

export function createHud(t, fleet) {
  const get = (id) => document.getElementById(id);
  const navRange = get('range');
  const formationName = get('formation-name');
  const formationKeys = ['wing.screen', 'wing.delta', 'wing.split'];
  const navUnit = get('range-unit');
  const navRangeLabel = get('range-label');
  const navClosing = get('closing');
  const assist = get('assist-button');
  const precisionButton = get('precision-button');
  const speed = get('speed');
  const speedFill = get('speed-fill');
  const propulsion = get('propulsion');
  const route = get('route-marker');
  const targetName = get('target-name');
  const targetDistance = get('target-distance');
  const reticle = get('flight-reticle');
  const velocityVector = get('velocity-vector');
  const progress = get('mission-progress');
  const rows = [...progress.children];
  const note = get('mission-note');
  const radar = get('radar');
  const radarTitle = get('radar-title');
  const radarCode = get('radar-code');
  const radarFrame = get('radar-frame');
  const radarDirection = get('radar-direction');
  const radarContext = radar.getContext('2d');
  const flightAlert = get('flight-alert');
  const commsMessage = get('comms-message');
  const inverse = new Quaternion();
  const local = new Vector3();
  const cameraSpace = new Vector3();
  const projection = new Vector3();
  const headingPoint = new Vector3();
  const contactOffset = new Vector3();
  let lastStage = null;
  let lastMode;

  function setText(element, content) {
    if (element.textContent !== content) element.textContent = content;
  }

  function drawDockingScope(telemetry) {
    const pen = radarContext;
    if (!pen) return;
    const width = radar.width;
    const height = radar.height;
    const pixelsPerMeter = 4;
    pen.clearRect(0, 0, width, height);
    pen.save();
    pen.translate(width / 2, height / 2);
    pen.lineWidth = 1.4;
    pen.strokeStyle = '#7896b061';
    pen.beginPath();
    pen.moveTo(-148, 0);
    pen.lineTo(148, 0);
    pen.moveTo(0, -89);
    pen.lineTo(0, 89);
    pen.stroke();
    for (const radius of [20, 10, 3.25]) {
      pen.strokeStyle = radius < 4 ? '#9df1e5cc' : '#7896b067';
      pen.beginPath();
      pen.arc(0, 0, radius * pixelsPerMeter, 0, Math.PI * 2);
      pen.stroke();
    }
    const x = MathUtils.clamp(telemetry.dockOffsetX * pixelsPerMeter, -154, 154);
    const y = MathUtils.clamp(-telemetry.dockOffsetY * pixelsPerMeter, -87, 87);
    pen.strokeStyle = telemetry.dockingReady ? '#9df1e5' : '#ffc185';
    pen.lineWidth = 2;
    pen.strokeRect(x - 5, y - 5, 10, 10);
    pen.restore();
    setText(radarTitle, t('radar.docking'));
    setText(radarCode, 'DCK');
    setText(radarFrame, t('radar.axis'));
    setText(radarDirection, t('radar.offset', { offset: telemetry.corridorOffset.toFixed(1) }));
  }

  function drawRadar(state, telemetry, time) {
    const pen = radarContext;
    if (!pen) return;
    const width = radar.width;
    const height = radar.height;
    const centerX = width * .5;
    const centerY = height * .5;
    pen.clearRect(0, 0, width, height);
    pen.save();
    pen.translate(centerX, centerY);
    pen.lineWidth = 1.35;
    for (let ring = 1; ring <= 3; ring++) {
      pen.strokeStyle = ring === 3 ? '#85acc667' : '#7896b04b';
      pen.beginPath();
      pen.ellipse(0, 0, ring * 57, ring * 28, 0, 0, Math.PI * 2);
      pen.stroke();
    }
    pen.strokeStyle = '#7896b04b';
    pen.beginPath();
    pen.moveTo(-171, 0);
    pen.lineTo(171, 0);
    pen.moveTo(0, -84);
    pen.lineTo(0, 84);
    pen.moveTo(-121, -59);
    pen.lineTo(121, 59);
    pen.moveTo(121, -59);
    pen.lineTo(-121, 59);
    pen.stroke();
    pen.save();
    pen.scale(2.03, 1);
    pen.fillStyle = '#73d1c41a';
    pen.beginPath();
    pen.moveTo(0, 0);
    const angle = time * .8;
    pen.arc(0, 0, 83, angle - .28, angle);
    pen.closePath();
    pen.fill();
    pen.restore();

    inverse.copy(state.orientation).invert();
    local.copy(telemetry.target).sub(state.position).applyQuaternion(inverse);
    pen.fillStyle = '#99dcf2bc';
    for (const contact of fleet.contacts) {
      contactOffset.copy(contact).sub(state.position).applyQuaternion(inverse);
      const distance = Math.hypot(contactOffset.x, contactOffset.z);
      if (distance > 2200) continue;
      const factor = 83 / (distance + 660);
      const px = contactOffset.x * factor * 2.03;
      const py = contactOffset.z * factor;
      pen.fillRect(px - 1.75, py - 1.75, 3.5, 3.5);
    }
    const planeDistance = Math.hypot(local.x, local.z);
    const scale = planeDistance > .001 ? 83 / (planeDistance + 14) : 0;
    const x = local.x * scale * 2.03;
    const y = local.z * scale;
    const elev = MathUtils.clamp(local.y / Math.max(planeDistance, 1), -.75, .75) * 28;
    if (!state.docked) {
      pen.strokeStyle = '#ffc18594';
      pen.beginPath();
      pen.moveTo(x, y);
      pen.lineTo(x, y - elev);
      pen.stroke();
      pen.fillStyle = '#ffc185';
      pen.beginPath();
      pen.moveTo(x, y - elev - 5);
      pen.lineTo(x + 5, y - elev);
      pen.lineTo(x, y - elev + 5);
      pen.lineTo(x - 5, y - elev);
      pen.closePath();
      pen.fill();
    }
    pen.strokeStyle = '#9df1e5';
    pen.fillStyle = '#b6f8eb';
    pen.beginPath();
    pen.moveTo(0, -7);
    pen.lineTo(5, 5);
    pen.lineTo(0, 2);
    pen.lineTo(-5, 5);
    pen.closePath();
    pen.fill();
    pen.restore();
    const directions = [t(local.z > 0 ? 'radar.behind' : 'radar.ahead')];
    if (Math.abs(local.x) > Math.abs(local.z) * .035) directions.push(t(local.x < 0 ? 'radar.left' : 'radar.right'));
    if (Math.abs(local.y) > Math.max(planeDistance * .035, .6)) directions.push(t(local.y > 0 ? 'radar.above' : 'radar.below'));
    setText(radarTitle, t('radar.heading'));
    setText(radarCode, 'RDR');
    setText(radarFrame, t('radar.frame'));
    setText(radarDirection, state.docked ? t('radar.docked') : directions.join(' · '));
  }

  function update(state, telemetry, mode, precision, time) {
    setText(formationName, t(formationKeys[fleet.wing.formation]));
    const elapsed = Math.floor(state.elapsed + 1e-7);
    setText(get('elapsed-caption'), t('elapsed'));
    setText(get('elapsed'), String(Math.floor(elapsed / 60)).padStart(2, '0') + ':' + String(elapsed % 60).padStart(2, '0'));
    setText(get('traveled-caption'), t('traveled'));
    setText(get('traveled'), state.traveled < 1000 ? Math.floor(state.traveled) + ' m' : (state.traveled / 1000).toFixed(2) + ' km');
    setText(get('peak-caption'), t('peak'));
    setText(get('peak'), Math.round(state.peakSpeed) + ' m/s');
    const stop = get('stop-distance');
    stop.hidden = mode !== 'flying' || telemetry.speed < 10;
    setText(stop, t('stopping', { meters: Math.ceil(telemetry.brakingDistance) }));
    stop.classList.toggle('caution', telemetry.closingSpeed > 0 && telemetry.brakingDistance >= telemetry.distance);
    const free = state.mode === 'free';
    const stage = state.missionStage;
    const range = rangeText(telemetry.distance);
    setText(navRange, range.value);
    setText(navUnit, range.unit);
    setText(navRangeLabel, t(state.docked ? 'nav.berthCenter' : free ? 'nav.berth' : 'nav.marker'));
    const closing = Math.abs(telemetry.closingSpeed) < .05 ? '0.0' : telemetry.closingSpeed.toFixed(1);
    if (navClosing.firstChild?.nodeValue !== `${closing} `) {
      navClosing.firstChild.nodeValue = `${closing} `;
    }
    assist.setAttribute('aria-pressed', String(state.assist));
    precisionButton.setAttribute('aria-pressed', String(precision));
    setText(assist, t(state.assist ? 'nav.on' : 'nav.off'));
    setText(precisionButton, t(precision ? 'nav.precision' : 'nav.cruise'));
    setText(speed, telemetry.speed < 10 && mode === 'flying' && precision
      ? telemetry.speed.toFixed(1) : Math.round(telemetry.speed).toString().padStart(3, '0'));
    speedFill.style.transform = `scaleX(${Math.min(telemetry.speed / (precision ? 5 : 285), 1)})`;
    const systemState = state.boost ? 'propulsion.boost' : state.brake ? 'propulsion.brake'
      : state.throttle > 0 ? 'propulsion.thrust' : state.throttle < 0 ? 'propulsion.reverse'
        : mode === 'flying' ? 'propulsion.coast' : state.docked ? 'propulsion.locked' : 'propulsion.standby';
    setText(propulsion, t(systemState));

    const label = free ? t('target.berth') : stages[stage] ? t(stages[stage]) : 'K-07';
    setText(targetName, label);
    setText(targetDistance, `${range.value} ${range.unit}`);
    setText(note, t(mode === 'ready' ? 'objective.ready' : telemetry.objectiveKey));
    setText(get('mission-title'), t(free ? 'mission.free' : 'mission.title'));
    setText(get('mission-kind'), t(free ? 'mission.openSpace' : 'mission.kind'));
    progress.hidden = free;
    if (lastStage !== stage || lastMode !== state.mode) {
      rows.forEach((row, index) => {
        row.classList.toggle('current', index === stage);
        row.classList.toggle('done', index < stage);
        if (index === stage) row.setAttribute('aria-current', 'step');
        else row.removeAttribute('aria-current');
      });
      lastStage = stage;
      lastMode = state.mode;
    }
    setText(commsMessage, t(free ? 'radio.free' : `radio.${stage}`));
    setText(get('comms-station'), t(free ? 'radio.ship' : 'radio.station'));
    get('ready-actions').hidden = mode !== 'ready';
    get('comms').hidden = mode !== 'flying';
    const limits = get('approach-data');
    limits.hidden = mode !== 'flying' || free || stage !== 2;
    const speedLimit = get('speed-limit');
    setText(speedLimit, t('limits.speed', { limit: telemetry.dockSpeedLimit }));
    speedLimit.classList.toggle('over', telemetry.speed > telemetry.dockSpeedLimit);
    const angleLimit = get('angle-limit');
    setText(angleLimit, t('limits.angle', {
      angle: telemetry.alignment.toFixed(1), limit: telemetry.dockAlignmentLimit,
    }));
    angleLimit.classList.toggle('over', telemetry.alignment > telemetry.dockAlignmentLimit);
    const finalApproach = !free && stage === 2 && telemetry.distance < 145;
    let alert = t(telemetry.warningKey);
    if (!alert && finalApproach) {
      const status = [
        t('radar.offset', { offset: telemetry.corridorOffset.toFixed(1) }),
      ];
      if (telemetry.dockingReady && telemetry.corridorOffset <= 3.25) status.push(t('radar.clear'));
      alert = status.join(' · ');
    }
    flightAlert.hidden = mode !== 'flying' || !alert;
    setText(flightAlert, alert);
    flightAlert.classList.toggle('nominal', !telemetry.warningKey);
    if (finalApproach) drawDockingScope(telemetry);
    else drawRadar(state, telemetry, time);
  }

  function inView(point, camera) {
    projection.copy(point).project(camera);
    return Math.abs(projection.z) < 1 && Math.abs(projection.x) < .94 && Math.abs(projection.y) < .90;
  }

  function place(element, x, y, width, height) {
    element.style.left = `${(x + 1) * width * .5}px`;
    element.style.top = `${(1 - y) * height * .5}px`;
  }

  function updateProjections(state, telemetry, camera, mode, width, height, observing) {
    const showRoute = mode === 'flying' && !state.docked;
    route.hidden = !showRoute;
    reticle.hidden = true;
    velocityVector.hidden = true;
    if (!showRoute) return;
    cameraSpace.copy(telemetry.target).applyMatrix4(camera.matrixWorldInverse);
    const visible = inView(telemetry.target, camera) && cameraSpace.z < 0;
    let x = projection.x;
    let y = projection.y;
    if (!visible) {
      x = cameraSpace.x / camera.aspect;
      y = cameraSpace.y;
      if (cameraSpace.z > 0 && Math.abs(x) + Math.abs(y) < 4) x = 1;
      const scale = Math.max(Math.abs(x) / .82, Math.abs(y) / .64, 1e-9);
      x /= scale;
      y /= scale;
      route.style.setProperty('--direction', `${Math.atan2(-y, x) + Math.PI / 4}rad`);
    }
    route.classList.toggle('offscreen', !visible);
    route.classList.toggle('flip', x > .58);
    place(route, x, y, width, height);

    if (mode !== 'flying' || observing) return;
    headingPoint.set(0, 0, -10000).applyQuaternion(state.orientation).add(state.position);
    if (inView(headingPoint, camera)) {
      place(reticle, projection.x, projection.y, width, height);
      reticle.hidden = false;
    }

    if (telemetry.speed > 2) {
      headingPoint.copy(state.velocity).setLength(10000).add(state.position);
      if (inView(headingPoint, camera)) {
        place(velocityVector, projection.x, projection.y, width, height);
        velocityVector.hidden = false;
      }
    }
  }

  return { update, updateProjections };
}
