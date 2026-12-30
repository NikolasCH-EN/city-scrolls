import * as THREE from 'three'

/**
 * 横向长卷用平行投影：远近一样大，画面可以无限接下去，没有接缝，这也是手卷里散点透视的画法。
 * 长度单位都是米。at 是镜头中心沿画卷方向的位置，向右为正；手卷自右向左展开，所以从最大值走向最小值。
 */
export const HALF = 4700 // 画心半长
export const TALL = 1600 // 画心高度对应多少米
export const HEAD = TALL * 0.8 // 右端引首的宽度
export const TAIL = TALL * 0.7 // 左端拖尾的宽度
export const GAP = 1000 // 双城合璧时，两幅画心之间隔多远，画远山
export const MELT = 700 // 从隔处正中往两边各这么宽，一座城的天色化入另一座
export const SPAN = HALF * 2 + GAP // 两座城的中心相隔多远
export const REACH = HALF + GAP / 2 + MELT // 为了化开，每座城要多画到哪里
const TILT = 12 // 俯角
const BACK = 4500 // 镜头离画面中心多远，只影响云雾和墨色的浓淡
const CENTRE = 0.33 // 城市中心在画面高度的哪里，自下而上

export class Handscroll {
  readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 10, 30_000)
  readonly gaze = new THREE.Vector3()
  readonly axis = new THREE.Vector3()
  at = HALF + HEAD
  extra = 0 // 左边又接了多长的画
  speed = 0 // 米每秒
  playing = false
  pace = 75 // 自动展卷每秒走多少米
  private readonly origin = new THREE.Vector3()
  private aspect = 1

  /** look 是镜头朝向，正北为 0，顺时针 */
  aim(look: number, ground: number) {
    const [a, h] = [THREE.MathUtils.degToRad(look), THREE.MathUtils.degToRad(TILT)]
    this.gaze.set(Math.sin(a) * Math.cos(h), -Math.sin(h), -Math.cos(a) * Math.cos(h))
    this.axis.set(Math.cos(a), 0, Math.sin(a))
    this.origin.set(0, ground, 0).addScaledVector(this.gaze, -BACK)
    this.camera.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(this.origin, new THREE.Vector3(0, ground, 0), new THREE.Vector3(0, 1, 0)))
  }

  /** 视口里能看到多宽 */
  get visible() {
    return TALL * this.aspect
  }

  get range(): [min: number, max: number] {
    const [min, max] = [-HALF - this.extra - TAIL + this.visible / 2, HALF + HEAD - this.visible / 2]
    return min < max ? [min, max] : [(min + max) / 2, (min + max) / 2]
  }

  resize(aspect: number) {
    this.aspect = aspect
    this.moveTo(this.at)
  }

  moveTo(at: number) {
    const [min, max] = this.range
    this.at = Math.min(max, Math.max(min, at))
    if (this.at !== at) this.speed = 0
    if (this.at === min) this.playing = false
    this.frame(this.at - this.visible / 2, this.at + this.visible / 2)
  }

  /** 让镜头正好框住 left 到 right 这一段 */
  frame(left: number, right: number) {
    const { camera } = this
    const middle = (left + right) / 2
    camera.position.copy(this.origin).addScaledVector(this.axis, middle)
    camera.left = left - middle
    camera.right = right - middle
    camera.bottom = -TALL * CENTRE
    camera.top = TALL * (1 - CENTRE)
    camera.updateProjectionMatrix()
  }

  /** 空间里的一点落在视口的哪里，左上角是 (0, 0)，右下角是 (1, 1) */
  locate([x, y, z]: [x: number, y: number, z: number]): [u: number, v: number] {
    this.camera.updateMatrixWorld()
    const p = new THREE.Vector3(x, y, z).project(this.camera)
    return [(p.x + 1) / 2, (1 - p.y) / 2]
  }

  /** 这个高度和远近的东西画出来看得见，没有落在画外，也没有隐进天头的云里 */
  shows(x: number, y: number, z: number): boolean {
    const p = new THREE.Vector3(x, y, z).sub(this.origin)
    const up = p.dot(new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion)) / TALL + CENTRE
    return up > 0.03 && up < 0.94 && p.dot(this.gaze) - y * 3.4 < 7000
  }

  /** 惯性和自动展卷；画面有没有在动 */
  tick(seconds: number): boolean {
    const aim = this.playing ? -this.pace : 0
    this.speed += (aim - this.speed) * (1 - Math.exp(-seconds * (this.playing ? 1.5 : 3.2)))
    if (!this.playing && Math.abs(this.speed) < 2) this.speed = 0
    if (this.speed) this.moveTo(this.at + this.speed * seconds)
    return this.speed !== 0 || this.playing
  }
}
