import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link as RouterLink, useSearchParams } from 'react-router-dom'
import {
  Alert, AlertDescription, AlertIcon, Badge, Box, Button, Flex, Heading, HStack, IconButton, Link,
  Spinner, Stack, Text, useToast,
} from '@chakra-ui/react'
import { getPlan, setVote } from '../api/plan'
import { errorMessage } from '../api/client'
import type { Plan, PersonWeek, SessionPlan, Vote } from '../api/types'
import { ago, dayKey, longDay, shortDate, subtitle, timeIn } from '../format'
import { SessionCard } from '../components/SessionCard'

type View = 'options' | 'all'

export default function PlanPage() {
  const [params, setParams] = useSearchParams()
  const week = params.get('week') ?? undefined
  const [plan, setPlan] = useState<Plan | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [view, setView] = useState<View>('options')
  const toast = useToast()

  const load = useCallback(() => {
    setError(null)
    getPlan(week).then(setPlan).catch(err => setError(errorMessage(err)))
  }, [week])

  useEffect(() => { setPlan(null); load() }, [load])

  // Pick up the other person's votes when coming back to the app.
  useEffect(() => {
    const onFocus = () => document.visibilityState === 'visible' && load()
    document.addEventListener('visibilitychange', onFocus)
    return () => document.removeEventListener('visibilitychange', onFocus)
  }, [load])

  const vote = async (sessionId: number, v: Vote | null) => {
    if (!plan) return
    const previous = plan
    setPlan(applyVote(plan, sessionId, v))
    try {
      await setVote(sessionId, v)
    } catch (err) {
      setPlan(previous)
      toast({ status: 'error', title: 'Couldn’t save your vote', description: errorMessage(err) })
    }
  }

  const goWeek = (w: string) => setParams(w === plan?.week.target ? {} : { week: w })

  if (error) {
    return <Alert status="error" borderRadius="lg"><AlertIcon /><AlertDescription>{error}</AlertDescription></Alert>
  }
  if (!plan) return <Flex justify="center" py={16}><Spinner color="brand.500" /></Flex>

  return (
    <Stack spacing={5}>
      <WeekHeader plan={plan} onWeek={goWeek} />
      <Quota people={plan.people} me={plan.me} />
      <Agreed plan={plan} />
      <Week plan={plan} view={view} onView={setView} onVote={vote} />
      <Text fontSize="xs" color="gray.400" textAlign="center">
        Classes checked {ago(plan.scheduleSyncedAt)}
      </Text>
    </Stack>
  )
}

function applyVote(plan: Plan, sessionId: number, vote: Vote | null): Plan {
  return {
    ...plan,
    sessions: plan.sessions.map(s => {
      if (s.id !== sessionId) return s
      const people: SessionPlan['people'] = { ...s.people, [plan.me]: { ...s.people[plan.me], vote } }
      const states = Object.values(people)
      const everyoneHere = states.length > 0 && states.length >= plan.expectedPeople
      return { ...s, people, agreed: everyoneHere && states.every(x => x.vote === 'yes') }
    }),
  }
}

function WeekHeader({ plan, onWeek }: { plan: Plan; onWeek: (w: string) => void }) {
  const { week } = plan
  const isTarget = week.start === week.target
  return (
    <Flex align="center" gap={2}>
      <IconButton aria-label="Previous week" size="sm" variant="ghost" colorScheme="gray"
        onClick={() => onWeek(week.prev)} icon={<Text fontSize="lg">‹</Text>} />
      <Box flex={1} textAlign="center">
        <Heading size="md" letterSpacing="-.01em">
          {shortDate(week.start)} – {shortDate(week.end)}
        </Heading>
        {isTarget
          ? <Badge colorScheme="brand" mt={1}>Time to plan this week</Badge>
          : <Link fontSize="xs" color="brand.600" onClick={() => onWeek(week.target)}>
              Go to the week to plan now
            </Link>}
      </Box>
      <IconButton aria-label="Next week" size="sm" variant="ghost" colorScheme="gray"
        onClick={() => onWeek(week.next)} icon={<Text fontSize="lg">›</Text>} />
    </Flex>
  )
}

function Quota({ people, me }: { people: PersonWeek[]; me: number }) {
  return (
    <Stack spacing={2}>
      <HStack spacing={3} justify="center" flexWrap="wrap">
        {people.map(p => (
          <HStack key={p.id} spacing={2} bg="white" borderRadius="full" px={3} py={1.5}
            border="1px solid" borderColor="blackAlpha.100">
            <Text fontSize="sm" fontWeight={600}>{p.name}</Text>
            <HStack spacing={1}>
              {Array.from({ length: Math.max(p.quota, p.bookings) }, (_, i) => (
                <Box key={i} w={2.5} h={2.5} borderRadius="full"
                  bg={i < p.bookings ? 'brand.500' : 'blackAlpha.200'} />
              ))}
            </HStack>
            <Text fontSize="xs" color="gray.500">{p.bookings}/{p.quota} booked</Text>
          </HStack>
        ))}
      </HStack>
      {people.length < 2 && (
        <Text fontSize="xs" color="gray.500" textAlign="center">
          Waiting for your partner to sign in for the first time.
        </Text>
      )}
      {people.filter(p => !p.calendarConnected || !p.calendarOk).map(p => (
        <Alert key={p.id} status="warning" borderRadius="lg" py={2} fontSize="sm">
          <AlertIcon />
          <AlertDescription>
            {p.id === me
              ? <>Your calendar {p.calendarConnected ? 'didn’t sync' : 'isn’t connected'}, so everything looks free for you.{' '}
                  <Link as={RouterLink} to="/settings" fontWeight={600}>Fix it in Settings</Link></>
              : <>{p.name}’s calendar {p.calendarConnected ? 'didn’t sync' : 'isn’t connected'}, so everything looks free for them.</>}
          </AlertDescription>
        </Alert>
      ))}
    </Stack>
  )
}

function Agreed({ plan }: { plan: Plan }) {
  const agreed = plan.sessions.filter(s => s.agreed && !s.isPast && !s.is_cancelled)
  if (!agreed.length) return null
  return (
    <Box bg="brand.50" border="1px solid" borderColor="brand.200" borderRadius="xl" p={4}>
      <Text fontWeight={700} mb={2}>You both said yes</Text>
      <Stack spacing={2}>
        {agreed.map(s => {
          const booked = Object.values(s.people).filter(p => p.availability === 'booked').length
          const total = Object.keys(s.people).length
          return (
            <Flex key={s.id} align="center" gap={3} fontSize="sm">
              <Box flex={1} minW={0}>
                <Text fontWeight={600} noOfLines={1}>
                  {longDay(dayKey(s.starts_at, plan.timeZone)).split(' ')[0]} {timeIn(s.starts_at, plan.timeZone)} · {s.category}
                </Text>
                <Text color="gray.600" noOfLines={1}>{subtitle(s.name)}{s.teacher ? ` · ${s.teacher}` : ''}</Text>
              </Box>
              {s.allBooked
                ? <Badge colorScheme="brand">Booked ✓</Badge>
                : <Button as="a" href={s.link} target="_blank" rel="noreferrer" size="sm">
                    {booked ? `Book (${booked}/${total} done)` : 'Book'}
                  </Button>}
            </Flex>
          )
        })}
      </Stack>
    </Box>
  )
}

function Week({ plan, view, onView, onVote }: {
  plan: Plan
  view: View
  onView: (v: View) => void
  onVote: (id: number, v: Vote | null) => void
}) {
  const options = plan.sessions.filter(s => s.candidate)
  const shown = view === 'options' ? options : plan.sessions

  const days = useMemo(() => {
    const map = new Map<string, SessionPlan[]>()
    for (const s of shown) {
      const k = dayKey(s.starts_at, plan.timeZone)
      map.set(k, [...(map.get(k) ?? []), s])
    }
    return [...map.entries()]
  }, [shown, plan.timeZone])

  const unpublished = plan.week.publishedTo && plan.week.start > plan.week.publishedTo

  return (
    <Stack spacing={4}>
      <HStack justify="center">
        <ButtonToggle active={view === 'options'} onClick={() => onView('options')}>
          Options for both ({options.length})
        </ButtonToggle>
        <ButtonToggle active={view === 'all'} onClick={() => onView('all')}>
          All classes ({plan.sessions.length})
        </ButtonToggle>
      </HStack>

      {plan.sessions.length === 0 && (
        <Text textAlign="center" color="gray.500" py={6}>
          {unpublished
            ? `Momence hasn’t published classes this far ahead yet (they go up to ${shortDate(plan.week.publishedTo!)}).`
            : 'No classes this week.'}
        </Text>
      )}
      {plan.sessions.length > 0 && shown.length === 0 && (
        <Text textAlign="center" color="gray.500" py={6}>
          No classes fit both your calendars this week. Try “All classes”.
        </Text>
      )}

      {days.map(([day, list]) => (
        <Box key={day}>
          <Text fontSize="xs" fontWeight={700} textTransform="uppercase" letterSpacing=".08em"
            color="gray.500" mb={2}>
            {longDay(day)}
          </Text>
          <Stack spacing={2.5}>
            {list.map(s => (
              <SessionCard key={s.id} session={s} people={plan.people} me={plan.me}
                timeZone={plan.timeZone} dimmed={!s.candidate}
                onVote={v => onVote(s.id, v)} />
            ))}
          </Stack>
        </Box>
      ))}
    </Stack>
  )
}

function ButtonToggle({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <Button size="sm" borderRadius="full" onClick={onClick}
      variant={active ? 'solid' : 'ghost'} colorScheme={active ? 'brand' : 'gray'}>
      {children}
    </Button>
  )
}
