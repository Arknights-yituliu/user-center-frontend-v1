export function accountTime(value: string | null | undefined): string {
  if (typeof value !== 'string' || !value.trim()) return '暂无记录'
  // 无时区的服务端时间按原值展示；带偏移的时间转为浏览器当地时间。
  const date = new Date(value.trim().replace(' ', 'T'))
  if (Number.isNaN(date.getTime())) return '暂无记录'
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}
