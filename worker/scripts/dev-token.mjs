// Mints a login token for local development, signed with LOGIN_WITH_LINK_SECRET
// from .dev.vars, so you can sign in without login-with.link.
//
//   npm run dev:token -- you@example.com
//
// Then open the printed URL.
import { readFileSync } from 'node:fs'
import { SignJWT } from 'jose'

const email = process.argv[2]
if (!email) {
  console.error('usage: npm run dev:token -- <email>')
  process.exit(1)
}

const vars = Object.fromEntries(
  readFileSync(new URL('../../.dev.vars', import.meta.url), 'utf8')
    .split('\n')
    .filter(l => l.includes('=') && !l.trim().startsWith('#'))
    .map(l => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
)
if (!vars.LOGIN_WITH_LINK_SECRET) {
  console.error('LOGIN_WITH_LINK_SECRET is missing from .dev.vars')
  process.exit(1)
}

const token = await new SignJWT({ email })
  .setProtectedHeader({ alg: 'HS256' })
  .setIssuedAt()
  .setExpirationTime('30d')
  .sign(new TextEncoder().encode(vars.LOGIN_WITH_LINK_SECRET))

console.log(`http://localhost:8787/login?lwl-token=${token}`)
