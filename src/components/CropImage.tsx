import { useState } from "react";
import { Sprout } from "lucide-react";

interface CropImageProps {
  src?: string;
  alt: string;
  className?: string;
}

export function CropImage({ src, alt, className = "w-full h-48 object-cover" }: CropImageProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-emerald-50 via-slate-50 to-amber-50 text-[#14532D] border-b border-slate-100 ${className}`}
        role="img"
        aria-label={alt}
      >
        <Sprout className="w-8 h-8 mb-1.5 text-[#16A34A]" aria-hidden="true" />
        <span className="text-xs font-medium text-slate-600 px-3 text-center truncate max-w-full">
          {alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
