export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      account_locks: {
        Row: {
          enabled: boolean
          failed_attempts: number
          locked_until: string | null
          password_hash: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          enabled?: boolean
          failed_attempts?: number
          locked_until?: string | null
          password_hash: string
          user_id: string
        }
        Update: {
          enabled?: boolean
          failed_attempts?: number
          locked_until?: string | null
          password_hash?: string
          user_id?: string
        }
        Relationships: []
      }
      admin_auth_mode: {
        Row: {
          mode: string
          updated_at: string
          updated_by: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          mode?: string
          updated_at?: string
          updated_by?: string | null
          user_id: string
        }
        Update: {
          mode?: string
          updated_at?: string
          updated_by?: string | null
          user_id?: string
        }
        Relationships: []
      }
      admin_notifications: {
        Row: {
          body: string | null
          created_at: string
          id: string
          kind: string
          read_by: string[]
          ref: NonNullable<Json>
          title: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          created_at?: string
          id?: string
          kind: string
          read_by?: string[]
          ref?: NonNullable<Json>
          title: string
        }
        Update: {
          body?: string | null
          created_at?: string
          id?: string
          kind?: string
          read_by?: string[]
          ref?: NonNullable<Json>
          title?: string
        }
        Relationships: []
      }
      admin_permissions: {
        Row: {
          sections: string[]
          updated_at: string
          updated_by: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          sections?: string[]
          updated_at?: string
          updated_by?: string | null
          user_id: string
        }
        Update: {
          sections?: string[]
          updated_at?: string
          updated_by?: string | null
          user_id?: string
        }
        Relationships: []
      }
      admin_probe_log: {
        Row: {
          at: string
          email: string | null
          id: string
          path: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          at?: string
          email?: string | null
          id?: string
          path?: string | null
          user_id?: string | null
        }
        Update: {
          at?: string
          email?: string | null
          id?: string
          path?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      admin_scopes: {
        Row: {
          scope: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          scope: string
          user_id: string
        }
        Update: {
          scope?: string
          user_id?: string
        }
        Relationships: []
      }
      ai_prefs: {
        Row: {
          all_chats: boolean
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          all_chats?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          all_chats?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      ai_usage: {
        Row: {
          answer: string | null
          created_at: string
          error: string | null
          id: string
          mode: string
          question: string | null
          status: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          answer?: string | null
          created_at?: string
          error?: string | null
          id?: string
          mode: string
          question?: string | null
          status?: string
          user_id?: string | null
        }
        Update: {
          answer?: string | null
          created_at?: string
          error?: string | null
          id?: string
          mode?: string
          question?: string | null
          status?: string
          user_id?: string | null
        }
        Relationships: []
      }
      app_config: {
        Row: {
          key: string
          updated_at: string
          value: string
        }
        ComputedFields: never
        Insert: {
          key: string
          updated_at?: string
          value: string
        }
        Update: {
          key?: string
          updated_at?: string
          value?: string
        }
        Relationships: []
      }
      audit_log: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          details: NonNullable<Json>
          id: string
          target_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          target_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          target_id?: string | null
        }
        Relationships: []
      }
      blocked_email_domains: {
        Row: {
          domain: string
        }
        ComputedFields: never
        Insert: {
          domain: string
        }
        Update: {
          domain?: string
        }
        Relationships: []
      }
      broadcast_reads: {
        Row: {
          broadcast_id: string
          read_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          broadcast_id: string
          read_at?: string
          user_id?: string
        }
        Update: {
          broadcast_id?: string
          read_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "broadcast_reads_broadcast_id_fkey"
            columns: ["broadcast_id"]
            isOneToOne: false
            referencedRelation: "broadcasts"
            referencedColumns: ["id"]
          },
        ]
      }
      broadcasts: {
        Row: {
          actor_id: string
          audience: string[] | null
          body: string
          created_at: string | null
          id: string
          media_kind: string | null
          media_name: string | null
          media_path: string | null
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          audience?: string[] | null
          body: string
          created_at?: string | null
          id?: string
          media_kind?: string | null
          media_name?: string | null
          media_path?: string | null
        }
        Update: {
          actor_id?: string
          audience?: string[] | null
          body?: string
          created_at?: string | null
          id?: string
          media_kind?: string | null
          media_name?: string | null
          media_path?: string | null
        }
        Relationships: []
      }
      call_logs: {
        Row: {
          answered_at: string | null
          caller_id: string
          created_at: string
          duration_seconds: number
          ended_at: string | null
          id: string
          kind: string
          recipient_id: string
          started_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          answered_at?: string | null
          caller_id?: string
          created_at?: string
          duration_seconds?: number
          ended_at?: string | null
          id?: string
          kind?: string
          recipient_id: string
          started_at?: string | null
          status?: string
        }
        Update: {
          answered_at?: string | null
          caller_id?: string
          created_at?: string
          duration_seconds?: number
          ended_at?: string | null
          id?: string
          kind?: string
          recipient_id?: string
          started_at?: string | null
          status?: string
        }
        Relationships: []
      }
      chat_cleared: {
        Row: {
          cleared_at: string
          conversation_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cleared_at?: string
          conversation_id: string
          user_id?: string
        }
        Update: {
          cleared_at?: string
          conversation_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_cleared_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_folders: {
        Row: {
          conv_ids: string[]
          created_at: string
          id: string
          lock: Json | null
          name: string
          position: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          conv_ids?: string[]
          created_at?: string
          id?: string
          lock?: Json | null
          name: string
          position?: number
          user_id: string
        }
        Update: {
          conv_ids?: string[]
          created_at?: string
          id?: string
          lock?: Json | null
          name?: string
          position?: number
          user_id?: string
        }
        Relationships: []
      }
      chat_vault: {
        Row: {
          a_hash: string | null
          a_salt: string | null
          hash: string
          hidden: string[]
          iterations: number
          q: string | null
          salt: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          a_hash?: string | null
          a_salt?: string | null
          hash: string
          hidden?: string[]
          iterations?: number
          q?: string | null
          salt: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          a_hash?: string | null
          a_salt?: string | null
          hash?: string
          hidden?: string[]
          iterations?: number
          q?: string | null
          salt?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      close_friends: {
        Row: {
          created_at: string
          friend_id: string
          owner_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          friend_id: string
          owner_id: string
        }
        Update: {
          created_at?: string
          friend_id?: string
          owner_id?: string
        }
        Relationships: []
      }
      communities: {
        Row: {
          appeal_at: string | null
          appeal_text: string | null
          conversation_id: string | null
          created_at: string
          description: string
          id: string
          invite_code: string | null
          kind: string
          name: string
          owner_id: string
          status: string
          status_note: string | null
          suspended_until: string | null
          verified: boolean
          visibility: string
          write_mode: string
        }
        ComputedFields: never
        Insert: {
          appeal_at?: string | null
          appeal_text?: string | null
          conversation_id?: string | null
          created_at?: string
          description?: string
          id?: string
          invite_code?: string | null
          kind?: string
          name: string
          owner_id?: string
          status?: string
          status_note?: string | null
          suspended_until?: string | null
          verified?: boolean
          visibility?: string
          write_mode?: string
        }
        Update: {
          appeal_at?: string | null
          appeal_text?: string | null
          conversation_id?: string | null
          created_at?: string
          description?: string
          id?: string
          invite_code?: string | null
          kind?: string
          name?: string
          owner_id?: string
          status?: string
          status_note?: string | null
          suspended_until?: string | null
          verified?: boolean
          visibility?: string
          write_mode?: string
        }
        Relationships: [
          {
            foreignKeyName: "communities_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      community_members: {
        Row: {
          community_id: string
          joined_at: string | null
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          community_id: string
          joined_at?: string | null
          role?: string
          user_id?: string
        }
        Update: {
          community_id?: string
          joined_at?: string | null
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "community_members_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_names: {
        Row: {
          contact_id: string
          name: string
          owner_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          contact_id: string
          name: string
          owner_id?: string
          updated_at?: string
        }
        Update: {
          contact_id?: string
          name?: string
          owner_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      conversation_members: {
        Row: {
          conversation_id: string
          delivered_at: string | null
          favorite: boolean
          last_read_at: string | null
          receipt_read_at: string | null
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          conversation_id: string
          delivered_at?: string | null
          favorite?: boolean
          last_read_at?: string | null
          receipt_read_at?: string | null
          role?: string
          user_id: string
        }
        Update: {
          conversation_id?: string
          delivered_at?: string | null
          favorite?: boolean
          last_read_at?: string | null
          receipt_read_at?: string | null
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversation_members_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      conversations: {
        Row: {
          avatar_path: string | null
          created_at: string
          created_by: string
          id: string
          kind: string
          title: string | null
          verified: boolean
        }
        ComputedFields: never
        Insert: {
          avatar_path?: string | null
          created_at?: string
          created_by?: string
          id?: string
          kind?: string
          title?: string | null
          verified?: boolean
        }
        Update: {
          avatar_path?: string | null
          created_at?: string
          created_by?: string
          id?: string
          kind?: string
          title?: string | null
          verified?: boolean
        }
        Relationships: []
      }
      deleted_message_archive: {
        Row: {
          attachment_path: string | null
          body: string
          conversation_id: string
          deleted_at: string
          kind: string
          message_created_at: string | null
          message_id: string
          sender_id: string
        }
        ComputedFields: never
        Insert: {
          attachment_path?: string | null
          body?: string
          conversation_id: string
          deleted_at?: string
          kind?: string
          message_created_at?: string | null
          message_id: string
          sender_id: string
        }
        Update: {
          attachment_path?: string | null
          body?: string
          conversation_id?: string
          deleted_at?: string
          kind?: string
          message_created_at?: string | null
          message_id?: string
          sender_id?: string
        }
        Relationships: []
      }
      device_pairings: {
        Row: {
          approved_by: string | null
          attempts: number
          claim_hash: string
          code_hash: string | null
          created_at: string
          device_label: string
          expires_at: string
          id: string
          mode: string
          scan_hash: string | null
          status: string
          target_user: string | null
        }
        ComputedFields: never
        Insert: {
          approved_by?: string | null
          attempts?: number
          claim_hash: string
          code_hash?: string | null
          created_at?: string
          device_label?: string
          expires_at?: string
          id?: string
          mode: string
          scan_hash?: string | null
          status?: string
          target_user?: string | null
        }
        Update: {
          approved_by?: string | null
          attempts?: number
          claim_hash?: string
          code_hash?: string | null
          created_at?: string
          device_label?: string
          expires_at?: string
          id?: string
          mode?: string
          scan_hash?: string | null
          status?: string
          target_user?: string | null
        }
        Relationships: []
      }
      feature_catalog: {
        Row: {
          description: string | null
          is_free: boolean
          key: string
          label: string
          sort: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          description?: string | null
          is_free?: boolean
          key: string
          label: string
          sort?: number
          updated_at?: string
        }
        Update: {
          description?: string | null
          is_free?: boolean
          key?: string
          label?: string
          sort?: number
          updated_at?: string
        }
        Relationships: []
      }
      feature_grants: {
        Row: {
          created_at: string
          expires_at: string | null
          feature: string
          granted_by: string | null
          id: string
          starts_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at?: string | null
          feature: string
          granted_by?: string | null
          id?: string
          starts_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          expires_at?: string | null
          feature?: string
          granted_by?: string | null
          id?: string
          starts_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "feature_grants_feature_fkey"
            columns: ["feature"]
            isOneToOne: false
            referencedRelation: "feature_catalog"
            referencedColumns: ["key"]
          },
        ]
      }
      feature_requests: {
        Row: {
          admin_note: string | null
          created_at: string
          decided_at: string | null
          decided_by: string | null
          features: string[]
          id: string
          note: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          admin_note?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          features?: string[]
          id?: string
          note?: string | null
          status?: string
          user_id: string
        }
        Update: {
          admin_note?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          features?: string[]
          id?: string
          note?: string | null
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      flux_lookup_attempts: {
        Row: {
          at: string
          id: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          at?: string
          id?: number
          user_id: string
        }
        Update: {
          at?: string
          id?: number
          user_id?: string
        }
        Relationships: []
      }
      friendships: {
        Row: {
          addressee_id: string
          created_at: string
          id: string
          requester_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          addressee_id: string
          created_at?: string
          id?: string
          requester_id?: string
          status?: string
        }
        Update: {
          addressee_id?: string
          created_at?: string
          id?: string
          requester_id?: string
          status?: string
        }
        Relationships: []
      }
      linked_devices: {
        Row: {
          created_at: string | null
          id: string
          name: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          name: string
          user_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          name?: string
          user_id?: string
        }
        Relationships: []
      }
      login_challenges: {
        Row: {
          consumed: boolean
          email: string
          expires_at: string
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          consumed?: boolean
          email: string
          expires_at?: string
          id?: string
          user_id: string
        }
        Update: {
          consumed?: boolean
          email?: string
          expires_at?: string
          id?: string
          user_id?: string
        }
        Relationships: []
      }
      message_edit_archive: {
        Row: {
          conversation_id: string
          edited_at: string
          editor_id: string | null
          id: string
          message_id: string
          new_body: string
          old_body: string
        }
        ComputedFields: never
        Insert: {
          conversation_id: string
          edited_at?: string
          editor_id?: string | null
          id?: string
          message_id: string
          new_body: string
          old_body: string
        }
        Update: {
          conversation_id?: string
          edited_at?: string
          editor_id?: string | null
          id?: string
          message_id?: string
          new_body?: string
          old_body?: string
        }
        Relationships: []
      }
      message_hidden: {
        Row: {
          message_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          message_id: string
          user_id?: string
        }
        Update: {
          message_id?: string
          user_id?: string
        }
        Relationships: []
      }
      message_reactions: {
        Row: {
          created_at: string
          emoji: string
          message_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          emoji: string
          message_id: string
          user_id?: string
        }
        Update: {
          created_at?: string
          emoji?: string
          message_id?: string
          user_id?: string
        }
        Relationships: []
      }
      messages: {
        Row: {
          attachment_path: string | null
          body: string
          conversation_id: string
          created_at: string
          deleted_at: string | null
          id: string
          kind: string
          reply_to: string | null
          sender_id: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          attachment_path?: string | null
          body: string
          conversation_id: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          kind?: string
          reply_to?: string | null
          sender_id?: string
          updated_at?: string | null
        }
        Update: {
          attachment_path?: string | null
          body?: string
          conversation_id?: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          kind?: string
          reply_to?: string | null
          sender_id?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      parental_links: {
        Row: {
          activated_at: string | null
          attempts: number
          child_id: string | null
          code_hash: string | null
          created_at: string
          end_requested_at: string | null
          end_requested_by: string | null
          expires_at: string
          id: string
          initiated_by: string | null
          parent_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          activated_at?: string | null
          attempts?: number
          child_id?: string | null
          code_hash?: string | null
          created_at?: string
          end_requested_at?: string | null
          end_requested_by?: string | null
          expires_at?: string
          id?: string
          initiated_by?: string | null
          parent_id: string
          status?: string
        }
        Update: {
          activated_at?: string | null
          attempts?: number
          child_id?: string | null
          code_hash?: string | null
          created_at?: string
          end_requested_at?: string | null
          end_requested_by?: string | null
          expires_at?: string
          id?: string
          initiated_by?: string | null
          parent_id?: string
          status?: string
        }
        Relationships: []
      }
      parental_view_log: {
        Row: {
          at: string
          child_id: string
          conv_id: string | null
          id: string
          kind: string
          parent_id: string
        }
        ComputedFields: never
        Insert: {
          at?: string
          child_id: string
          conv_id?: string | null
          id?: string
          kind?: string
          parent_id: string
        }
        Update: {
          at?: string
          child_id?: string
          conv_id?: string | null
          id?: string
          kind?: string
          parent_id?: string
        }
        Relationships: []
      }
      presence_privacy: {
        Row: {
          mode: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          mode?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          mode?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      presence_privacy_people: {
        Row: {
          owner_id: string
          person_id: string
        }
        ComputedFields: never
        Insert: {
          owner_id: string
          person_id: string
        }
        Update: {
          owner_id?: string
          person_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          bio: string
          created_at: string
          display_name: string
          id: string
          photo_visibility: string
          public_id: string
          read_receipts: boolean
          status: string
          theme: string
          username: string
          verified: boolean
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          bio?: string
          created_at?: string
          display_name?: string
          id: string
          photo_visibility?: string
          public_id?: string
          read_receipts?: boolean
          status?: string
          theme?: string
          username: string
          verified?: boolean
        }
        Update: {
          avatar_url?: string | null
          bio?: string
          created_at?: string
          display_name?: string
          id?: string
          photo_visibility?: string
          public_id?: string
          read_receipts?: boolean
          status?: string
          theme?: string
          username?: string
          verified?: boolean
        }
        Relationships: []
      }
      protected_admins: {
        Row: {
          user_id: string
        }
        ComputedFields: never
        Insert: {
          user_id: string
        }
        Update: {
          user_id?: string
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          id: string
          muted_ids: string[]
          p256dh: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          id?: string
          muted_ids?: string[]
          p256dh: string
          updated_at?: string
          user_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          id?: string
          muted_ids?: string[]
          p256dh?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      rate_events: {
        Row: {
          at: string
          bucket: string
          id: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          at?: string
          bucket: string
          id?: never
          user_id: string
        }
        Update: {
          at?: string
          bucket?: string
          id?: never
          user_id?: string
        }
        Relationships: []
      }
      reports: {
        Row: {
          created_at: string
          id: string
          reason: string
          reported_id: string
          reporter_id: string
          snapshot: NonNullable<Json>
          status: string
          target_id: string | null
          target_label: string | null
          target_type: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          reason: string
          reported_id: string
          reporter_id?: string
          snapshot?: NonNullable<Json>
          status?: string
          target_id?: string | null
          target_label?: string | null
          target_type?: string
        }
        Update: {
          created_at?: string
          id?: string
          reason?: string
          reported_id?: string
          reporter_id?: string
          snapshot?: NonNullable<Json>
          status?: string
          target_id?: string | null
          target_label?: string | null
          target_type?: string
        }
        Relationships: []
      }
      room_left: {
        Row: {
          community_id: string
          left_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          community_id: string
          left_at?: string
          user_id: string
        }
        Update: {
          community_id?: string
          left_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "room_left_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
        ]
      }
      scheduled_messages: {
        Row: {
          attempts: number
          body: string
          conversation_id: string
          created_at: string
          error: string | null
          id: string
          send_at: string
          sent_at: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          body: string
          conversation_id: string
          created_at?: string
          error?: string | null
          id?: string
          send_at: string
          sent_at?: string | null
          status?: string
          user_id: string
        }
        Update: {
          attempts?: number
          body?: string
          conversation_id?: string
          created_at?: string
          error?: string | null
          id?: string
          send_at?: string
          sent_at?: string | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "scheduled_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      security_events: {
        Row: {
          created_at: string
          device_key: string | null
          id: string
          kind: string
          label: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          device_key?: string | null
          id?: string
          kind: string
          label?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          device_key?: string | null
          id?: string
          kind?: string
          label?: string | null
          user_id?: string
        }
        Relationships: []
      }
      signout_log: {
        Row: {
          at: string
          device_label: string | null
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          at?: string
          device_label?: string | null
          id?: string
          user_id: string
        }
        Update: {
          at?: string
          device_label?: string | null
          id?: string
          user_id?: string
        }
        Relationships: []
      }
      status_views: {
        Row: {
          liked: boolean
          status_id: string
          viewed_at: string
          viewer_id: string
        }
        ComputedFields: never
        Insert: {
          liked?: boolean
          status_id: string
          viewed_at?: string
          viewer_id?: string
        }
        Update: {
          liked?: boolean
          status_id?: string
          viewed_at?: string
          viewer_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "status_views_status_id_fkey"
            columns: ["status_id"]
            isOneToOne: false
            referencedRelation: "statuses"
            referencedColumns: ["id"]
          },
        ]
      }
      statuses: {
        Row: {
          allow_repost: boolean
          audience_ids: string[]
          audience_mode: string
          bg: string | null
          body: string
          created_at: string
          expires_at: string
          id: string
          media_kind: string | null
          media_path: string | null
          music_artist: string | null
          music_cover: string | null
          music_ref: string | null
          music_title: string | null
          music_vol: number | null
          reposted_from: string | null
          user_id: string
          video_vol: number | null
        }
        ComputedFields: never
        Insert: {
          allow_repost?: boolean
          audience_ids?: string[]
          audience_mode?: string
          bg?: string | null
          body: string
          created_at?: string
          expires_at?: string
          id?: string
          media_kind?: string | null
          media_path?: string | null
          music_artist?: string | null
          music_cover?: string | null
          music_ref?: string | null
          music_title?: string | null
          music_vol?: number | null
          reposted_from?: string | null
          user_id?: string
          video_vol?: number | null
        }
        Update: {
          allow_repost?: boolean
          audience_ids?: string[]
          audience_mode?: string
          bg?: string | null
          body?: string
          created_at?: string
          expires_at?: string
          id?: string
          media_kind?: string | null
          media_path?: string | null
          music_artist?: string | null
          music_cover?: string | null
          music_ref?: string | null
          music_title?: string | null
          music_vol?: number | null
          reposted_from?: string | null
          user_id?: string
          video_vol?: number | null
        }
        Relationships: []
      }
      support_guest_messages: {
        Row: {
          body: string
          created_at: string
          from_admin: boolean
          id: string
          thread_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          from_admin?: boolean
          id?: string
          thread_id: string
        }
        Update: {
          body?: string
          created_at?: string
          from_admin?: boolean
          id?: string
          thread_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_guest_messages_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "support_guest_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      support_guest_threads: {
        Row: {
          contact: string | null
          created_at: string
          id: string
          last_message_at: string
          registered: boolean
          status: string
          token_hash: string
          user_created_at: string | null
          user_id: string | null
          user_last_sign_in: string | null
        }
        ComputedFields: never
        Insert: {
          contact?: string | null
          created_at?: string
          id?: string
          last_message_at?: string
          registered?: boolean
          status?: string
          token_hash: string
          user_created_at?: string | null
          user_id?: string | null
          user_last_sign_in?: string | null
        }
        Update: {
          contact?: string | null
          created_at?: string
          id?: string
          last_message_at?: string
          registered?: boolean
          status?: string
          token_hash?: string
          user_created_at?: string | null
          user_id?: string | null
          user_last_sign_in?: string | null
        }
        Relationships: []
      }
      support_messages: {
        Row: {
          body: string
          created_at: string
          from_admin: boolean
          id: string
          sender_id: string
          thread_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          from_admin?: boolean
          id?: string
          sender_id?: string
          thread_id: string
        }
        Update: {
          body?: string
          created_at?: string
          from_admin?: boolean
          id?: string
          sender_id?: string
          thread_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_messages_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "support_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      support_threads: {
        Row: {
          created_at: string
          id: string
          last_message_at: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          last_message_at?: string
          status?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          last_message_at?: string
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      user_devices: {
        Row: {
          device_key: string
          first_seen: string
          id: string
          label: string | null
          last_seen: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          device_key: string
          first_seen?: string
          id?: string
          label?: string | null
          last_seen?: string
          user_id: string
        }
        Update: {
          device_key?: string
          first_seen?: string
          id?: string
          label?: string | null
          last_seen?: string
          user_id?: string
        }
        Relationships: []
      }
      user_features: {
        Row: {
          deleted_messages: boolean
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          deleted_messages?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          deleted_messages?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_presence: {
        Row: {
          last_seen_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          last_seen_at?: string
          user_id: string
        }
        Update: {
          last_seen_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      user_stickers: {
        Row: {
          audio_path: string | null
          author: string | null
          created_at: string
          favorite: boolean
          id: string
          owner_id: string
          path: string
        }
        ComputedFields: never
        Insert: {
          audio_path?: string | null
          author?: string | null
          created_at?: string
          favorite?: boolean
          id?: string
          owner_id?: string
          path: string
        }
        Update: {
          audio_path?: string | null
          author?: string | null
          created_at?: string
          favorite?: boolean
          id?: string
          owner_id?: string
          path?: string
        }
        Relationships: []
      }
      verification_requests: {
        Row: {
          admin_note: string | null
          created_at: string
          decided_at: string | null
          id: string
          kind: string
          link: string | null
          reason: string
          status: string
          subject: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          admin_note?: string | null
          created_at?: string
          decided_at?: string | null
          id?: string
          kind: string
          link?: string | null
          reason: string
          status?: string
          subject?: string | null
          user_id: string
        }
        Update: {
          admin_note?: string | null
          created_at?: string
          decided_at?: string | null
          id?: string
          kind?: string
          link?: string | null
          reason?: string
          status?: string
          subject?: string | null
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      flux_add_friend: { Args: { handle: string }; Returns: string }
      flux_add_group_members: {
        Args: { cid: string; new_members: string[] }
        Returns: undefined
      }
      flux_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      flux_admin_action: {
        Args: { action_name: string; body_text: string; target: string }
        Returns: undefined
      }
      flux_admin_add_member: {
        Args: { comm: string; target: string }
        Returns: undefined
      }
      flux_admin_broadcast: {
        Args: {
          audience_ids?: string[]
          body_text: string
          m_kind?: string
          m_name?: string
          m_path?: string
        }
        Returns: undefined
      }
      flux_admin_delete_report: { Args: { rid: string }; Returns: undefined }
      flux_admin_kinds: { Args: { uid: string }; Returns: string[] }
      flux_admin_mark_read: { Args: { ids: string[] }; Returns: undefined }
      flux_admin_ok: { Args: Record<PropertyKey, never>; Returns: boolean }
      flux_admin_set_role: {
        Args: { handle: string; new_role: string }
        Returns: undefined
      }
      flux_admin_unread: { Args: Record<PropertyKey, never>; Returns: number }
      flux_can_see_avatar: { Args: { p: string }; Returns: boolean }
      flux_channel_writer: { Args: { cid: string }; Returns: boolean }
      flux_chat_is_admin: { Args: { cid: string }; Returns: boolean }
      flux_chat_manage: {
        Args: { act: string; conv: string; target?: string; val?: string }
        Returns: undefined
      }
      flux_comm_is_channel: { Args: { comm: string }; Returns: boolean }
      flux_comm_member: { Args: { comm: string }; Returns: boolean }
      flux_comm_see_members: { Args: { comm: string }; Returns: boolean }
      flux_comm_staff: { Args: { comm: string }; Returns: boolean }
      flux_community_appeal: {
        Args: { comm: string; txt: string }
        Returns: undefined
      }
      flux_conv_is_channel: { Args: { cid: string }; Returns: boolean }
      flux_conv_staff: { Args: { cid: string }; Returns: boolean }
      flux_create_community: {
        Args: {
          community_description: string
          community_kind: string
          community_name: string
        }
        Returns: string
      }
      flux_create_group: {
        Args: { group_title: string; members: string[] }
        Returns: string
      }
      flux_create_room: {
        Args: {
          room_description: string
          room_kind: string
          room_name: string
          room_visibility: string
          room_write: string
        }
        Returns: string
      }
      flux_delete_message: { Args: { mid: string }; Returns: undefined }
      flux_expire_suspensions: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      flux_feature_active: {
        Args: { feat: string; uid: string }
        Returns: boolean
      }
      flux_force_logout: { Args: { target: string }; Returns: undefined }
      flux_hit: {
        Args: { b: string; n1: number; n2: number; w1: string; w2: string }
        Returns: undefined
      }
      flux_join_by_code: { Args: { code: string }; Returns: string }
      flux_join_community: { Args: { comm: string }; Returns: string }
      flux_mark_delivered: { Args: { convs?: string[] }; Returns: undefined }
      flux_mark_read: { Args: { cid: string }; Returns: undefined }
      flux_member: { Args: { cid: string }; Returns: boolean }
      flux_msg_hides_reactor: { Args: { mid: string }; Returns: boolean }
      flux_my_admin_kinds: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      flux_my_blocked_communities: {
        Args: Record<PropertyKey, never>
        Returns: {
          appeal_text: string
          id: string
          is_owner: boolean
          kind: string
          name: string
          status: string
          status_note: string
          suspended_until: string
        }[]
      }
      flux_name_reserved: { Args: { t: string }; Returns: boolean }
      flux_new_invite: { Args: Record<PropertyKey, never>; Returns: string }
      flux_new_public_id: { Args: Record<PropertyKey, never>; Returns: string }
      flux_official_id: { Args: Record<PropertyKey, never>; Returns: string }
      flux_presence_of: {
        Args: { peers: string[] }
        Returns: {
          is_online: boolean
          seen_at: string
          uid: string
        }[]
      }
      flux_purge_lookup_attempts: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      flux_purge_pairings: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      flux_register_device: {
        Args: { k: string; lbl: string }
        Returns: undefined
      }
      flux_remove_group_member: {
        Args: { cid: string; target: string }
        Returns: undefined
      }
      flux_report: {
        Args: { reason_text: string; t_id: string; t_type: string }
        Returns: string
      }
      flux_room_counts: {
        Args: Record<PropertyKey, never>
        Returns: {
          community_id: string
          n: number
        }[]
      }
      flux_room_invite: { Args: { comm: string }; Returns: string }
      flux_room_is_member: { Args: { comm: string }; Returns: boolean }
      flux_room_members_visible: { Args: { comm: string }; Returns: boolean }
      flux_room_preview: {
        Args: { code: string }
        Returns: {
          description: string
          id: string
          is_member: boolean
          kind: string
          members: number
          name: string
          verified: boolean
          visibility: string
        }[]
      }
      flux_room_rotate_invite: { Args: { comm: string }; Returns: string }
      flux_room_settings: {
        Args: { comm: string; vis: string; wmode: string }
        Returns: undefined
      }
      flux_room_staff: { Args: { comm: string }; Returns: boolean }
      flux_send_due: { Args: { only_uid?: string }; Returns: number }
      flux_send_my_due: { Args: Record<PropertyKey, never>; Returns: number }
      flux_set_group_member_role: {
        Args: { cid: string; new_role: string; target: string }
        Returns: undefined
      }
      flux_status_visible: {
        Args: { ids: string[]; mode: string; owner: string }
        Returns: boolean
      }
      flux_sweep_features: { Args: Record<PropertyKey, never>; Returns: number }
      flux_touch_presence: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      flux_user_by_identifier: { Args: { ident: string }; Returns: string }
      flux_username_taken: { Args: { name: string }; Returns: boolean }
      report_flux_conversation: {
        Args: { cid: string; reason_text: string; reported_user: string }
        Returns: string
      }
      start_flux_conversation: { Args: { peer: string }; Returns: string }
    }
    Enums: {
      app_role: "support" | "content" | "operations" | "general_manager"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["support", "content", "operations", "general_manager"],
    },
  },
} as const
