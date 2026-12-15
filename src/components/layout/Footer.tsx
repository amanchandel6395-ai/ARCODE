import Link from 'next/link';
import { QrCode, Sparkles, Github, Twitter, Linkedin, Youtube } from 'lucide-react';

const footerLinks = {
  Product: [
    { label: 'AR QR Codes', href: '#' },
    { label: '3D Models', href: '#' },
    { label: 'AR Video', href: '#' },
    { label: 'AR Portal', href: '#' },
    { label: 'Face Filters', href: '#' },
    { label: 'Object Capture', href: '#' },
  ],
  Solutions: [
    { label: 'E-Commerce', href: '#' },
    { label: 'Education', href: '#' },
    { label: 'Real Estate', href: '#' },
    { label: 'Museums', href: '#' },
    { label: 'Marketing', href: '#' },
    { label: 'Packaging', href: '#' },
  ],
  Developers: [
    { label: 'API Docs', href: '#' },
    { label: 'SDK', href: '#' },
    { label: 'Webhooks', href: '#' },
    { label: 'Integrations', href: '#' },
    { label: 'Status', href: '#' },
  ],
  Company: [
    { label: 'About', href: '#' },
    { label: 'Blog', href: '#' },
    { label: 'Careers', href: '#' },
    { label: 'Contact', href: '#' },
    { label: 'Privacy', href: '#' },
    { label: 'Terms', href: '#' },
  ],
};

export default function Footer() {
  return (
    <footer className="bg-dark-950 text-white">
      <div className="container-custom py-16 lg:py-20">
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-8 lg:gap-12">
          <div className="col-span-2">
            <Link href="/" className="flex items-center gap-2.5 mb-4">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-primary-500 to-primary-700 flex items-center justify-center">
                <QrCode className="w-5 h-5 text-white" />
              </div>
              <span className="text-xl font-bold">
                Zuit <span className="text-primary-400">Ar Studio</span>
              </span>
            </Link>
            <p className="text-dark-400 text-sm leading-relaxed mb-6 max-w-xs">
              Create immersive augmented reality experiences with QR codes.
              No app required. Works on any smartphone.
            </p>
            <div className="flex items-center gap-3">
              {[Github, Twitter, Linkedin, Youtube].map((Icon, i) => (
                <a
                  key={i}
                  href="#"
                  className="w-9 h-9 rounded-lg bg-dark-800 hover:bg-dark-700 flex items-center justify-center transition-colors"
                >
                  <Icon className="w-4 h-4 text-dark-400" />
                </a>
              ))}
            </div>
          </div>

          {Object.entries(footerLinks).map(([title, links]) => (
            <div key={title}>
              <h4 className="font-semibold text-sm mb-4">{title}</h4>
              <ul className="space-y-2.5">
                {links.map((link) => (
                  <li key={link.label}>
                    <a
                      href={link.href}
                      className="text-sm text-dark-400 hover:text-white transition-colors"
                    >
                      {link.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-16 pt-8 border-t border-dark-800 flex flex-col sm:flex-row items-center justify-between gap-4">
          <p className="text-sm text-dark-500">
            © {new Date().getFullYear()} Zuit Ar Studio. All rights reserved.
          </p>
          <div className="flex items-center gap-6">
            <a href="#" className="text-sm text-dark-500 hover:text-white transition-colors">
              Privacy Policy
            </a>
            <a href="#" className="text-sm text-dark-500 hover:text-white transition-colors">
              Terms of Service
            </a>
            <a href="#" className="text-sm text-dark-500 hover:text-white transition-colors">
              Cookie Policy
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
