import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: 'Release Desk — TensorPass AI Connect + MCP Demo',
  description:
    'Next.js App Router demo connecting TensorPass AI Connect to a local Streamable HTTP MCP server with approval cards and conversation guards.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="mcp" href="/.well-known/mcp/server-card.json" />
      </head>
      <body>{children}</body>
    </html>
  );
}
