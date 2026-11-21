-- FLUX v4 (2026-11-21)
-- 1) devices seen per account (admin can spot one phone used by two accounts)
-- 2) admin sign-in mode per admin: 'mfa' (authenticator app) or 'password' (email + password only)
-- 3) official FLUX account id (for official stories)
-- 4) admin functions accept either AAL2 or a password-mode admin
-- Run once in the Lovable Cloud SQL Editor.

-- ---------------------------------------------------------------- 1) devices
CREATE TABLE IF NOT EXISTS public.user_devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  device_key text NOT NULL CHECK (length(device_key) BETWEEN 16 AND 64),
  label text,
  first_seen timestamptz NOT NULL DEFAULT now(),
  last_seen timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, device_key)
);
CREATE INDEX IF NOT EXISTS user_devices_key_idx ON public.user_devices(device_key);
ALTER TABLE public.user_devices ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS user_devices_own_read ON public.user_devices;
CREATE POLICY user_devices_own_read ON public.user_devices FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.flux_register_device(k text, lbl text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR k IS NULL OR length(k) NOT BETWEEN 16 AND 64 THEN RETURN; END IF;
  INSERT INTO public.user_devices(user_id, device_key, label)
  VALUES (auth.uid(), k, left(coalesce(lbl, ''), 120))
  ON CONFLICT (user_id, device_key) DO UPDATE SET last_seen = now(), label = EXCLUDED.label;
END $$;
REVOKE ALL ON FUNCTION public.flux_register_device(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.flux_register_device(text, text) TO authenticated;

-- ------------------------------------------------------- 2) admin sign-in mode
CREATE TABLE IF NOT EXISTS public.admin_auth_mode (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  mode text NOT NULL DEFAULT 'mfa' CHECK (mode IN ('mfa', 'password')),
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.admin_auth_mode ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS admin_auth_mode_own_read ON public.admin_auth_mode;
CREATE POLICY admin_auth_mode_own_read ON public.admin_auth_mode FOR SELECT TO authenticated USING (user_id = auth.uid());
-- no insert/update/delete policy on purpose: only the main admin changes it, through the server (service role)

CREATE OR REPLACE FUNCTION public.flux_admin_ok() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT (auth.jwt() ->> 'aal') = 'aal2'
      OR (
        EXISTS (SELECT 1 FROM public.admin_auth_mode m WHERE m.user_id = auth.uid() AND m.mode = 'password')
        AND coalesce(auth.jwt() ->> 'email', '') <> 'om22ar11mo@gmail.com'  -- the main admin always needs 2FA
      );
$$;
REVOKE ALL ON FUNCTION public.flux_admin_ok() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.flux_admin_ok() TO authenticated;

-- ---------------------------------------------------- 3) official FLUX account
CREATE OR REPLACE FUNCTION public.flux_official_id() RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT nullif(value, '')::uuid FROM public.app_config WHERE key = 'official_user_id' LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.flux_official_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.flux_official_id() TO authenticated;

-- ------------------------------------------- 4) admin functions use flux_admin_ok()
CREATE OR REPLACE FUNCTION public.flux_admin_action(action_name text, target uuid, body_text text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.app_role;
BEGIN
  SELECT role INTO r FROM public.user_roles WHERE user_id = auth.uid()
    ORDER BY CASE role WHEN 'general_manager' THEN 0 WHEN 'operations' THEN 1 WHEN 'content' THEN 2 ELSE 3 END LIMIT 1;
  IF r IS NULL OR NOT public.flux_admin_ok() THEN RAISE EXCEPTION 'Not found'; END IF;
  IF action_name IN ('ban','freeze','unban','restrict') AND r IN ('content','operations','general_manager') THEN
    IF target = auth.uid() THEN RAISE EXCEPTION 'Cannot moderate self'; END IF;
    UPDATE public.profiles SET status = CASE action_name WHEN 'ban' THEN 'banned' WHEN 'freeze' THEN 'frozen' WHEN 'restrict' THEN 'restricted' ELSE 'active' END WHERE id = target;
  ELSIF action_name = 'dismiss' THEN UPDATE public.reports SET status = 'dismissed' WHERE id = target;
  ELSIF action_name IN ('suspend','remove') AND r IN ('content','operations','general_manager') THEN
    UPDATE public.communities SET status = CASE action_name WHEN 'remove' THEN 'deleted' ELSE 'suspended' END WHERE id = target;
  ELSIF action_name = 'broadcast' AND r IN ('operations','general_manager') AND length(body_text) BETWEEN 1 AND 2000 THEN
    INSERT INTO public.broadcasts(body, actor_id) VALUES (body_text, auth.uid());
  ELSE RAISE EXCEPTION 'Not permitted'; END IF;
  INSERT INTO public.audit_log(actor_id, action, target_id) VALUES (auth.uid(), action_name, target::text);
END $$;
REVOKE ALL ON FUNCTION public.flux_admin_action(text, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.flux_admin_action(text, uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.flux_admin_add_member(comm uuid, target uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.app_role; conv uuid;
BEGIN
  SELECT role INTO r FROM public.user_roles WHERE user_id = auth.uid()
    ORDER BY CASE role WHEN 'general_manager' THEN 0 WHEN 'operations' THEN 1 WHEN 'content' THEN 2 ELSE 3 END LIMIT 1;
  IF r IS NULL OR NOT public.flux_admin_ok() OR r NOT IN ('content','operations','general_manager') THEN RAISE EXCEPTION 'Not permitted'; END IF;
  SELECT conversation_id INTO conv FROM public.communities WHERE id = comm AND status = 'active';
  IF NOT FOUND THEN RAISE EXCEPTION 'المجتمع غير متاح'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = target) THEN RAISE EXCEPTION 'المستخدم غير موجود'; END IF;
  INSERT INTO public.community_members(community_id, user_id) VALUES (comm, target) ON CONFLICT DO NOTHING;
  IF conv IS NOT NULL THEN INSERT INTO public.conversation_members(conversation_id, user_id) VALUES (conv, target) ON CONFLICT DO NOTHING; END IF;
  INSERT INTO public.audit_log(actor_id, action, target_id, details) VALUES (auth.uid(), 'add_member', target::text, jsonb_build_object('community', comm));
END $$;
REVOKE ALL ON FUNCTION public.flux_admin_add_member(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.flux_admin_add_member(uuid, uuid) TO authenticated;

-- delete a report for good (the panel calls rpc('flux_admin_delete_report', { rid }))
DROP FUNCTION IF EXISTS public.flux_admin_delete_report(uuid);
CREATE FUNCTION public.flux_admin_delete_report(rid uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.app_role;
BEGIN
  SELECT role INTO r FROM public.user_roles WHERE user_id = auth.uid()
    ORDER BY CASE role WHEN 'general_manager' THEN 0 WHEN 'operations' THEN 1 WHEN 'content' THEN 2 ELSE 3 END LIMIT 1;
  IF r IS NULL OR NOT public.flux_admin_ok() THEN RAISE EXCEPTION 'Not found'; END IF;
  DELETE FROM public.reports WHERE id = rid;
  INSERT INTO public.audit_log(actor_id, action, target_id) VALUES (auth.uid(), 'delete_report', rid::text);
END $$;
REVOKE ALL ON FUNCTION public.flux_admin_delete_report(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.flux_admin_delete_report(uuid) TO authenticated;
