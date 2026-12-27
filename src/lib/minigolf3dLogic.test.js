import { describe, it, expect } from 'vitest'
import { HOLES, COURSE_W, COURSE_H } from './minigolfCourses'
import {
  K, RISE, FOV_DEG, courseToWorld, worldToCourse, heightAt, zoneDip, rayToCourse,
  makeProjector, solveTeeCamera, behindCamera, angleDiff, restingRig, stepRig, flyInPose, hidesBall,
  easePose, poseSettled, easeAlpha, cameraMode, pathHeading, BEHIND_FOV, SETTLE_S, FLY_HOLD_MS, FLY_MS,
} from './minigolf3dLogic'

const byId = (id) => HOLES.find(h => h.id === id)

describe('course ↔ world', () => {
  it('centres the course on the origin and round-trips', () => {
    expect(courseToWorld(COURSE_W / 2, COURSE_H / 2)).toEqual({ x: 0, z: 0 })
    for (const [x, y] of [[0, 0], [180, 510], [359, 599], [95.5, 12.25]]) {
      const w = courseToWorld(x, y)
      const c = worldToCourse(w.x, w.z)
      expect(c.x).toBeCloseTo(x, 9)
      expect(c.y).toBeCloseTo(y, 9)
    }
  })
  it('is 40 course units per world unit', () => {
    expect(courseToWorld(220, 300).x - courseToWorld(180, 300).x).toBeCloseTo(1, 9)
    expect(K).toBe(1 / 40)
  })
})

describe('heightAt', () => {
  it('is flat on holes without slopes', () => {
    for (const id of ['straight', 'dogleg', 'bumpers', 'windmill', 'sand', 'moat', 'sliders', 'portals']) {
      const h = byId(id)
      for (const [x, y] of [[100, 100], [180, 300], [250, 500]]) expect(heightAt(h, x, y)).toBe(0)
    }
  })
  it('climbs The Ramp toward the cup and levels off past it', () => {
    const ramp = byId('ramp') // slope band y 220–370, pushing toward the tee
    expect(heightAt(ramp, 180, 400)).toBe(0) // tee side
    expect(heightAt(ramp, 180, 100)).toBe(RISE) // cup side
    const mid = heightAt(ramp, 180, 295)
    expect(mid).toBeGreaterThan(0)
    expect(mid).toBeLessThan(RISE)
    // monotone rise toward smaller y
    let prev = -1
    for (let y = 380; y >= 210; y -= 10) {
      const v = heightAt(ramp, 180, y)
      expect(v).toBeGreaterThanOrEqual(prev)
      prev = v
    }
  })
  it('ignores slopes far to the side', () => {
    expect(heightAt(byId('ramp'), 10, 100)).toBe(0)
  })
  it('lifts the high side of a sideways camber and only inside its band', () => {
    const hole = { zones: [{ t: 'slope', r: [100, 200, 100, 100], ax: 80, ay: 0 }] }
    expect(heightAt(hole, 100, 250)).toBeGreaterThan(heightAt(hole, 200, 250))
    expect(heightAt(hole, 150, 100)).toBe(0)
    expect(heightAt({ zones: [{ ...hole.zones[0], ax: -80 }] }, 200, 250)).toBeGreaterThan(heightAt({ zones: [{ ...hole.zones[0], ax: -80 }] }, 100, 250))
  })
})

describe('zones', () => {
  it('sinks hazards deepest, then soft sand, then wet sand', () => {
    expect(zoneDip('water')).toBeLessThan(zoneDip('sand'))
    expect(zoneDip('tide')).toBe(zoneDip('water'))
    expect(zoneDip('dune')).toBe(zoneDip('sand'))
    expect(zoneDip('wetsand')).toBeLessThan(0)
    expect(zoneDip('wetsand')).toBeGreaterThan(zoneDip('sand'))
    expect(zoneDip('boards')).toBe(0)
    expect(zoneDip('sand')).toBeLessThan(0)
    expect(zoneDip('slope')).toBe(0)
    expect(zoneDip(undefined)).toBe(0)
  })
})

describe('rayToCourse', () => {
  it('hits the turf plane and maps back to course coordinates', () => {
    const target = courseToWorld(120, 340)
    const origin = { x: target.x + 1, y: 6, z: target.z + 5 }
    const d = { x: target.x - origin.x, y: -origin.y, z: target.z - origin.z }
    const c = rayToCourse(origin, d)
    expect(c.x).toBeCloseTo(120, 6)
    expect(c.y).toBeCloseTo(340, 6)
  })
  it('honours a raised plane', () => {
    const c = rayToCourse({ x: 0, y: 4, z: 0 }, { x: 0, y: -1, z: 0 }, 1)
    expect(c).toEqual(worldToCourse(0, 0))
  })
  it('returns null for rays that never reach the plane', () => {
    expect(rayToCourse({ x: 0, y: 4, z: 0 }, { x: 0, y: 1, z: 0 })).toBeNull()
    expect(rayToCourse({ x: 0, y: 4, z: 0 }, { x: 1, y: 0, z: 0 })).toBeNull()
  })
})

describe('makeProjector', () => {
  const pose = { pos: { x: 0, y: 5, z: 5 }, look: { x: 0, y: 0, z: 0 }, up: { x: 0, y: 1, z: 0 } }
  it('puts the look point at the centre of the view', () => {
    const p = makeProjector(pose, FOV_DEG, 0.6)({ x: 0, y: 0, z: 0 })
    expect(p.x).toBeCloseTo(0, 9)
    expect(p.y).toBeCloseTo(0, 9)
  })
  it('puts far things higher and right things to the right', () => {
    const project = makeProjector(pose, FOV_DEG, 0.6)
    expect(project({ x: 0, y: 0, z: -3 }).y).toBeGreaterThan(0)
    expect(project({ x: 2, y: 0, z: 0 }).x).toBeGreaterThan(0)
  })
  it('rejects points behind the camera', () => {
    expect(makeProjector(pose, FOV_DEG, 0.6)({ x: 0, y: 5, z: 12 })).toBeNull()
  })
})

describe('solveTeeCamera', () => {
  const corners = (hole) => {
    const pts = hole.bounds.flat()
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1])
    const out = []
    for (const x of [Math.min(...xs), Math.max(...xs)]) for (const y of [Math.min(...ys), Math.max(...ys)]) {
      const w = courseToWorld(x, y)
      out.push({ x: w.x, y: 0, z: w.z })
    }
    return out
  }

  it('fits every hole inside the view in portrait', () => {
    const aspect = COURSE_W / COURSE_H
    for (const hole of HOLES) {
      const pose = solveTeeCamera(hole, { aspect })
      const project = makeProjector(pose, FOV_DEG, aspect)
      for (const c of corners(hole)) {
        const v = project(c)
        expect(v, hole.id).not.toBeNull()
        expect(Math.abs(v.x), hole.id).toBeLessThanOrEqual(0.95)
        expect(Math.abs(v.y), hole.id).toBeLessThanOrEqual(0.95)
      }
    }
  })
  it('fits every hole inside the view in landscape and puts the cup left of the tee', () => {
    const aspect = COURSE_H / COURSE_W
    for (const hole of HOLES) {
      const pose = solveTeeCamera(hole, { aspect, landscape: true })
      const project = makeProjector(pose, FOV_DEG, aspect)
      for (const c of corners(hole)) {
        const v = project(c)
        expect(v, hole.id).not.toBeNull()
        expect(Math.abs(v.x), hole.id).toBeLessThanOrEqual(0.95)
        expect(Math.abs(v.y), hole.id).toBeLessThanOrEqual(0.95)
      }
      const tee = courseToWorld(...hole.tee), cup = courseToWorld(...hole.cup)
      expect(project({ x: cup.x, y: 0, z: cup.z }).x, hole.id).toBeLessThan(project({ x: tee.x, y: 0, z: tee.z }).x)
    }
  })
  it('keeps the tee nearer the viewer than the cup in portrait', () => {
    const hole = byId('straight')
    const pose = solveTeeCamera(hole, { aspect: 0.6 })
    const project = makeProjector(pose, FOV_DEG, 0.6)
    const tee = courseToWorld(...hole.tee), cup = courseToWorld(...hole.cup)
    expect(project({ x: tee.x, y: 0, z: tee.z }).y).toBeLessThan(project({ x: cup.x, y: 0, z: cup.z }).y)
  })
  it('sits as tight as it can: a narrower view needs a longer lens', () => {
    const hole = byId('straight')
    const wide = solveTeeCamera(hole, { aspect: 1 })
    const narrow = solveTeeCamera(hole, { aspect: 0.3 })
    const dist = (p) => Math.hypot(p.pos.x - p.look.x, p.pos.y - p.look.y, p.pos.z - p.look.z)
    expect(dist(narrow)).toBeGreaterThan(dist(wide) * 0.9)
  })
})

// Intent for this block: the captain's camera pick, "behind the ball, turning
// itself", with a fly-in, a lagged chase, an overhead view once holed and MAP.
describe('behind-ball camera', () => {
  const UP_COURSE = -Math.PI / 2
  const onScreen = (pose, x, y, h = 0) => {
    const w = courseToWorld(x, y)
    return makeProjector(pose, pose.fov, 0.6)({ x: w.x, y: h, z: w.z })
  }

  it('keeps the ball centred in the lower third, looking along the heading', () => {
    const hole = byId('straight')
    for (const [x, y, yaw] of [[180, 510, UP_COURSE], [180, 300, 0], [150, 200, 2.5]]) {
      const pose = behindCamera(hole, x, y, yaw)
      const ball = onScreen(pose, x, y)
      expect(ball.x).toBeCloseTo(0, 9)
      expect(ball.y).toBeLessThan(-1 / 3)
      expect(ball.y).toBeGreaterThan(-0.8)
      expect(onScreen(pose, x + Math.cos(yaw) * 100, y + Math.sin(yaw) * 100).y).toBeGreaterThan(ball.y)
      expect(pose.fov).toBe(BEHIND_FOV)
    }
  })

  it('rides up a ramp with the ball', () => {
    expect(behindCamera(byId('ramp'), 180, 100, UP_COURSE).look.y).toBe(RISE)
  })

  const run = (rig, ball, seconds, reduced) => {
    for (let t = 0; t < seconds; t += 1 / 60) rig = stepRig(rig, ball, 1 / 60, reduced)
    return rig
  }
  const still = (face) => ({ x: 180, y: 300, face, moving: false })
  const rolling = { x: 180, y: 300, face: -Math.PI / 2, moving: true, vx: 10, vy: 0 }

  it('chases the roll with a lag, rests, then turns to face', () => {
    const start = restingRig(180, 510, UP_COURSE)
    const first = stepRig(start, rolling, 1 / 60)
    expect(first.y).toBeLessThan(510)
    expect(first.y).toBeGreaterThan(400)
    expect(first.yaw).toBeGreaterThan(UP_COURSE)
    expect(first.yaw).toBeLessThan(UP_COURSE + 0.1)
    const chased = run(start, rolling, 3)
    expect(chased.yaw).toBeCloseTo(0, 1)
    const resting = run(chased, still(UP_COURSE), SETTLE_S - 0.05)
    expect(resting.target).toBe(chased.target)
    const faced = run(resting, still(UP_COURSE), 3)
    expect(faced.yaw).toBeCloseTo(UP_COURSE, 3)
    expect(faced.busy).toBe(false)
  })

  it('leaves a look-around alone until the ball moves to a new spot', () => {
    const looked = { ...restingRig(180, 300, UP_COURSE), userYaw: true, yaw: 1, target: 1 }
    expect(run(looked, still(UP_COURSE), 2).yaw).toBe(1)
    expect(run(looked, still(0), 3).yaw).toBeCloseTo(0, 2)
  })

  it('holds still while a pull is held', () => {
    const turning = { ...restingRig(180, 300, 0), yaw: 1, target: 1 }
    expect(run(turning, { ...still(0), held: true }, 2).yaw).toBe(1)
  })

  it('cuts instead of sweeping under reduced motion', () => {
    const start = restingRig(180, 510, UP_COURSE)
    expect(stepRig(start, rolling, 1 / 60, true).yaw).toBe(UP_COURSE)
    expect(stepRig(start, still(1), 1 / 60, true)).toMatchObject({ yaw: 1, x: 180, y: 300, busy: false })
  })

  it('turns the short way round', () => {
    expect(angleDiff(3, -3)).toBeCloseTo(Math.PI * 2 - 6, 9)
    expect(angleDiff(-3, 3)).toBeCloseTo(6 - Math.PI * 2, 9)
  })

  it('flies from the cup to the tee and then ends', () => {
    const hole = byId('straight')
    expect(flyInPose(hole, UP_COURSE, 0).look).toEqual(behindCamera(hole, ...hole.cup, UP_COURSE).look)
    const late = flyInPose(hole, UP_COURSE, FLY_HOLD_MS + FLY_MS - 1)
    expect(late.pos.z).toBeCloseTo(behindCamera(hole, ...hole.tee, UP_COURSE).pos.z, 3)
    expect(flyInPose(hole, UP_COURSE, FLY_HOLD_MS + FLY_MS)).toBeNull()
  })

  it('knows when a tower stands between the camera and the ball', () => {
    const tower = { x: 0, z: 0, r: 1, top: 2.5 }
    const eye = { x: 0, y: 3, z: 3 }
    expect(hidesBall(eye, { x: 0, y: 0.2, z: -1.5 }, tower)).toBe(true)
    expect(hidesBall(eye, { x: 4, y: 0.2, z: -1.5 }, tower)).toBe(false)
    expect(hidesBall(eye, { x: 0, y: 0.2, z: 1.5 }, tower)).toBe(false)
  })

  it('picks the view from what is happening', () => {
    const at = (s) => cameraMode({ playing: false, sunk: false, map: false, ball: true, ...s })
    expect(at({})).toBe('aim')
    expect(at({ playing: true })).toBe('follow')
    expect(at({ map: true, playing: true })).toBe('map')
    expect(at({ sunk: true, map: true })).toBe('over')
    expect(at({ ball: false })).toBe('over')
  })
})

describe('easing', () => {
  const a = { pos: { x: 0, y: 0, z: 0 }, look: { x: 0, y: 0, z: -1 }, up: { x: 1, y: 0, z: 0 } }
  const b = { pos: { x: 10, y: 4, z: 2 }, look: { x: 1, y: 0, z: -3 }, up: { x: 0, y: 1, z: 0 } }
  it('moves partway and settles at the target', () => {
    expect(easePose(a, b, 0)).toEqual({ ...a, up: { x: 1, y: 0, z: 0 }, fov: FOV_DEG })
    // Intent: the lens widens with the move into the behind-ball view, not after it.
    expect(easePose(a, { ...b, fov: FOV_DEG + 10 }, 0.5).fov).toBe(FOV_DEG + 5)
    expect(poseSettled(a, { ...a, fov: FOV_DEG + 1 })).toBe(false)
    const half = easePose(a, b, 0.5)
    expect(half.pos).toEqual({ x: 5, y: 2, z: 1 })
    expect(Math.hypot(half.up.x, half.up.y, half.up.z)).toBeCloseTo(1, 9)
    let cur = a
    for (let i = 0; i < 80; i++) cur = easePose(cur, b, 0.2)
    expect(poseSettled(cur, b)).toBe(true)
    expect(poseSettled(a, b)).toBe(false)
  })
  it('alpha grows with elapsed time and never leaves 0..1', () => {
    expect(easeAlpha(0, 8)).toBe(0)
    expect(easeAlpha(-1, 8)).toBe(0)
    expect(easeAlpha(0.016, 8)).toBeGreaterThan(0)
    expect(easeAlpha(0.1, 8)).toBeGreaterThan(easeAlpha(0.016, 8))
    expect(easeAlpha(100, 8)).toBeLessThanOrEqual(1)
  })
})

describe('helpers', () => {
  it('pathHeading reads the last few steps and clamps at the start', () => {
    const path = [0, 0, 1, 0, 2, 0, 3, 1, 4, 2, 5, 3]
    expect(pathHeading(path, 5, 2)).toEqual({ vx: 2, vy: 2 })
    expect(pathHeading(path, 1, 6)).toEqual({ vx: 1, vy: 0 })
    expect(pathHeading(path, 0)).toEqual({ vx: 0, vy: 0 })
  })
})
