import type { Metadata } from "next";
import { Inter, Space_Grotesk } from "next/font/google";
import "./globals.css";
import { Providers } from "@/components/Providers";
import { Navbar } from "@/components/Navbar";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const display = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
});

export const metadata: Metadata = {
  title: "VeilLaunch — Prove Eligibility. Keep Your Wallet Private.",
  description:
    "Privacy-preserving whitelist verification for OpenFour launches on BNB Chain using zk proofs (Noir/Barretenberg).",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${display.variable}`}>
      <body className="font-sans">
        <Providers>
          <Navbar />
          <main className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6">{children}</main>
          <footer className="border-t border-white/5 py-6 text-center text-xs text-slate-500">
            VeilLaunch · BNB Smart Chain Testnet (chain 97) · ZK whitelist verification for
            OpenFour
          </footer>
        </Providers>
      </body>
    </html>
  );
}
