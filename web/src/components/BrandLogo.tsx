interface BrandLogoProps {
  size?: number;
  alt?: string;
  className?: string;
}

export function BrandLogo({ size = 34, alt = 'Halli Santhe', className }: BrandLogoProps) {
  return (
    <img
      src="/assets/halli-santhe-logo.png"
      alt={alt}
      width={size}
      height={size}
      className={className}
      style={{
        width: size,
        height: size,
        borderRadius: '50%',
        objectFit: 'cover',
        display: 'block',
        flexShrink: 0,
      }}
    />
  );
}
