-- =====================================================================
-- FLUX v3  —  شغّله مرة واحدة (آمن للتكرار / idempotent)
-- يصلّح: الإرسال، رفع الصور/الفيديو/الصوت، فتح القنوات والمجتمعات،
--        الستوري (24 ساعة + المشاهدات)، والشات المخفي بباسورد.
-- =====================================================================

-- 0) أعمدة يعتمد عليها التطبيق (لو ناقصة كانت بتوقّف الإرسال وفتح الشات)
ALTER TABLE public.messages    ADD COLUMN IF NOT EXISTS reply_to   uuid;
ALTER TABLE public.messages    ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
ALTER TABLE public.messages    ADD COLUMN IF NOT EXISTS updated_at timestamptz;
ALTER TABLE public.communities ADD COLUMN IF NOT EXISTS conversation_id uuid REFERENCES public.conversations(id) ON DELETE SET NULL;
ALTER TABLE public.statuses    ADD COLUMN IF NOT EXISTS media_path text;
ALTER TABLE public.statuses    ADD COLUMN IF NOT EXISTS media_kind text;
ALTER TABLE public.statuses    ADD COLUMN IF NOT EXISTS bg text;
CREATE INDEX IF NOT EXISTS statuses_expires_idx ON public.statuses(expires_at);


-- 0b) إنشاء الحساب (Google): اسم المستخدم الافتراضي لازم يطابق ^[a-z0-9_]{3,24}$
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
DROP TRIGGER IF EXISTS flux_profile_signup ON auth.users;
CREATE TRIGGER flux_profile_signup AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.create_flux_profile();

-- 1) Buckets (التخزين)
INSERT INTO storage.buckets(id,name,public,file_size_limit) VALUES
  ('avatars','avatars',false,5242880),
  ('attachments','attachments',false,52428800),
  ('statuses','statuses',false,52428800)
ON CONFLICT (id) DO NOTHING;

-- 2) سياسات التخزين
DROP POLICY IF EXISTS avatar_read ON storage.objects;
CREATE POLICY avatar_read ON storage.objects FOR SELECT TO authenticated USING (bucket_id='avatars');
DROP POLICY IF EXISTS avatar_upload ON storage.objects;
CREATE POLICY avatar_upload ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id='avatars' AND (storage.foldername(name))[1]=auth.uid()::text);

DROP POLICY IF EXISTS attachment_read ON storage.objects;
CREATE POLICY attachment_read ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id='attachments' AND public.flux_member(((storage.foldername(name))[1])::uuid));
DROP POLICY IF EXISTS attachment_upload ON storage.objects;
CREATE POLICY attachment_upload ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id='attachments' AND public.flux_member(((storage.foldername(name))[1])::uuid) AND (storage.foldername(name))[2]=auth.uid()::text);

DROP POLICY IF EXISTS status_media_read ON storage.objects;
CREATE POLICY status_media_read ON storage.objects FOR SELECT TO authenticated USING (bucket_id='statuses');
DROP POLICY IF EXISTS status_media_upload ON storage.objects;
CREATE POLICY status_media_upload ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id='statuses' AND (storage.foldername(name))[1]=auth.uid()::text);

-- 3) الرسائل: العضو (نشط/مقيّد) يقرأ، والنشط فقط يرسل، والقناة للمالك فقط
CREATE OR REPLACE FUNCTION public.flux_member(cid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT EXISTS(SELECT 1 FROM public.conversation_members WHERE conversation_id=cid AND user_id=auth.uid())
     AND EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND status IN ('active','restricted')) $$;
CREATE OR REPLACE FUNCTION public.flux_channel_writer(cid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT NOT EXISTS(SELECT 1 FROM public.communities WHERE conversation_id=cid AND kind='channel' AND owner_id<>auth.uid()) $$;
DROP POLICY IF EXISTS messages_insert ON public.messages;
CREATE POLICY messages_insert ON public.messages FOR INSERT TO authenticated
WITH CHECK(public.flux_member(conversation_id) AND sender_id=auth.uid() AND public.flux_channel_writer(conversation_id)
  AND NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=auth.uid() AND p.status IN ('banned','frozen','suspended','restricted')));
GRANT UPDATE(body) ON public.messages TO authenticated;
DROP POLICY IF EXISTS messages_update ON public.messages;
CREATE POLICY messages_update ON public.messages FOR UPDATE TO authenticated
  USING(sender_id=auth.uid() AND deleted_at IS NULL AND kind='text' AND public.flux_member(conversation_id))
  WITH CHECK(sender_id=auth.uid() AND deleted_at IS NULL AND kind='text');

-- 4) إصلاح القنوات/المجتمعات القديمة اللي ملهاش محادثة (كانت مش بتفتح)
DO $$ DECLARE c record; cid uuid; BEGIN
  FOR c IN SELECT * FROM public.communities WHERE conversation_id IS NULL LOOP
    INSERT INTO public.conversations(title,kind,created_by) VALUES (c.name,'group',c.owner_id) RETURNING id INTO cid;
    UPDATE public.communities SET conversation_id=cid WHERE id=c.id;
  END LOOP;
  INSERT INTO public.community_members(community_id,user_id)
    SELECT id, owner_id FROM public.communities ON CONFLICT DO NOTHING;
  INSERT INTO public.conversation_members(conversation_id,user_id)
    SELECT c.conversation_id, m.user_id FROM public.community_members m
    JOIN public.communities c ON c.id=m.community_id WHERE c.conversation_id IS NOT NULL
    ON CONFLICT DO NOTHING;
END $$;

CREATE OR REPLACE FUNCTION public.flux_join_community(comm uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c public.communities; cid uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  SELECT * INTO c FROM public.communities WHERE id=comm AND status='active';
  IF c.id IS NULL THEN RAISE EXCEPTION 'المجتمع غير متاح'; END IF;
  cid := c.conversation_id;
  IF cid IS NULL THEN
    INSERT INTO public.conversations(title,kind,created_by) VALUES (c.name,'group',c.owner_id) RETURNING id INTO cid;
    UPDATE public.communities SET conversation_id=cid WHERE id=comm;
    INSERT INTO public.conversation_members(conversation_id,user_id) VALUES (cid,c.owner_id) ON CONFLICT DO NOTHING;
  END IF;
  INSERT INTO public.community_members(community_id,user_id) VALUES (comm,auth.uid()) ON CONFLICT DO NOTHING;
  INSERT INTO public.conversation_members(conversation_id,user_id) VALUES (cid,auth.uid()) ON CONFLICT DO NOTHING;
  RETURN cid;
END $$;
REVOKE ALL ON FUNCTION public.flux_join_community(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.flux_join_community(uuid) TO authenticated;

-- 5) الستوري: تختفي بعد 24 ساعة فعلياً + مشاهدات حقيقية
DROP POLICY IF EXISTS statuses_read ON public.statuses;
CREATE POLICY statuses_read ON public.statuses FOR SELECT TO authenticated USING (expires_at>now());
ALTER TABLE public.statuses ALTER COLUMN expires_at SET DEFAULT now()+interval '24 hours';

DROP POLICY IF EXISTS views_read ON public.status_views;
CREATE POLICY views_read ON public.status_views FOR SELECT TO authenticated
  USING (viewer_id=auth.uid() OR EXISTS(SELECT 1 FROM public.statuses s WHERE s.id=status_id AND s.user_id=auth.uid()));
DROP POLICY IF EXISTS views_add ON public.status_views;
CREATE POLICY views_add ON public.status_views FOR INSERT TO authenticated
  WITH CHECK (viewer_id=auth.uid() AND EXISTS(SELECT 1 FROM public.statuses s WHERE s.id=status_id AND s.user_id<>auth.uid() AND s.expires_at>now()));

CREATE OR REPLACE FUNCTION public.flux_purge_expired_statuses() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE n integer;
BEGIN
  DELETE FROM public.statuses WHERE expires_at<=now();
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.flux_purge_expired_statuses() FROM PUBLIC, anon, authenticated;

-- تنظيف تلقائي كل ساعة (لو pg_cron متاح، وإلا يتجاهل بدون خطأ)
DO $$ BEGIN
  CREATE EXTENSION IF NOT EXISTS pg_cron;
  PERFORM cron.schedule('flux-purge-statuses','0 * * * *','SELECT public.flux_purge_expired_statuses()');
EXCEPTION WHEN OTHERS THEN RAISE NOTICE 'pg_cron غير متاح — الستوري المنتهية مخفية من التطبيق أصلاً';
END $$;

-- 6) الشات المخفي بباسورد (يتزامن بين الأجهزة)
CREATE TABLE IF NOT EXISTS public.chat_vault(
  user_id uuid PRIMARY KEY DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  salt text NOT NULL, hash text NOT NULL, iterations int NOT NULL DEFAULT 150000,
  hidden uuid[] NOT NULL DEFAULT '{}', updated_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT,INSERT,UPDATE,DELETE ON public.chat_vault TO authenticated; GRANT ALL ON public.chat_vault TO service_role;
ALTER TABLE public.chat_vault ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS vault_own ON public.chat_vault;
CREATE POLICY vault_own ON public.chat_vault FOR ALL TO authenticated USING(user_id=auth.uid()) WITH CHECK(user_id=auth.uid());

-- 7) Realtime (يتجاهل لو الجدول مضاف قبل كده)
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['messages','statuses','status_views','conversation_members','message_reactions','friendships'] LOOP
    BEGIN EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t); EXCEPTION WHEN OTHERS THEN NULL; END;
  END LOOP;
END $$;
