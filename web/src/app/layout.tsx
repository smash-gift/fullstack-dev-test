import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "MensagerIA | Mensagens para presentear",
  description: "Encontre palavras para acompanhar um presente especial.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
