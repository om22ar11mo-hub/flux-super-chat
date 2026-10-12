CREATE OR REPLACE FUNCTION public.report_flux_conversation(cid uuid, reason_text text, reported_user uuid)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$ DECLARE rid uuid; snap jsonb; BEGIN IF NOT public.flux_member(cid) OR length(reason_text) NOT BETWEEN 1 AND 1000 OR NOT EXISTS(SELECT 1 FROM public.conversation_members WHERE conversation_id=cid AND user_id=reported_user) THEN RAISE EXCEPTION 'Unauthorized'; END IF; SELECT coalesce(jsonb_agg(row_to_json(m) ORDER BY m.created_at),'[]'::jsonb) INTO snap FROM (SELECT sender_id,body,kind,attachment_path,created_at FROM public.messages WHERE conversation_id=cid AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 50) m; INSERT INTO public.reports(reporter_id,reported_id,reason,snapshot) VALUES(auth.uid(),reported_user,reason_text,snap) RETURNING id INTO rid; RETURN rid; END $function$;

CREATE OR REPLACE FUNCTION public.flux_admin_set_role(handle text, new_role text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$ DECLARE target uuid; BEGIN
 IF (auth.jwt()->>'aal')<>'aal2' OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=auth.uid() AND role='general_manager') THEN RAISE EXCEPTION 'Not permitted'; END IF;
 SELECT id INTO target FROM public.profiles WHERE lower(username)=lower(ltrim(trim(handle),'@')) OR public_id=trim(handle) LIMIT 1;
 IF target IS NULL THEN RAISE EXCEPTION 'المستخدم غير موجود'; END IF;
 IF target=auth.uid() THEN RAISE EXCEPTION 'لا يمكنك تعديل صلاحياتك'; END IF;
 DELETE FROM public.user_roles WHERE user_id=target;
 IF new_role <> 'none' THEN INSERT INTO public.user_roles(user_id,role) VALUES(target,new_role::public.app_role); END IF;
 INSERT INTO public.audit_log(actor_id,action,target_id,details) VALUES(auth.uid(),'set_role',target::text,jsonb_build_object('role',new_role));
END $function$;
REVOKE ALL ON FUNCTION public.flux_admin_set_role(text,text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.flux_admin_set_role(text,text) TO authenticated;