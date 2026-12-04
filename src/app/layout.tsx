import type { Metadata } from "next";
import { Archivo } from "next/font/google";
import "./globals.css";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import Providers from "@/components/Providers";
import { themeScript } from "@/components/ThemeToggle";

const archivo = Archivo({
  subsets: ["latin"],
  axes: ["wdth"],
  variable: "--font-archivo",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "IBESS | Integrated Business and Engineering Student Society",
    template: "%s | IBESS",
  },
  description:
    "The Integrated Business and Engineering student society at the University of Michigan.",
  openGraph: { siteName: "IBESS", type: "website" },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={archivo.variable} suppressHydrationWarning>
      <head>
        {/* Sets the theme before first paint */}
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body suppressHydrationWarning className="flex min-h-svh flex-col font-sans">
        <Providers>
          <Navbar />
          {/* Grows to fill short pages so the footer sits at the bottom of the screen */}
          <div className="flex-1">{children}</div>
          <Footer />
        </Providers>
      </body>
    </html>
  );
}
