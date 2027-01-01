import { Vector3 } from 'three'
import { NEAR, type Ground } from './data'

const { PI, atan2, cos, exp, hypot, max, min, sin } = Math
const RADIAN = PI / 180

/** 方位角（正北为 0，顺时针）和仰角对应的方向，单位度 */
export const direction = (azimuth: number, altitude: number) => {
  const [a, h] = [azimuth * RADIAN, altitude * RADIAN]
  return new Vector3(sin(a) * cos(h), sin(h), -cos(a) * cos(h))
}

const CELL = 16 // 米
const ROW = Math.ceil((NEAR * 2) / CELL)

/** 楼顶高度图：每一格里最高的东西有多高，在后台线程算好 */
export function canopyOf(position: Float32Array) {
  const canopy = new Float32Array(ROW * ROW).fill(-1e4)
  const index = (v: number) => min(ROW - 1, max(0, Math.floor((v + NEAR) / CELL)))
  for (let i = 0; i < position.length; i += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = position.subarray(i, i + 9)
    const top = max(ay, by, cy)
    const [x0, x1, z0, z1] = [index(min(ax, bx, cx)), index(max(ax, bx, cx)), index(min(az, bz, cz)), index(max(az, bz, cz))]
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) if (canopy[z * ROW + x] < top) canopy[z * ROW + x] = top
  }
  return canopy
}
export const readCanopy = (canopy: Float32Array): Ground => (x, z) => {
  const [i, j] = [Math.floor((x + NEAR) / CELL), Math.floor((z + NEAR) / CELL)]
  return i < 0 || j < 0 || i >= ROW || j >= ROW ? -1e4 : canopy[j * ROW + i]
}

/** 两个方位角相差多少，-180~180 */
const apart = (from: number, to: number) => ((((to - from) % 360) + 540) % 360) - 180
const clamp = (v: number, lo = -1, hi = 1) => min(hi, max(lo, v))

const CRUISE = 62 // 米每秒
const HASTE = 125
const TURN = 42 // 每秒最多转多少度
const CLIMB = 30 // 最陡多少度
const REST = 6 // 多少秒没人管，就自己绕城飞
const MARGIN = 15 // 离楼顶和地面至少多高
const DODGES = [-15, 15, -30, 30, -48, 48, -70, 70]

/** 骑鹤：鹤怎么飞，镜头怎么跟。角度都用度 */
export class Flight {
  readonly position: Vector3
  readonly camera = new Vector3()
  readonly aim = new Vector3()
  heading: number
  pitch = 0
  bank = 0
  speed = CRUISE
  /** 扇翅膀：phase 是扇到哪里，beat 是扇得多用力，0 为滑翔 */
  phase = 0
  beat = 0.5
  /** 操作：左右、上下，-1~1 */
  turn = 0
  rise = 0
  rush = false
  private idle = 0
  time = 0
  private dodge = 0
  private chase: { heading: number; pitch: number; lift: number; arm: number }

  /** clearance 是某处地面或楼顶的高度；centre 是城市中心；breadth 是绕城飞多大的圈 */
  constructor(private readonly clearance: Ground, private readonly centre: Vector3, private readonly breadth: number, look: number) {
    this.heading = look
    this.position = centre.clone().add(direction(look + 180, 0).multiplyScalar(breadth * 1.5))
    this.position.y = max(centre.y + 90 + breadth * 0.12, this.floor(this.position) + 60)
    this.chase = { heading: look, pitch: 0, lift: 0, arm: 1 }
    this.follow(0)
  }

  private floor({ x, z }: Vector3) {
    return this.clearance(x, z)
  }

  /** 朝这个方向，多远会撞上；need 是飞越前面的东西至少要抬头多少度 */
  private probe(heading: number, pitch: number, reach: number) {
    const ahead = direction(heading, 0)
    const slope = Math.tan(pitch * RADIAN)
    let need = -90
    for (let d = 20; d <= reach; d += 14) {
      const top = this.clearance(this.position.x + ahead.x * d, this.position.z + ahead.z * d) + MARGIN - this.position.y
      need = max(need, atan2(top, d) / RADIAN)
      if (top > slope * d) return { clear: d, need }
    }
    return { clear: reach, need }
  }

  tick(seconds: number) {
    const { position, centre } = this
    const near = (rate: number) => 1 - exp(-seconds * rate)
    this.time += seconds
    this.idle = this.turn || this.rise || this.rush ? 0 : this.idle + seconds
    let { turn, rise } = this

    const [dx, dz] = [position.x - centre.x, position.z - centre.z]
    const radius = hypot(dx, dz)
    const home = atan2(-dx, dz) / RADIAN // 朝市中心的方位
    if (this.idle > REST) {
      // 没人管：绕着城慢慢飞，忽高忽低
      const side = apart(home, this.heading) > 0 ? 1 : -1
      const wanted = home + side * clamp(90 - ((radius - this.breadth) / this.breadth) * 70, 20, 150)
      const tall = centre.y + 70 + this.breadth * (0.1 + 0.05 * sin(this.time * 0.13))
      const ease = min(1, (this.idle - REST) / 3)
      turn = clamp(apart(this.heading, wanted) / 40) * 0.5 * ease
      rise = clamp((tall - position.y) / 120) * 0.5 * ease
    }
    // 快飞出城了，自己掉头
    const astray = clamp((radius - NEAR * 0.8) / (NEAR * 0.14), 0, 1)
    if (astray) turn = turn * (1 - astray) + clamp(apart(this.heading, home) / 30) * astray
    // 太高了就不再往上
    rise = min(rise, clamp((centre.y + 1500 - position.y) / 150))

    // 前面有楼：矮的飞过去，高的绕开，绕不开就往上拔
    let pitch = rise * CLIMB
    const reach = 70 + this.speed * 2.6
    const { clear, need } = this.probe(this.heading, pitch, reach)
    if (clear < reach) {
      if (need > 14) {
        const ways = DODGES.map((by) => ({ by, clear: this.probe(this.heading + by, max(pitch, 6), reach).clear }))
        const worth = ({ by, clear: d }: (typeof ways)[number]) => d - Math.abs(by) * 1.1 + by * turn * 1.5 + (Math.sign(by) === this.dodge ? 40 : 0)
        const best = ways.reduce((a, b) => (worth(b) > worth(a) ? b : a))
        this.dodge = Math.sign(best.by)
        if (best.clear > clear) turn = clamp(turn * 0.3 + clamp(best.by / 22) * clamp(1.5 - clear / reach, 0, 1))
      }
      pitch = max(pitch, min(need + 3, need > 14 ? 55 : CLIMB))
    } else this.dodge = 0

    this.bank += (turn * 40 - this.bank) * near(2.6)
    this.heading += (this.bank / 40) * TURN * (CRUISE / this.speed) ** 0.35 * seconds
    this.pitch += (pitch - this.pitch) * near(pitch > this.pitch ? 2.8 : 2)
    // 俯冲快一些，爬升慢一些
    this.speed += ((this.rush ? HASTE : CRUISE) * (1 - sin(this.pitch * RADIAN) * 0.35) - this.speed) * near(1.1)
    this.advance(seconds)
    const floor = this.floor(position) + MARGIN * 0.7
    if (position.y < floor) position.y += (floor - position.y) * near(7)

    // 平飞时扇几下、滑一段，往下飞时不扇
    const effort = this.rush || this.pitch > 6 ? 1 : this.pitch < -6 ? 0 : clamp(sin(this.time * 0.7) * 2 + 0.6, 0, 0.75)
    this.beat += (effort - this.beat) * near(1.8)
    this.phase += seconds * (this.rush ? 7.2 : 4.6)
    this.follow(seconds)
  }

  /** 往前走一步。迎面是高墙时，贴着墙滑过去，不穿进楼里 */
  private advance(seconds: number) {
    const { position } = this
    const wall = (heading: number, d: number) => {
      const ahead = direction(heading, 0)
      return this.clearance(position.x + ahead.x * d, position.z + ahead.z * d) - position.y > 8
    }
    const blocked = (heading: number) => wall(heading, 8) || wall(heading, 18)
    let way = this.heading
    if (blocked(way)) {
      const side = this.dodge || Math.sign(this.turn) || 1
      const free = [20, 40, 60, 80, 100, 125, 150, 180].flatMap((by) => [by * side, -by * side]).find((by) => !blocked(way + by))
      if (free !== undefined) {
        way += free
        this.heading += clamp(free, -260 * seconds, 260 * seconds)
      } else return void (position.y += this.speed * seconds) // 四面都是墙，直着往上
    }
    position.addScaledVector(direction(way, this.pitch), this.speed * seconds)
  }

  /** 镜头跟在身后，转弯时慢半拍；被楼挡住时先靠近鹤，矮的障碍就抬高一点越过去 */
  private follow(seconds: number) {
    const { chase, position } = this
    const near = (rate: number) => 1 - exp(-seconds * rate)
    chase.heading += apart(chase.heading, this.heading) * near(2.4)
    chase.pitch += (this.pitch - chase.pitch) * near(1.8)
    const back = direction(chase.heading, chase.pitch * 0.55)
    const at = (arm: number) => this.camera.copy(position).addScaledVector(back, -41 * arm).setY(position.y - back.y * 41 * arm + 11.5 * (0.45 + 0.55 * arm))
    const STEPS = 8
    let [arm, lift] = [1, 0]
    for (let i = 2; i <= STEPS; i++) {
      const spot = at(i / STEPS)
      const short = this.floor(spot) + 5 - spot.y
      if (short > 14) {
        arm = (i - 1) / STEPS
        break
      }
      lift = max(lift, short)
    }
    chase.arm += (arm - chase.arm) * (seconds ? near(arm < chase.arm ? 12 : 1.5) : 1)
    chase.lift += (lift - chase.lift) * (seconds ? near(lift > chase.lift ? 7 : 1.6) : 1)
    at(chase.arm).y += chase.lift
    this.aim.copy(position).addScaledVector(back, 70)
    this.aim.y += 9
  }
}
