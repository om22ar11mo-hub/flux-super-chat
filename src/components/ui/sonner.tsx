import { Toaster as Sonner, toast } from "sonner";

type ToasterProps = React.ComponentProps<typeof Sonner>;

/* ---- ينضّف أي رسالة فيها كلام تقني (SQL / باك إند / أخطاء خام) قبل ما تظهر للمستخدم ---- */
const TECH = /sql|supabase|row-level|\brls\b|policy|migration|relation|column|schema|trigger|violates|duplicate key|jwt|permission denied|rpc|ملف\s*sql|شغّلت|شغلت|v\d{1,2}\b/i
const isEn = () => typeof document !== "undefined" && document.documentElement.dir === "ltr"
const generic = () => (isEn() ? "Something went wrong. Please try again." : "حصل خطأ، جرّب تاني بعد شوية")

export function cleanToastText(msg: unknown): unknown {
  if (typeof msg !== "string") return msg
  let s = msg.trim()
  // نشيل الجملة اللي بتطلب من المستخدم يشغّل ملف SQL
  s = s.replace(/[.،:]?\s*(اتأكد|تأكد)\s+(إنك|انك|أنك)[^]*$/u, "").trim()
  if (!s) return generic()
  if (TECH.test(s)) return generic()
  // رسالة إنجليزي خام جاية من السيرفر وسط واجهة عربي
  if (!isEn() && !/[\u0600-\u06FF]/.test(s) && /[A-Za-z]{4,}/.test(s)) return generic()
  return s
}

type Fn = (message: never, data?: never) => string | number
const w = globalThis as unknown as { __fluxToastPatched?: boolean }
if (!w.__fluxToastPatched) {
  w.__fluxToastPatched = true
  const t = toast as unknown as Record<string, Fn>
  for (const k of ["error", "success", "info", "warning", "message"]) {
    const orig = t[k]
    if (typeof orig !== "function") continue
    t[k] = ((message: unknown, data?: unknown) => (orig as (m: unknown, d?: unknown) => string | number)(cleanToastText(message), data)) as unknown as Fn
  }
}

/**
 * رسائل التطبيق: في نص الشاشة بالظبط (زي الواتساب)، بحواف ناعمة شبه فقاعة الرسالة، بلون ثيم FLUX.
 * الموضع ثابت هنا ومش بيتغيّر من برّه.
 */
const Toaster = ({ position: _ignored, ...props }: ToasterProps) => {
  return (
    <>
      <style>{`
        [data-sonner-toaster]{--width:min(84vw,330px)!important;top:calc(50% - 30px)!important;bottom:auto!important;left:50%!important;right:auto!important;transform:translateX(-50%)!important;align-items:center}
        [data-sonner-toast]{text-align:center;justify-content:center;width:fit-content!important;max-width:min(84vw,330px);margin-inline:auto;line-height:1.5}
        [data-sonner-toast] [data-content]{text-align:center}
      `}</style>
      <Sonner
        className="toaster group"
        position="top-center"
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
            borderRadius: "22px 22px 22px 6px",
            padding: "12px 18px",
            fontWeight: 600,
            fontSize: "14.5px",
            boxShadow: "0 10px 30px rgba(0,0,0,.28)",
            backdropFilter: "none",
          },
          classNames: {
            toast: "group toast",
            description: "group-[.toast]:!text-white/85",
            actionButton: "group-[.toast]:!bg-white/25 group-[.toast]:!text-white",
            cancelButton: "group-[.toast]:!bg-black/20 group-[.toast]:!text-white",
          },
        }}
        {...props}
      />
    </>
  )
}

export { Toaster }
