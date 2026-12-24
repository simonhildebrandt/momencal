import { useEffect } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Box, Button, Code, Heading, Stack, Text } from '@chakra-ui/react'
import { useAuth } from '../providers/AuthProvider'
import { loginConfigured, loginUrl } from '../loginWithLink'

export default function LoginPage() {
  const [params] = useSearchParams()
  const { login, token } = useAuth()
  const navigate = useNavigate()
  const error = params.get('error')
  const incoming = params.get('lwl-token')
  const next = params.get('lwl-state') ?? params.get('next') ?? '/'
  const safeNext = next.startsWith('/') && !next.startsWith('//') ? next : '/'

  useEffect(() => {
    if (incoming) {
      login(incoming)
      navigate(safeNext, { replace: true })
    } else if (token && !error) {
      navigate('/', { replace: true })
    }
  }, [])

  return (
    <Box minH="100vh" display="flex" alignItems="center" justifyContent="center" px={6}>
      <Stack spacing={5} maxW="sm" textAlign="center">
        <Heading size="lg" letterSpacing="-.02em">momen<Box as="span" color="brand.500">cal</Box></Heading>
        <Text color="gray.600">Find pilates classes you can both make, and agree on which to book.</Text>
        {error === 'auth' && <Text color="red.600">Your sign-in has expired. Please sign in again.</Text>}
        {error === 'private' && <Text color="red.600">That email address isn’t on the guest list for this app.</Text>}
        {incoming ? (
          <Text color="gray.500">Signing in…</Text>
        ) : loginConfigured ? (
          <Button size="lg" onClick={() => { window.location.href = loginUrl(safeNext) }}>
            Email me a sign-in link
          </Button>
        ) : (
          <Text fontSize="sm" color="gray.500">
            Sign-in isn’t configured (no <Code>LWL_KEY</Code>). For local development run{' '}
            <Code>npm run dev:token -- you@example.com</Code> and open the link it prints.
          </Text>
        )}
      </Stack>
    </Box>
  )
}
