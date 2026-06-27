import type { Metadata } from "next";
import "./globals.css";
import { Providers } from "./providers";

export const metadata: Metadata = {
  title: "Learn RAG: Step-by-Step Educational RAG Platform",
  description: "An interactive, visual platform designed to teach students the architecture and workflow of Retrieval-Augmented Generation (RAG) models from scratch.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
