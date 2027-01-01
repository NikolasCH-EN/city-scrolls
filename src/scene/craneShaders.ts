import { over, place } from './lifeShaders'
import { common } from './shaders'

// 仙鹤和骑鹤的人：和楼一起画，会被勾上墨线
export const craneVertex = /* glsl */ `
in vec4 part; // 哪个部位、沿羽毛走了多少、横过羽毛多少（整数位是第几根）、翅膀在哪一侧（±1），身上为 0
uniform vec2 uWing; // 扇到哪里、多用力
out vec3 vWorld; out vec3 vNormal; out vec3 vRest; flat out float vPart, vSeed; out vec2 vAlong;
void main(){
  vec3 p = position, n = normal;
  vRest = position; vPart = part.x; vAlong = vec2(part.y, fract(part.z)); vSeed = fract(floor(part.z) * .618);
  if (abs(part.w) == 1.) {
    // 翅膀分两节：上臂先动，翅尖慢半拍，往上收时略微弯起
    const float ROOT = .7, ELBOW = 4.2;
    float d = max(0., abs(p.z) - ROOT), inner = min(d, ELBOW), outer = d - inner;
    float up = .17 + uWing.y * .46 * sin(uWing.x), tip = .03 + uWing.y * (.66 * sin(uWing.x - .95) - .06);
    float bend = mix(up, tip, smoothstep(0., 1.6, outer));
    p.y += sin(up) * inner + sin(tip) * outer;
    p.z = part.w * (ROOT * step(.001, d) + cos(up) * inner + cos(tip) * outer) + (d > 0. ? 0. : position.z);
    n = vec3(n.x, n.y * cos(bend) + n.z * sin(bend) * part.w, n.z * cos(bend) - n.y * sin(bend) * part.w);
  }
  vec4 world = modelMatrix * vec4(p, 1.);
  vWorld = world.xyz; vNormal = mat3(modelMatrix) * n;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`

export const PART = { down: 0, neck: 1, beak: 2, leg: 3, covert: 4, quill: 5, pinion: 6, robe: 7, skin: 8, hat: 9, lamp: 10, pole: 11 }

export const craneFragment = /* glsl */ `${common}
uniform vec3 uSilk, uOchre, uInk;
in vec3 vWorld; in vec3 vNormal; in vec3 vRest; flat in float vPart, vSeed; in vec2 vAlong;
layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outInfo;
void main(){
  vec3 n = normalize(vNormal) * (gl_FrontFacing ? 1. : -1.);
  vec3 white = mix(uWhite, vec3(1), .55), black = mix(uInk, vec3(0), .15);
  float t = vAlong.x, glow = 0.;
  vec3 paint = white;
  if (vPart < .5) paint = mix(white, uSilk, .25 * smoothstep(.5, -.9, vRest.y)); // 肚子略暗
  else if (vPart < 1.5) { // 颈黑，枕后一抹白，头顶一点丹
    paint = black;
    if (vRest.x > 4.3 + (1. - smoothstep(-.1, .2, n.y)) * 1.4 || vRest.x < 2.7) paint = white;
    if (vRest.x > 5.86 && vRest.x < 6.5 && n.y > .35) paint = mix(uRed, vec3(.85, .16, .1), .45);
    if (vRest.x > 5.86 && n.y < .1) paint = black;
  }
  else if (vPart < 2.5) paint = mix(uOchre, uInk, .35);
  else if (vPart < 3.5) paint = mix(uInk, uSilk, .15);
  else if (vPart < 4.5) { // 覆羽：一排压一排的鳞纹
    vec2 q = vec2(abs(vRest.z) * 2.3, t * 5.);
    q.x += mod(floor(q.y), 2.) * .5;
    float scale = length(vec2(fract(q.x) - .5, fract(q.y) * .75));
    paint = mix(white, uInk, smoothstep(.06, 0., abs(scale - .52)) * .22);
  }
  else if (vPart < 6.5) { // 飞羽：中间一道羽轴。内侧的黑，翅尖的白
    paint = vPart < 5.5 ? black : white;
    float shaft = smoothstep(.1, .03, abs(vAlong.y - .5));
    paint = mix(paint, vPart < 5.5 ? uSilk : uInk, shaft * .3);
  }
  else if (vPart < 7.5) { // 朱衣，竖着几道衣褶
    float fold = noise(vec2(atan(vRest.z, vRest.x - .7) * 5., vRest.y * .5));
    paint = mix(uRed, uInk, smoothstep(.5, .8, fold) * .3);
  }
  else if (vPart < 8.5) paint = mix(uSilk, uOchre, .35);
  else if (vPart < 9.5) paint = mix(mix(uOchre, uSilk, .45), uInk, smoothstep(.35, .1, abs(fract(t * 6.) - .5)) * .16); // 斗笠一圈圈的篾
  else if (vPart < 10.5) { paint = mix(uRed, uGold, .3); glow = .95; }
  else paint = mix(uInk, uOchre, .4);

  float lit = sunlight(vWorld, n);
  vec3 color = wash(paint, mix(lit, 1., .25));
  if (uMode == 4 && vPart < 6.5) color = mix(color, uGold, dot(paint, vec3(.333)) * .45); // 漆器上用金粉画鹤
  color = mix(color, paint * .8, uNight * (vPart > 6.5 ? .5 : .3)); // 夜里留一点白，才看得见
  color = mix(color, mix(uGold, vec3(1), .35), glow * uNight);
  color += uGold * uNight * .5 * exp(-pow(distance(vRest, vec3(2.9, 2.5, 1.7)) * .55, 2.)) * step(vPart, 9.5); // 灯照亮身边
  outColor = vec4(color, abs(vPart - 6.) < .5 ? .45 : 1.); // 翅尖的羽毛细密，线放轻
  outInfo = vec4(n.x, n.y, .03 + vPart * .06 + vSeed * .05, depthOf(vWorld));
}
`

// 身边飘过的云，一朵一片，可以穿过去
export const puffVertex = /* glsl */ `${place}
uniform float uPuffs;
out vec2 vUv; out float vDist, vShow; flat out float vSeed;
void main(){
  const float BOX = 3600.;
  float i = float(gl_InstanceID);
  vec3 h = vec3(hash(vec2(i, 2.3)), hash(vec2(i, 7.1)), hash(vec2(i, 13.7)));
  vSeed = h.y;
  // 在镜头四周反复铺开；每朵在原地缓缓飘
  vec2 at = h.xz * BOX + vec2(uTime * 5., uTime * 1.5);
  at = cameraPosition.xz + mod(at - cameraPosition.xz + BOX * .5, BOX) - BOX * .5;
  vec3 spot = vec3(at.x, uFocus.z + mix(190., 760., h.y * h.y), at.y);
  float wide = mix(130., 330., h.x);
  vDist = distance(spot, cameraPosition);
  vShow = uPuffs * smoothstep(BOX * .5, BOX * .36, vDist) * smoothstep(70., 330., -(viewMatrix * vec4(spot, 1.)).z) * (1. - mistAt(spot, vDist) * .6);
  vUv = position.xy;
  gl_Position = vShow < .01 ? NOWHERE : facing(spot, vec2(wide, wide * .36));
}
`
export const puffFragment = /* glsl */ `${over}
uniform vec3 uMist;
in vec2 vUv; in float vDist, vShow; flat in float vSeed;
void main(){
  // 几团叠在一起，底平顶圆
  float body = 9.;
  for (int i = 0; i < 5; i++) {
    float f = float(i), r = mix(.24, .44, hash(vec2(f, vSeed * 30.)));
    vec2 c = vec2((f - 2.) * .29 + (hash(vec2(vSeed * 20., f)) - .5) * .15, -.42 + r * .75);
    body = min(body, length((vUv - c) * vec2(1.15, .62)) - r);
  }
  body += (fbm(vUv * vec2(3.2, 2.) + vSeed * 40. + uTime * .012) - .47) * .62;
  float a = smoothstep(.06, -.3, body) * smoothstep(-.95, -.35, vUv.y) * smoothstep(1., .7, abs(vUv.x)) * smoothstep(1., .7, vUv.y);
  a *= vShow * .82 * shown(vDist, 0., 90.);
  if (a < .004) discard;
  vec3 tone = mix(uMist, mix(uWhite, vec3(1), .3) * mix(vec3(1), uLight, uNight), (.35 + .4 * smoothstep(-.5, .6, vUv.y)) * (1. - uNight * .75));
  outColor = vec4(tone * a, a);
}
`
