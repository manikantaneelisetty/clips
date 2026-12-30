import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Natural Stone Visualizer | 3D Architectural Surface Studio",
  description:
    "Interactive Three.js 3D natural stone visualizer with planar floor reflections, normal maps, soft shadows, URL deep-linking, and room-scoped WebP pre-fetching.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#f4efe6] text-[#221e1a] antialiased selection:bg-[#7c623d]/20 selection:text-[#221e1a]">
        {children}
      </body>
    </html>
  );
}
