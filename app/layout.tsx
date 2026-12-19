import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { Providers } from "./providers";
import { ThemeProvider } from "next-themes";
import { Navbar } from "@/components/NavBar";
import { html } from "motion/react-client";



const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "NutriPlan",
  description: "AI-powered personalized meal planning",
  manifest: "/manifest.json",
  icons: { apple: "/apple-touch-icon.png" },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
        <html lang="en" suppressHydrationWarning>
          <body
            className={`${geistSans.variable} ${geistMono.variable} antialiased`}
          >
            <Providers>
              <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
                <Navbar />
                {children}
              </ThemeProvider>
            </Providers>
          </body>
        </html>
      
  );
}
