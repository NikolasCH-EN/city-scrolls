import { over } from './lifeShaders'

// 星图：星是圆点，星官用细线相连。平时只有星，观星时才连线

const project = /* glsl */ `
uniform sampler2D uInfo;
uniform mat3 uSphere; // 从赤道坐标转到当地地平
vec4 aloft(vec3 dir){ return projectionMatrix * viewMatrix * vec4(cameraPosition + dir * 45000., 1.); }
/** 贴近地平的星看不清 */
float clearAt(float up){ return smoothstep(.015, .17, up); }
`
const veil = /* glsl */ `
float open(){ return uNight * uNight * (1. - min(1., max(max(uRain, uSnow), uFog) * 1.6)) * shown(58000., 0., 6000.); }
`

export const starVertex = /* glsl */ `
uniform float uScale, uTime, uChart;
in vec3 star; // 星等、色指数、种类：0 散星，1 属于某个星官，2 行星
flat out float vSize, vTint, vKind; out float vShow;
${project}
void main(){
  vec3 dir = uSphere * position;
  float bright = pow(clamp((5.6 - star.x) / 7., 0., 1.4), 1.6);
  float size = 1.7 + bright * 8. + uChart * step(.5, star.z) * 1.4;
  vShow = clearAt(dir.y) * mix(.4, 1., smoothstep(.0, .3, bright)) * (1. - .22 * sin(uTime * (1.5 + fract(star.x * 7.7) * 2.) + position.x * 90.) * step(star.z, 1.5));
  vSize = (size + 3.) * uScale; vTint = star.y; vKind = star.z;
  gl_PointSize = vSize;
  gl_Position = vShow < .01 ? vec4(2., 2., 2., 1.) : aloft(dir);
}
`
export const starFragment = /* glsl */ `${over}
uniform float uChart;
flat in float vSize, vTint, vKind; in float vShow;
${veil}
void main(){
  float r = length(gl_PointCoord - .5) * vSize, edge = vSize * .5 - 1.5 * uScale;
  float disc = smoothstep(edge + .8, edge - .8, r);
  // 大星在星图上画成圈，中间留一点
  float hollow = uChart * step(.5, vKind) * step(5.5 * uScale, vSize);
  disc *= 1. - hollow * .75 * smoothstep(edge - 1. * uScale, edge - 1.8 * uScale, r) * smoothstep(edge * .3, edge * .42, r);
  vec3 tone = mix(vec3(.82, .9, 1.), vec3(1., .72, .45), smoothstep(-.1, 1.7, vTint));
  tone = mix(tone, mix(uGold, vec3(1), .25), uMode == 4 ? .8 : .3);
  float a = disc * vShow * open();
  if (a < .01) discard;
  outColor = vec4(tone * a, a * .8);
}
`

export const lineVertex = /* glsl */ `
uniform float uScale, uPicked;
in vec3 from, to;
in vec2 which; // 第几个星官、是不是二十八宿
out float vShow, vSide; flat out float vPicked, vChief;
${project}
void main(){
  vec3 a = uSphere * from, b = uSphere * to;
  vec4 p = aloft(a), q = aloft(b);
  vPicked = step(abs(which.x - uPicked), .5); vChief = which.y;
  if (p.w <= 0. || q.w <= 0. || max(a.y, b.y) < 0.) { gl_Position = vec4(2., 2., 2., 1.); return; }
  vec2 screen = vec2(textureSize(uInfo, 0)) * .5;
  vec2 s = p.xy / p.w * screen, e = q.xy / q.w * screen, way = e - s;
  float length_ = max(length(way), .01), gap = min(6. * uScale, length_ * .3); // 两头离星留一点空
  way /= length_;
  float thick = (.9 + max(vPicked, vChief * .35)) * uScale;
  vec2 spot = (position.y < 0. ? s + way * gap : e - way * gap) + vec2(-way.y, way.x) * position.x * thick;
  vSide = position.x;
  vShow = clearAt(position.y < 0. ? a.y : b.y);
  gl_Position = vec4(spot / screen, 0., 1.);
}
`
export const lineFragment = /* glsl */ `${over}
uniform float uChart;
in float vShow, vSide; flat in float vPicked, vChief;
${veil}
void main(){
  float a = smoothstep(1., .3, abs(vSide)) * vShow * uChart * open() * mix(mix(.26, .62, vChief), 1., vPicked);
  if (a < .01) discard;
  outColor = vec4(mix(mix(uGold, uWhite, .35 * (1. - vChief)), vec3(1), vPicked * .4) * a, a);
}
`
