export function createAudio() {
  let context;
  let master;
  let motor;
  let engineGain;
  let filter;
  let cabin;
  let cabinGain;
  let ventGain;
  let enabled = false;

  function init() {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return false;
    context = new Context();
    master = context.createGain();
    master.gain.value = 0;
    master.connect(context.destination);

    cabin = context.createOscillator();
    cabin.type = 'sine';
    cabin.frequency.value = 43;
    cabinGain = context.createGain();
    cabinGain.gain.value = 0;
    cabin.connect(cabinGain).connect(master);
    cabin.start();

    motor = context.createOscillator();
    motor.type = 'triangle';
    motor.frequency.value = 55;
    engineGain = context.createGain();
    engineGain.gain.value = 0;
    motor.connect(engineGain).connect(master);
    motor.start();

    const length = 2 * context.sampleRate;
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let index = 0; index < length; index++) {
      last = .84 * last + .16 * (Math.random() * 2 - 1);
      data[index] = last;
    }
    const airflow = context.createBufferSource();
    airflow.buffer = buffer;
    airflow.loop = true;
    filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 148;
    ventGain = context.createGain();
    ventGain.gain.value = 0;
    airflow.connect(filter).connect(ventGain).connect(master);
    airflow.start();
    return true;
  }

  async function toggle() {
    try {
      if (!context && !init()) return false;
      if (!enabled) await context.resume();
      enabled = !enabled;
      master.gain.setTargetAtTime(enabled ? .36 : 0, context.currentTime, .07);
    } catch {
      enabled = false;
    }
    return enabled;
  }

  function update(state, inFlight) {
    if (!enabled || !context) return;
    const now = context.currentTime;
    const thrust = inFlight
      ? Math.max(Math.abs(state.throttle), Math.abs(state.strafe) * .35, Math.abs(state.vertical) * .35)
      : 0;
    motor.frequency.setTargetAtTime((state.boost ? 91 : 55) + thrust * 18, now, .13);
    engineGain.gain.setTargetAtTime(thrust * (state.boost ? .21 : .13), now, .13);
    cabinGain.gain.setTargetAtTime(inFlight ? .065 : 0, now, .16);
    filter.frequency.setTargetAtTime(state.brake ? 540 : (state.boost ? 470 : 150 + thrust * 160), now, .15);
    ventGain.gain.setTargetAtTime(inFlight ? ((state.brake ? .29 : .09) + thrust * .36) : 0, now, .15);
  }

  function cue(type) {
    if (!enabled || !context) return;
    const notes = {
      waypoint: [514, 701],
      launch: [392, 520],
      docked: [392, 523, 659, 784],
      impact: [98, 69],
    }[type] ?? [];
    const time = context.currentTime;
    for (const [index, frequency] of notes.entries()) {
      const start = time + index * .11;
      const tone = context.createOscillator();
      const gain = context.createGain();
      tone.type = type === 'impact' ? 'triangle' : 'sine';
      tone.frequency.value = frequency;
      gain.gain.setValueAtTime(.001, start);
      gain.gain.exponentialRampToValueAtTime(.18, start + .026);
      gain.gain.exponentialRampToValueAtTime(.001, start + .31);
      tone.connect(gain).connect(master);
      tone.addEventListener('ended', () => { tone.disconnect(); gain.disconnect(); });
      tone.start(start);
      tone.stop(start + .32);
    }
  }

  return { toggle, update, cue };
}
