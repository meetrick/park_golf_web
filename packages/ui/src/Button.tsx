import type { ButtonHTMLAttributes, ReactNode } from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'danger';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly variant?: ButtonVariant;
  readonly children: ReactNode;
}

const variantClass: Record<ButtonVariant, string> = {
  primary: 'pg-button',
  secondary: 'pg-button pg-button--secondary',
  danger: 'pg-button pg-button--danger',
};

export function Button({
  variant = 'primary',
  className,
  type = 'button',
  children,
  ...rest
}: ButtonProps) {
  const classes = className ? `${variantClass[variant]} ${className}` : variantClass[variant];

  return (
    <button type={type} className={classes} {...rest}>
      {children}
    </button>
  );
}
