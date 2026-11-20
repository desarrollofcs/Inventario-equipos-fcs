import React, { useEffect, useState } from 'react';
import { apiFetch } from '../services/apiClient';
import { ImageOff, Lock } from 'lucide-react';

interface AuthenticatedImageProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  src: string;
  fallbackIcon?: React.ReactNode;
}

export const AuthenticatedImage: React.FC<AuthenticatedImageProps> = ({
  src,
  alt = 'Imagen',
  className = '',
  fallbackIcon,
  ...props
}) => {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorStatus, setErrorStatus] = useState<number | null>(null);

  useEffect(() => {
    if (!src) {
      setBlobUrl(null);
      setLoading(false);
      return;
    }

    // Si ya es un data URL, blob o URL pública directa / externa
    if (src.startsWith('data:') || src.startsWith('blob:') || src.startsWith('http://') || src.startsWith('https://')) {
      setBlobUrl(src);
      setLoading(false);
      return;
    }

    // Si es una URL firmada de descarga ya autorizada
    if (src.startsWith('/api/files/download/')) {
      setBlobUrl(src);
      setLoading(false);
      return;
    }

    // Si es una ruta protegida /api/files/:folder/:fileName
    let isCancelled = false;
    let createdUrl: string | null = null;
    setLoading(true);
    setErrorStatus(null);

    async function loadProtectedImage() {
      try {
        const res = await apiFetch(src);
        if (!res.ok) {
          if (!isCancelled) {
            setErrorStatus(res.status);
            setLoading(false);
          }
          return;
        }

        const blob = await res.blob();
        if (!isCancelled) {
          createdUrl = URL.createObjectURL(blob);
          setBlobUrl(createdUrl);
          setLoading(false);
        }
      } catch (err) {
        if (!isCancelled) {
          setErrorStatus(500);
          setLoading(false);
        }
      }
    }

    loadProtectedImage();

    return () => {
      isCancelled = true;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [src]);

  if (loading) {
    return (
      <div className={`flex items-center justify-center bg-slate-100 dark:bg-slate-800 animate-pulse ${className}`}>
        <div className="h-4 w-4 rounded-full border-2 border-slate-400 border-t-transparent animate-spin" />
      </div>
    );
  }

  if (errorStatus) {
    return (
      <div 
        className={`flex flex-col items-center justify-center gap-1 bg-slate-100 dark:bg-slate-800 text-slate-400 p-2 text-center ${className}`}
        title={errorStatus === 403 ? 'Acceso denegado o sesión expirada' : 'No se pudo cargar la imagen'}
      >
        {errorStatus === 403 ? <Lock size={16} className="text-amber-500" /> : <ImageOff size={16} />}
        <span className="text-[9px] font-medium leading-none">
          {errorStatus === 403 ? 'Privado' : 'No disponible'}
        </span>
      </div>
    );
  }

  if (!blobUrl) {
    return (
      <div className={`flex items-center justify-center bg-slate-100 dark:bg-slate-800 text-slate-400 ${className}`}>
        {fallbackIcon || <ImageOff size={16} />}
      </div>
    );
  }

  return (
    <img
      src={blobUrl}
      alt={alt}
      className={className}
      {...props}
    />
  );
};
