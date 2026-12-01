import type { Metadata } from "next";

const TITLE = "Lynde Engineering · Software consulting";
const DESCRIPTION =
  "Audit, build & launch with one engineer. Software consulting for founders, teams and growing businesses.";

// The consulting page is a client component, so its link preview is declared here.
export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/routes/consulting" },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: "/routes/consulting",
    siteName: "Lynde Engineering",
    type: "website",
    images: [{ url: "/og/consulting.jpg", width: 1200, height: 630, alt: "Lynde Engineering: software consulting, end to end." }],
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
    images: ["/og/consulting.jpg"],
  },
};

export default function ConsultingLayout({ children }: { children: React.ReactNode }) {
  return children;
}
