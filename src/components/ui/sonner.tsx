import { Toaster as Sonner } from "sonner";

type ToasterProps = React.ComponentProps<typeof Sonner>;

/** In-app toasts: solid colour of the current FLUX theme (no glass), on top of the screen like a phone notification. */
const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      className="toaster group"
      position="top-center"
      offset={{ top: "calc(env(safe-area-inset-top, 0px) + 12px)" }}
      mobileOffset={{ top: "calc(env(safe-area-inset-top, 0px) + 10px)" }}
      style={
        {
          "--normal-bg": "var(--primary, #6d5dfc)",
          "--normal-text": "#fff",
          "--normal-border": "transparent",
          "--success-bg": "var(--primary, #6d5dfc)",
          "--success-text": "#fff",
          "--success-border": "transparent",
          "--info-bg": "var(--primary, #6d5dfc)",
          "--info-text": "#fff",
          "--info-border": "transparent",
          "--warning-bg": "var(--primary, #6d5dfc)",
          "--warning-text": "#fff",
          "--warning-border": "transparent",
          "--error-bg": "var(--primary, #6d5dfc)",
          "--error-text": "#fff",
          "--error-border": "transparent",
        } as React.CSSProperties
      }
      toastOptions={{
        style: {
          background: "var(--primary, #6d5dfc)",
          color: "#fff",
          border: "0",
          borderRadius: "16px",
          fontWeight: 600,
          boxShadow: "0 10px 30px rgba(0,0,0,.28)",
          backdropFilter: "none",
        },
        classNames: {
          toast: "group toast",
          description: "group-[.toast]:!text-white/85",
          actionButton: "group-[.toast]:!bg-white/25 group-[.toast]:!text-white",
          cancelButton: "group-[.toast]:!bg-black/20 group-[.toast]:!text-white",
          error: "group-[.toast]:!border-s-4 group-[.toast]:!border-s-[#ff6b6b]",
          warning: "group-[.toast]:!border-s-4 group-[.toast]:!border-s-[#ffb84d]",
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
