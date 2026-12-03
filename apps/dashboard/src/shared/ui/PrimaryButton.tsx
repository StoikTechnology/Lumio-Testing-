import { ButtonHTMLAttributes, ReactNode } from "react";
import { GlassButton } from "@/shared/ui/glass";

interface PrimaryButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode;
}

export function PrimaryButton(props: PrimaryButtonProps) {
  return <GlassButton variant="primary" {...props} />;
}
