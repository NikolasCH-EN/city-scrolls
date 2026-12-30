// 竖排时阿拉伯数字挤在一起不好认，改写成汉字

const DIGITS = [...'〇一二三四五六七八九']

/** 0~99 的整数，如 22 写作“二十二” */
function count(n: number): string {
  if (n < 10) return n ? DIGITS[n] : '零'
  const tens = Math.floor(n / 10)
  return `${tens > 1 ? DIGITS[tens] : ''}十${n % 10 ? DIGITS[n % 10] : ''}`
}

/** 一万以内的整数读法，如 8340 写作“八千三百四十” */
function thousands(n: number, first = true): string {
  let [text, gap] = ['', false]
  for (const [unit, name] of [[1000, '千'], [100, '百'], [10, '十'], [1, '']] as const) {
    const d = Math.floor(n / unit) % 10
    if (!d) gap = text !== ''
    else {
      text += `${gap ? '零' : ''}${unit === 10 && first && !text && d === 1 ? '' : DIGITS[d]}${name}`
      gap = false
    }
  }
  return text
}
export function hanNumber(n: number): string {
  if (n < 1) return '零'
  const [high, low] = [Math.floor(n / 10_000), n % 10_000]
  return (high ? `${thousands(high)}万${low && low < 1000 ? '零' : ''}` : '') + thousands(low, !high)
}

/** 如“零下三度” */
export function hanTemperature(celsius: number): string {
  const n = Math.round(celsius)
  return `${n < 0 ? '零下' : ''}${count(Math.min(99, Math.abs(n)))}度`
}

/** 逐个数字照写，如“东经106.58°”写作“东经一〇六点五八度” */
export const hanDigits = (text: string) =>
  text.replace(/\d/g, (d) => DIGITS[Number(d)]).replaceAll('.', '点').replaceAll('°', '度')
