import React from 'react'
import { createRoot } from 'react-dom/client'
import { ChakraProvider } from '@chakra-ui/react'
import { RouterProvider } from 'react-router-dom'
import { router } from './router'
import { AuthProvider } from './providers/AuthProvider'
import { PushProvider } from './providers/PushProvider'
import theme from './theme'

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ChakraProvider theme={theme}>
      <AuthProvider>
        <PushProvider>
          <RouterProvider router={router} />
        </PushProvider>
      </AuthProvider>
    </ChakraProvider>
  </React.StrictMode>
)

// Registering the service worker makes the app installable; push uses it later.
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {})
}
