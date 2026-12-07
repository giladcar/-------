import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'ממיר מתכונים חכם',
  description: 'התאמת כמויות, המרה לגרמים, החלפת רכיבים, טיימרים וספר מתכונים ',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="he" dir="rtl">
      <body className="overflow-x-hidden">{children}</body>
    </html>
  );
}
