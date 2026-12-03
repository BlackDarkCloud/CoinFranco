import Image from 'next/image';

/** The official LCFG logo (transparent PNG cropped from the supplied artwork). */
export function Logo({ className = 'h-9', emblem = false }: { className?: string; emblem?: boolean }) {
  return emblem ? (
    <Image src="/emblem.png" alt="LCFG" width={512} height={512} className={`w-auto ${className}`} priority />
  ) : (
    <Image src="/logo-full.png" alt="LCFG — Le Coin Francophone Ghana" width={1171} height={423} className={`w-auto ${className}`} priority />
  );
}
