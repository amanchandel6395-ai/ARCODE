import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';
import { Toaster } from 'react-hot-toast';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' });

export const metadata: Metadata = {
  title: 'Zuit Ar Studio - Create Augmented Reality QR Codes & Virtual Try-On',
  description: 'Create, manage, and track AR QR codes that bring 3D models and augmented reality experiences to life. No app required.',
  keywords: ['AR', 'QR Code', 'Augmented Reality', '3D Models', 'WebAR'],
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={inter.variable}>
      <body className={`${inter.className} antialiased`}>
        {children}
        <Toaster
          position="bottom-right"
          toastOptions={{
            style: {
              borderRadius: '12px',
              background: '#1e293b',
              color: '#fff',
            },
          }}
        />
      </body>
    </html>
  );
}
