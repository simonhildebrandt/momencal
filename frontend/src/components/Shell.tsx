import { Link as RouterLink, useLocation } from 'react-router-dom'
import { Box, Container, Flex, HStack, Link, Text } from '@chakra-ui/react'
import type { ReactNode } from 'react'

export function Shell({ children }: { children: ReactNode }) {
  const loc = useLocation()
  return (
    <Box minH="100vh">
      <Box as="header" position="sticky" top={0} zIndex={20} bg="rgba(246,243,238,.92)"
        backdropFilter="blur(10px)" borderBottom="1px solid" borderColor="blackAlpha.100">
        <Container maxW="2xl" py={3}>
          <Flex align="center">
            <Link as={RouterLink} to="/" _hover={{ textDecoration: 'none' }}>
              <Text fontWeight={700} fontSize="lg" letterSpacing="-.02em">
                momen<Text as="span" color="brand.500">cal</Text>
              </Text>
            </Link>
            <HStack spacing={5} ml="auto" fontSize="sm">
              <NavLink to="/" active={loc.pathname === '/'}>Plan</NavLink>
              <NavLink to="/settings" active={loc.pathname === '/settings'}>Settings</NavLink>
            </HStack>
          </Flex>
        </Container>
      </Box>
      <Container maxW="2xl" py={4} pb={16}>{children}</Container>
    </Box>
  )
}

function NavLink({ to, active, children }: { to: string; active: boolean; children: ReactNode }) {
  return (
    <Link as={RouterLink} to={to} color={active ? 'gray.900' : 'gray.500'} fontWeight={active ? 600 : 500}
      _hover={{ color: 'gray.900', textDecoration: 'none' }}>
      {children}
    </Link>
  )
}
