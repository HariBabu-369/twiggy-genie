'use client';
import { useRef, useState } from 'react';

export function TiltCard({
  children,
  className = '',
  maxTilt = 8,
  asButton = false,
  onClick,
}: {
  children: React.ReactNode;
  className?: string;
  maxTilt?: number;
  asButton?: boolean;
  onClick?: () => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [style, setStyle] = useState<React.CSSProperties>({});
  const [glare, setGlare] = useState({ x: 50, y: 50, opacity: 0 });

  const handleMove = (e: React.MouseEvent) => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    const rx = (0.5 - py) * maxTilt * 2;
    const ry = (px - 0.5) * maxTilt * 2;
    setStyle({
      transform: `perspective(900px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) translateZ(6px)`,
      transition: 'transform 0.08s ease-out',
    });
    setGlare({ x: px * 100, y: py * 100, opacity: 0.22 });
  };

  const handleLeave = () => {
    setStyle({
      transform: 'perspective(900px) rotateX(0deg) rotateY(0deg) translateZ(0px)',
      transition: 'transform 0.45s cubic-bezier(0.22, 1, 0.36, 1)',
    });
    setGlare((g) => ({ ...g, opacity: 0 }));
  };

  const inner = (
    <div
      ref={ref}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      style={{ transformStyle: 'preserve-3d', ...style }}
      className={`relative will-change-transform ${className}`}
    >
      {children}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 rounded-[inherit] transition-opacity duration-300"
        style={{
          opacity: glare.opacity,
          background: `radial-gradient(circle at ${glare.x}% ${glare.y}%, rgba(255,255,255,0.65), transparent 58%)`,
        }}
      />
    </div>
  );

  if (asButton) {
    return (
      <button type="button" onClick={onClick} className="block w-full text-left focus:outline-none">
        {inner}
      </button>
    );
  }
  return inner;
}
