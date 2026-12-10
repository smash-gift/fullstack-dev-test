import type { Metadata } from "next";
import {
  Caveat,
  Courier_Prime,
  Dancing_Script,
  Fraunces,
  Great_Vibes,
  Inter,
  Playfair_Display,
  Rubik,
} from "next/font/google";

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

const greatVibes = Great_Vibes({
  variable: "--font-great-vibes",
  subsets: ["latin"],
  weight: "400",
});

const dancing = Dancing_Script({ variable: "--font-dancing", subsets: ["latin"] });
const courier = Courier_Prime({ variable: "--font-courier", subsets: ["latin"], weight: "400" });

const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin"],
  style: ["normal", "italic"],
});

const fontVariables = [inter, rubik, caveat, playfair, greatVibes, dancing, courier, fraunces]
  .map((font) => font.variable)
  .join(" ");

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
