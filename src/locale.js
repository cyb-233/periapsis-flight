import { staticEnglish } from './locale-static.js';

const messages = {
  'language.toEnglish': ['切换到英文 / Switch to English', 'Switch to English'],
  'language.toChinese': ['切换到中文', '切换到中文 / Switch to Chinese'],
  'elapsed': ['用时', 'Time'],
  'traveled': ['航程', 'Distance'],
  'peak': ['极速', 'Peak'],
  'stopping': ['X 制动约需 {meters} m', 'X to stop in ~{meters} m'],
  'limits.speed': ['限速 {limit} m/s', 'Speed ≤ {limit} m/s'],
  'limits.angle': ['姿态 {angle}° / {limit}°', 'Angle {angle}° / {limit}°'],
  'result.totals': ['航程 {distance} m · 极速 {peak} m/s', 'Distance {distance} m · Peak {peak} m/s'],
  'result.gates': ['通过进场环 {count}/2', 'Approach rings {count}/2'],
  'sound.on': ['声音 开', 'Sound on'],
  'sound.off': ['声音 关', 'Sound off'],
  'camera.fleet': ['编队全景', 'Fleet view'],
  'wing.screen': ['前卫编队', 'Vanguard'],
  'wing.delta': ['三角编队', 'Delta'],
  'wing.split': ['疏开编队', 'Spread'],
  'object.carrier': ['舰队母舰', 'a fleet carrier'],
  'object.corvette': ['护航舰', 'a fleet corvette'],
  'object.scout': ['巡航侦察艇', 'a patrol scout'],
  'camera.chase': ['追尾视角', 'Chase camera'],
  'camera.close': ['近距跟随', 'Close chase'],
  'camera.side': ['舷侧观察', 'Side view'],
  'help.paused': ['飞行暂停', 'Flight paused'],
  'help.title': ['驾驶操作', 'Flight controls'],
  'help.resume': ['继续飞行', 'Resume flight'],
  'help.back': ['返回', 'Back'],
  'result.docked': ['泊靠完成', 'Docking complete'],
  'result.impact': ['飞行中断', 'Flight aborted'],
  'result.dockedDescription': [
    '远轨号已锁定在 K-07 的连接环上。补给舱现在可以开启。',
    'Periapsis is secured to the docking collar at K-07. The resupply hatch can now open.',
  ],
  'result.impactDescription': ['远轨号与{object}发生碰撞。', 'Periapsis collided with {object}.'],
  'result.duration': ['{minutes} 分 {seconds} 秒', '{minutes}m {seconds}s'],
  'result.successStats': ['飞行耗时 {duration} · 航线 3／3', 'Flight time {duration} · Route 3/3'],
  'result.impactStats': [
    '相对撞击速度 {speed} m/s · 飞行耗时 {duration}',
    'Impact speed {speed} m/s · Flight time {duration}',
  ],
  'object.unknown': ['轨道物体', 'an orbital object'],
  'object.station': ['K-07 中继站', 'relay station K-07'],
  'object.debris': ['轨道碎石', 'orbital debris'],
  'object.planet': ['伊奥斯地表', 'the surface of Eos'],
  'object.moon': ['卫星表面', 'the lunar surface'],
  'mission.free': ['自由飞行', 'Free Flight'],
  'mission.title': ['舰队交会', 'Fleet Rendezvous'],
  'mission.openSpace': ['开放空域', 'Open Space'],
  'mission.kind': ['伊奥斯舰队', 'Eos Fleet'],
  'target.outer': ['会合点', 'Rendezvous point'],
  'target.inner': ['进近航线', 'Approach corridor'],
  'target.berth': ['泊位 K-07', 'Berth K-07'],
  'radio.0': [
    '远轨号，这里是 K-07。先向左上方调整航向，朝琥珀色航标推进。',
    'Periapsis, this is K-07. Adjust your heading up and left and thrust toward the amber marker.',
  ],
  'radio.1': [
    '已通过外侧会合点。保持航线，对准下一道进场环。',
    'Outer rendezvous point clear. Hold course and line up with the next approach ring.',
  ],
  'radio.2': [
    '进入泊靠航线。接近后减速，用 Z 开启精密模式。',
    'Entering the docking corridor. Slow down on approach and press Z for precision mode.',
  ],
  'radio.3': ['泊位锁定。欢迎抵达 K-07。', 'Docking confirmed. Welcome to K-07.'],
  'radio.free': [
    '编队已就位。按 G 变换队形，按 V 切换镜头。',
    'Wing in position. Press G to change formation or V to switch cameras.',
  ],
  'radio.ship': ['远轨号 · 本舰通信', 'PERIAPSIS · ONBOARD COMMS'],
  'radio.station': ['K-07 · 任务通信', 'K-07 · MISSION COMMS'],
  'radar.docking': ['泊靠准星', 'Docking Scope'],
  'radar.axis': ['对接轴', 'Docking axis'],
  'radar.heading': ['相对航向', 'Relative Bearing'],
  'radar.frame': ['舰体坐标', 'Ship frame'],
  'radar.ahead': ['前方', 'Ahead'],
  'radar.behind': ['后方', 'Behind'],
  'radar.left': ['左', 'Left'],
  'radar.right': ['右', 'Right'],
  'radar.above': ['上', 'Above'],
  'radar.below': ['下', 'Below'],
  'radar.docked': ['已泊靠', 'Docked'],
  'radar.offset': ['离轴 {offset} m', 'Offset {offset} m'],
  'radar.alignment': ['姿态偏差 {angle}°', 'Attitude error {angle}°'],
  'radar.clear': ['允许对接', 'Cleared to dock'],
  'nav.berthCenter': ['距泊位中心', 'To berth center'],
  'nav.berth': ['距空间站泊位', 'To station berth'],
  'nav.marker': ['距当前航标', 'To next marker'],
  'nav.on': ['开启', 'On'],
  'nav.off': ['关闭', 'Off'],
  'nav.precision': ['精密', 'Precision'],
  'nav.cruise': ['巡航', 'Cruise'],
  'propulsion.boost': ['加力', 'Boost'],
  'propulsion.brake': ['逆推制动', 'Braking'],
  'propulsion.thrust': ['主推进器', 'Main thrust'],
  'propulsion.reverse': ['倒推', 'Reverse thrust'],
  'propulsion.coast': ['自由滑行', 'Coasting'],
  'propulsion.locked': ['已锁定', 'Docked'],
  'propulsion.standby': ['待命', 'Standby'],
  'objective.ready': ['率领四架僚机穿越舰队，前往 K-07 中继站对接。', 'Lead four scouts through the fleet and dock at K-07.'],
  'objective.outer': ['对准导航标记，飞入外侧进场环。', 'Line up with the marker and fly through the outer approach ring.'],
  'objective.inner': ['沿对接轴飞过内侧进场环，提前制动。', 'Fly through the inner ring along the docking axis and brake early.'],
  'objective.berth': [
    '保持在对接轴附近，接近泊位后减速并切入精细控制。',
    'Stay near the docking axis. Slow down near the berth and switch to precision mode.',
  ],
  'objective.free': ['自由探索轨道空域，导航标记指向空间站。', 'Explore the orbital area. The navigation marker points to the station.'],
  'objective.complete': ['飞船已与空间站完成对接。', 'Periapsis has docked with the station.'],
  'warning.collision': ['前方碰撞风险 · 制动或避让', 'Collision risk ahead · Brake or steer clear'],
  'warning.missedGate': ['已越过进场环。返回环外侧，再向空间站方向穿过', 'Approach ring missed. Return to the far side and cross toward the station.'],
  'warning.brake': ['现在制动，将对接速度降至 5 m/s 以下', 'Brake now. Reduce docking speed below 5 m/s.'],
  'warning.align': ['校正飞船姿态，与对接轴平行', 'Align the ship with the docking axis.'],
  'warning.offset': ['横移或升降，靠近走廊中心', 'Adjust lateral or vertical thrust to center the ship.'],
};

export function createLocale(button) {
  let language = 'en';

  const staticBindings = [];
  for (const attribute of ['text', 'aria-label', 'title']) {
    const annotation = attribute === 'text' ? 'data-i18n' : `data-i18n-${attribute}`;
    for (const element of document.querySelectorAll(`[${annotation}]`)) {
      const key = element.getAttribute(annotation);
      const isText = attribute === 'text';
      const original = isText ? element.textContent : element.getAttribute(attribute);
      staticBindings.push({ element, attribute, isText, original, english: staticEnglish[key] ?? original });
    }
  }

  function t(key, values) {
    const message = messages[key]?.[language === 'en' ? 1 : 0] ?? '';
    return values ? message.replace(/\{(\w+)\}/g, (_, name) => values[name] ?? '') : message;
  }

  function render() {
    document.documentElement.lang = language;
    document.title = language === 'en' ? 'Periapsis' : '远轨 · PERIAPSIS';
    for (const { element, attribute, isText, original, english } of staticBindings) {
      const text = language === 'en' ? english : original;
      if (isText) element.textContent = text;
      else element.setAttribute(attribute, text);
    }
    const action = t(language === 'en' ? 'language.toChinese' : 'language.toEnglish');
    button.setAttribute('aria-label', action);
    button.title = action;
  }

  button.addEventListener('click', () => {
    language = language === 'en' ? 'zh-CN' : 'en';
    render();
  });
  render();
  return { t };
}
