import type { Metadata } from "next";
import localFont from "next/font/local";
import '../styles/globals.css';

const geistSans = localFont({
  src: "./fonts/GeistVF.woff",
  variable: "--font-geist-sans",
  weight: "100 900",
});
const geistMono = localFont({
  src: "./fonts/GeistMonoVF.woff",
  variable: "--font-geist-mono",
  weight: "100 900",
});

const SITE_URL = "https://www.aidanlynde.com";
const SITE_DESCRIPTION =
  "Building a life worth writing home about. Products, travel and what I learn along the way.";

// Defaults for every page. The consulting page swaps in its own Lynde Engineering card.
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "Aidan Lynde",
  description: SITE_DESCRIPTION,
  openGraph: {
    title: "Aidan Lynde",
    description: SITE_DESCRIPTION,
    siteName: "Aidan Lynde",
    type: "website",
    images: [
      {
        url: "/og/home.jpg",
        width: 1200,
        height: 630,
        alt: "Aidan Lynde: I'm building a life worth writing home about. The Matterhorn above a lake in Zermatt.",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Aidan Lynde",
    description: SITE_DESCRIPTION,
    images: ["/og/home.jpg"],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        {children}
      </body>
    </html>
  );
}
