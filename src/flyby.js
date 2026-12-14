import { CatmullRomCurve3, MathUtils, Vector3 } from 'three';

// Each cut has an independent dolly path and a point of interest. All distances
// are in the same local frame as the player, ships and rotating station.
function path(points) {
  return new CatmullRomCurve3(points.map(p => new Vector3(...p)));
}

const shots = [
  {
    start: 0, end: 6.5, fov: 52, bank: [-.08, .055],
    camera: path([[12, 3.9, 17], [3, 8, 23], [-8, 10, 28], [-18, 12, 39]]),
    focus: path([[-3, .4, -7], [-1, 0, -22], [8, -2, -62]]),
  },
  {
    start: 6.5, end: 14, fov: 61, bank: [.04, -.14],
    camera: path([[269, 39, -348], [147, 45, -554], [-4, 59, -755], [-131, 91, -908]]),
    focus: path([[315, 35, -626], [205, 42, -746], [82, 69, -910], [-49, 103, -1120]]),
  },
  {
    start: 14, end: 20.5, fov: 53, bank: [-.1, .15], follow: true,
    camera: path([[39, 28, 118], [72, 24, 66], [122, 15, -4]]),
    focus: path([[-11, -4, -33], [-18, -7, -17], [-6, 2, 5]]),
  },
  {
    start: 20.5, end: 28, fov: 54, bank: [.12, -.04],
    camera: path([[-86, 156, -1374], [-222, 126, -1374], [-396, 85, -1318], [-613, 20, -1306]]),
    focus: path([[-316, 69, -1690], [-307, 64, -1683], [-241, 48, -1688]]),
  },
];

export const flybyDuration = shots.at(-1).end;

export function createFlybyCamera() {
  const focus = new Vector3();
  return (camera, time, patrolLeader) => {
    const shot = shots.find(cut => time < cut.end) ?? shots.at(-1);
    const fraction = MathUtils.clamp((time - shot.start) / (shot.end - shot.start), 0, 1);
    shot.camera.getPointAt(fraction, camera.position);
    shot.focus.getPointAt(fraction, focus);
    if (shot.follow) {
      camera.position.add(patrolLeader);
      focus.add(patrolLeader);
    }
    const portrait = 1 - MathUtils.smoothstep(camera.aspect, .45, 1.32);
    camera.fov = shot.fov + portrait * 27;
    camera.up.set(0, 1, 0);
    camera.lookAt(focus);
    camera.rotateZ(MathUtils.lerp(...shot.bank, fraction));
    camera.updateProjectionMatrix();
  };
}
