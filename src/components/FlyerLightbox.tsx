"use client";

import { useEffect } from "react";
import Image from "next/image";
import { X } from "lucide-react";

export interface FlyerLightboxProps {
  isOpen: boolean;
  imageUrl: string;
  title: string;
  onClose: () => void;
}

export function FlyerLightbox(props: Readonly<FlyerLightboxProps>) {
  if (!props.isOpen) return null;
  return <FlyerLightboxContent {...props} />;
}

function FlyerLightboxContent({ imageUrl, title, onClose }: Readonly<FlyerLightboxProps>) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Volledige flyer voor ${title}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-black/85 p-4 backdrop-blur-xs"
    >
      <div className="flex w-full max-w-4xl items-center justify-between gap-4 text-white">
        <span className="truncate text-sm font-bold">{title}</span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Sluiten"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/20"
        >
          <X className="h-4 w-4" />
          <span>Sluiten</span>
        </button>
      </div>

      <div className="flex max-h-[85dvh] max-w-4xl items-center justify-center overflow-auto rounded-xl">
        <Image
          src={imageUrl}
          alt={`Volledige flyer voor ${title}`}
          width={1200}
          height={1600}
          unoptimized
          className="max-h-[85dvh] w-auto max-w-full rounded-xl object-contain shadow-2xl"
        />
      </div>
    </div>
  );
}
