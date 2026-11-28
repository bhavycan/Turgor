import type { Metadata, Viewport } from "next";
import { Anybody, Instrument_Sans, Martian_Mono } from "next/font/google";
import "lenis/dist/lenis.css";
import "./globals.css";
import { Providers } from "@/components/motion/Providers";
import { AuthHashForward } from "@/components/auth/AuthHashForward";

// Display: width axis "inflates" with turgor (58..108 wdth, 300..800 wght).
const anybody = Anybody({
  variable: "--font-anybody",
  subsets: ["latin", "latin-ext"],
  axes: ["wdth"],
  display: "swap",
});

const instrumentSans = Instrument_Sans({
  variable: "--font-instrument",
  subsets: ["latin", "latin-ext"],
  axes: ["wdth"],
  display: "swap",
});

const martianMono = Martian_Mono({
  variable: "--font-martian",
  subsets: ["latin", "latin-ext"],
  axes: ["wdth"],
  display: "swap",
});

const INTRO_GUARD =
  "document.documentElement.classList.add('js');setTimeout(function(){document.documentElement.classList.add('intro-timeout')},3000)";

export const metadata: Metadata = {
  title: "Turgor: keep every leaf standing",
  applicationName: "Turgor",
  appleWebApp: { capable: true, title: "Turgor", statusBarStyle: "black-translucent" },
  icons: { apple: "/icons/apple-touch-icon.png" },
  description:
    "A ₹450 ESP32 sensor kit and an AI that compares your plant with its species, predicts the next watering and reads leaf photos.",
};

export const viewport: Viewport = {
  themeColor: "#0F2620",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${anybody.variable} ${instrumentSans.variable} ${martianMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        {/* Marks JS as running so intro elements can start hidden; reveals everything after 3 s no matter what. */}
        <script dangerouslySetInnerHTML={{ __html: INTRO_GUARD }} />
      </head>
      <body>
        <AuthHashForward />
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
