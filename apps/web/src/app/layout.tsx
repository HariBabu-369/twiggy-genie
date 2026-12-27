import type { Metadata } from 'next';
import { Fraunces, Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
});

const fraunces = Fraunces({
  subsets: ['latin'],
  variable: '--font-display',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Twiggy Genie — Order Tasty Food in One Message',
  description:
    'Discover fresh biryani, crispy dosa, street food, and comfort meals tailored to your taste, diet, and budget across 6 Indian cities.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${jakarta.variable} ${fraunces.variable}`}>
      <body className="font-sans antialiased min-h-screen bg-[#fdf8f3] text-[#1f1612]">
        {children}
      </body>
    </html>
  );
}
