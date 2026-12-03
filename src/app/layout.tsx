import type { Metadata } from "next";
import { Archivo } from "next/font/google";
import "./globals.css";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import Providers from "@/components/Providers";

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
    "IBESS is a student society for people who want to understand both how a product works and why it should exist.",
  openGraph: { siteName: "IBESS", type: "website" },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={archivo.variable} suppressHydrationWarning>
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
