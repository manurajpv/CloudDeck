'use client';

import { AppBrand } from '@/components/layout/app-brand';
import LanguageSwitcher from '@/components/shared/language-switcher';
import { setHeaderChromeActive } from '@/components/shared/theme-provider';
import { ThemeToggle } from '@/components/shared/theme-toggle';
import { UserDropdown } from '@/components/shared/user-dropdown';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/features/auth/hooks/auth-provider';
import { cn } from '@/libs/utils';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useEffect, useState } from 'react';

const Header = () => {
  const t = useTranslations('navigation');
  const { user } = useAuth();
  const [scrollOpacity, setScrollOpacity] = useState(0);
  const headerActive = scrollOpacity > 0.05;
  const surfaceOpacity = scrollOpacity;

  useEffect(() => {
    const updateScrollOpacity = () => {
      setScrollOpacity(Math.min(1, Math.max(0, window.scrollY / 72)));
    };

    updateScrollOpacity();
    window.addEventListener('scroll', updateScrollOpacity, { passive: true });
    return () => window.removeEventListener('scroll', updateScrollOpacity);
  }, []);

  useEffect(() => {
    setHeaderChromeActive(headerActive);
    return () => setHeaderChromeActive(false);
  }, [headerActive]);

  return (
    <header className="relative sticky top-0 z-30 mx-0 shrink-0 rounded-none md:top-2 md:mx-2 md:rounded-md">
      <div
        aria-hidden
        className={cn(
          'pointer-events-none absolute inset-0 rounded-none border-0 border-b bg-background shadow-sm backdrop-blur-md md:rounded-md md:border dark:bg-card',
          headerActive
            ? 'border-border/40 dark:border-border/60'
            : 'border-b-transparent md:border-transparent',
        )}
        style={{ opacity: surfaceOpacity }}
      />
      <div className="relative z-10 px-3 md:px-4 lg:px-8">
        <div className="flex h-app-header items-center justify-between gap-3">
          <AppBrand href="/" />

          <div className="flex items-center justify-end gap-2">
            <div className="me-1 flex items-center gap-1 border-e border-border/40 pe-2 sm:me-2">
              <ThemeToggle />
              <LanguageSwitcher />
            </div>

            {user ? (
              <>
                <Button
                  asChild
                  variant="outline"
                  size="sm"
                  className="hidden h-8 rounded-full text-xs sm:inline-flex"
                >
                  <Link href="/dashboard">{t('dashboard')}</Link>
                </Button>
                <UserDropdown hideEmailOnMobile />
              </>
            ) : (
              <Button asChild size="sm" className="h-8 rounded-full text-xs">
                <Link href="/login">{t('login')}</Link>
              </Button>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};

export default Header;
