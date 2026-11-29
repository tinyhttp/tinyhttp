const pairSplitRegExp = /; */

/**
 * RegExps for the cookie grammar in RFC 6265 sec 4.1.1, matching the `cookie` module.
 * None of them accept `;`, so a name, value or attribute can't inject further attributes.
 *
 * cookie-name  = token (relaxed to any CHAR except CTLs, space, `;` and `=`)
 * cookie-value = *cookie-octet / ( DQUOTE *cookie-octet DQUOTE )
 * cookie-octet = %x21 / %x23-2B / %x2D-3A / %x3C-5B / %x5D-7E
 * domain-av    = "Domain=" subdomain (RFC 1034 sec 3.5, with an optional leading dot)
 * path-av      = "Path=" <any CHAR except CTLs or ";">
 */
const cookieNameRegExp = /^[\x21-\x3a\x3c\x3e-\x7e]+$/
const cookieValueRegExp = /^("?)[\x21\x23-\x2b\x2d-\x3a\x3c-\x5b\x5d-\x7e]*\1$/
const domainValueRegExp = /^([.]?[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)([.][a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$/i
const pathValueRegExp = /^[\x20-\x3a\x3d-\x7e]*$/

function tryDecode(str: string, decode: (str: string) => string) {
  try {
    return decode(str)
  } catch (_e) {
    return str
  }
}

/**
 * Parse a cookie header.
 *
 * Parse the given cookie header string into an object
 * The object has the various cookies as keys(names) => values
 *
 */
export function parse(
  str: string,
  options: {
    decode: (str: string) => string
  } = {
    decode: decodeURIComponent
  }
): Record<string, string> {
  const obj: Record<string, string> = {}
  const pairs = str.split(pairSplitRegExp)

  for (const pair of pairs) {
    let eqIdx = pair.indexOf('=')

    // skip things that don't look like key=value
    if (eqIdx < 0) continue

    const key = pair.slice(0, eqIdx).trim()
    let val = pair.slice(++eqIdx, pair.length).trim()

    // quoted values
    if ('"' === val[0]) val = val.slice(1, -1)

    // only assign once
    if (obj[key] == null) obj[key] = tryDecode(val, options.decode)
  }

  return obj
}

export type SerializeOptions = Partial<{
  encode: (str: string) => string
  maxAge: number
  domain: string
  path: string
  httpOnly: boolean
  secure: boolean
  sameSite: boolean | 'Strict' | 'strict' | 'Lax' | 'lax' | 'None' | 'none' | string
  expires: Date
}>

export function serialize(name: string, val: string, opt: SerializeOptions = {}): string {
  if (!opt.encode) opt.encode = encodeURIComponent

  if (!cookieNameRegExp.test(name)) throw new TypeError('argument name is invalid')

  const value = opt.encode(val)

  if (!cookieValueRegExp.test(value)) throw new TypeError('argument val is invalid')

  let str = `${name}=${value}`

  if (null != opt.maxAge) {
    const maxAge = opt.maxAge - 0

    if (Number.isNaN(maxAge) || !Number.isFinite(maxAge)) throw new TypeError('option maxAge is invalid')

    str += `; Max-Age=${Math.floor(maxAge)}`
  }

  if (opt.domain) {
    if (!domainValueRegExp.test(opt.domain)) throw new TypeError('option domain is invalid')

    str += `; Domain=${opt.domain}`
  }

  if (opt.path) {
    if (!pathValueRegExp.test(opt.path)) throw new TypeError('option path is invalid')

    str += `; Path=${opt.path}`
  }

  if (opt.expires) str += `; Expires=${opt.expires.toUTCString()}`

  if (opt.httpOnly) str += '; HttpOnly'

  if (opt.secure) str += '; Secure'

  if (opt.sameSite) {
    const sameSite = typeof opt.sameSite === 'string' ? opt.sameSite.toLowerCase() : opt.sameSite

    switch (sameSite) {
      case true:
      case 'strict':
        str += '; SameSite=Strict'
        break
      case 'lax':
        str += '; SameSite=Lax'
        break
      case 'none':
        str += '; SameSite=None'
        break
      default:
        throw new TypeError('option sameSite is invalid')
    }
  }

  return str
}
