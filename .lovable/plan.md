# FLUX groups, channels, and communities

## Goal
Make group, channel, and community creation and management work with persisted roles and server-enforced permissions, while preserving the existing Arabic RTL presentation.

## Plan
1. **Database migration — review before applying:** add conversation description and membership settings; add member roles with a safe creator backfill; add community member roles and community-to-group linkage. Replace permissive member/message policies and introduce narrowly granted security-definer functions for role changes, membership, settings, deletion, leaving, ownership transfer, and group creation. Ensure channel followers can read/react but only moderators can post. Show the complete SQL migration for review before applying it.
2. **App data and workflows:** load role/settings/community relationships; support creating a conversation from a community; after successful creation close the dialog, refresh data, and open the new conversation; show the Arabic toast and original database error on failures.
3. **Group and channel management UI:** open group information from the chat header; show description, member counts and Arabic role badges; add by username or numeric ID; provide role/member actions, switches, leave and ownership transfer. Use optimistic updates with rollback/reconciliation.
4. **Community experience:** show the groups within a community, enable members to join/leave those groups, and allow community owner/admins to create groups within it.
5. **Verification:** add focused permission-rule tests, run relevant tests, and inspect preview/build signals. No message contents will be written to logs or analytics.

## Technical notes
- Keep all interface text in Arabic and preserve existing visual classes.
- Do not modify the explicitly excluded theme, call, primitive, root, or settings files.
- Use existing Supabase tables and RLS; do not use client-side role checks as authorization.
- Admin/owner actions must be enforced by database functions. Add grants only as needed and avoid direct client writes that could bypass those checks.
