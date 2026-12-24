import { Badge, Box, Button, ButtonGroup, Flex, HStack, Link, Text, Tooltip } from '@chakra-ui/react'
import type { Availability, PersonWeek, SessionPlan, Vote } from '../api/types'
import { subtitle, timeIn } from '../format'
import { categoryScheme } from './category'

const VOTES: { vote: Vote; emoji: string; label: string }[] = [
  { vote: 'yes', emoji: '👍', label: 'Yes' },
  { vote: 'maybe', emoji: '🤷', label: 'Maybe' },
  { vote: 'no', emoji: '👎', label: 'No' },
]
const EMOJI: Record<Vote, string> = { yes: '👍', maybe: '🤷', no: '👎' }

const AVAILABILITY: Record<Availability, { bg: string; color: string; label: string }> = {
  free:   { bg: 'gray.100',   color: 'gray.700',  label: 'free' },
  busy:   { bg: 'red.50',     color: 'red.700',   label: 'busy' },
  booked: { bg: 'brand.100',  color: 'brand.800', label: 'booked' },
}

/** Why a class isn't an option for both of you, or null if it is. */
export function unavailableReason(s: SessionPlan, people: PersonWeek[]): string | null {
  if (s.is_cancelled) return 'Cancelled'
  if (s.isPast) return 'Already happened'
  const busy = people.filter(p => s.people[p.id]?.availability === 'busy').map(p => p.name)
  if (busy.length) return `${busy.join(' & ')} busy`
  if (!s.enoughSpots) {
    if (s.remaining === 0) return s.waitlist_full ? 'Full, waitlist full' : 'Full (waitlist open)'
    return `Only ${s.remaining} spot${s.remaining === 1 ? '' : 's'} left`
  }
  return null
}

/** "Tight for Simon" when someone has something else within 15 minutes of the class. */
export function tightWarning(s: SessionPlan, people: PersonWeek[]): string | null {
  const names = people.filter(p => s.people[p.id]?.tight).map(p => p.name)
  return names.length ? `Tight for ${names.join(' & ')}: something else within 15 min` : null
}

function spotsText(s: SessionPlan) {
  if (s.remaining == null) return null
  if (s.remaining === 0) return { text: 'Full', color: 'red.600' }
  const text = `${s.remaining} of ${s.capacity ?? '?'} left`
  if (s.remaining < Math.max(2, s.spotsNeeded)) return { text, color: 'red.600' }
  if (s.remaining <= 3) return { text, color: 'orange.600' }
  return { text, color: 'gray.500' }
}

export function SessionCard({ session: s, people, me, timeZone, onVote, dimmed }: {
  session: SessionPlan
  people: PersonWeek[]
  me: number
  timeZone: string
  onVote: (vote: Vote | null) => void
  dimmed?: boolean
}) {
  const reason = unavailableReason(s, people)
  const tight = !reason && !s.is_cancelled ? tightWarning(s, people) : null
  const spots = spotsText(s)
  const myVote = s.people[me]?.vote ?? null
  const scheme = categoryScheme(s.category)

  return (
    <Box bg="white" borderRadius="xl" p={3.5} boxShadow="0 1px 2px rgba(0,0,0,.05)"
      border="1px solid" borderColor={s.agreed ? 'brand.300' : 'blackAlpha.100'}
      opacity={dimmed ? 0.6 : 1}>
      <Flex gap={3.5}>
        <Box minW="3.25rem" textAlign="left">
          <Text fontWeight={700} fontSize="lg" lineHeight={1.1}
            textDecoration={s.is_cancelled ? 'line-through' : undefined}>
            {timeIn(s.starts_at, timeZone)}
          </Text>
          <Text fontSize="xs" color="gray.500">{s.duration_minutes} min</Text>
        </Box>

        <Box flex={1} minW={0}>
          <HStack spacing={2} flexWrap="wrap">
            <Badge colorScheme={scheme} variant="subtle" borderRadius="md" px={1.5}>{s.category}</Badge>
            {s.level && <Text fontSize="xs" color="gray.500">{s.level}</Text>}
            {s.agreed && <Badge colorScheme="brand" variant="solid" borderRadius="md">Agreed</Badge>}
          </HStack>
          <Text fontSize="sm" mt={1} noOfLines={1}>
            {subtitle(s.name)}{s.teacher && <Text as="span" color="gray.500"> · {s.teacher}</Text>}
          </Text>

          <HStack spacing={1.5} mt={2} flexWrap="wrap">
            {people.map(p => {
              const st = s.people[p.id]
              if (!st) return null
              const a = AVAILABILITY[st.availability]
              const isTight = st.tight && st.availability === 'free'
              const label = `${p.name}: ${a.label}${isTight ? ', but something else is within 15 min' : ''}${st.vote ? `, voted ${st.vote}` : ''}`
              return (
                <Tooltip key={p.id} label={label} hasArrow>
                  <HStack spacing={1} bg={isTight ? 'orange.50' : a.bg} color={isTight ? 'orange.800' : a.color}
                    borderRadius="full" px={2} py={0.5} fontSize="xs">
                    <Text fontWeight={600}>{p.name}</Text>
                    {st.availability !== 'free' && <Text>{a.label}</Text>}
                    {isTight && <Text>tight</Text>}
                    {st.vote && <Text>{EMOJI[st.vote]}</Text>}
                  </HStack>
                </Tooltip>
              )
            })}
            {spots && <Text fontSize="xs" color={spots.color} ml={1}>{spots.text}</Text>}
          </HStack>

          {reason && <Text fontSize="xs" color="gray.500" mt={1.5}>{reason}</Text>}
          {tight && <Text fontSize="xs" color="orange.700" mt={1.5}>{tight}</Text>}

          <Flex mt={2.5} align="center" gap={2} flexWrap="wrap">
            <ButtonGroup size="sm" isAttached variant="outline">
              {VOTES.map(v => (
                <Button key={v.vote} aria-label={v.label} aria-pressed={myVote === v.vote}
                  colorScheme={myVote === v.vote ? 'brand' : 'gray'}
                  variant={myVote === v.vote ? 'solid' : 'outline'}
                  onClick={() => onVote(myVote === v.vote ? null : v.vote)}>
                  {v.emoji}
                </Button>
              ))}
            </ButtonGroup>
            <Link href={s.link} isExternal fontSize="sm" color="brand.600" ml="auto">
              Momence ↗
            </Link>
          </Flex>
        </Box>
      </Flex>
    </Box>
  )
}
