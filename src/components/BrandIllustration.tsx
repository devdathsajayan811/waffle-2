import React, { useState } from 'react';

export type AssetKey =
  | 'golden-waffle'
  | 'waffle-chocolate'
  | 'premix'
  | 'flour'
  | 'milk'
  | 'butter'
  | 'eggs'
  | 'chocolate-sauce'
  | 'white-chocolate-sauce'
  | 'dark-chocolate-sauce'
  | 'strawberry-topping'
  | 'maple-syrup'
  | 'ice-cream'
  | 'sugar-jar'
  | 'waffle-packaging'
  | 'paper-cups'
  | 'cutlery'
  | 'napkins'
  | 'delivery-boxes'
  | 'ingredient-crates'
  | 'delivery-vehicle'
  | 'stockroom'
  | 'food-cart'
  | 'low-stock'
  | 'empty-stock'
  | 'delivery-success'
  | 'empty-state'
  | 'empty-basket'
  | 'empty-history';

const ASSET_MAP: Record<AssetKey, string> = {
  'golden-waffle': '/assets/golden-waffle.jpg',
  'waffle-chocolate': '/assets/waffle-chocolate.jpg',
  premix: '/assets/premix.jpg',
  flour: '/assets/flour.jpg',
  milk: '/assets/milk.jpg',
  butter: '/assets/butter.jpg',
  eggs: '/assets/eggs.svg',
  'chocolate-sauce': '/assets/chocolate-sauce.jpg',
  'white-chocolate-sauce': '/assets/white-chocolate-sauce.svg',
  'dark-chocolate-sauce': '/assets/dark-chocolate-sauce.svg',
  'strawberry-topping': '/assets/strawberry-topping.jpg',
  'maple-syrup': '/assets/maple-syrup.svg',
  'ice-cream': '/assets/ice-cream.svg',
  'sugar-jar': '/assets/sugar-jar.svg',
  'waffle-packaging': '/assets/waffle-packaging.svg',
  'paper-cups': '/assets/paper-cups.svg',
  cutlery: '/assets/cutlery.svg',
  napkins: '/assets/napkins.svg',
  'delivery-boxes': '/assets/delivery-boxes.svg',
  'ingredient-crates': '/assets/ingredient-crates.svg',
  'delivery-vehicle': '/assets/delivery-vehicle.svg',
  stockroom: '/assets/stockroom.jpg',
  'food-cart': '/assets/food-cart.jpg',
  'low-stock': '/assets/low-stock.svg',
  'empty-stock': '/assets/empty-stock.svg',
  'delivery-success': '/assets/delivery-success.svg',
  'empty-state': '/assets/empty-state.jpg',
  'empty-basket': '/assets/empty-basket.svg',
  'empty-history': '/assets/empty-history.svg',
};

export function resolveAssetUrl(keyOrPath?: string | null): string {
  if (!keyOrPath) return ASSET_MAP['golden-waffle'];
  if (keyOrPath.startsWith('/assets/') || keyOrPath.startsWith('/illustrations/') || keyOrPath.startsWith('/uploads/')) {
    return keyOrPath;
  }
  return ASSET_MAP[keyOrPath as AssetKey] || ASSET_MAP['golden-waffle'];
}

interface BrandIllustrationProps {
  name?: string | null;
  alt?: string;
  className?: string;
}

export const BrandIllustration: React.FC<BrandIllustrationProps> = ({
  name = 'golden-waffle',
  alt = 'Waffle & Whisk Asset',
  className = 'w-16 h-16',
}) => {
  const [errored, setErrored] = useState(false);
  const src = errored ? '/assets/golden-waffle.jpg' : resolveAssetUrl(name);

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      onError={() => {
        if (!errored) setErrored(true);
      }}
      className={`object-contain select-none ${className}`}
    />
  );
};

interface BrandLogoProps {
  logoUrl?: string;
  className?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({ logoUrl, className = 'w-10 h-10' }) => {
  const [errored, setErrored] = useState(false);
  const src = errored
    ? '/waffle_logo.png'
    : logoUrl && logoUrl.trim()
    ? logoUrl
    : '/waffle_logo.png';

  return (
    <img
      src={src}
      alt="Waffle & Whisk Logo"
      onError={() => {
        if (!errored) setErrored(true);
      }}
      className={`object-contain select-none ${className}`}
    />
  );
};
