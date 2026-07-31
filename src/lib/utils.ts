import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDate(date: any) {
  if (!date) return 'N/A';
  try {
    let d: Date;
    if (date && typeof date.toDate === 'function') {
      d = date.toDate();
    } else if (date && typeof date === 'object' && typeof date.seconds === 'number') {
      d = new Date(date.seconds * 1000);
    } else if (typeof date === 'string' || typeof date === 'number') {
      d = new Date(date);
    } else if (date instanceof Date) {
      d = date;
    } else {
      d = new Date(date);
    }

    if (isNaN(d.getTime()) || typeof d.toLocaleDateString !== 'function') {
      return 'N/A';
    }

    return d.toLocaleDateString('es-MX', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    });
  } catch {
    return 'N/A';
  }
}

export function getStatusColor(status: string) {
  switch (status) {
    case 'Disponible': return 'text-blue-600 bg-blue-50';
    case 'En uso': return 'text-green-600 bg-green-50';
    case 'En reparación': return 'text-amber-600 bg-amber-50';
    case 'Dado de baja': return 'text-gray-600 bg-gray-50';
    default: return 'text-gray-600 bg-gray-50';
  }
}

export function getAlertColor(level: string) {
  switch (level) {
    case 'Alta': return 'text-red-600 bg-red-50';
    case 'Media': return 'text-amber-600 bg-amber-50';
    case 'Baja': return 'text-yellow-600 bg-yellow-50';
    default: return 'text-gray-600 bg-gray-50';
  }
}

export function getDaysRemaining(date: any) {
  if (!date) return 0;
  try {
    let target: Date;
    if (date && typeof date.toDate === 'function') {
      target = date.toDate();
    } else if (date && typeof date === 'object' && typeof date.seconds === 'number') {
      target = new Date(date.seconds * 1000);
    } else if (typeof date === 'string' || typeof date === 'number') {
      target = new Date(date);
    } else if (date instanceof Date) {
      target = date;
    } else {
      target = new Date(date);
    }

    if (isNaN(target.getTime())) return 0;

    const today = new Date();
    const diffTime = target.getTime() - today.getTime();
    return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  } catch {
    return 0;
  }
}

export function isLightColor(colorHex: string, threshold = 145) {
  if (!colorHex || typeof colorHex !== 'string') return false;
  const hex = colorHex.replace('#', '');
  let r = 0, g = 0, b = 0;
  
  if (hex.length === 3) {
    r = parseInt(hex[0] + hex[0], 16);
    g = parseInt(hex[1] + hex[1], 16);
    b = parseInt(hex[2] + hex[2], 16);
  } else if (hex.length === 6) {
    r = parseInt(hex.substring(0, 2), 16);
    g = parseInt(hex.substring(2, 4), 16);
    b = parseInt(hex.substring(4, 6), 16);
  } else {
    // Falls back to safe default
    return false;
  }
  
  // standard relative luminance Formula
  const luma = 0.299 * r + 0.587 * g + 0.114 * b;
  return luma > threshold;
}

export function getContrastTextColor(colorHex: string, darkTextClass = 'text-slate-900', lightTextClass = 'text-white') {
  return isLightColor(colorHex) ? darkTextClass : lightTextClass;
}

