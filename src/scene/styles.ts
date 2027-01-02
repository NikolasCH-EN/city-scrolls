/** 一套颜料。ink 是勾线的颜色，gold 是夜里灯火的颜色，red 用在洪崖洞这类重点建筑上，petal 是春花，maple 是秋叶 */
export type Tint = Record<
  'mist' | 'sky' | 'light' | 'shade' | 'silk' | 'white' | 'ochre' | 'green' | 'blue' | 'red' | 'water' | 'ink' | 'gold' | 'sun' | 'petal' | 'maple',
  string
>

export interface Style {
  id: 'qinglu' | 'ink' | 'dunhuang' | 'porcelain' | 'lacquer' | 'rubbing' | 'nacre'
  seal: string // 印章上的字
  accent: [background: string, text: string] // 界面按钮的选中色
  mount: string // 装裱用的绫子
  tints: Record<'dawn' | 'noon' | 'dusk' | 'night', Tint>
  /** 画法。stroke 山石笔触，ripple 水纹，line 线条粗细，dry 飞白，mist 云雾，cloud 天上的云纹 */
  brush: { stroke: number; ripple: number; line: number; dry: number; mist: number; cloud: number }
}

export const RED: Style['accent'] = ['#b5382a', '#f6e9d2']

function tints(noon: Tint, dawn: Partial<Tint>, dusk: Partial<Tint>, night: Partial<Tint>): Style['tints'] {
  return { noon, dawn: { ...noon, ...dawn }, dusk: { ...noon, ...dusk }, night: { ...noon, ...night } }
}

// 顺序与着色器里的 uMode 对应
export const STYLES: Style[] = [
  {
    id: 'qinglu',
    seal: '千里江山',
    mount: '#8a9a86',
    accent: RED,
    brush: { stroke: 1, ripple: 0.22, line: 1, dry: 0.15, mist: 1, cloud: 0 },
    tints: tints(
      {
        mist: '#efe4c9', sky: '#d3d3bb', light: '#fffaf0', shade: '#b4c6c4', silk: '#e8d8b2', white: '#fbf5e6', ochre: '#bd8850',
        green: '#5b9a80', blue: '#23618c', red: '#a8452b', water: '#c9cfb6', ink: '#2b2a27', gold: '#d9a441', sun: '#c8402c', petal: '#eeb0ab', maple: '#c65a2e',
      },
      { mist: '#e6e7da', sky: '#a9c5c4', light: '#ffeed8', shade: '#a9c0c6', water: '#c3d2c8' },
      { mist: '#edc592', sky: '#c4866a', light: '#ffd9a2', shade: '#a48f9c', water: '#dcb98c', ink: '#33261f' },
      { mist: '#234a63', sky: '#0b2033', light: '#6d8fa6', shade: '#3d5f78', water: '#17374d', ink: '#0a1a28', gold: '#f3c566' },
    ),
  },
  {
    id: 'ink',
    seal: '墨分五色',
    mount: '#77736b',
    accent: RED,
    brush: { stroke: 1.6, ripple: 0.13, line: 1.25, dry: 0.75, mist: 1.45, cloud: 0 },
    tints: tints(
      {
        mist: '#f3efe4', sky: '#e4e0d4', light: '#ffffff', shade: '#a9aaa8', silk: '#ece7da', white: '#fbf8f0', ochre: '#cdc6b6',
        green: '#8a8e8a', blue: '#34393c', red: '#6e3a30', water: '#f0ece1', ink: '#17181a', gold: '#e2c98f', sun: '#b8352a', petal: '#dfa9a2', maple: '#a4604a',
      },
      { mist: '#eceded', sky: '#cfd4d5', shade: '#a3a9ac' },
      { mist: '#ecd9c0', sky: '#d3b597', ochre: '#c99f78', light: '#fff0dc', shade: '#9c948f' },
      { mist: '#596065', sky: '#23282c', light: '#8d9498', shade: '#565d62', water: '#474e53', ink: '#0d0e10', gold: '#f2dca6' },
    ),
  },
  {
    id: 'dunhuang',
    seal: '莫高遗韵',
    mount: '#a8683f',
    accent: ['#9c3a22', '#f6e6c8'],
    brush: { stroke: 0.5, ripple: 0.3, line: 1.35, dry: 0.25, mist: 0.75, cloud: 0.8 },
    tints: tints(
      {
        mist: '#e4cfa6', sky: '#d8ad7c', light: '#fff6e4', shade: '#b59f93', silk: '#dcc095', white: '#f1e6cf', ochre: '#b4603c',
        green: '#4fa08a', blue: '#2a6c9c', red: '#a8321f', water: '#86b9ad', ink: '#3b1f16', gold: '#dca63c', sun: '#c23a22', petal: '#efc2ae', maple: '#b8482a',
      },
      { mist: '#dcd6b8', sky: '#9fc0b2' },
      { mist: '#e2a877', sky: '#a9513a', light: '#ffd8a8', shade: '#9a6f6c', water: '#86a08a' },
      { mist: '#2b4f6b', sky: '#141f38', light: '#7d8ea3', shade: '#475a78', water: '#1d4560', ink: '#150f18', gold: '#f0bd54' },
    ),
  },
  {
    id: 'porcelain',
    seal: '天青烟雨',
    mount: '#5876a8',
    accent: ['#1f459c', '#ffffff'],
    brush: { stroke: 0.9, ripple: 0.5, line: 1.1, dry: 0.1, mist: 0.95, cloud: 0.75 },
    tints: tints(
      {
        mist: '#f5f7f7', sky: '#e6edf4', light: '#ffffff', shade: '#a9bfe0', silk: '#eef3f7', white: '#ffffff', ochre: '#b9cbe6',
        green: '#6c93cf', blue: '#1f459c', red: '#17398f', water: '#e3ecf6', ink: '#14307c', gold: '#dfeaf8', sun: '#1f459c', petal: '#ffffff', maple: '#b0605a', // 秋叶用釉里红
      },
      { mist: '#eef4f7', sky: '#c9dcec' },
      // 黄昏加入釉里红
      { mist: '#f6e9e3', sky: '#ecc9bd', light: '#fff3ec', shade: '#b3a6c8', ochre: '#d08a7b', red: '#a8352c', sun: '#b23a30' },
      { mist: '#2c57ad', sky: '#102a6b', light: '#8aa8de', shade: '#4c70b8', water: '#173a8c', ink: '#0b1f57', gold: '#f2f7ff' },
    ),
  },
  {
    id: 'lacquer',
    seal: '描金漆绘',
    mount: '#4a1a14',
    accent: ['#dfae4e', '#2a0f0b'],
    brush: { stroke: 0.7, ripple: 0.55, line: 0.9, dry: 0.2, mist: 0.8, cloud: 0.8 },
    tints: tints(
      {
        mist: '#a3301f', sky: '#7d1d14', light: '#ffffff', shade: '#a08580', silk: '#8c2418', white: '#b5452b', ochre: '#a63c22',
        green: '#6d1a14', blue: '#3d0f0d', red: '#d79b38', water: '#4c0f0b', ink: '#e3b353', gold: '#ffd986', sun: '#f0c25c', petal: '#f3cfa0', maple: '#dd8a34',
      },
      { mist: '#b4482f', sky: '#8c2a1b' },
      { mist: '#7d2418', sky: '#3f0f0c', silk: '#6d1b13', white: '#8f3322', ochre: '#852c1a', water: '#2f0b09' },
      {
        mist: '#2a1712', sky: '#0d0908', silk: '#1a110e', white: '#2e1d16', ochre: '#2b1813', green: '#14100f', blue: '#0a0808',
        water: '#070505', red: '#8d3a1e', ink: '#c9983f', gold: '#ffdf94',
      },
    ),
  },
  {
    id: 'rubbing',
    seal: '金石永寿',
    mount: '#8d8778',
    accent: RED,
    brush: { stroke: 1.1, ripple: 0.6, line: 1.35, dry: 0.35, mist: 0.8, cloud: 0.7 },
    // 四种拓法：清晨是淡墨的蝉翼拓，白天是乌金拓，黄昏是朱拓
    tints: tints(
      {
        mist: '#4a4743', sky: '#1f1d1c', light: '#ffffff', shade: '#6b6967', silk: '#282523', white: '#3a3633', ochre: '#23201e',
        green: '#1f1e1c', blue: '#151413', red: '#b5372a', water: '#1a1817', ink: '#f2ebdb', gold: '#e9d9b0', sun: '#c23e2e', petal: '#7a746c', maple: '#57504a',
      },
      { mist: '#b3ac9d', sky: '#8f897c', silk: '#857f73', white: '#948d80', ochre: '#7b7468', green: '#6a655b', blue: '#57534b', water: '#736d62', ink: '#f6f1e5', petal: '#b8b0a2' },
      { mist: '#b4523d', sky: '#7d2417', silk: '#8a2a1c', white: '#9c3a29', ochre: '#84281a', green: '#741f12', blue: '#5f170c', red: '#2a0f0a', water: '#6b1c10', ink: '#f8e6d0', sun: '#f6dfc4', petal: '#c46a52', maple: '#a2402c' },
      { mist: '#2c2b2d', sky: '#0f0f10', silk: '#1d1c1d', white: '#262526', ochre: '#1b1918', green: '#161616', blue: '#0e0e0f', water: '#121213', ink: '#cfc7b4', gold: '#f0cd7c' },
    ),
  },
  {
    id: 'nacre',
    seal: '流光溢彩',
    mount: '#1f2a2c',
    accent: ['#bfe3da', '#14201e'],
    brush: { stroke: 0.6, ripple: 0.75, line: 0.9, dry: 0.15, mist: 0.75, cloud: 0.6 },
    tints: tints(
      {
        mist: '#2a2322', sky: '#120e0e', light: '#ffffff', shade: '#8a8a94', silk: '#1b1515', white: '#2b2424', ochre: '#231a18',
        green: '#16201d', blue: '#0f1419', red: '#c9452f', water: '#0d0b0c', ink: '#c9a45a', gold: '#ffe0a0', sun: '#ece6da', petal: '#f0c0cc', maple: '#d98a5a',
      },
      { mist: '#27313c', sky: '#131b25' },
      { mist: '#4a2622', sky: '#1f0f10' },
      { mist: '#15141b', sky: '#060608', ink: '#a98a4c', water: '#070608' },
    ),
  },
]
