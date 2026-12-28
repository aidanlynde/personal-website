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

const title = "Aidan Lynde | Product engineer, founder and serial builder";
const description = "Scroll up the Matterhorn through my projects, travels, videos and tools. I’m a senior product engineer in Chicago, and I’ve been building since 2013.";

// The picture in link previews is opengraph-image.jpg, next to this file.
export const metadata: Metadata = {
  metadataBase: new URL(process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "https://aidanlynde.com"),
  title,
  description,
  openGraph: { title, description, type: "website", siteName: "Aidan Lynde", locale: "en_US" },
  twitter: { card: "summary_large_image", title, description },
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
