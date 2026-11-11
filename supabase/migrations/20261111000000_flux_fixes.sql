-- FLUX fixes (run after flux_batch1)

-- 1) Signup trigger: default username must satisfy ^[a-z0-9_]{3,24}$ (old default was 34 chars -> Google sign-in failed)
CREATE OR REPLACE FUNCTION public.create_flux_profile() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE u text;
BEGIN
  u := lower(coalesce(new.raw_user_meta_data->>'username',''));
  IF u !~ '^[a-z0-9_]{3,24}$' OR EXISTS(SELECT 1 FROM public.profiles WHERE username=u) THEN
    u := 'u_' || substr(replace(new.id::text,'-',''),1,12);
  END IF;
  INSERT INTO public.profiles(id,username,display_name)
  VALUES(new.id,u,left(coalesce(nullif(new.raw_user_meta_data->>'display_name',''),new.raw_user_meta_data->>'full_name',new.raw_user_meta_data->>'name',''),100));
  RETURN new;
END $$;

-- 2) Message editing (needs UPDATE grant + policy + updated_at)
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS updated_at timestamptz;
GRANT UPDATE(body) ON public.messages TO authenticated;
DROP POLICY IF EXISTS messages_update ON public.messages;
CREATE POLICY messages_update ON public.messages FOR UPDATE TO authenticated
  USING(sender_id=auth.uid() AND deleted_at IS NULL AND kind='text' AND public.flux_member(conversation_id))
  WITH CHECK(sender_id=auth.uid() AND deleted_at IS NULL AND kind='text');
CREATE OR REPLACE FUNCTION public.flux_touch_message() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN IF NEW.body IS DISTINCT FROM OLD.body AND NEW.deleted_at IS NULL THEN NEW.updated_at := now(); END IF; RETURN NEW; END $$;
DROP TRIGGER IF EXISTS messages_touch ON public.messages;
CREATE TRIGGER messages_touch BEFORE UPDATE ON public.messages FOR EACH ROW EXECUTE FUNCTION public.flux_touch_message();

-- 3) "Restricted" accounts can read but not send
CREATE OR REPLACE FUNCTION public.flux_member(cid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT EXISTS(SELECT 1 FROM public.conversation_members WHERE conversation_id=cid AND user_id=auth.uid())
     AND EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND status IN ('active','restricted')) $$;
DROP POLICY IF EXISTS messages_insert ON public.messages;
CREATE POLICY messages_insert ON public.messages FOR INSERT TO authenticated
WITH CHECK(public.flux_member(conversation_id) AND sender_id=auth.uid() AND public.flux_channel_writer(conversation_id)
  AND NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=auth.uid() AND p.status IN ('banned','frozen','suspended','restricted')));

-- 4) Self chat ("saved messages") must only match a conversation whose ONLY member is me
CREATE OR REPLACE FUNCTION public.start_flux_conversation(peer uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE cid uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=peer AND status IN ('active','restricted')) OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND status IN ('active','restricted')) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  IF peer = auth.uid() THEN
    SELECT c.id INTO cid FROM public.conversations c
     WHERE c.kind='direct' AND EXISTS(SELECT 1 FROM public.conversation_members WHERE conversation_id=c.id AND user_id=auth.uid())
       AND (SELECT count(*) FROM public.conversation_members WHERE conversation_id=c.id)=1
     ORDER BY c.created_at LIMIT 1;
  ELSE
    SELECT c.id INTO cid FROM public.conversations c
     WHERE c.kind='direct' AND EXISTS(SELECT 1 FROM public.conversation_members WHERE conversation_id=c.id AND user_id=peer)
       AND EXISTS(SELECT 1 FROM public.conversation_members WHERE conversation_id=c.id AND user_id=auth.uid())
       AND (SELECT count(*) FROM public.conversation_members WHERE conversation_id=c.id)=2
     ORDER BY c.created_at LIMIT 1;
  END IF;
  IF cid IS NULL THEN
    INSERT INTO public.conversations(created_by) VALUES(auth.uid()) RETURNING id INTO cid;
    INSERT INTO public.conversation_members(conversation_id,user_id) VALUES(cid,auth.uid());
    IF peer<>auth.uid() THEN INSERT INTO public.conversation_members(conversation_id,user_id) VALUES(cid,peer); END IF;
  END IF;
  RETURN cid;
END $$;
REVOKE ALL ON FUNCTION public.start_flux_conversation(uuid) FROM PUBLIC; GRANT EXECUTE ON FUNCTION public.start_flux_conversation(uuid) TO authenticated;

-- 5) Admin action: support 'restrict' and pick the highest role
CREATE OR REPLACE FUNCTION public.flux_admin_action(action_name text,target uuid,body_text text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.app_role;
BEGIN
  SELECT role INTO r FROM public.user_roles WHERE user_id=auth.uid() ORDER BY CASE role WHEN 'general_manager' THEN 0 WHEN 'operations' THEN 1 WHEN 'content' THEN 2 ELSE 3 END LIMIT 1;
  IF r IS NULL OR (auth.jwt()->>'aal')<>'aal2' THEN RAISE EXCEPTION 'Not found'; END IF;
  IF action_name IN ('ban','freeze','unban','restrict') AND r IN ('content','operations','general_manager') THEN
    IF target=auth.uid() THEN RAISE EXCEPTION 'Cannot moderate self'; END IF;
    UPDATE public.profiles SET status=CASE action_name WHEN 'ban' THEN 'banned' WHEN 'freeze' THEN 'frozen' WHEN 'restrict' THEN 'restricted' ELSE 'active' END WHERE id=target;
  ELSIF action_name='dismiss' THEN UPDATE public.reports SET status='dismissed' WHERE id=target;
  ELSIF action_name IN ('suspend','remove') AND r IN ('content','operations','general_manager') THEN
    UPDATE public.communities SET status=CASE action_name WHEN 'remove' THEN 'deleted' ELSE 'suspended' END WHERE id=target;
  ELSIF action_name='broadcast' AND r IN ('operations','general_manager') AND length(body_text) BETWEEN 1 AND 2000 THEN
    INSERT INTO public.broadcasts(body,actor_id) VALUES(body_text,auth.uid());
  ELSE RAISE EXCEPTION 'Not permitted'; END IF;
  INSERT INTO public.audit_log(actor_id,action,target_id) VALUES(auth.uid(),action_name,target::text);
END $$;
REVOKE ALL ON FUNCTION public.flux_admin_action(text,uuid,text) FROM PUBLIC; GRANT EXECUTE ON FUNCTION public.flux_admin_action(text,uuid,text) TO authenticated;

-- 6) Admin: add a member to a community/channel (was called by the app but never defined)
CREATE OR REPLACE FUNCTION public.flux_admin_add_member(comm uuid, target uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.app_role; conv uuid;
BEGIN
  SELECT role INTO r FROM public.user_roles WHERE user_id=auth.uid() ORDER BY CASE role WHEN 'general_manager' THEN 0 WHEN 'operations' THEN 1 WHEN 'content' THEN 2 ELSE 3 END LIMIT 1;
  IF r IS NULL OR (auth.jwt()->>'aal')<>'aal2' OR r NOT IN ('content','operations','general_manager') THEN RAISE EXCEPTION 'Not permitted'; END IF;
  SELECT conversation_id INTO conv FROM public.communities WHERE id=comm AND status='active';
  IF NOT FOUND THEN RAISE EXCEPTION 'المجتمع غير متاح'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=target) THEN RAISE EXCEPTION 'المستخدم غير موجود'; END IF;
  INSERT INTO public.community_members(community_id,user_id) VALUES(comm,target) ON CONFLICT DO NOTHING;
  IF conv IS NOT NULL THEN INSERT INTO public.conversation_members(conversation_id,user_id) VALUES(conv,target) ON CONFLICT DO NOTHING; END IF;
  INSERT INTO public.audit_log(actor_id,action,target_id,details) VALUES(auth.uid(),'add_member',target::text,jsonb_build_object('community',comm));
END $$;
REVOKE ALL ON FUNCTION public.flux_admin_add_member(uuid,uuid) FROM PUBLIC, anon; GRANT EXECUTE ON FUNCTION public.flux_admin_add_member(uuid,uuid) TO authenticated;

-- 7) Storage buckets referenced by the policies/app but never created
INSERT INTO storage.buckets(id,name,public,file_size_limit) VALUES
  ('avatars','avatars',false,5242880),
  ('attachments','attachments',false,52428800),
  ('statuses','statuses',false,52428800)
ON CONFLICT (id) DO NOTHING;
