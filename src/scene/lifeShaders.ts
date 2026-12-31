import { cityFragment, common, mist } from './shaders'

// 会动的东西怎么画。除了船，都直接画在合成好的画面上，所以要自己和场景比远近、自己隐进云雾

export const boatVertex = /* glsl */ `
in vec4 info, face, pose;
in vec3 trim; // 大小、帆落下多少、种子
uniform float uTime;
out vec3 vWorld; out vec3 vNormal; out vec4 vInfo; flat out float vKind; out float vSize;
void main(){
  vec3 p = position;
  if (info.z > 1.) p.y = mix(p.y, 8. + (p.y - 8.) * (info.z > 10. ? .12 : .3), trim.y); // 过桥时落帆放桅
  p.y += sin(uTime * .8 + trim.z * 40.) * .25; // 随水轻轻摇
  p.z += p.y * sin(uTime * .9 + trim.z * 60.) * .035;
  p *= trim.x;
  float c = cos(pose.w), s = sin(pose.w);
  vWorld = pose.xyz + vec3(p.x * c - p.z * s, p.y, p.x * s + p.z * c);
  vNormal = vec3(face.x * c - face.z * s, face.y, face.x * s + face.z * c);
  vInfo = vec4(info.xyz, fract(info.w) > .4 ? .9 : .06 + trim.z * .3);
  vKind = floor(info.w);
  vSize = 42. * trim.x * projectionMatrix[1][1] * 450.;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.);
}
`
export const boatFragment = cityFragment

export const over = /* glsl */ `${common}
uniform sampler2D uInfo;
uniform float uDraw;
out vec4 outColor;
/** 没有被楼和山挡住的程度；soft 是慢慢隐去的深度 */
float shown(float dist, float slack, float soft){
  float behind = texelFetch(uInfo, ivec2(gl_FragCoord.xy), 0).a;
  return smoothstep(-slack - soft, -slack, behind - dist) * smoothstep(.85, 1., uDraw);
}
`
const place = /* glsl */ `${common}${mist}
uniform sampler2D uInfo;
uniform vec3 uFocus; // 烟花天灯放在哪一带：中心、宽度、地面高度
/** 一米在画面上是多少像素 */
float perMetre(float dist){ return projectionMatrix[1][1] * float(textureSize(uInfo, 0).y) * .5 / (uFlat > .5 ? 1. : dist); }
/** 面向镜头的小片 */
vec4 facing(vec3 at, vec2 size){
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  return projectionMatrix * viewMatrix * vec4(at + right * position.x * size.x + up * position.y * size.y, 1.);
}
const vec4 NOWHERE = vec4(2., 2., 2., 1.);
/** 长卷里沿画卷方向铺开，走到哪里都有；平时围着市中心 */
vec3 spread(float share, float across, float near, float far){
  float along = share * uFocus.y;
  along = uFocus.x + mod(along - uFocus.x + uFocus.y * .5, uFocus.y) - uFocus.y * .5;
  if (uFlat > .5) return uAxis * along + normalize(vec3(uGaze.x, 0., uGaze.z)) * mix(near, far, across);
  return vec3(along, 0., (across - .5) * uFocus.y);
}
`

export const trafficVertex = /* glsl */ `${place}
in vec4 road;
out vec2 vRoad; out float vDist, vSide, vMist; flat out float vBusy, vOneway;
out vec2 vHeading, vAway;
void main(){
  vDist = depthOf(position);
  vec2 heading = vec2(cos(road.z), sin(road.z));
  float half_ = max(9., 1.6 * uScale / perMetre(vDist)); // 再远也有一条细线
  vec3 at = position + vec3(-heading.y, 0., heading.x) * road.y * half_;
  vRoad = vec2(road.x, position.x * .013 + position.z * .007);
  vSide = road.y; vHeading = heading; vAway = position.xz - cameraPosition.xz;
  vOneway = step(1., road.w); vBusy = road.w - vOneway;
  vMist = mistAt(position, vDist);
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.);
}
`
export const trafficFragment = /* glsl */ `${over}
uniform float uTraffic, uKeep; // uKeep 为 1 靠右行驶，-1 靠左
in vec2 vRoad; in float vDist, vSide, vMist; flat in float vBusy, vOneway; in vec2 vHeading, vAway;
void main(){
  // 单行道同向，双行道两边相对。迎面来的看见白灯，远去的看见红灯
  float way = vOneway > .5 ? 1. : vSide * uKeep > 0. ? 1. : -1.;
  vec2 look = uFlat > .5 ? normalize(uGaze.xz) : normalize(vAway);
  float toward = -dot(look, vHeading * way);
  float px = fwidth(vRoad.x), grid = exp2(max(0., ceil(log2(px * 7. / 30.)))) * 30.;
  float at = (vRoad.x * way - uTime * 15.) / grid, id = floor(at), f = fract(at);
  float here = step(1. - vBusy * uTraffic, hash(vec2(mod(id, 811.), way * 3. + vBusy * 17.)));
  float head = smoothstep(.0, .06, 1. - f) * exp(-(1. - f) * 5.);
  float lane = vOneway > .5 ? smoothstep(1., .2, abs(vSide)) : smoothstep(1., .5, abs(vSide)) * smoothstep(0., .35, abs(vSide));
  vec3 tone = mix(mix(uRed, vec3(1., .2, .1), .75), mix(uGold, vec3(1), .55), smoothstep(-.12, .12, toward));
  float light = (here * head * 1.5 + .1 * vBusy * uTraffic) * lane;
  light *= uNight * uCity * (1. - vMist) * shown(vDist, 6. + vDist * .004, 10.);
  if (light < .004) discard;
  light = min(light, 1.);
  outColor = vec4(tone * light, light * .6);
}
`

export const smokeVertex = /* glsl */ `${place}
in vec4 hearth;
uniform float uHearth;
out vec2 vUv; out float vDist, vSeed, vShow;
void main(){
  vSeed = hearth.w;
  vDist = depthOf(hearth.xyz);
  float lit = smoothstep(vSeed - .1, vSeed + .1, uHearth * 1.15);
  float tall = mix(70., 125., fract(vSeed * 7.3)), wide = tall * .6;
  vShow = lit * uCity * (1. - uRain * .7) * (1. - mistAt(hearth.xyz + vec3(0, 40, 0), vDist)) * smoothstep(5., 16., tall * perMetre(vDist) / uScale);
  vUv = position.xy * .5 + .5;
  gl_Position = vShow < .01 ? NOWHERE : facing(hearth.xyz + vec3(0, tall * .5, 0), vec2(wide * .5, tall * .5));
}
`
export const smokeFragment = /* glsl */ `${over}
uniform vec3 uMist, uInk;
in vec2 vUv; in float vDist, vSeed, vShow;
void main(){
  float y = vUv.y, t = uTime * .11;
  // 一缕烟：越高越散，随风弯过去
  float bend = (noise(vec2(y * 2.4 - t * 1.4, vSeed * 90.)) - .5) * y * .9 + y * y * .22;
  float wide = mix(.045, .27, y);
  float x = (vUv.x - .42 - bend) / wide;
  float curl = fbm(vec2(vUv.x * 5. + vSeed * 30., y * 5. - t * 3.));
  float a = exp(-x * x * 1.6) * smoothstep(0., .05, y) * pow(1. - y, 1.2) * smoothstep(.12, .62, curl);
  a *= vShow * 1.1 * shown(vDist, 14., 12.);
  if (a < .004) discard;
  vec3 tone = uMode == 4 ? mix(uGold, uWhite, .4) : uMode == 1 ? mix(uInk, uWhite, .52) : mix(uWhite, uMist, .25) * mix(vec3(1), uLight, .5);
  a *= uMode == 1 ? .6 : 1.;
  outColor = vec4(tone * a, a);
}
`

export const birdVertex = /* glsl */ `${place}
in vec4 flock; // 盘旋的中心；第四个数为 1 是水鸟，0 是排成人字的大雁
out vec2 vUv; out float vDist, vFlap, vShow; flat out float vGull;
void main(){
  float n = float(gl_InstanceID % 13), seed = hash(flock.xz * .01), own = hash(vec2(n, seed * 50.));
  vGull = flock.w;
  float radius = vGull > .5 ? 120. + own * 170. : 1500. + seed * 900.;
  float turn = seed > .5 ? 1. : -1.;
  float a = turn * uTime * (vGull > .5 ? 11. : 24.) / radius + seed * 6.28 + (vGull > .5 ? own * 6.28 : 0.);
  vec3 at = flock.xyz + vec3(cos(a) * radius, 0., sin(a) * radius * (vGull > .5 ? .7 : .55));
  vec2 ahead = normalize(vec2(-sin(a), cos(a) * .55) * turn);
  if (vGull > .5) at.y += sin(uTime * .35 + own * 20.) * 14. + own * 26.;
  float px = perMetre(depthOf(at)) / uScale; // 按 900 像素高的画面算
  float size = clamp(vGull > .5 ? 9. : 15., (vGull > .5 ? 3. : 5.) / px, 13. / px);
  if (vGull < .5) { // 人字：领头的在前，两边依次落后；一边高一边低，从侧面看也是人字
    float rank = ceil(n * .5), side = mod(n, 2.) * 2. - 1.;
    at.xz += (-ahead * rank * 2.3 + vec2(-ahead.y, ahead.x) * side * rank * 1.7) * size * (1. + (own - .5) * .2);
    at.y += (side * rank * 1.05 + sin(uTime * .5 + n) * .35) * size;
  }
  vDist = depthOf(at);
  float glide = smoothstep(.1, .5, sin(uTime * .4 + own * 30.));
  vFlap = mix(.32, sin(uTime * (vGull > .5 ? 5. : 4.) + own * 20. + n) * .55 + .15, vGull > .5 ? glide : 1.);
  vShow = (1. - smoothstep(.1, .7, uNight)) * (1. - max(max(uRain, uSnow) * .8, uFog)) * (1. - .85 * mistAt(at, vDist));
  if (vGull > .5 && n > 8.) vShow = 0.;
  vUv = position.xy;
  gl_Position = vShow < .02 ? NOWHERE : facing(at, vec2(size, size * .8));
}
`
export const birdFragment = /* glsl */ `${over}
uniform vec3 uInk;
in vec2 vUv; in float vDist, vFlap, vShow; flat in float vGull;
void main(){
  // 两笔翅膀，中间一点身子
  float x = abs(vUv.x), w = fwidth(vUv.x);
  float wing = vFlap * (x * 1.5 - x * x * .95) * 1.25 - .1;
  float thick = mix(.17, .02, smoothstep(0., .95, x)) + w * .35;
  float a = smoothstep(w, -w, abs(vUv.y - wing) - thick) * smoothstep(1., .9, x);
  a = max(a, smoothstep(w * 1.5, 0., length(vec2(vUv.x * 1.25, vUv.y + .12)) - .15));
  a *= vShow * shown(vDist, 0., 4.) * (vGull > .5 ? .95 : .85);
  if (a < .01) discard;
  vec3 tone = vGull > .5 ? mix(uWhite, vec3(1), .5) : uMode == 4 ? uGold : uInk;
  outColor = vec4(tone * a, a);
}
`

export const fireworkVertex = /* glsl */ `${place}
uniform float uFire;
uniform vec3 uGreen;
out vec2 vUv; out float vDist, vGlow; flat out float vFlash; flat out vec3 vTone;
void main(){
  const float COUNT = 90.;
  float slot = float(gl_InstanceID / 91), i = float(gl_InstanceID % 91);
  float period = 4.6 + hash(vec2(slot, 1.)) * 3., clock = uTime + slot * 1.73 + 60.;
  float round_ = floor(clock / period), age = clock - round_ * period;
  vec2 key = vec2(slot * 1.37 + 3., mod(round_, 97.) * .73);
  vec3 at = spread(fract(slot * .618 + round_ * .382 + hash(key) * .12), hash(key + 11.), -900., 900.); // 先后几朵错开放
  at.y = uFocus.z + mix(340., 700., hash(key + 5.));
  float kind = hash(key + 23.), size = mix(120., 230., hash(key + 29.)), pick = hash(key + 37.);
  vTone = pick < .4 ? mix(uGold, vec3(1), .25) : pick < .62 ? mix(uRed, vec3(1., .3, .18), .65) : pick < .82 ? mix(uPetal, vec3(1), .2) : mix(uGreen, vec3(.75, 1., .85), .65);
  bool willow = kind < .3, ring = kind > .8;
  vFlash = step(COUNT - .5, i);
  vUv = position.xy;
  const float RISE = 1.25;
  float a = age - RISE, life = willow ? 3.1 : 2.2, lag = willow ? .5 : .2;
  vec3 from, to;
  if (a < 0.) { // 一点火光窜上去，拖着尾巴
    float t = clamp(age / RISE, 0., 1.), t0 = max(0., t - .16);
    to = at; from = at;
    to.y = mix(uFocus.z + 15., at.y, 1. - (1. - t) * (1. - t));
    from.y = mix(uFocus.z + 15., at.y, 1. - (1. - t0) * (1. - t0));
    vGlow = i < .5 ? .75 : 0.;
    vTone = mix(uGold, vec3(1), .4);
  } else if (vFlash > .5) {
    vGlow = exp(-a * 3.4) * .5;
    from = to = at;
  } else {
    float high = 1. - 2. * (i + .5) / COUNT, turn = i * 2.39996;
    vec3 aim = ring ? normalize(vec3(cos(i / COUNT * 6.2832), sin(i / COUNT * 6.2832) * .45, sin(i / COUNT * 6.2832))) : vec3(vec2(cos(turn), sin(turn)) * sqrt(1. - high * high), high).xzy;
    aim *= size * (ring ? 1. : mix(.82, 1., hash(vec2(i, slot)))) * (mod(i, 3.) < .5 && !ring && !willow ? .55 : 1.);
    float before = max(0., a - lag), drop = willow ? 20. : 9.;
    to = at + aim * (1. - exp(-2.5 * a)) - vec3(0, drop * a * a, 0);
    from = at + aim * (1. - exp(-2.5 * before)) - vec3(0, drop * before * before, 0);
    float left = 1. - a / life;
    vGlow = smoothstep(0., .45, left) * mix(1., .35 + .65 * step(.4, hash(vec2(i, floor(uTime * 14.)))), smoothstep(.55, .2, left));
    if (willow) vTone = mix(uGold, vec3(1., .8, .5), .5);
    vTone = mix(vTone, vec3(1), smoothstep(.35, 0., a) * .7);
  }
  vGlow *= uFire * uNight * uCity * (1. - uFog * .6);
  if (uFlat < .5 && slot > 7.5) vGlow = 0.;
  vDist = depthOf(at);
  if (vGlow < .01) { gl_Position = NOWHERE; return; }
  if (vFlash > .5) { gl_Position = facing(at, vec2(size * 1.9)); return; }
  mat4 lens = projectionMatrix * viewMatrix;
  vec4 p = lens * vec4(from, 1.), q = lens * vec4(to, 1.);
  if (p.w <= 0. || q.w <= 0.) { gl_Position = NOWHERE; return; }
  vec2 screen = vec2(textureSize(uInfo, 0)) * .5;
  vec2 s = p.xy / p.w * screen, e = q.xy / q.w * screen, way = e - s;
  way = length(way) > .01 ? normalize(way) : vec2(0, 1);
  float thick = 1.7 * uScale;
  vec2 spot = (position.y < 0. ? s - way * thick : e + way * thick) + vec2(-way.y, way.x) * position.x * thick;
  gl_Position = vec4(spot / screen, 0., 1.);
}
`
export const fireworkFragment = /* glsl */ `${over}
in vec2 vUv; in float vDist, vGlow; flat in float vFlash; flat in vec3 vTone;
void main(){
  float a;
  if (vFlash > .5) { a = exp(-dot(vUv, vUv) * 4.5) * smoothstep(1., .7, length(vUv)); }
  else a = smoothstep(1., .1, abs(vUv.x)) * mix(.04, 1., pow(vUv.y * .5 + .5, 2.));
  a *= vGlow * shown(vDist, 0., 30.);
  if (a < .003) discard;
  outColor = vec4(vTone * a, a * (vFlash > .5 ? .15 : .6));
}
`

export const lanternVertex = /* glsl */ `${place}
uniform float uLamps;
out vec2 vUv; out float vDist, vGlow; flat out float vSeed;
void main(){
  float i = float(gl_InstanceID);
  vSeed = hash(vec2(i, 3.7));
  const float SKY = 1000.;
  float climbed = mod(hash(vec2(i, 9.1)) * SKY + uTime * mix(7., 14., vSeed), SKY);
  vec3 at = spread(hash(vec2(i * .37, 5.3)), hash(vec2(i * .37, 16.3)), -1500., 1500.);
  at.xz += vec2(climbed * .1 + sin(climbed * .013 + vSeed * 40.) * 30., cos(climbed * .011 + vSeed * 70.) * 30.);
  at.y = uFocus.z + 20. + climbed;
  vDist = depthOf(at);
  float px = perMetre(vDist) / uScale;
  float size = clamp(9., 2.6 / px, 12. / px);
  vGlow = uLamps * uNight * uCity * smoothstep(0., 60., climbed) * smoothstep(SKY, SKY * .72, climbed) * (1. - uFog * .5) * (1. - uRain * .7);
  vUv = position.xy * 3.;
  gl_Position = vGlow < .01 ? NOWHERE : facing(at, vec2(size * 3.));
}
`
export const lanternFragment = /* glsl */ `${over}
in vec2 vUv; in float vDist, vGlow; flat in float vSeed;
void main(){
  // 上宽下窄的纸灯，火在底下
  float flicker = .88 + .12 * noise(vec2(uTime * 3., vSeed * 90.));
  float y = vUv.y, wide = mix(.52, .8, smoothstep(-1., .4, y)) * sqrt(clamp(1.02 - pow(max(y, 0.), 3.), 0., 1.));
  float w = fwidth(vUv.x);
  float body = smoothstep(w, -w, abs(vUv.x) - wide) * smoothstep(w, -w, abs(y) - 1.);
  float halo = exp(-dot(vUv, vUv) * .75) * .32 * smoothstep(3., 2., length(vUv));
  vec3 warm = mix(uGold, vec3(1., .72, .36), .5);
  vec3 paper = mix(mix(warm, vec3(1), .45), mix(vec3(.93, .36, .16), warm, .35), smoothstep(-1., .8, y));
  float a = vGlow * shown(vDist, 0., 20.) * flicker;
  vec3 light = mix(warm * halo, paper, body);
  float cover = max(body * .95, halo * .3);
  if (a * max(cover, halo) < .004) discard;
  outColor = vec4(light * a, cover * a);
}
`
