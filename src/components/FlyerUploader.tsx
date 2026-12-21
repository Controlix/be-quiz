"use client";

import { useState, useRef, useEffect } from "react";
import { Camera, Loader2, AlertCircle, UploadCloud } from "lucide-react";
import { VisionExtractionResult } from "@/services/visionService";
import { useCapabilities } from "@/features/capabilities";
import { getErrorMessage } from "@/lib/errors";

interface FlyerUploaderProps {
  onExtractionComplete: (
    result: VisionExtractionResult & { flyerImageUrl?: string; addressLookupNote?: string | null }
  ) => void;
}

type FlyerUploadApiResponse = VisionExtractionResult & {
  flyerImageUrl?: string;
  addressLookupNote?: string | null;
};

function resizeImageCanvas(file: File): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const MAX_WIDTH = 1600;
      const MAX_HEIGHT = 1600;
      let width = img.width;
      let height = img.height;

      if (width > height) {
        if (width > MAX_WIDTH) {
          height *= MAX_WIDTH / width;
          width = MAX_WIDTH;
        }
      } else if (height > MAX_HEIGHT) {
        width *= MAX_HEIGHT / height;
        height = MAX_HEIGHT;
      }

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) return resolve(file);

      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          resolve(blob || file);
        },
        "image/jpeg",
        0.85
      );
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

function getDropzoneClassName(loading: boolean, isDragging: boolean): string {
  if (loading) return "border-blue-400 bg-blue-50/50";
  if (isDragging) return "scale-[1.01] border-blue-500 bg-blue-50/70";
  return "border-slate-200 bg-white hover:border-blue-500 hover:bg-slate-50";
}

function DropzoneContent({
  loading,
  isDragging,
  vision,
}: Readonly<{ loading: boolean; isDragging: boolean; vision: boolean }>) {
  if (loading) {
    return (
      <>
        <Loader2 className="mb-2 h-8 w-8 animate-spin text-blue-600" />
        <span className="block text-sm font-semibold text-slate-800">
          {vision ? "Flyer analyseren met AI..." : "Flyer uploaden..."}
        </span>
        <span className="mt-1 block text-xs text-slate-500">
          {vision ? "Datum, locatie en ploegmaat uitzoeken" : "Afbeelding wordt opgeslagen"}
        </span>
      </>
    );
  }
  if (isDragging) {
    return (
      <>
        <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-blue-100 text-blue-600">
          <UploadCloud className="h-6 w-6 animate-bounce" />
        </span>
        <span className="block text-sm font-bold text-blue-700">Laat afbeelding hier los!</span>
        <span className="mt-1 block text-xs text-blue-500">
          {vision ? "Screenshot of flyer wordt meteen verwerkt" : "Afbeelding wordt opgeslagen"}
        </span>
      </>
    );
  }
  return (
    <>
      <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-blue-50 text-blue-600">
        <Camera className="h-6 w-6" />
      </span>
      <span className="block text-sm font-bold text-slate-900">
        {vision ? "Upload flyer, sleep hierheen of plak screenshot" : "Flyer toevoegen (optioneel)"}
      </span>
      <span className="mt-1 block text-xs text-slate-500">
        Sleep een bestand of plak rechtstreeks met Ctrl+V / Cmd+V
      </span>
    </>
  );
}

export function FlyerUploader({ onExtractionComplete }: Readonly<FlyerUploaderProps>) {
  const { vision } = useCapabilities();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const processFile = async (file: File) => {
    setError(null);
    setLoading(true);

    try {
      let uploadPayload: Blob | File = file;
      try {
        uploadPayload = await resizeImageCanvas(file);
      } catch (resizeErr) {
        console.warn("Client-side canvas resize skipped, using original file:", resizeErr);
        uploadPayload = file;
      }

      const formData = new FormData();
      formData.append("file", uploadPayload, file.name || "flyer.jpg");

      const endpoint = vision ? "/api/quizzes/extract" : "/api/quizzes/upload-flyer";
      const response = await fetch(endpoint, {
        method: "POST",
        body: formData,
      });

      const data = (await response.json()) as FlyerUploadApiResponse;
      if (!response.ok) {
        throw new Error(
          data.error || (vision ? "Fout bij analyseren van flyer" : "Fout bij uploaden van flyer")
        );
      }

      if (vision) {
        onExtractionComplete(data);
      } else {
        onExtractionComplete({
          isValid: true,
          missingFields: [],
          data: {},
          flyerImageUrl: data.flyerImageUrl,
        });
      }
    } catch (err: unknown) {
      setError(getErrorMessage(err, "Kon de flyer niet verwerken."));
    } finally {
      setLoading(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      await processFile(file);
    }
    e.target.value = "";
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!loading) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (loading) return;

    const file = e.dataTransfer.files?.[0];
    const isImage =
      file && (file.type.startsWith("image/") || /\.(jpg|jpeg|png|webp)$/i.test(file.name));
    if (isImage) {
      await processFile(file);
    } else if (file) {
      setError("Gelieve een geldige afbeelding (JPG, PNG, WEBP) te uploaden.");
    }
  };

  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      if (loading) return;
      const items = e.clipboardData?.items;
      if (!items) return;

      for (let i = 0; i < items.length; i++) {
        if (items[i].type.startsWith("image/")) {
          const file = items[i].getAsFile();
          if (file) {
            void processFile(file);
            break;
          }
        }
      }
    };

    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, [loading]);

  const dropzoneStateClass = getDropzoneClassName(loading, isDragging);

  return (
    <div className="space-y-3">
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          void handleFileChange(e);
        }}
      />

      <button
        type="button"
        disabled={loading}
        onClick={() => inputRef.current?.click()}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={(e) => {
          void handleDrop(e);
        }}
        className={`flex w-full cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-8 text-center transition-all disabled:cursor-default ${dropzoneStateClass}`}
      >
        <DropzoneContent loading={loading} isDragging={isDragging} vision={vision} />
      </button>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}
