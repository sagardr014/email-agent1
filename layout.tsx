import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'Bionic Inbox',
  description: 'Execution-First AI Email Agent with Human-in-the-Loop approval',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
