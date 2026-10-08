<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## FLUX architecture
- Keep routable screens in TanStack routes and reusable presentation in `src/components/flux`; this separates authenticated actions from public demo presentation.
- Use server-only password validation followed by email OTP verification before returning a login session; never expose the password-authenticated session to the browser before the second step.
- Keep private message access member-scoped in RLS, with reports produced atomically from a limited frozen snapshot; administrative roles never grant full conversation reads.
- Administrative mutations must run through the role/AAL2-checked atomic database function that inserts an immutable audit row in the same transaction.
- Never create working QR device sessions until the account-lock verification and single-use pairing protocol are implemented; a decorative QR must not imply successful secure pairing.
