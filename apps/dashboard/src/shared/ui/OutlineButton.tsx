import { ButtonHTMLAttributes, ReactNode } from "react";
import { GlassButton } from "@/shared/ui/glass";

interface OutlineButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode;
}

export function OutlineButton(props: OutlineButtonProps) {
  return <GlassButton variant="outline" {...props} />;
}
