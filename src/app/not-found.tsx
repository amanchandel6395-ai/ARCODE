import Link from 'next/link';
import { ArrowLeft, QrCode } from 'lucide-react';

export default function NotFound() {
  return (
    <div className="min-h-screen bg-dark-950 text-white flex flex-col items-center justify-center p-6 text-center">
      <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-primary-500 to-primary-700 flex items-center justify-center mb-6 shadow-xl shadow-primary-500/20">
        <QrCode className="w-8 h-8 text-white" />
      </div>
      <h1 className="text-4xl font-bold mb-2">404 - Experience Not Found</h1>
      <p className="text-dark-400 text-sm max-w-sm mb-8">
        The AR Code experience you are looking for does not exist or has been removed.
      </p>
      <Link href="/" className="btn-primary text-sm px-6 py-3 gap-2">
        <ArrowLeft className="w-4 h-4" />
        Return to Home
      </Link>
    </div>
  );
}
