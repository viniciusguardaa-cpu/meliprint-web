interface MarketplaceLogoProps {
  provider: string;
  size?: number;
}

/**
 * Brand badges for each marketplace. Simple rounded-square marks in each
 * company's brand colors, optimized for small integration UI badges.
 */
export default function MarketplaceLogo({ provider, size = 40 }: MarketplaceLogoProps) {
  const rx = size * 0.25;
  const common = { width: size, height: size, style: { width: size, height: size } };

  switch (provider) {
    case 'mercadolivre':
      return (
        <svg viewBox="0 0 48 48" {...common} aria-label="Mercado Livre">
          <rect width="48" height="48" fill="#FFE600" rx={rx} />
          <text x="24" y="30" textAnchor="middle" fontSize="17" fontWeight="800" fill="#2D3277" fontFamily="system-ui, sans-serif">ML</text>
        </svg>
      );
    case 'shopee':
      return (
        <svg viewBox="0 0 48 48" {...common} aria-label="Shopee">
          <rect width="48" height="48" fill="#EE4D2D" rx={rx} />
          <path d="M15 18h18l-1.5 16a3 3 0 0 1-3 2.7h-9a3 3 0 0 1-3-2.7L15 18z" fill="#fff" />
          <path d="M20 18a4 4 0 0 1 8 0" fill="none" stroke="#fff" strokeWidth="2.4" />
          <text x="24" y="31" textAnchor="middle" fontSize="13" fontWeight="800" fill="#EE4D2D" fontFamily="system-ui, sans-serif">S</text>
        </svg>
      );
    case 'tiktok': {
      // Compact shopping-bag mark, readable in both the header and account cards.
      const note = 'M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.59 3.17-5.92 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z';
      return (
        <svg viewBox="0 0 48 48" {...common} role="img" aria-label="TikTok Shop">
          <path d="M16 15v-3a8 8 0 0 1 16 0v3" fill="none" stroke="#080808" strokeWidth="3.4" strokeLinecap="round" />
          <path d="M9 12h30a3 3 0 0 1 3 2.8l2 25a4.5 4.5 0 0 1-4.5 4.9h-31A4.5 4.5 0 0 1 4 39.8l2-25A3 3 0 0 1 9 12z" fill="#080808" />
          <g transform="translate(11.7 16.5) scale(1.03)">
            <path d={note} fill="#25F4EE" transform="translate(-1.1 -.7)" />
            <path d={note} fill="#FE2C55" transform="translate(1.1 .7)" />
            <path d={note} fill="#FFFFFF" />
          </g>
        </svg>
      );
    }
    case 'amazon':
      return (
        <svg viewBox="0 0 48 48" {...common} aria-label="Amazon">
          <rect width="48" height="48" fill="#232F3E" rx={rx} />
          <text x="24" y="24" textAnchor="middle" fontSize="20" fontWeight="800" fill="#fff" fontFamily="system-ui, sans-serif">a</text>
          <path d="M14 30c6 4.5 14 4.5 20 0" fill="none" stroke="#FF9900" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M33 28.5l3 1.8-1.8 3" fill="none" stroke="#FF9900" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'magalu':
      return (
        <svg viewBox="0 0 48 48" {...common} aria-label="Magalu">
          <rect width="48" height="48" fill="#0086FF" rx={rx} />
          <text x="24" y="30" textAnchor="middle" fontSize="16" fontWeight="800" fill="#fff" fontFamily="system-ui, sans-serif">Lu</text>
        </svg>
      );
    case 'bling':
      return (
        <svg viewBox="0 0 48 48" {...common} aria-label="Bling">
          <rect width="48" height="48" fill="#0E2A47" rx={rx} />
          <text x="22" y="30" textAnchor="middle" fontSize="17" fontWeight="800" fill="#fff" fontFamily="system-ui, sans-serif">B</text>
          <circle cx="33" cy="33" r="3" fill="#7FEF6C" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 48 48" {...common} aria-label={provider}>
          <rect width="48" height="48" fill="#94A3B8" rx={rx} />
          <text x="24" y="30" textAnchor="middle" fontSize="17" fontWeight="800" fill="#fff" fontFamily="system-ui, sans-serif">
            {provider.slice(0, 2).toUpperCase()}
          </text>
        </svg>
      );
  }
}
