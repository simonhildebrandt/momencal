import { useEffect, useState, type ReactNode } from 'react'
import {
  Alert, AlertDescription, AlertIcon, Box, Button, Flex, FormControl, FormHelperText, FormLabel, Heading,
  HStack, Input, ListItem, OrderedList, Spinner, Stack, Text, useToast,
} from '@chakra-ui/react'
import { getSettings, saveSettings, sendTestPush, syncNow } from '../api/plan'
import { errorMessage } from '../api/client'
import type { Settings } from '../api/types'
import { ago } from '../format'
import { useAuth } from '../providers/AuthProvider'
import { usePush } from '../providers/PushProvider'

export default function SettingsPage() {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [error, setError] = useState<string | null>(null)
  const toast = useToast()

  useEffect(() => { getSettings().then(setSettings).catch(err => setError(errorMessage(err))) }, [])

  const save = async (body: Parameters<typeof saveSettings>[0], done: string) => {
    try {
      const next = await saveSettings(body)
      setSettings(next)
      if (next.calendarError && body.icalUrl) {
        toast({ status: 'warning', title: 'Saved, but the calendar didn’t load', description: next.calendarError })
      } else {
        toast({ status: 'success', title: done, duration: 2500 })
      }
    } catch (err) {
      toast({ status: 'error', title: 'Couldn’t save', description: errorMessage(err) })
    }
  }

  if (error) return <Alert status="error" borderRadius="lg"><AlertIcon />{error}</Alert>
  if (!settings) return <Flex justify="center" py={16}><Spinner color="brand.500" /></Flex>

  return (
    <Stack spacing={5}>
      <Heading size="md">Settings</Heading>
      <NameCard settings={settings} onSave={save} />
      <CalendarCard settings={settings} onSave={save} />
      <NotificationsCard />
      <SyncCard settings={settings} onSynced={setSettings} />
      <SignOut email={settings.email} />
    </Stack>
  )
}

type SaveFn = (body: Parameters<typeof saveSettings>[0], done: string) => Promise<void>

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Box bg="white" borderRadius="xl" p={4} border="1px solid" borderColor="blackAlpha.100">
      <Text fontWeight={700} mb={3}>{title}</Text>
      {children}
    </Box>
  )
}

function NameCard({ settings, onSave }: { settings: Settings; onSave: SaveFn }) {
  const [name, setName] = useState(settings.name)
  return (
    <Card title="Your name">
      <HStack>
        <Input value={name} onChange={e => setName(e.target.value)} maxLength={40} />
        <Button onClick={() => onSave({ name }, 'Name saved')} isDisabled={!name.trim() || name === settings.name}>
          Save
        </Button>
      </HStack>
    </Card>
  )
}

function CalendarCard({ settings, onSave }: { settings: Settings; onSave: SaveFn }) {
  const [url, setUrl] = useState('')
  const [pattern, setPattern] = useState(settings.bookingPattern)
  const [busy, setBusy] = useState(false)
  const run = async (fn: () => Promise<void>) => { setBusy(true); try { await fn() } finally { setBusy(false) } }

  return (
    <Card title="Your Google Calendar">
      <Stack spacing={4}>
        {settings.calendarConnected ? (
          <Alert status={settings.calendarError ? 'warning' : 'success'} borderRadius="lg" fontSize="sm">
            <AlertIcon />
            <AlertDescription>
              {settings.calendarError
                ? <>Connected, but the last sync failed: {settings.calendarError}</>
                : <>Connected. Last synced {ago(settings.calendarSyncedAt)}.</>}
            </AlertDescription>
          </Alert>
        ) : (
          <Text fontSize="sm" color="gray.600">
            Not connected yet. Until it is, you’ll look free for every class.
          </Text>
        )}

        <FormControl>
          <FormLabel fontSize="sm">{settings.calendarConnected ? 'Replace the calendar address' : 'Secret calendar address'}</FormLabel>
          <HStack>
            <Input value={url} onChange={e => setUrl(e.target.value)} type="url" autoComplete="off"
              placeholder="https://calendar.google.com/calendar/ical/…/basic.ics" />
            <Button isLoading={busy} isDisabled={!url.trim()}
              onClick={() => run(async () => { await onSave({ icalUrl: url.trim() }, 'Calendar connected'); setUrl('') })}>
              Save
            </Button>
          </HStack>
          <FormHelperText>
            <Text mb={1}>To find it, on a computer:</Text>
            <OrderedList spacing={0.5}>
              <ListItem>Open Google Calendar → Settings (the cog).</ListItem>
              <ListItem>Under “Settings for my calendars”, choose your calendar.</ListItem>
              <ListItem>Scroll to “Integrate calendar” and copy “Secret address in iCal format”.</ListItem>
            </OrderedList>
            <Text mt={1}>
              Treat it like a password. It’s stored on the server and only used to read when you’re busy;
              event titles aren’t kept. All-day events and events marked “free” are ignored.
            </Text>
          </FormHelperText>
        </FormControl>

        {settings.calendarConnected && (
          <Button variant="link" size="sm" colorScheme="red" alignSelf="flex-start"
            onClick={() => run(() => onSave({ icalUrl: null }, 'Calendar disconnected'))}>
            Disconnect calendar
          </Button>
        )}

        <FormControl>
          <FormLabel fontSize="sm">Words that mark a pilates booking in your calendar</FormLabel>
          <HStack>
            <Input value={pattern} onChange={e => setPattern(e.target.value)} />
            <Button isLoading={busy} isDisabled={!pattern.trim() || pattern === settings.bookingPattern}
              onClick={() => run(() => onSave({ bookingPattern: pattern }, 'Saved'))}>
              Save
            </Button>
          </HStack>
          <FormHelperText>
            Separate alternatives with commas. Events whose title or location contains one count as a booked class.
          </FormHelperText>
        </FormControl>
      </Stack>
    </Card>
  )
}

function NotificationsCard() {
  const { supported, subscribe } = usePush()
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle')
  const [testing, setTesting] = useState(false)
  const toast = useToast()

  // Already on for this device?
  useEffect(() => {
    if (!supported) return
    navigator.serviceWorker.ready
      .then(r => r.pushManager.getSubscription())
      .then(sub => { if (sub && Notification.permission === 'granted') setState('done') })
      .catch(() => {})
  }, [supported])

  return (
    <Card title="Notifications">
      <Text fontSize="sm" color="gray.600" mb={3}>
        A Monday-morning nudge to plan, a note when your partner likes a class or you both say yes,
        reminders to book agreed classes (sooner if they’re filling up), and a Thursday warning if the
        coming week is short of bookings.
      </Text>
      {supported ? (
        <HStack spacing={2}>
          <Button size="sm" isLoading={state === 'busy'} isDisabled={state === 'done'}
            onClick={async () => {
              setState('busy')
              try { await subscribe(); setState('done') } catch (err) {
                setState('idle')
                toast({ status: 'error', title: 'Couldn’t turn on notifications', description: errorMessage(err) })
              }
            }}>
            {state === 'done' ? 'Notifications on' : 'Turn on notifications on this device'}
          </Button>
          {state === 'done' && (
            <Button size="sm" variant="ghost" isLoading={testing}
              onClick={async () => {
                setTesting(true)
                try {
                  const { delivered } = await sendTestPush()
                  if (!delivered) toast({ status: 'warning', title: 'The test didn’t reach any of your devices' })
                } catch (err) {
                  toast({ status: 'error', title: 'Couldn’t send a test', description: errorMessage(err) })
                } finally { setTesting(false) }
              }}>
              Send a test
            </Button>
          )}
        </HStack>
      ) : (
        <Text fontSize="xs" color="gray.500">
          Not available here. On iPhone, add momencal to your Home Screen first; push also needs a VAPID key configured.
        </Text>
      )}
    </Card>
  )
}

const JOB_LABELS: Record<string, string> = { schedule: 'Momence classes', calendars: 'Calendars', nudges: 'Notifications' }

function SyncCard({ settings, onSynced }: { settings: Settings; onSynced: (s: Settings) => void }) {
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  return (
    <Card title="Background updates">
      <Stack spacing={1} fontSize="sm" mb={3}>
        {settings.jobs.length === 0 && <Text color="gray.500">Nothing has run yet.</Text>}
        {settings.jobs.map(j => (
          <Text key={j.job} color={j.ok ? 'gray.600' : 'red.600'}>
            {JOB_LABELS[j.job] ?? j.job}: {j.ok ? '✓' : '✗'} {ago(j.ran_at)}{j.detail ? ` · ${j.detail}` : ''}
          </Text>
        ))}
        <Text fontSize="xs" color="gray.500">These refresh automatically every 3 hours.</Text>
      </Stack>
      <Button size="sm" variant="outline" isLoading={busy} onClick={async () => {
        setBusy(true)
        try { await syncNow(); onSynced(await getSettings()) } catch (err) {
          toast({ status: 'error', title: 'Refresh failed', description: errorMessage(err) })
        } finally { setBusy(false) }
      }}>
        Refresh now
      </Button>
    </Card>
  )
}

function SignOut({ email }: { email: string }) {
  const { logout } = useAuth()
  return (
    <Flex align="center" justify="space-between" fontSize="sm" color="gray.500" px={1}>
      <Text>Signed in as {email}</Text>
      <Button size="sm" variant="ghost" colorScheme="gray" onClick={() => { logout(); window.location.href = '/login' }}>
        Sign out
      </Button>
    </Flex>
  )
}
