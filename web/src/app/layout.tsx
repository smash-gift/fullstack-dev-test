import type { Metadata } from "next";
import { Caveat, Inter, Playfair_Display, Rubik } from "next/font/google";

import { Providers } from "@/components/providers";

import "./globals.css";

const inter = Inter({ variable: "--font-sans", subsets: ["latin"] });
const rubik = Rubik({
  variable: "--font-rubik",
  subsets: ["latin"],
  weight: ["500", "600", "700"],
});
const caveat = Caveat({ variable: "--font-caveat", subsets: ["latin"] });
const playfair = Playfair_Display({
  variable: "--font-playfair",
  subsets: ["latin"],
  style: ["normal", "italic"],
});

const fontVariables = [inter, rubik, caveat, playfair].map((font) => font.variable).join(" ");

export const metadata: Metadata = {
  title: "Gift card message suggester",
  description: "AI-powered gift card message suggestions",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${fontVariables} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
