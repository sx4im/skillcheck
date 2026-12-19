import './globals.css';
import type { Metadata } from 'next';
import localFont from 'next/font/local';
import Link from 'next/link';

const geist = localFont({ src: '../../../dashboard/assets/fonts/geist.woff2', weight: '100 900' });

export const metadata: Metadata = {
  title: 'SkillCheck | Evaluation results',
  description: 'Compare measured changes in pass rates for agent skills.'
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={geist.className}>
        <nav><div className="shell">
          <Link href="/" className="brand"><span aria-hidden="true">//</span> SkillCheck</Link>
          <a href="https://github.com/sx4im/skillcheck/blob/main/METHODOLOGY.md">Methodology</a>
        </div></nav>
        {children}
      </body>
    </html>
  );
}
