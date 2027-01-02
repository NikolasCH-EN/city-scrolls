// 渲染分两步：先把颜色、法线、编号、距离画到两张图上，再在合成时勾墨线、铺云雾、染绢纸。
export const common = /* glsl */ `
precision highp float;
#define LACQUER (uMode == 4 || uMode == 6)
#define RUBBING (uMode == 5)
#define NACRE (uMode == 6)
uniform float uTime, uNight;
uniform vec3 uSun, uLight, uShade;
uniform mat4 uShadowMatrix;
uniform highp sampler2D uShadowMap;
uniform float uShadow;
uniform int uMode; // 风格，顺序见 styles.ts
uniform vec3 uWhite, uRed;
uniform float uStroke, uRipple, uLine, uDry, uMistGain, uCloud;
uniform float uRain, uSnow, uFog; // 天气，0~1
uniform float uBloom, uFresh, uAutumn, uBare, uPlum; // 草木，见 season.ts
uniform vec3 uPetal, uMaple;
uniform float uScale; // 画面高度相对 900 像素的倍数，纸纹和雨雪的大小随它变
uniform sampler2D uNoise;
uniform float uFlat; // 1 表示横向长卷的平行投影
uniform vec3 uGaze; // 平行投影时的视线方向
uniform float uCity; // 楼群、街道画出多少，1 是全部，0 只剩山川

/** 离镜头多远。平行投影时所有视线平行，量的是深度 */
float depthOf(vec3 p){ return uFlat > .5 ? dot(p - cameraPosition, uGaze) : distance(p, cameraPosition); }

float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return textureLod(uNoise, (i + f + .5) / 256., 0.).r; // 随机数存在贴图里，比逐点计算省显卡
}
float fbm(vec2 p){ float v = 0., a = .5; for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + 17.1; a *= .5; } return v; }

/** 太阳直射的比例。边缘用噪声晕开，像淡墨 */
float sunlight(vec3 p, vec3 n){
  float facing = smoothstep(-.05, .3, dot(n, uSun));
  vec3 q = p + n * 3.;
  q.xz += (vec2(noise(p.xz * .12), noise(p.zx * .12 + 9.)) - .5) * 5.;
  vec3 s = (uShadowMatrix * vec4(q, 1.)).xyz;
  if (s.x < .002 || s.y < .002 || s.x > .998 || s.y > .998 || s.z > 1.) return facing;
  float lit = 0.; vec2 texel = 1.4 / vec2(textureSize(uShadowMap, 0));
  for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++)
    lit += step(s.z - .0012, texture(uShadowMap, s.xy + vec2(i, j) * texel).r);
  return facing * lit / 9.;
}
uniform vec3 uGold;
vec3 wash(vec3 color, float lit){ return color * mix(uShade, uLight, mix(1. - uShadow, 1., lit)); }

vec3 eyeward(vec3 p){ return uFlat > .5 ? -uGaze : normalize(cameraPosition - p); }

/** 积雪：朝上的面先白，边缘不齐 */
vec3 snowed(vec3 color, vec3 p, float up, float lit){
  float cover = smoothstep(.55, .85, up + (fbm(p.xz * .02) - .5) * .5) * uSnow;
  vec3 snow = LACQUER ? mix(uGold, uWhite, .7) : wash(mix(uWhite, vec3(1), .6), lit);
  return mix(color, snow, cover * .88);
}
`

/** 螺钿的材质，只能用在片元着色器里 */
const craft = /* glsl */ `
/** 螺钿：贝壳的虹彩跟着观看的角度变。piece 是这一片的随机数 */
vec3 nacre(vec3 p, vec3 n, float piece, float lit){
  vec3 v = eyeward(p);
  float grain = noise(p.xz * .06 + p.y * .11 + piece * 60.);
  float face = dot(normalize(n + vec3(piece - .5, .1, fract(piece * 7.3) - .5) * .55), v);
  float phase = face * 1.25 + piece * .42 + grain * .3 + v.y * .6;
  vec3 hue = .5 + .5 * cos(6.2832 * (phase + vec3(.0, .36, .62)));
  vec3 shell = mix(vec3(.86, .90, .88), .35 + hue * .75, .5);
  float flash = pow(max(0., 1. - abs(fract(face * 2.2 + piece) - .5) * 2.), 3.);
  return shell * mix(.8, 1.3, lit) * mix(1., .55, uNight) + flash * .3 * (.4 + .6 * lit);
}
`

/** 云雾，合成时和叠加的那一层都要用 */
export const mist = /* glsl */ `
uniform vec3 uAxis; uniform float uEnd; // 长卷的方向和半长
uniform vec2 uJoint; // 双城合璧的接缝在哪里（米），第二个数为 1 才有
/** 云雾浓度：越远越浓，低处比高处浓，近处有游动的云带 */
float mistAt(vec3 p, float dist){
  float drift = fbm(p.xz * .00055 + vec2(uTime * .006, 0.));
  float low = smoothstep(420., 30., p.y);
  float far = 1. - exp(-pow(max(dist - 3200., 0.) / 11000., 1.25));
  float band = smoothstep(.45, .68, drift) * smoothstep(230., 20., p.y) * smoothstep(2900., 5600., dist) * smoothstep(600., 2600., length(p.xz)); // 不遮市中心
  float fog = (1. - exp(-max(dist - 1200., 0.) / 3800.)) * mix(.75, 1.1, low) * mix(.75, 1.15, drift);
  float mist = max((far * mix(.62, 1.25, low) + band * .95) * uMistGain, fog * uFog);
  if (uFlat > .5) {
    // 长卷：天头和卷首卷尾留白，山头从云里露出来
    float top = smoothstep(5900., 8600., dist - p.y * 3.4 + (drift - .5) * 2000.);
    float ends = smoothstep(uEnd - 1100., uEnd - 60., abs(dot(p, uAxis)) + (drift - .5) * 700.);
    // 双城合璧：接着另一座城的那头，化得更早更缓
    if (uJoint.y > .5) ends = max(ends, smoothstep(uEnd - 2300., uEnd - 200., dot(p, uAxis) * sign(uJoint.x) + (drift - .5) * 1100.));
    mist = max(mist, max(top, ends));
  }
  return clamp(mist, 0., 1.);
}
`

export const terrainVertex = /* glsl */ `
out vec3 vWorld; out vec3 vNormal;
void main(){ vWorld = position; vNormal = normal; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }
`
export const cableVertex = /* glsl */ `
uniform float uSink;
out vec3 vWorld;
void main(){ vWorld = position - vec3(0, uSink, 0); gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.); }
`

export const terrainFragment = /* glsl */ `${common}${craft}
uniform sampler2D uNear, uFar;
uniform float uNearHalf, uFarHalf;
uniform vec3 uSilk, uOchre, uGreen, uBlue, uWater, uInk;
in vec3 vWorld; in vec3 vNormal;
layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outInfo;

/** 海水纹：一排压一排的同心圆弧 */
float seaPattern(vec2 p){
  vec2 px = fwidth(p);
  float w = max(px.x, px.y);
  float first = ceil((p.y - 1.) * 2.);
  for (int i = 0; i < 4; i++) {
    float row = first + float(i), shift = mod(row, 2.);
    float x = mod(p.x - shift + 1., 2.) - 1.;
    float d = length(vec2(x, p.y - row * .5));
    if (d > 1.) continue;
    float ring = min(abs(fract(d * 3. - uTime * .06) - .5) / 3., 1. - d);
    return smoothstep(.035 + w, .035, ring) * smoothstep(.3, .1, w);
  }
  return 0.;
}

/** 地面图红色通道的低段是屋顶，高段是水 */
float roofs(float r){ return clamp(r / .3, 0., 1.) * smoothstep(.42, .33, r); }

void main(){
  vec3 n = normalize(vNormal);
  float dist = depthOf(vWorld);
  vec2 edge = abs(vWorld.xz);
  float inside = smoothstep(uNearHalf - 100., uNearHalf - 700., max(edge.x, edge.y));
  vec3 mask = mix(texture(uFar, vWorld.xz / uFarHalf * .5 + .5).rgb, texture(uNear, vWorld.xz / uNearHalf * .5 + .5).rgb, inside);
  if (uCity < 1. && inside > 0.) { // 见山：泳池、球场这些小块跟着楼群一起隐去，只留大的水面和林子
    vec3 broad = textureLod(uNear, vWorld.xz / uNearHalf * .5 + .5, log2(float(textureSize(uNear, 0).x) / 260.)).rgb;
    float gone = (1. - uCity) * inside;
    mask.r *= mix(1., smoothstep(.12, .4, broad.r), gone);
    mask.g = mix(mask.g, broad.g, gone);
  }
  float water = smoothstep(.42, .58, mask.r + (fbm(vWorld.xz * .02) - .5) * .16);

  // 山：山脚赭石，山腰石绿，山头石青
  float h = vWorld.y, slope = 1. - n.y;
  float patchy = fbm(vWorld.xz * .0016);
  float rise = h + (patchy - .5) * 240.;
  mask.b *= smoothstep(.15, .7, uCity);
  vec3 land = mix(uSilk, uOchre, .35 * patchy);
  land = mix(land, mix(uOchre, uGreen, smoothstep(.35, .6, patchy)), (1. - uCity) * .4 * inside); // 没有了街巷，平地上长出草木
  // 草木随季节变色：一片片地红，一片片地谢
  float grove = fbm(vWorld.xz * .0045 + 31.), copse = noise(vWorld.xz * .021 + 5.);
  vec3 green = mix(uGreen, uSilk, uFresh * .16);
  green = mix(green, mix(uMaple, uOchre, smoothstep(.35, .7, copse)), uAutumn * smoothstep(.36, .62, grove) * .78);
  green = mix(green, mix(uOchre, uSilk, .45), uBare * smoothstep(.3, .65, grove) * .5);
  vec3 wooded = mix(green, uPetal, uBloom * smoothstep(.5, .66, copse * .5 + grove * .55) * (LACQUER ? .2 : .6));
  land = mix(land, green, smoothstep(70., 260., rise + slope * 260.) * .92);
  land = mix(land, uBlue, smoothstep(330., 620., rise + slope * 160.) * .95);
  land = mix(land, mix(wooded, uBlue, smoothstep(.45, .7, patchy) * (1. - max(uAutumn, uBloom) * .6)), mask.g * .62);
  // 画不下的矮房子：远看是一片片屋顶，背光一侧压一道影子
  float roof = roofs(mask.r) * inside * smoothstep(.45, .95, uCity);
  float shaded = max(roofs(texture(uNear, (vWorld.xz + normalize(uSun.xz + 1e-4) * 6.) / uNearHalf * .5 + .5).r) * inside * smoothstep(.45, .95, uCity) - roof, 0.);
  // 皴：顺着坡面的干笔
  float along = fbm(vec2(dot(vWorld.xz, normalize(vec2(-n.z, n.x) + 1e-4)) * .035, h * .012));
  float strokes = smoothstep(.52, .7, along) * smoothstep(.04, .3, slope);
  land = mix(land, mix(uInk, land, RUBBING ? .1 : .45), min(strokes * .55 * uStroke, .9));
  // 点苔
  vec2 cell = vWorld.xz / 34.;
  float dots = smoothstep(.34, .2, distance(fract(cell), .5 + (vec2(hash(floor(cell)), hash(floor(cell) + 7.)) - .5) * .5));
  land = mix(land, mix(uInk, uGreen, .35), dots * step(.62, hash(floor(cell) + 3.)) * smoothstep(60., 200., rise) * smoothstep(9000., 4000., dist) * (LACQUER ? 0. : .55) * (1. - roof));
  float block = noise(vWorld.xz * .005), house = noise(vWorld.xz * .07);
  vec3 tile = mix(mix(uBlue, uSilk, .28), mix(uGreen, uSilk, .2), block * .8);
  land = mix(land, mix(tile, mix(uSilk, uOchre, .4), smoothstep(.45, .75, house) * .7), roof * .8);
  land = mix(land, land * uShade, shaded * .8);
  float lit = sunlight(vWorld, n);
  if (NACRE) { // 山上、林子里撒贝片，屋顶是碎片
    vec2 flake = vWorld.xz / 25.; vec2 id = floor(flake);
    vec2 off = (vec2(hash(id), hash(id + 7.)) - .5) * .45;
    float piece = hash(id + 3.);
    float chip = smoothstep(.36, .24, max(abs(fract(flake).x - .5 - off.x), abs(fract(flake).y - .5 - off.y)) * (1. + piece));
    float amount = max(smoothstep(50., 420., rise + slope * 300.) * .6, mask.g * .4);
    vec3 shell = nacre(vWorld, n, piece, lit);
    land = mix(land, shell * mix(vec3(1), vec3(.62, 1., .86), mask.g), chip * step(piece * .96, amount) * smoothstep(11000., 3500., dist));
    land = mix(land, shell, max(strokes * .35, roof * .5 * step(.3, house)));
  }
  land = wash(land, lit);
  land = snowed(land, vWorld, n.y - (1. - n.y) * 1.5, lit);
  land = mix(land, uGold, mask.b * uNight * (.5 + .5 * noise(vWorld.xz * .03)) * .5);
  land = mix(land, LACQUER ? uInk : uSilk * uLight, mask.b * (1. - uNight) * .55);

  // 水：细密的网纹，留白为底
  vec2 p = vWorld.xz / 26.;
  float wave = p.y + .42 * sin(p.x * .9 + 1.6 * sin(p.y * .55) + uTime * .5) + noise(p * .23) * 3.;
  float width = fwidth(wave);
  float ripple = smoothstep(.09 + width, .09, abs(fract(wave) - .5)) * smoothstep(.55, .2, width) * smoothstep(.35, .6, noise(p * .35 + uTime * .03));
  vec3 view = uFlat > .5 ? -uGaze : normalize(cameraPosition - vWorld);
  vec3 river = mix(uWater, uSilk * uLight, .25 * fbm(vWorld.xz * .004 + 3.));
  if (uMode > 2) ripple = seaPattern(vWorld.xz / 85.); // 瓷器和漆器上画的是海水纹
  river = mix(river, NACRE ? nacre(vWorld, vec3(0, 1, 0), noise(vWorld.xz * .004) * .8, 1.) * .78 : uInk, ripple * uRipple);
  // 日光在江面上的反射，落在太阳的镜面方向
  vec3 tilt = normalize(vec3((noise(p * 1.7 + uTime * .4) - .5) * .3, 1., (noise(p.yx * 1.7 - uTime * .4) - .5) * .3));
  float glint = pow(max(dot(reflect(-view, tilt), uSun), 0.), 90.);
  river = mix(river, mix(uLight, uGold, .5), clamp(glint * 1.4, 0., .9) * uShadow * (uMode > 2 ? .15 : 1.));
  river *= mix(1., .82, (1. - sunlight(vWorld, vec3(0, 1, 0))) * uShadow);
  // 岸线
  float shore = smoothstep(.0, .5, water) * smoothstep(1., .5, water);

  vec3 color = mix(land, river, water);
  color = mix(color, uInk, shore * .55);
  outColor = vec4(color, 1.);
  outInfo = vec4(n.x, n.y, 0., dist);
}
`

export const cityVertex = /* glsl */ `
in vec4 info, face; // face：法线 + 楼的大小
uniform float uSink; // 楼群沉下去多少米
out vec3 vWorld; out vec3 vNormal; out vec4 vInfo; flat out float vKind; out float vSize;
void main(){ vWorld = position; vWorld.y -= uSink; vNormal = face.xyz; vSize = face.w * 127. * projectionMatrix[1][1] * 450.; // 除以距离就是在 900 像素高的画面上占多少像素
  vInfo = vec4(info.xyz, fract(info.w)); vKind = floor(info.w); gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.); }
`

export const cityFragment = /* glsl */ `${common}${craft}
uniform vec3 uSilk, uOchre, uGreen, uBlue, uInk;
in vec3 vWorld; in vec3 vNormal; in vec4 vInfo; flat in float vKind; in float vSize;
layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outInfo;

/** 间距为 step 的细线；画面上太密时自动隔几条画一条 */
float rule(float v, float step, float minPixels){
  float px = fwidth(v);
  float level = max(0., ceil(log2(minPixels * px / step)));
  float gap = step * exp2(level);
  float d = abs(fract(v / gap + .5) - .5) * gap;
  return smoothstep(px * 1.1, px * .2, d);
}

void main(){
  vec3 n = normalize(vNormal);
  float dist = depthOf(vWorld), seed = vInfo.w;
  float landmark = step(.965, seed);
  float detail = smoothstep(3., 15., uFlat > .5 ? vSize : vSize / dist); // 远处的小楼不再逐栋刻画，颜色按街坊连成片
  float r = mix(noise(vWorld.xz * .005), fract(seed * 57.31), max(detail, .25));
  float lit = sunlight(vWorld, n);
  vec3 color; float lamp = 0.;

  if (vKind < .5) { // 墙：淡彩平涂，墨线分层
    vec3 paint = r < .4 ? mix(uSilk, uWhite, .5) : r < .6 ? mix(uSilk, uOchre, .55) : r < .82 ? mix(uSilk, uGreen, .38) : mix(uSilk, uBlue, .42);
    paint = mix(paint, uRed, landmark);
    // 染：上重下轻，像一笔从楼顶带下来
    float wet = vInfo.y / max(vInfo.z, 1.);
    paint *= mix(1.05, .86, smoothstep(.2, 1., wet)) * mix(.95, 1.05, noise(vec2(vInfo.x * .06 + seed * 90., vInfo.y * .03)));
    color = wash(paint, lit);
    if (NACRE) { // 一片片贝壳拼成墙，片与片之间露出黑漆
      float unit = exp2(max(0., ceil(log2(length(fwidth(vWorld)) * 5. / 6.4)))) * 6.4;
      vec2 tile = vec2(vInfo.x / unit, vInfo.y / unit), id = floor(tile), f = abs(fract(tile) - .5);
      float piece = hash(id + floor(seed * 800.));
      float body = smoothstep(.49, .42, max(f.x, f.y)) * mix(1., .25, step(.84, piece)) * mix(.45, 1., detail);
      color = mix(color, nacre(vWorld, n, mix(seed, piece, .5), lit) * mix(vec3(1), vec3(1.05, .42, .34), landmark), body * .92);
    }
    float floors = rule(vInfo.y, 3.2, 4.5), columns = rule(vInfo.x, 4., 6.);
    if (NACRE) floors = columns = 0.;
    color = mix(color, uInk, max(floors * .3, columns * .14) * detail * (1. - uNight * .6));
    // 灯火：格子大小随远近变化，保证看得清
    float px = max(fwidth(vInfo.x), fwidth(vInfo.y));
    float grid = exp2(max(0., ceil(log2(px * 3.6 / 3.2))));
    vec2 cell = vec2(vInfo.x / (4. * grid), vInfo.y / (3.2 * grid));
    vec2 f = fract(cell);
    float pane = smoothstep(.12, .22, f.x) * smoothstep(.88, .78, f.x) * smoothstep(.18, .3, f.y) * smoothstep(.85, .75, f.y);
    float on = step(mix(.66, .12, landmark), hash(floor(cell) + floor(seed * 997.)));
    lamp = pane * on * uNight;
    // 近地面的灯光往上漫
    color += uGold * uNight * exp(-max(vInfo.y, 0.) / 14.) * .28;
  } else if (vKind < 1.5) { // 平屋顶
    color = wash(mix(mix(uSilk, uGreen, .18 + r * .3), uRed, landmark * .8), lit);
    if (NACRE) color = mix(color, nacre(vWorld, n, seed, lit) * .8, .35);
    color = snowed(color, vWorld, 1., lit);
  } else if (vKind < 2.5) { // 瓦顶
    vec3 tile = mix(mix(uBlue, uSilk, .28), mix(uGreen, uSilk, .2), r * .8);
    tile = mix(tile, mix(uOchre, uGold, .35), .8 * landmark); // 宫殿和洪崖洞用黄瓦
    color = wash(tile, lit);
    if (NACRE) color = mix(color, nacre(vWorld, n, seed, lit), .5);
    color = mix(color, uInk, rule(dot(vWorld.xz, normalize(vec2(-n.z, n.x) + 1e-4)), 1.6, 3.5) * .3 * detail);
    color = snowed(color, vWorld, .72, lit);
    lamp = landmark * uNight * smoothstep(1.2, .2, vInfo.y - floor(vInfo.y / 10.) * 10. - 7.5) * .35;
  } else if (vKind < 3.5) { // 桥
    color = wash(mix(uSilk, uOchre, .35), lit);
    color = snowed(color, vWorld, n.y, lit);
    lamp = uNight * .5;
  } else if (vKind > 4.5) { // 光洁的壳面：穹顶、帆形屋顶
    vec3 glaze = r < .4 ? mix(uWhite, uSilk, .12) : r < .6 ? mix(uSilk, uOchre, .5) : r < .82 ? mix(uSilk, uGreen, .6) : mix(uBlue, uSilk, .35);
    color = wash(mix(glaze, uRed, landmark), lit);
    color = snowed(color, vWorld, n.y, lit);
    lamp = uNight * .3;
  } else if (vInfo.z > 10.) { // 帆，一道道竹篾
    color = mix(mix(uSilk, uOchre, .25 + seed * .9), uWhite, .25) * uLight;
    color = mix(color, uInk, rule(vInfo.y - 9., 3.3, 3.) * .4);
    lamp = uNight * .4 * smoothstep(40., 8., vInfo.y);
  } else { // 船身和篷
    color = mix(uInk, uOchre, seed > .5 ? .5 : .3);
    lamp = uNight * (seed > .5 ? .55 : 0.);
  }
  color = mix(color, uGold, lamp);
  outColor = vec4(color, detail); // 透明度里存墨线的轻重
  outInfo = vec4(n.x, n.y, seed + vKind * .013, dist);
}
`

export const treeVertex = /* glsl */ `
in vec4 tree;
out vec2 vUv; out vec3 vWorld; out float vSeed;
void main(){
  vUv = uv; vSeed = fract(tree.x * .37 + tree.z * .11);
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vWorld = tree.xyz + right * position.x * tree.w * .9 + vec3(0, position.y * tree.w, 0);
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.);
}
`

export const treeFragment = /* glsl */ `${common}${craft}
uniform vec3 uSilk, uOchre, uGreen, uBlue, uInk;
in vec2 vUv; in vec3 vWorld; in float vSeed;
layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outInfo;

/** 到线段 ab 的距离 */
float stick(vec2 p, vec2 a, vec2 b){ vec2 d = b - a; return distance(p, a + d * clamp(dot(p - a, d) / dot(d, d), 0., 1.)); }

/** 落了叶的树：主干上斜出几根枝条，枝上再分一叉 */
float twigs(vec2 p, float px){
  float thin = max(.011, px * .36);
  float d = stick(p, vec2(0), vec2((vSeed - .5) * .1, .62)) - max(.02, thin);
  for (int i = 0; i < (px > .05 ? 3 : 6); i++) { // 远处的小树少画几根，免得糊成墨团
    float f = float(i), side = mod(f, 2.) * 2. - 1., high = .2 + f * .075;
    vec2 a = vec2((vSeed - .5) * .1 * high / .62, high);
    vec2 b = a + vec2(side * (.34 - f * .025), .3 + fract(vSeed * 31. + f * .37) * .12);
    vec2 m = mix(a, b, .5);
    d = min(d, min(stick(p, a, b), stick(p, m, m + vec2(side * .04, .24))) - thin);
  }
  return d;
}

void main(){
  vec2 p = vUv - vec2(.5, 0.);
  float px = fwidth(vUv.x), kind = fract(vSeed * 17.31), luck = fract(vSeed * 91.7);
  bool plum = luck < .16 * uPlum, bare = kind < .74 * uBare || plum;
  float small = smoothstep(.018, .075, px);
  if (bare) {
    if (!plum && fract(vSeed * 53.9) < small * .5) discard;
    float d = twigs(p, px), bud = 1.;
    if (plum) for (int i = 0; i < 9; i++) { // 梅花：疏疏落落点在枝上
      float f = float(i), side = mod(f, 2.) * 2. - 1.;
      bud = min(bud, distance(p, vec2(side * (.06 + fract(vSeed * 13. + f * .29) * .27), .36 + fract(vSeed * 7. + f * .41) * .5)) - max(.05, px * .6));
    }
    if (min(d, bud) > 0.) discard;
    float lit = sunlight(vWorld, vec3(0, 1, 0));
    vec3 color = bud < 0. ? wash(mix(uPetal, RUBBING ? uInk : uRed, .55 + luck), lit) : wash(mix(mix(uInk, uOchre, .3), uSilk, .2 + small * .45), lit);
    color = snowed(color, vWorld, .5 + vUv.y * .2, lit);
    outColor = vec4(color, 1.);
    outInfo = vec4(0., 1., 0., depthOf(vWorld));
    return;
  }
  // 几团墨点叠成一棵树
  float crown = 9.;
  for (int i = 0; i < 4; i++) {
    float a = float(i) * 2.1 + vSeed * 9.;
    crown = min(crown, length((p - vec2(sin(a) * .2, .55 + cos(a * 1.7) * .2)) * vec2(1., 1.35)) - .2);
  }
  crown += (noise(vUv * 11. + vSeed * 50.) - .5) * .16;
  float trunk = max(abs(p.x + sin(p.y * 6. + vSeed * 6.) * .03) - .025, p.y - .6);
  if (min(crown, trunk) > 0.) discard;
  float lit = sunlight(vWorld, vec3(0, 1, 0));
  vec3 leaf = mix(mix(uGreen, uBlue, vSeed * .6), uSilk, uFresh * .2);
  if (kind < .85 * uAutumn) leaf = mix(uMaple, mix(uOchre, uGold, .6), smoothstep(.35, .75, luck));
  if (luck < .68 * uBloom) leaf = mix(uPetal, uWhite, fract(luck * 37.) * .5);
  leaf *= mix(.72, 1.08, smoothstep(.25, .9, vUv.y));
  vec3 color = crown < 0. ? wash(leaf, lit) : uInk;
  if (crown < 0.) color = snowed(color, vWorld, .45 + vUv.y * .45, lit);
  if (NACRE && crown < 0.) color = mix(color, nacre(vWorld, normalize(vec3(p.x, .5, p.y)), vSeed, lit) * vec3(.5, .9, .78), .55);
  color = mix(color, uInk, smoothstep(-.035, 0., crown) * step(crown, 0.) * .4);
  outColor = vec4(color, 1.);
  outInfo = vec4(0., 1., 0., depthOf(vWorld));
}
`

export const cableFragment = /* glsl */ `${common}
uniform vec3 uInk, uSilk;
in vec3 vWorld;
layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outInfo;
void main(){ outColor = vec4(mix(mix(uInk, uSilk, .4), uGold, uNight), 1.); outInfo = vec4(0., 1., 8., depthOf(vWorld)); } // 编号大于 1：合成时不再勾边
`

// 天空先占位：记成极远的距离，抗锯齿时山脊边缘才不会混出错误的近距离
export const skyVertex = /* glsl */ `
void main(){ gl_Position = vec4(position.xy, 1., 1.); }
`
export const skyFragment = /* glsl */ `precision highp float;
uniform vec3 uMist;
layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outInfo;
void main(){ outColor = vec4(uMist, 1.); outInfo = vec4(0., 1., 0., 60000.); }
`

export const screenVertex = /* glsl */ `
out vec2 vUv; out vec3 vRay; out vec3 vFrom;
uniform mat4 uInverse; uniform float uFlat; uniform vec3 uGaze;
void main(){
  vUv = uv;
  vec4 far = uInverse * vec4(position.xy, 1., 1.);
  vRay = far.xyz / far.w - cameraPosition;
  vFrom = cameraPosition;
  if (uFlat > .5) { // 每个像素各有一条平行的视线，都从镜头所在的平面出发
    vec3 p = far.xyz / far.w;
    vRay = uGaze;
    vFrom = p - uGaze * dot(p - cameraPosition, uGaze);
  }
  gl_Position = vec4(position.xy, 0., 1.);
}
`

export const composeFragment = /* glsl */ `${common}${mist}
uniform sampler2D uColor, uInfo;
uniform vec3 uMist, uSkyTop, uInk, uSunColor;
uniform vec2 uPixel;
uniform vec3 uMoon;
uniform vec2 uOrigin; // 长卷里当前画面左下角在整幅画上的像素位置
uniform float uMetre; // 长卷上一米是多少像素
uniform vec3 uGreen, uBlue, uOchre;
uniform vec3 uDisc; // 长卷上的日月：位置（像素）和半径
uniform float uDraw; // 落笔成画的进度，1 是画完了
in vec2 vUv; in vec3 vRay; in vec3 vFrom;
out vec4 outColor;

/** 雨是斜斜的细线，雪是飘落的圆点，各分远近三层 */
vec3 weather(vec3 color, vec2 px){
  if (uRain > .01) {
    vec3 pen = LACQUER ? uGold : mix(uInk, uWhite, uNight);
    for (int i = 0; i < 3; i++) {
      float size = 1. + float(i) * .7;
      vec2 p = vec2(px.x + px.y * .16, px.y) / size;
      float column = floor(p.x / 9.), pace = 1. + hash(vec2(column, i)) * .5;
      float y = p.y / 170. + uTime * 2.6 * pace + hash(vec2(column, float(i) + 9.)) * 7.;
      float here = step(hash(vec2(column, floor(y)) + float(i) * 3.), .2 + .4 * uRain);
      float length = mix(.18, .42, hash(vec2(floor(y), column)));
      float streak = smoothstep(.0, .1, fract(y)) * smoothstep(length, length * .6, fract(y));
      float thin = smoothstep(.95, .3, abs(fract(p.x / 9.) * 9. - 4.5) * size);
      color = mix(color, pen, here * streak * thin * (.2 + .08 * float(i)) * min(1., uRain * 1.6));
    }
  }
  // 落花和落叶：疏疏几片，边飘边翻
  float fallen = max(uBloom, uAutumn) * (1. - max(uRain, uSnow));
  if (fallen > .05) for (int i = 0; i < 2; i++) {
    float f = float(i), size = 150. + f * 90.;
    vec2 p = px / size + vec2(uTime * -.05 + sin(uTime * .5 + f * 2.) * .12, uTime * (.17 - f * .04)) + f * 19.7;
    vec2 id = floor(p);
    if (hash(id + 51.) > .34 * fallen) continue;
    vec2 q = (fract(p) - .5 - (vec2(hash(id + 7.), hash(id + 31.)) - .5) * .6) * size;
    float a = uTime * (.6 + hash(id)) + hash(id + 3.) * 6.3;
    q = mat2(cos(a), -sin(a), sin(a), cos(a)) * q;
    float r = 3.4 + f * 1.2, flip = .35 + .5 * abs(sin(uTime * 1.1 + hash(id + 9.) * 6.3));
    float d = length(vec2(q.x, q.y / flip)) - r * (1. - .35 * abs(q.x) / r);
    vec3 tone = uBloom > uAutumn ? uPetal : mix(uMaple, uOchre, hash(id + 13.));
    color = mix(color, mix(tone, uInk, .12), smoothstep(1., -.6, d) * .8 * (1. - uNight * .6));
  }
  if (uSnow > .01) {
    vec3 flake = LACQUER ? uGold : vec3(1);
    for (int i = 0; i < 3; i++) {
      float size = 26. + float(i) * 22.;
      vec2 p = px / size + vec2(sin(uTime * .3 + float(i) * 2.) * .5 + uTime * .06, uTime * (.95 - float(i) * .15));
      vec2 id = floor(p);
      vec2 at = .5 + (vec2(hash(id + float(i) * 7.), hash(id + 31.)) - .5) * .7;
      float radius = (1.2 + float(i) * .7 + hash(id + 3.)) / size;
      float d = distance(fract(p), at);
      color = mix(color, flake, smoothstep(radius * 1.3, radius * .6, d) * step(hash(id + 77.), .35 + .5 * uSnow) * .85);
    }
  }
  return color;
}

/** 祥云：几团同心圆叠成云头，底边是拖长的云尾。返回（线，底色） */
vec2 scrollCloud(vec3 ray){
  float a = atan(ray.x, -ray.z) / 6.28318 * 18. + uTime * .003;
  float id = mod(floor(a), 18.);
  if (hash(vec2(id, 3.)) < .3) return vec2(0);
  float size = mix(.045, .08, hash(vec2(id, 5.)));
  vec2 q = vec2((fract(a) - .5 + (hash(vec2(id, 9.)) - .5) * .6) * .349, ray.y - mix(.036, .062, hash(vec2(id, 7.)))) / size;
  // 画面右上角要题字，会碰到题款的云整朵不画
  float perRadian = uPixel.x / max(abs(dFdx(a)) * .349, 1e-6);
  float right = vUv.x + (1.1 - q.x) * size * perRadian;
  float shown = smoothstep(.02, -.02, right - (uPixel.y > uPixel.x ? .9 : .72));
  if (hash(vec2(id, 11.)) < .5) q.x = -q.x;
  float w = fwidth(ray.y) / size;
  float line = 0., fill = 0.;
  // 前面的云团先判断，挡住后面的
  vec3 puffs[5] = vec3[5](vec3(-.42, .0, .2), vec3(.36, .0, .24), vec3(-.05, .06, .27), vec3(.62, .0, .13), vec3(.14, .25, .24));
  if (q.y > 0.) for (int i = 0; i < 5; i++) {
    float d = length(q - puffs[i].xy);
    if (d > puffs[i].z) continue;
    float gap = puffs[i].z / 3.;
    float ring = min(abs(fract(d / gap + .5) - .5) * gap, puffs[i].z - d);
    line = d < gap * .5 ? 0. : smoothstep(.012 + w, .012, ring);
    fill = 1.;
    break;
  }
  float tail = max(smoothstep(.014 + w, .014, abs(q.y)) * smoothstep(1.15, .7, abs(q.x + .1)),
                   smoothstep(.011 + w, .011, abs(q.y + .075)) * smoothstep(.75, .35, abs(q.x - .3)));
  return vec2(max(line, tail), fill) * shown;
}

uniform mat3 uSphere;
/** 银河：沿着银道的一条光带，朝人马座一侧更宽更亮，中间有暗缝 */
float river(vec3 ray){
  vec3 star = ray * uSphere; // 转回赤道坐标
  float off = dot(star, vec3(-.8677, -.1981, .4560)), centre = .5 + .5 * dot(star, vec3(-.0549, -.8734, -.4839));
  float wide = mix(.012, .032, centre);
  float grain = fbm(star.xy * 7. + star.z * 5.3), dust = fbm(star.yz * 9. - star.x * 6.1 + 3.);
  float band = exp(-off * off / wide) * smoothstep(.22, .75, grain + centre * .16);
  band *= 1. - .75 * smoothstep(.42, .62, dust) * exp(-off * off / (wide * .22)) * smoothstep(.3, .8, centre);
  return band * mix(.2, .34, centre) * smoothstep(.02, .3, ray.y);
}

const vec3 PAPER = vec3(.86, .83, .75); // 拓片的纸
float haze = 0.; // 当前像素的云雾浓度
/** 各种风格的材质感 */
vec3 finish(vec3 color, vec2 px){
  if (uMode == 1) {
    // 水墨：墨往四周洇开，深浅不匀
    float wet = fbm(px * .01);
    vec2 r = uPixel * (1.5 + 3.5 * wet);
    vec3 bleed = (texture(uColor, vUv + r).rgb + texture(uColor, vUv - r).rgb + texture(uColor, vUv + r * vec2(1, -1)).rgb + texture(uColor, vUv + r * vec2(-1, 1)).rgb) * .25;
    float drop = min(0., dot(bleed, vec3(.333)) - dot(color, vec3(.333)));
    color += drop * .35 * (1. - uNight) * (1. - haze);
    float dark = 1. - dot(color, vec3(.333));
    color *= 1. + (wet - .5) * .55 * dark;
  } else if (uMode == 2) {
    // 壁画：颜料零星剥落，露出泥地
    float wear = fbm(px * .009 + 4.) * .5 + fbm(px * .07) * .5;
    vec3 plaster = mix(vec3(.80, .68, .50), color, uNight * .65);
    color = mix(color, plaster * (.94 + .12 * noise(px * .3)), smoothstep(.585, .605, wear) * .5);
  } else if (uMode == 3) {
    // 青花：蓝料积聚处更深，外面一层釉光
    float blue = clamp(color.b - color.r, 0., 1.);
    color *= 1. - blue * (fbm(px * .05) - .42) * .6;
    color += smoothstep(.55, .0, distance(vUv, vec2(.24, .9))) * .05 * (1. - uFlat);
  } else if (uMode == 4) {
    // 漆器：漆面反光，加洒金
    color += vec3(1., .8, .6) * smoothstep(.75, .0, abs(vUv.x * .5 + vUv.y - 1.05)) * .035 * (1. - uFlat);
    vec2 cell = floor(px / 2.);
    color = mix(color, uGold, step(.9993, fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453)) * .7);
  } else if (RUBBING) {
    // 拓包一下下拍上去，浓淡不匀；石面的坑和裂缝拍不到墨，露出纸
    vec3 sheet = mix(PAPER, PAPER * vec3(.62, .6, .56), uNight);
    float pat = fbm(mat2(.8, .6, -.6, .8) * px * .021) * .7 + fbm(px * .006 + 2.) * .7;
    color *= mix(.78, 1.28, clamp(pat, 0., 1.));
    float pits = smoothstep(.725, .765, fbm(px * .055 + 9.) * .6 + noise(px * .33) * .4);
    float lean = px.x * .8 + px.y * .35 + (fbm(px * .02) - .5) * 60.;
    float scar = smoothstep(.9, .2, abs(mod(lean, 760.) - 380.)) * smoothstep(.45, .6, noise(px * .012 + 4.));
    color = mix(color, sheet, max(pits * .7, scar * .75) * mix(1., .55, smoothstep(.3, .6, dot(color, vec3(.333)))));
    color = mix(color, sheet, step(.95, hash(floor(px * .8))) * .09);
  } else if (NACRE) {
    // 推光漆的反光，漆里有极细的贝屑
    color += vec3(.8, .95, 1.) * smoothstep(.7, .0, abs(vUv.x * .5 + vUv.y - 1.05)) * .03 * (1. - uFlat);
    vec2 cell = floor(px / 2.);
    float dust = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
    color = mix(color, .55 + .45 * cos(6.2832 * (fract(dust * 9173.) + vec3(0., .36, .62))), step(.9982, dust) * .6);
  }
  return color;
}

/** 两城之间的远山：三重山影，山头勾线，山脚化进云里。at 从接缝和画底量起，单位米 */
vec3 hills(vec3 color, vec2 at){
  float spread = smoothstep(3000., 900., abs(at.x)), soft = 1.2 / uMetre;
  for (int i = 0; i < 3; i++) {
    float f = float(i), x = at.x * (.0013 + .0005 * f) + f * 37.3 + 90.;
    float top = 940. - f * 270. + (fbm(vec2(x, f * 9.1)) - .47) * (1250. - f * 260.) + (noise(vec2(at.x * .03, f)) - .5) * 16.;
    float below = top * mix(.35, 1., spread) - at.y;
    if (below < -soft * 2.) continue;
    float body = smoothstep(-soft, soft, below) * spread;
    float foot = exp(-max(below, 0.) / (210. - f * 25.));
    vec3 tone = mix(uBlue, uGreen, clamp(f * .45 + below * .0016, 0., 1.));
    tone = mix(tone, uInk, smoothstep(.56, .7, fbm(at * vec2(.02, .006) + f * 5.)) * .3 * uStroke);
    color = mix(color, uMist, body * smoothstep(600., 0., below)); // 近山挡住远山
    color = mix(color, tone, body * foot * (.42 + f * .2));
    color = mix(color, mix(uInk, uGold, uNight * .7), smoothstep(soft * 1.8, 0., abs(below)) * spread * (.3 + f * .15));
  }
  return color;
}

/** 进度走到 from 与 to 之间时，次序为 order（0~1）的地方轮到了没有 */
float turn(float from, float to, float order, float soft){
  float t = (uDraw - from) / (to - from) * (1. + soft);
  return smoothstep(order, order + soft, t);
}

void main(){
  vec3 ray = normalize(vRay);
  vec2 px = gl_FragCoord.xy / uScale + uOrigin;
  vec4 info = texture(uInfo, vUv);
  vec4 paint = texture(uColor, vUv);
  vec3 color = paint.rgb;
  // 天：绢底，近地平线处与云雾同色
  float up = max(ray.y, 0.);
  vec3 sky = mix(uMist, uSkyTop, smoothstep(0., .34, up + (fbm(ray.xz * 3. + ray.y * 6.) - .5) * .1));
  float cloud = smoothstep(.52, .78, fbm(vec2(ray.x * 5. + uTime * .004, ray.z * 5. + ray.y * 26.)));
  sky = mix(sky, uMist * 1.03, cloud * .5 * smoothstep(.0, .06, up));
  if (uCloud > 0. && uFlat < .5) {
    vec2 scroll = scrollCloud(ray);
    sky = mix(sky, mix(uMist, uWhite, .5), scroll.y * uCloud * .7);
    sky = mix(sky, mix(uInk, uGold, uNight), scroll.x * uCloud);
  }
  if (RUBBING) sky = mix(sky, uInk, smoothstep(.35, .1, abs(fract(px.x / 6. + noise(px * .02) * .8) - .5)) * .06 * noise(px * vec2(.3, .03))); // 石面上留着凿痕
  float veil = min(1., max(max(uRain, uSnow), uFog) * 1.6); // 雨雪雾天看不见日月星辰
  // 日月画得比实际大，位置是真实的
  float sun = dot(ray, uSunColor.r < 0. ? vec3(0) : uSun);
  if (uNight < .6) {
    float disc = smoothstep(.99955, .99968, sun);
    sky = mix(sky, uSunColor, disc * .95 * (1. - veil));
    sky = mix(sky, uSunColor, pow(max(sun, 0.), 40.) * .16 * (1. - veil));
  }
  if (uNight > .2 && uMoon.y > 0.) sky = mix(sky, mix(uGold, vec3(1), .5), smoothstep(.9996, .9997, dot(ray, uMoon)) * uNight * (1. - veil));
  if (uNight > .2) sky += mix(uGold, vec3(.85, .92, 1.), .7) * river(ray) * uNight * (1. - veil);
  sky = mix(sky, mix(uMist, uSkyTop, .35), veil * .75);

  if (uFlat > .5) sky = uMist;
  // 落笔成画：washed 是上色的浓淡，rim 是颜料积在水迹边上的一圈
  float washed = 1., rim = 0., blot = 0.;
  if (uDraw < 1.) {
    blot = clamp((fbm(px * .0045 + 7.) - .22) * 1.5 + (fbm(px * .03) - .5) * .22, 0., 1.) * .75 + (1. - vUv.x) * .25;
    float first = turn(.42, .78, blot, .05), second = turn(.6, .95, blot, .12);
    washed = first * .42 + second * .58;
    rim = first * (1. - turn(.45, .81, blot, .1)) * .5;
    sky = mix(uMist, sky, turn(.62, 1., blot, .3));
  }
  if (info.a > 58000.) { color = sky; haze = 1.; }
  else {
    vec3 world = vFrom + ray * info.a;
    // 勾线：物体编号、朝向、远近发生突变的地方落墨。取样点略微抖动，线条才像手画的
    float wobble = noise(px * .045) - .5;
    vec2 o = uPixel * uLine * (1. + wobble * .9);
    float ink = 0.;
    for (int i = 0; i < 4; i++) {
      vec2 dir = i == 0 ? vec2(1, 0) : i == 1 ? vec2(-1, 0) : i == 2 ? vec2(0, 1) : vec2(0, -1);
      vec4 s = texture(uInfo, vUv + dir * o * .75);
      if (s.b > 1.1 || info.b > 1.1) continue;
      float d = s.a;
      float jump = smoothstep(.02, .09, (d - info.a) / info.a);
      float body = max(step(.001, info.b), step(.001, s.b));
      float other = smoothstep(.002, .008, abs(s.b - info.b)) * step(info.a - 4., d);
      float fold = smoothstep(.25, .7, distance(s.rg, info.rg)) * step(.001, info.b);
      float weight = body < .5 ? 1. : info.b > .001 && (d >= info.a || s.b < .001) ? paint.a : texture(uColor, vUv + dir * o * .75).a;
      ink = max(ink, max(jump, body * max(other, fold * .6)) * mix(.12, 1., weight));
    }
    ink *= mix(.55, 1., noise(px * .02 + 5.)) * mix(1., .3, smoothstep(2500., 9000., info.a));
    // 飞白：干笔拖过纸面，线条时断时续
    float bristle = noise(px * vec2(.35, .09)) * .6 + noise(px * .7) * .4;
    ink *= mix(1., smoothstep(.22, .62, bristle), uDry);
    vec3 pen = mix(uInk, uGold * .8, uNight * .75 * step(.001, info.b));
    if (uDraw < 1.) {
      // 先勾山形，再勾楼；都从右往左画过去，每栋楼有先有后
      float across = (1. - vUv.x) * .7 + noise(px * .012) * .3;
      float solid = step(.001, info.b);
      float drawn = mix(turn(0., .34, across, .07), turn(.14, .56, across * .65 + hash(vec2(floor(info.b * 800.), 3.)) * .35, .05), solid);
      // 楼层线、屋瓦、皴笔原本画在颜色里，挑出来当墨线
      vec3 near = vec3(0);
      for (int i = 0; i < 4; i++) near += texture(uColor, vUv + (i < 2 ? vec2(float(i) * 2. - 1., 0) : vec2(0, float(i) * 2. - 5.)) * uPixel * 1.6).rgb * .25;
      float fine = clamp(abs(dot(near - color, vec3(.333))) * 5. - .05, 0., .55);
      ink = max(ink, fine * (1. - washed)) * drawn;
      color = mix(uMist, color, washed) * (1. - rim * .22);
    }
    color = mix(color, pen, ink * .85);
    float mist = mistAt(world, info.a);
    color = mix(color, uMist, mist);
    haze = max(mist, 1. - washed);
  }
  if (uFlat > .5) { // 天头上的一轮日月，被山和近处的楼挡住
    float disc = smoothstep(uDisc.z + 1., uDisc.z - 1., distance(px, uDisc.xy));
    color = mix(color, mix(uSunColor, mix(uGold, vec3(1), .5), uNight), disc * smoothstep(.5, .9, haze) * .9 * (1. - veil));
  }

  if (uJoint.y > .5) color = mix(color, hills(color, vec2(px.x / uMetre - uEnd - uJoint.x, px.y / uMetre)), haze);
  color = uDraw < 1. ? mix(color, weather(color, px), smoothstep(.85, 1., uDraw)) : weather(color, px);
  color = finish(color, px);

  // 绢：经纬纹理和岁月的斑驳
  float weave = (sin(px.x * 1.9) * sin(px.y * 1.9)) * .012 + (hash(px) - .5) * .022;
  float age = (fbm(px * .0035) - .5) * .09;
  color *= 1. + (weave + age) * mix(1., .6, uNight) * (uMode == 3 || LACQUER ? .25 : 1.); // 瓷和漆是光滑的
  vec2 v = vUv - .5;
  color *= 1. - dot(v, v) * .22 * (1. - uFlat);
  outColor = vec4(color, 1.);
}
`
