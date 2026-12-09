import type { Metadata } from 'next';
import { Geist } from 'next/font/google';
import { cn } from '@/shared/lib/utils';
import { AuthProvider } from '@/shared/providers/auth-provider';
import { QueryProvider } from '@/shared/providers/query-provider';
import './globals.css';

const geist = Geist({ subsets: ['latin'], variable: '--font-sans' });

export const metadata: Metadata = {
  title: 'Gift Message',
  description: 'Short messages for a gift card.',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className={cn('font-sans', geist.variable)}>
      <body>
        <QueryProvider>
          <AuthProvider>{children}</AuthProvider>
        </QueryProvider>
      </body>
    </html>
  );
}
