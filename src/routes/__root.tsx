import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import themesCss from "../themes.css?url";
import messengerCss from "../components/flux/src/flux-messenger.css?url";
import themeModesCss from "../theme-modes.css?url";
import v3Css from "../components/flux/src/flux-v3.css?url";
import v9Css from "../components/flux/src/flux-v9.css?url";
import v10Css from "../components/flux/src/flux-v10.css?url";
import adminCss from "../admin.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { Toaster } from '@/components/ui/sonner';
import { supabase } from '@/integrations/supabase/client';
import { OfflineBar } from '@/components/flux/offline-bar';
import { UploadDock } from "../components/flux/fx-ui";
import { installAutoEnglish } from "../lib/flux/auto-en";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, minimum-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover, interactive-widget=resizes-content" },
      { name: "theme-color", content: "#185d77" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-title", content: "FLUX" },
      { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "stylesheet", href: themesCss },
      { rel: "stylesheet", href: messengerCss },
      { rel: "stylesheet", href: themeModesCss },
      { rel: "stylesheet", href: v3Css },
      { rel: "stylesheet", href: v9Css },
      { rel: "stylesheet", href: v10Css },
      { rel: "stylesheet", href: adminCss },
      { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
      { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
      { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossOrigin: 'anonymous' },
      { rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=Noto+Sans+Arabic:wght@400;500;600;700;800&display=swap' },
    ],
    scripts: [{ children: "(function(){try{var v=localStorage.getItem('flux-theme');var ok={purple:1,orange:1,clay:1,light:1,yellow:1};var id=ok[v]?v:(v==='dark'?'purple':v==='light'?'light':(matchMedia('(prefers-color-scheme: dark)').matches?'purple':'light'));var d=document.documentElement;d.dataset.theme=id;if(id==='purple'||id==='orange')d.classList.add('dark')}catch(e){}})();(function(){try{var o={passive:false};['gesturestart','gesturechange','gestureend'].forEach(function(n){document.addEventListener(n,function(e){e.preventDefault()},o)});document.addEventListener('touchmove',function(e){if(e.touches&&e.touches.length>1)e.preventDefault()},o);document.addEventListener('wheel',function(e){if(e.ctrlKey)e.preventDefault()},o);document.addEventListener('keydown',function(e){if((e.ctrlKey||e.metaKey)&&(e.key==='+'||e.key==='-'||e.key==='='||e.key==='0'))e.preventDefault()});document.addEventListener('contextmenu',function(e){var t=e.target;if(t&&t.closest&&t.closest('img,video,canvas,picture,a[href]')&&!t.closest('input,textarea,.fx-selectable'))e.preventDefault()});document.addEventListener('dragstart',function(e){var t=e.target;if(t&&t.tagName==='IMG')e.preventDefault()})}catch(e){}})()" }],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="ar" dir="rtl" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const router = useRouter();
  useEffect(() => installAutoEnglish(), []);
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    let t: number | undefined;
    void navigator.serviceWorker.register('/sw.js').then(reg => { void reg.update().catch(() => undefined) }).catch(() => undefined);
    // after the page has loaded, tell the worker which files it used so it can keep them for offline
    void navigator.serviceWorker.ready.then(reg => {
      t = window.setTimeout(() => {
        const urls = performance.getEntriesByType('resource').map(r => r.name).filter(u => u.includes('/assets/'));
        reg.active?.postMessage({ type: 'cache-urls', urls });
      }, 2500);
    }).catch(() => undefined);
    return () => window.clearTimeout(t);
  }, []);
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event !== 'SIGNED_IN' && event !== 'SIGNED_OUT' && event !== 'USER_UPDATED') return;
      router.invalidate();
      if (event !== 'SIGNED_OUT') queryClient.invalidateQueries();
    });
    return () => data.subscription.unsubscribe();
  }, [queryClient, router]);

  return (
    <QueryClientProvider client={queryClient}>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <Outlet />
      <Toaster position="bottom-center" dir="rtl" />
      <OfflineBar />
      <UploadDock />
    </QueryClientProvider>
  );
}
