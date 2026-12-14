import { MathUtils } from 'three';

const flightKeys = new Set([
  'KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyQ', 'KeyE', 'KeyC', 'KeyX', 'Space',
  'ShiftLeft', 'ShiftRight', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
]);

export function createInput() {
  const keys = new Set();
  const touchKeyByPointer = new Map();
  const coarse = matchMedia('(pointer: coarse)');
  const touchControls = document.querySelector('#touch-controls');
  const stick = document.querySelector('#touch-steer');
  const stickHandle = stick.querySelector('i');
  const clamp = (value) => MathUtils.clamp(value, -1, 1);
  let mousePitch = 0;
  let mouseYaw = 0;
  let touchPitch = 0;
  let touchYaw = 0;
  let stickPointer = null;
  let active = false;

  function clear() {
    keys.clear();
    touchKeyByPointer.clear();
    for (const button of touchControls.querySelectorAll('button.active')) {
      button.classList.remove('active');
    }
    mousePitch = 0;
    mouseYaw = 0;
    touchPitch = 0;
    touchYaw = 0;
    stickPointer = null;
    stickHandle.style.transform = 'translate(-50%, -50%)';
  }

  window.addEventListener('keydown', (event) => {
    if (active && !event.metaKey && !event.altKey && !event.ctrlKey && flightKeys.has(event.code)) {
      const keyboardActivation = event.code === 'Space' && event.target instanceof HTMLButtonElement
        && event.target.matches(':focus-visible');
      if (keyboardActivation) return;
      event.preventDefault();
      keys.add(event.code);
    }
  });
  window.addEventListener('keyup', (event) => keys.delete(event.code));
  window.addEventListener('blur', clear);

  document.addEventListener('mousemove', (event) => {
    if (!active || !document.pointerLockElement) return;
    mouseYaw = clamp(mouseYaw - event.movementX * .031);
    mousePitch = clamp(mousePitch - event.movementY * .031);
  });

  for (const button of touchControls.querySelectorAll('[data-hold]')) {
    button.addEventListener('pointerdown', (event) => {
      if (!active) return;
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      touchKeyByPointer.set(event.pointerId, button.dataset.hold);
      button.classList.add('active');
    });
    function stopHold(event) {
      touchKeyByPointer.delete(event.pointerId);
      button.classList.remove('active');
    }
    button.addEventListener('pointerup', stopHold);
    button.addEventListener('pointercancel', stopHold);
    button.addEventListener('lostpointercapture', stopHold);
  }

  function moveStick(event) {
    if (event.pointerId !== stickPointer) return;
    const box = stick.getBoundingClientRect();
    const x = event.clientX - (box.left + box.width / 2);
    const y = event.clientY - (box.top + box.height / 2);
    const distance = Math.hypot(x, y);
    const scale = Math.max(34, distance);
    touchPitch = -y / scale;
    touchYaw = -x / scale;
    stickHandle.style.transform = `translate(calc(-50% + ${x * 34 / scale}px), calc(-50% + ${y * 34 / scale}px))`;
  }
  stick.addEventListener('pointerdown', (event) => {
    if (!active || stickPointer !== null) return;
    event.preventDefault();
    stickPointer = event.pointerId;
    stick.setPointerCapture(event.pointerId);
    moveStick(event);
  });
  stick.addEventListener('pointermove', moveStick);
  function releaseStick(event) {
    if (event.pointerId !== stickPointer) return;
    stickPointer = null;
    touchPitch = 0;
    touchYaw = 0;
    stickHandle.style.transform = 'translate(-50%, -50%)';
  }
  stick.addEventListener('pointerup', releaseStick);
  stick.addEventListener('pointercancel', releaseStick);
  stick.addEventListener('lostpointercapture', releaseStick);

  const down = (code) => keys.has(code) || Array.from(touchKeyByPointer.values()).includes(code);
  const axis = (positive, negative) => Number(down(positive)) - Number(down(negative));

  function sample(dt, precision) {
    const input = {
      thrust: axis('KeyW', 'KeyS'),
      strafe: axis('KeyD', 'KeyA'),
      vertical: axis('Space', 'KeyC'),
      pitch: clamp(axis('ArrowUp', 'ArrowDown') + mousePitch + touchPitch),
      yaw: clamp(axis('ArrowLeft', 'ArrowRight') + mouseYaw + touchYaw),
      roll: axis('KeyQ', 'KeyE'),
      boost: down('ShiftLeft') || down('ShiftRight'),
      brake: down('KeyX'),
      precision,
    };
    const damping = Math.exp(-dt * 19);
    mousePitch *= damping;
    mouseYaw *= damping;
    return input;
  }

  function setActive(value) {
    active = value;
    clear();
    touchControls.hidden = !(coarse.matches && active);
    if (!active && document.pointerLockElement) document.exitPointerLock();
  }
  coarse.addEventListener('change', () => { touchControls.hidden = !(coarse.matches && active); });
  return { sample, setActive, clear };
}
