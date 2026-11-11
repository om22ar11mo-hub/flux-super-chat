-- FLUX batch 1: group member management + real ban enforcement
CREATE OR REPLACE FUNCTION public.flux_add_group_members(cid uuid, new_members uuid[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE m uuid; comm uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.conversations WHERE id=cid AND kind='group' AND created_by=auth.uid()) THEN
    RAISE EXCEPTION 'فقط منشئ المجموعة يستطيع إضافة أعضاء'; END IF;
  SELECT id INTO comm FROM public.communities WHERE conversation_id=cid;
  FOREACH m IN ARRAY coalesce(new_members,'{}') LOOP
    IF m <> auth.uid() AND EXISTS(SELECT 1 FROM public.friendships WHERE status='accepted' AND auth.uid() IN (requester_id,addressee_id) AND m IN (requester_id,addressee_id)) THEN
      INSERT INTO public.conversation_members(conversation_id,user_id) VALUES (cid,m) ON CONFLICT DO NOTHING;
      IF comm IS NOT NULL THEN INSERT INTO public.community_members(community_id,user_id) VALUES (comm,m) ON CONFLICT DO NOTHING; END IF;
    END IF;
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.flux_add_group_members(uuid,uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.flux_add_group_members(uuid,uuid[]) TO authenticated;

CREATE OR REPLACE FUNCTION public.flux_remove_group_member(cid uuid, target uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE comm uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  IF target <> auth.uid() AND NOT EXISTS(SELECT 1 FROM public.conversations WHERE id=cid AND kind='group' AND created_by=auth.uid()) THEN
    RAISE EXCEPTION 'غير مسموح'; END IF;
  DELETE FROM public.conversation_members WHERE conversation_id=cid AND user_id=target;
  SELECT id INTO comm FROM public.communities WHERE conversation_id=cid;
  IF comm IS NOT NULL THEN DELETE FROM public.community_members WHERE community_id=comm AND user_id=target; END IF;
END $$;
REVOKE ALL ON FUNCTION public.flux_remove_group_member(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.flux_remove_group_member(uuid,uuid) TO authenticated;

-- Banned / frozen / suspended accounts can no longer send messages.
DROP POLICY IF EXISTS messages_insert ON public.messages;
CREATE POLICY messages_insert ON public.messages FOR INSERT TO authenticated
WITH CHECK (public.flux_member(conversation_id) AND sender_id=auth.uid() AND public.flux_channel_writer(conversation_id)
  AND NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=auth.uid() AND p.status IN ('banned','frozen','suspended')));
