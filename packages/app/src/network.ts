import { isIP } from 'node:net'

export const normalizeAddress = (address: string) => address.replace(/^::ffff:(?=\d+\.\d+\.\d+\.\d+$)/i, '')

export const subdomainsFromHost = (hostname?: string, offset = 2): string[] => {
  if (!hostname) return []
  const subdomains = isIP(hostname) ? [hostname] : hostname.split('.').reverse()
  return subdomains.slice(offset)
}
