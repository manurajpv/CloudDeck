'use client';

import { Icon } from '@/components/icons/app-icons';
import { siteConfig } from '@/features/site/config';
import { cn } from '@/libs/utils';
import Image from 'next/image';

interface LogoProps {
  className?: string;
  size?: number;
}

export function Logo({ className, size = 28 }: LogoProps) {
  const logo = siteConfig.images?.logo;
  const alt = siteConfig.appName || siteConfig.title;

  if (logo) {
    return (
      <Image
        src={logo}
        alt={alt}
        width={size}
        height={size}
        unoptimized
        priority
        className={cn('shrink-0 object-contain', className)}
      />
    );
  }

  return <Icon name="globe" className={cn('h-5 w-5 shrink-0', className)} />;
}
