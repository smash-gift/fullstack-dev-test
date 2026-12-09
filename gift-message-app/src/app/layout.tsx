import type { Metadata } from 'next';
import { Geist } from 'next/font/google';
import { Toaster } from '@/components/ui/sonner';
import { cn } from '@/shared/lib/utils';
import { AuthProvider } from '@/shared/providers/auth-provider';
import { QueryProvider } from '@/shared/providers/query-provider';
import './globals.css';

const geist = Geist({ subsets: ['latin'], variable: '--font-sans' });

export const metadata: Metadata = {
  title: 'Mensagem para presente',
  description: 'Mensagens curtas para o cartão do presente.',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="pt-BR" className={cn('font-sans', geist.variable)}>
      <body>
        <QueryProvider>
          <AuthProvider>{children}</AuthProvider>
        </QueryProvider>
        <Toaster containerAriaLabel="Notificações" />
      </body>
    </html>
  );
}
