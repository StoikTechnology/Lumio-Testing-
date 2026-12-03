import { ICON_REGISTRY } from './iconRegistry';

export interface IconProps {
  /** lucide-react export name, e.g. 'Car'. Only icons in iconRegistry.ts (generated) are bundled. */
  name: string;
  size?: number | string;
  strokeWidth?: number | string;
  color?: string;
  className?: string;
}

export function Icon({ name, size = 20, strokeWidth = 1.75, color = 'currentColor', className = '' }: IconProps) {
  const LucideIcon = ICON_REGISTRY[name];
  if (!LucideIcon) {
    if (import.meta.env.DEV) console.warn(`Icon "${name}" is not in iconRegistry.ts: run npx tsx scripts/icons/generate.ts`);
    return null;
  }
  return <LucideIcon size={size} strokeWidth={strokeWidth} color={color} className={className} />;
}
