import QRCode from 'qrcode';
import { v4 as uuidv4 } from 'uuid';

export interface QRCodeOptions {
  width?: number;
  margin?: number;
  color?: {
    dark?: string;
    light?: string;
  };
  errorCorrectionLevel?: 'L' | 'M' | 'Q' | 'H';
}

export async function generateQRCode(
  url: string,
  options: QRCodeOptions = {}
): Promise<string> {
  const defaultOptions: QRCodeOptions = {
    width: 512,
    margin: 2,
    color: {
      dark: '#000000',
      light: '#ffffff',
    },
    errorCorrectionLevel: 'H',
  };

  const mergedOptions = { ...defaultOptions, ...options };

  try {
    const dataUrl = await QRCode.toDataURL(url, {
      width: mergedOptions.width,
      margin: mergedOptions.margin,
      color: mergedOptions.color,
      errorCorrectionLevel: mergedOptions.errorCorrectionLevel,
    });
    return dataUrl;
  } catch (error) {
    throw new Error(`Failed to generate QR code: ${error}`);
  }
}

export async function generateQRCodeSVG(
  url: string,
  options: QRCodeOptions = {}
): Promise<string> {
  try {
    const svg = await QRCode.toString(url, {
      type: 'svg',
      width: options.width || 512,
      margin: options.margin || 2,
      color: options.color,
      errorCorrectionLevel: options.errorCorrectionLevel || 'H',
    });
    return svg;
  } catch (error) {
    throw new Error(`Failed to generate QR code SVG: ${error}`);
  }
}

export function generateARExperienceUrl(arCodeId: string): string {
  const baseUrl =
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.NEXTAUTH_URL ||
    'https://ar-code-platform.vercel.app';
  return `${baseUrl}/ar/${arCodeId}`;
}

export function generateUniqueId(): string {
  return uuidv4();
}
