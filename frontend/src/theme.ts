import { extendTheme } from '@chakra-ui/react'

// Calm, warm neutrals with a sage accent.
const theme = extendTheme({
  config: { initialColorMode: 'light', useSystemColorMode: false },
  fonts: {
    heading: `'DM Sans', system-ui, sans-serif`,
    body: `'DM Sans', system-ui, sans-serif`,
  },
  colors: {
    brand: {
      50: '#eef4f0', 100: '#d5e5da', 200: '#b0cdb9', 300: '#86b194', 400: '#629574',
      500: '#4a7b5c', 600: '#3b6249', 700: '#2e4c39', 800: '#22382a', 900: '#16241b',
    },
  },
  styles: {
    global: {
      body: { bg: '#f6f3ee', color: '#22201c' },
    },
  },
  components: {
    Button: { defaultProps: { colorScheme: 'brand' } },
  },
})

export default theme
