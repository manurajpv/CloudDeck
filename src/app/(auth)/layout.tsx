import AuthAnimation from '@/components/auth/auth-animation';
import { AuthTopbar } from '@/components/auth/auth-topbar';
import { AppBrand } from '@/components/layout/app-brand';
import { getCurrentUser } from '@/features/auth/server/get-current-user';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';

const AuthLayout = async ({ children }: { children: ReactNode }) => {
  const user = await getCurrentUser();
  if (user) redirect('/dashboard');

  return (
    <main
      id="main-content"
      className="relative flex h-[96svh] bg-background/80 md:m-4"
    >
      <section className="bg-blur-md relative hidden items-center justify-center overflow-hidden rounded-xl border border-border/40 bg-primary/10 p-6 md:flex md:w-1/2 md:flex-col dark:bg-zinc-950">
        <div className="absolute inset-0 opacity-40 dark:opacity-25">
          <AuthAnimation
            variant="square"
            pixelSize={5}
            color="white"
            patternScale={2}
            patternDensity={1}
            enableRipples
            rippleSpeed={0.3}
            rippleThickness={0.33}
            rippleIntensityScale={1.7}
            speed={0.5}
            transparent
            edgeFade={0.05}
          />
        </div>
        <div
          aria-hidden
          className="absolute inset-0 bg-gradient-to-b from-background/40 via-background/70 to-background/90 dark:from-zinc-950/40 dark:via-zinc-950/80 dark:to-zinc-950"
        />
        <div className="relative z-10 flex max-w-md flex-col items-center gap-4 rounded-2xl border border-border/50 bg-background/90 px-8 py-7 text-center shadow-lg backdrop-blur-md dark:border-white/10 dark:bg-zinc-900/90">
          <AppBrand
            size={44}
            logoClassName="h-10 w-10"
            nameClassName="text-3xl font-black text-foreground"
            className="flex items-center justify-center gap-3 text-foreground"
          />
          <p className="text-sm leading-relaxed text-muted-foreground">
            A DevOps dashboard for developers and operators.
          </p>
        </div>
      </section>

      <section className="flex w-full flex-col p-4 pt-0 md:w-1/2 md:p-6 md:pt-0">
        <AuthTopbar />
        <div className="flex flex-1 items-center justify-center">
          {children}
        </div>
      </section>
    </main>
  );
};

export default AuthLayout;
