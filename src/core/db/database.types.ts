export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      access_refusals: {
        Row: {
          day: string;
          first_at: string;
          last_at: string;
          member_id: string;
          noted_at: string | null;
          org_id: string;
          refusals: number;
        };
        Insert: {
          day: string;
          first_at?: string;
          last_at?: string;
          member_id: string;
          noted_at?: string | null;
          org_id: string;
          refusals?: number;
        };
        Update: {
          day?: string;
          first_at?: string;
          last_at?: string;
          member_id?: string;
          noted_at?: string | null;
          org_id?: string;
          refusals?: number;
        };
        Relationships: [
          {
            foreignKeyName: "access_refusals_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "access_refusals_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "access_refusals_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      activity_log: {
        Row: {
          action: string;
          actor_id: string | null;
          at: string;
          diff: Json;
          entity: string;
          entity_id: string;
          id: number;
          meta: Json;
          on_behalf_of_id: string | null;
          org_id: string;
        };
        Insert: {
          action: string;
          actor_id?: string | null;
          at?: string;
          diff?: Json;
          entity: string;
          entity_id: string;
          id?: never;
          meta?: Json;
          on_behalf_of_id?: string | null;
          org_id: string;
        };
        Update: {
          action?: string;
          actor_id?: string | null;
          at?: string;
          diff?: Json;
          entity?: string;
          entity_id?: string;
          id?: never;
          meta?: Json;
          on_behalf_of_id?: string | null;
          org_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "activity_log_actor_id_fkey";
            columns: ["actor_id"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "activity_log_actor_id_fkey";
            columns: ["actor_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "activity_log_on_behalf_of_id_fkey";
            columns: ["on_behalf_of_id"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "activity_log_on_behalf_of_id_fkey";
            columns: ["on_behalf_of_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "activity_log_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      app_speed_laptop_times: {
        Row: {
          answer_ms: number;
          day: string;
          openings: number;
          org_id: string;
          screen: string;
          version: string;
        };
        Insert: {
          answer_ms: number;
          day: string;
          openings: number;
          org_id: string;
          screen: string;
          version: string;
        };
        Update: {
          answer_ms?: number;
          day?: string;
          openings?: number;
          org_id?: string;
          screen?: string;
          version?: string;
        };
        Relationships: [
          {
            foreignKeyName: "app_speed_laptop_times_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      app_speed_times: {
        Row: {
          answer_ms: number;
          day: string;
          openings: number;
          org_id: string;
          screen: string;
          version: string;
        };
        Insert: {
          answer_ms: number;
          day: string;
          openings: number;
          org_id: string;
          screen: string;
          version: string;
        };
        Update: {
          answer_ms?: number;
          day?: string;
          openings?: number;
          org_id?: string;
          screen?: string;
          version?: string;
        };
        Relationships: [
          {
            foreignKeyName: "app_speed_times_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      approval_reminder_sends: {
        Row: {
          created_at: string;
          id: string;
          notified: boolean;
          org_id: string;
          recipient_id: string;
          slot: string;
          slot_at: string;
          task_id: string | null;
        };
        Insert: {
          created_at?: string;
          id?: string;
          notified: boolean;
          org_id: string;
          recipient_id: string;
          slot: string;
          slot_at: string;
          task_id?: string | null;
        };
        Update: {
          created_at?: string;
          id?: string;
          notified?: boolean;
          org_id?: string;
          recipient_id?: string;
          slot?: string;
          slot_at?: string;
          task_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "approval_reminder_sends_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "approval_reminder_sends_recipient_id_fkey";
            columns: ["recipient_id"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "approval_reminder_sends_recipient_id_fkey";
            columns: ["recipient_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "approval_reminder_sends_task_id_fkey";
            columns: ["task_id"];
            isOneToOne: false;
            referencedRelation: "tasks";
            referencedColumns: ["id"];
          },
        ];
      };
      attendance_days: {
        Row: {
          created_at: string;
          decided_at: string | null;
          decided_by: string | null;
          decision_reason: string | null;
          end_not_recorded: boolean;
          ended_at: string | null;
          final_status: Database["public"]["Enums"]["day_status"] | null;
          id: string;
          is_day_off: boolean;
          late_clear_reason: string | null;
          late_cleared_at: string | null;
          late_cleared_by: string | null;
          late_minutes: number | null;
          late_reason: string | null;
          leave_request_id: string | null;
          member_id: string;
          offline_clock_off_seconds: number | null;
          offline_in_time: boolean | null;
          offline_tried_at: string | null;
          overtime_flag: boolean;
          overtime_reason: string | null;
          proposed_by_system: boolean;
          second_leave_request_id: string | null;
          started_at: string | null;
          state: Database["public"]["Enums"]["attendance_state"];
          stay_until: string | null;
          stay_until_by: string | null;
          submitted_at: string | null;
          submitted_choice: Database["public"]["Enums"]["attendance_choice"] | null;
          updated_at: string;
          work_date: string;
          worked_on_leave: boolean;
        };
        Insert: {
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          decision_reason?: string | null;
          end_not_recorded?: boolean;
          ended_at?: string | null;
          final_status?: Database["public"]["Enums"]["day_status"] | null;
          id?: string;
          is_day_off?: boolean;
          late_clear_reason?: string | null;
          late_cleared_at?: string | null;
          late_cleared_by?: string | null;
          late_minutes?: number | null;
          late_reason?: string | null;
          leave_request_id?: string | null;
          member_id: string;
          offline_clock_off_seconds?: number | null;
          offline_in_time?: boolean | null;
          offline_tried_at?: string | null;
          overtime_flag?: boolean;
          overtime_reason?: string | null;
          proposed_by_system?: boolean;
          second_leave_request_id?: string | null;
          started_at?: string | null;
          state?: Database["public"]["Enums"]["attendance_state"];
          stay_until?: string | null;
          stay_until_by?: string | null;
          submitted_at?: string | null;
          submitted_choice?: Database["public"]["Enums"]["attendance_choice"] | null;
          updated_at?: string;
          work_date: string;
          worked_on_leave?: boolean;
        };
        Update: {
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          decision_reason?: string | null;
          end_not_recorded?: boolean;
          ended_at?: string | null;
          final_status?: Database["public"]["Enums"]["day_status"] | null;
          id?: string;
          is_day_off?: boolean;
          late_clear_reason?: string | null;
          late_cleared_at?: string | null;
          late_cleared_by?: string | null;
          late_minutes?: number | null;
          late_reason?: string | null;
          leave_request_id?: string | null;
          member_id?: string;
          offline_clock_off_seconds?: number | null;
          offline_in_time?: boolean | null;
          offline_tried_at?: string | null;
          overtime_flag?: boolean;
          overtime_reason?: string | null;
          proposed_by_system?: boolean;
          second_leave_request_id?: string | null;
          started_at?: string | null;
          state?: Database["public"]["Enums"]["attendance_state"];
          stay_until?: string | null;
          stay_until_by?: string | null;
          submitted_at?: string | null;
          submitted_choice?: Database["public"]["Enums"]["attendance_choice"] | null;
          updated_at?: string;
          work_date?: string;
          worked_on_leave?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "attendance_days_decided_by_fkey";
            columns: ["decided_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "attendance_days_decided_by_fkey";
            columns: ["decided_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "attendance_days_late_cleared_by_fkey";
            columns: ["late_cleared_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "attendance_days_late_cleared_by_fkey";
            columns: ["late_cleared_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "attendance_days_leave_request_id_fkey";
            columns: ["leave_request_id"];
            isOneToOne: false;
            referencedRelation: "leave_requests";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "attendance_days_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "attendance_days_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "attendance_days_second_leave_request_id_fkey";
            columns: ["second_leave_request_id"];
            isOneToOne: false;
            referencedRelation: "leave_requests";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "attendance_days_stay_until_by_fkey";
            columns: ["stay_until_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "attendance_days_stay_until_by_fkey";
            columns: ["stay_until_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      attendance_events: {
        Row: {
          action: string;
          actor_id: string | null;
          at: string;
          attendance_day_id: string;
          from_status: Database["public"]["Enums"]["day_status"] | null;
          id: number;
          reason: string | null;
          to_status: Database["public"]["Enums"]["day_status"] | null;
        };
        Insert: {
          action: string;
          actor_id?: string | null;
          at?: string;
          attendance_day_id: string;
          from_status?: Database["public"]["Enums"]["day_status"] | null;
          id?: never;
          reason?: string | null;
          to_status?: Database["public"]["Enums"]["day_status"] | null;
        };
        Update: {
          action?: string;
          actor_id?: string | null;
          at?: string;
          attendance_day_id?: string;
          from_status?: Database["public"]["Enums"]["day_status"] | null;
          id?: never;
          reason?: string | null;
          to_status?: Database["public"]["Enums"]["day_status"] | null;
        };
        Relationships: [
          {
            foreignKeyName: "attendance_events_actor_id_fkey";
            columns: ["actor_id"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "attendance_events_actor_id_fkey";
            columns: ["actor_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "attendance_events_attendance_day_id_fkey";
            columns: ["attendance_day_id"];
            isOneToOne: false;
            referencedRelation: "attendance_days";
            referencedColumns: ["id"];
          },
        ];
      };
      attendance_stay_plans: {
        Row: {
          applied_day_id: string | null;
          cleared_at: string | null;
          cleared_by: string | null;
          id: string;
          member_id: string;
          org_id: string;
          set_at: string;
          set_by: string;
          until: string;
          work_date: string;
        };
        Insert: {
          applied_day_id?: string | null;
          cleared_at?: string | null;
          cleared_by?: string | null;
          id?: string;
          member_id: string;
          org_id: string;
          set_at?: string;
          set_by: string;
          until: string;
          work_date: string;
        };
        Update: {
          applied_day_id?: string | null;
          cleared_at?: string | null;
          cleared_by?: string | null;
          id?: string;
          member_id?: string;
          org_id?: string;
          set_at?: string;
          set_by?: string;
          until?: string;
          work_date?: string;
        };
        Relationships: [
          {
            foreignKeyName: "attendance_stay_plans_applied_day_id_fkey";
            columns: ["applied_day_id"];
            isOneToOne: false;
            referencedRelation: "attendance_days";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "attendance_stay_plans_cleared_by_fkey";
            columns: ["cleared_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "attendance_stay_plans_cleared_by_fkey";
            columns: ["cleared_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "attendance_stay_plans_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "attendance_stay_plans_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "attendance_stay_plans_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "attendance_stay_plans_set_by_fkey";
            columns: ["set_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "attendance_stay_plans_set_by_fkey";
            columns: ["set_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      client_admin_assignments: {
        Row: {
          admin_id: string;
          assigned_by: string | null;
          client_id: string;
          created_at: string;
          from_at: string;
          id: string;
          to_at: string | null;
        };
        Insert: {
          admin_id: string;
          assigned_by?: string | null;
          client_id: string;
          created_at?: string;
          from_at?: string;
          id?: string;
          to_at?: string | null;
        };
        Update: {
          admin_id?: string;
          assigned_by?: string | null;
          client_id?: string;
          created_at?: string;
          from_at?: string;
          id?: string;
          to_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "client_admin_assignments_admin_id_fkey";
            columns: ["admin_id"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "client_admin_assignments_admin_id_fkey";
            columns: ["admin_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "client_admin_assignments_assigned_by_fkey";
            columns: ["assigned_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "client_admin_assignments_assigned_by_fkey";
            columns: ["assigned_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "client_admin_assignments_client_id_fkey";
            columns: ["client_id"];
            isOneToOne: false;
            referencedRelation: "client_labels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "client_admin_assignments_client_id_fkey";
            columns: ["client_id"];
            isOneToOne: false;
            referencedRelation: "clients";
            referencedColumns: ["id"];
          },
        ];
      };
      client_brand: {
        Row: {
          brand_notes: string | null;
          client_id: string;
          colors: Json;
          created_at: string;
          fonts: Json;
          logo_file_id: string | null;
          tone_of_voice: string | null;
          updated_at: string;
        };
        Insert: {
          brand_notes?: string | null;
          client_id: string;
          colors?: Json;
          created_at?: string;
          fonts?: Json;
          logo_file_id?: string | null;
          tone_of_voice?: string | null;
          updated_at?: string;
        };
        Update: {
          brand_notes?: string | null;
          client_id?: string;
          colors?: Json;
          created_at?: string;
          fonts?: Json;
          logo_file_id?: string | null;
          tone_of_voice?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "client_brand_client_id_fkey";
            columns: ["client_id"];
            isOneToOne: true;
            referencedRelation: "client_labels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "client_brand_client_id_fkey";
            columns: ["client_id"];
            isOneToOne: true;
            referencedRelation: "clients";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "client_brand_logo_file_id_fkey";
            columns: ["logo_file_id"];
            isOneToOne: false;
            referencedRelation: "files";
            referencedColumns: ["id"];
          },
        ];
      };
      client_close_reasons: {
        Row: {
          activity_id: number;
          client_id: string;
          created_at: string;
          org_id: string;
          reason: string;
        };
        Insert: {
          activity_id: number;
          client_id: string;
          created_at?: string;
          org_id: string;
          reason: string;
        };
        Update: {
          activity_id?: number;
          client_id?: string;
          created_at?: string;
          org_id?: string;
          reason?: string;
        };
        Relationships: [
          {
            foreignKeyName: "client_close_reasons_activity_id_fkey";
            columns: ["activity_id"];
            isOneToOne: true;
            referencedRelation: "activity_log";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "client_close_reasons_client_id_fkey";
            columns: ["client_id"];
            isOneToOne: false;
            referencedRelation: "client_labels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "client_close_reasons_client_id_fkey";
            columns: ["client_id"];
            isOneToOne: false;
            referencedRelation: "clients";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "client_close_reasons_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      client_contacts: {
        Row: {
          archived_at: string | null;
          client_id: string;
          created_at: string;
          custom_fields: Json;
          designation: string | null;
          email: string | null;
          id: string;
          is_primary: boolean;
          name: string;
          org_id: string;
          phone: string | null;
          request_key: string | null;
          updated_at: string;
        };
        Insert: {
          archived_at?: string | null;
          client_id: string;
          created_at?: string;
          custom_fields?: Json;
          designation?: string | null;
          email?: string | null;
          id?: string;
          is_primary?: boolean;
          name: string;
          org_id?: string;
          phone?: string | null;
          request_key?: string | null;
          updated_at?: string;
        };
        Update: {
          archived_at?: string | null;
          client_id?: string;
          created_at?: string;
          custom_fields?: Json;
          designation?: string | null;
          email?: string | null;
          id?: string;
          is_primary?: boolean;
          name?: string;
          org_id?: string;
          phone?: string | null;
          request_key?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "client_contacts_client_id_fkey";
            columns: ["client_id"];
            isOneToOne: false;
            referencedRelation: "client_labels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "client_contacts_client_id_fkey";
            columns: ["client_id"];
            isOneToOne: false;
            referencedRelation: "clients";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "client_contacts_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      client_private: {
        Row: {
          client_id: string;
          created_at: string;
          owner_notes: string | null;
          updated_at: string;
        };
        Insert: {
          client_id: string;
          created_at?: string;
          owner_notes?: string | null;
          updated_at?: string;
        };
        Update: {
          client_id?: string;
          created_at?: string;
          owner_notes?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "client_private_client_id_fkey";
            columns: ["client_id"];
            isOneToOne: true;
            referencedRelation: "client_labels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "client_private_client_id_fkey";
            columns: ["client_id"];
            isOneToOne: true;
            referencedRelation: "clients";
            referencedColumns: ["id"];
          },
        ];
      };
      client_work_alerts: {
        Row: {
          answers_at: string | null;
          armed_for: string;
          entity_id: string;
          id: string;
          kind: string;
          org_id: string;
          recipient_id: string | null;
          sent_at: string;
        };
        Insert: {
          answers_at?: string | null;
          armed_for: string;
          entity_id: string;
          id?: string;
          kind: string;
          org_id: string;
          recipient_id?: string | null;
          sent_at: string;
        };
        Update: {
          answers_at?: string | null;
          armed_for?: string;
          entity_id?: string;
          id?: string;
          kind?: string;
          org_id?: string;
          recipient_id?: string | null;
          sent_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "client_work_alerts_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "client_work_alerts_recipient_id_fkey";
            columns: ["recipient_id"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "client_work_alerts_recipient_id_fkey";
            columns: ["recipient_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      clients: {
        Row: {
          activated_at: string | null;
          address: string | null;
          admin_id: string | null;
          archived_at: string | null;
          city: string | null;
          created_at: string;
          created_by: string | null;
          custom_fields: Json;
          drive_url: string | null;
          email: string | null;
          gstin: string | null;
          id: string;
          legal_name: string | null;
          name: string;
          notes: string | null;
          org_id: string;
          phone: string | null;
          request_key: string | null;
          requirements: string | null;
          search: unknown;
          state: Database["public"]["Enums"]["client_state"];
          updated_at: string;
          website: string | null;
        };
        Insert: {
          activated_at?: string | null;
          address?: string | null;
          admin_id?: string | null;
          archived_at?: string | null;
          city?: string | null;
          created_at?: string;
          created_by?: string | null;
          custom_fields?: Json;
          drive_url?: string | null;
          email?: string | null;
          gstin?: string | null;
          id?: string;
          legal_name?: string | null;
          name: string;
          notes?: string | null;
          org_id?: string;
          phone?: string | null;
          request_key?: string | null;
          requirements?: string | null;
          search?: unknown;
          state?: Database["public"]["Enums"]["client_state"];
          updated_at?: string;
          website?: string | null;
        };
        Update: {
          activated_at?: string | null;
          address?: string | null;
          admin_id?: string | null;
          archived_at?: string | null;
          city?: string | null;
          created_at?: string;
          created_by?: string | null;
          custom_fields?: Json;
          drive_url?: string | null;
          email?: string | null;
          gstin?: string | null;
          id?: string;
          legal_name?: string | null;
          name?: string;
          notes?: string | null;
          org_id?: string;
          phone?: string | null;
          request_key?: string | null;
          requirements?: string | null;
          search?: unknown;
          state?: Database["public"]["Enums"]["client_state"];
          updated_at?: string;
          website?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "clients_admin_id_fkey";
            columns: ["admin_id"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "clients_admin_id_fkey";
            columns: ["admin_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "clients_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "clients_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "clients_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      comp_leave_credit_uses: {
        Row: {
          created_at: string;
          credit_id: string;
          days: number;
          id: string;
          leave_request_id: string;
          state: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          credit_id: string;
          days: number;
          id?: string;
          leave_request_id: string;
          state?: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          credit_id?: string;
          days?: number;
          id?: string;
          leave_request_id?: string;
          state?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "comp_leave_credit_uses_credit_id_fkey";
            columns: ["credit_id"];
            isOneToOne: false;
            referencedRelation: "comp_leave_credits";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "comp_leave_credit_uses_leave_request_id_fkey";
            columns: ["leave_request_id"];
            isOneToOne: false;
            referencedRelation: "leave_requests";
            referencedColumns: ["id"];
          },
        ];
      };
      comp_leave_credits: {
        Row: {
          created_at: string;
          days: number;
          expires_on: string;
          granted_at: string;
          granted_by: string;
          granted_on: string;
          id: string;
          member_id: string;
          note: string | null;
          note_id: string | null;
          request_key: string | null;
          reserved_days: number;
          revoke_reason: string | null;
          revoked_at: string | null;
          revoked_by: string | null;
          updated_at: string;
          used_days: number;
        };
        Insert: {
          created_at?: string;
          days: number;
          expires_on: string;
          granted_at?: string;
          granted_by: string;
          granted_on: string;
          id?: string;
          member_id: string;
          note?: string | null;
          note_id?: string | null;
          request_key?: string | null;
          reserved_days?: number;
          revoke_reason?: string | null;
          revoked_at?: string | null;
          revoked_by?: string | null;
          updated_at?: string;
          used_days?: number;
        };
        Update: {
          created_at?: string;
          days?: number;
          expires_on?: string;
          granted_at?: string;
          granted_by?: string;
          granted_on?: string;
          id?: string;
          member_id?: string;
          note?: string | null;
          note_id?: string | null;
          request_key?: string | null;
          reserved_days?: number;
          revoke_reason?: string | null;
          revoked_at?: string | null;
          revoked_by?: string | null;
          updated_at?: string;
          used_days?: number;
        };
        Relationships: [
          {
            foreignKeyName: "comp_leave_credits_granted_by_fkey";
            columns: ["granted_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "comp_leave_credits_granted_by_fkey";
            columns: ["granted_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "comp_leave_credits_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "comp_leave_credits_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "comp_leave_credits_note_id_fkey";
            columns: ["note_id"];
            isOneToOne: false;
            referencedRelation: "extra_work_notes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "comp_leave_credits_revoked_by_fkey";
            columns: ["revoked_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "comp_leave_credits_revoked_by_fkey";
            columns: ["revoked_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      cycle_billing: {
        Row: {
          billed_on: string | null;
          billing_status: Database["public"]["Enums"]["billing_status"];
          created_at: string;
          cycle_amount: number | null;
          cycle_id: string;
          note: string | null;
          org_id: string;
          project_id: string;
          updated_at: string;
        };
        Insert: {
          billed_on?: string | null;
          billing_status?: Database["public"]["Enums"]["billing_status"];
          created_at?: string;
          cycle_amount?: number | null;
          cycle_id: string;
          note?: string | null;
          org_id: string;
          project_id: string;
          updated_at?: string;
        };
        Update: {
          billed_on?: string | null;
          billing_status?: Database["public"]["Enums"]["billing_status"];
          created_at?: string;
          cycle_amount?: number | null;
          cycle_id?: string;
          note?: string | null;
          org_id?: string;
          project_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "cycle_billing_cycle_id_fkey";
            columns: ["cycle_id"];
            isOneToOne: true;
            referencedRelation: "project_cycles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "cycle_billing_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "cycle_billing_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "cycle_billing_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "revenue_project_lines_v";
            referencedColumns: ["project_id"];
          },
        ];
      };
      deliverable_templates: {
        Row: {
          archived_at: string | null;
          archived_reason: string | null;
          created_at: string;
          created_by: string;
          deleted_at: string | null;
          deleted_by: string | null;
          id: string;
          name: string;
          org_id: string;
          stage_groups: Json;
          updated_at: string;
        };
        Insert: {
          archived_at?: string | null;
          archived_reason?: string | null;
          created_at?: string;
          created_by?: string;
          deleted_at?: string | null;
          deleted_by?: string | null;
          id?: string;
          name: string;
          org_id?: string;
          stage_groups?: Json;
          updated_at?: string;
        };
        Update: {
          archived_at?: string | null;
          archived_reason?: string | null;
          created_at?: string;
          created_by?: string;
          deleted_at?: string | null;
          deleted_by?: string | null;
          id?: string;
          name?: string;
          org_id?: string;
          stage_groups?: Json;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "deliverable_templates_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "deliverable_templates_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "deliverable_templates_deleted_by_fkey";
            columns: ["deleted_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "deliverable_templates_deleted_by_fkey";
            columns: ["deleted_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "deliverable_templates_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      drive_account: {
        Row: {
          access_token_encrypted: string | null;
          connected_at: string;
          connected_by: string;
          copier_ran_at: string | null;
          copy_pause_reason: string | null;
          copy_paused_until: string | null;
          copy_refused_since: string | null;
          google_email: string;
          google_sub: string;
          grant_ends_at: string | null;
          last_error: string | null;
          oauth_app: string;
          org_id: string;
          quota_alert_level: number;
          quota_checked_at: string | null;
          quota_claimed_at: string | null;
          quota_total_bytes: number | null;
          quota_used_bytes: number | null;
          refresh_token_encrypted: string | null;
          root_folder_id: string | null;
          scopes: string[];
          state: string;
          token_expires_at: string | null;
          updated_at: string;
        };
        Insert: {
          access_token_encrypted?: string | null;
          connected_at: string;
          connected_by: string;
          copier_ran_at?: string | null;
          copy_pause_reason?: string | null;
          copy_paused_until?: string | null;
          copy_refused_since?: string | null;
          google_email: string;
          google_sub: string;
          grant_ends_at?: string | null;
          last_error?: string | null;
          oauth_app?: string;
          org_id: string;
          quota_alert_level?: number;
          quota_checked_at?: string | null;
          quota_claimed_at?: string | null;
          quota_total_bytes?: number | null;
          quota_used_bytes?: number | null;
          refresh_token_encrypted?: string | null;
          root_folder_id?: string | null;
          scopes?: string[];
          state: string;
          token_expires_at?: string | null;
          updated_at?: string;
        };
        Update: {
          access_token_encrypted?: string | null;
          connected_at?: string;
          connected_by?: string;
          copier_ran_at?: string | null;
          copy_pause_reason?: string | null;
          copy_paused_until?: string | null;
          copy_refused_since?: string | null;
          google_email?: string;
          google_sub?: string;
          grant_ends_at?: string | null;
          last_error?: string | null;
          oauth_app?: string;
          org_id?: string;
          quota_alert_level?: number;
          quota_checked_at?: string | null;
          quota_claimed_at?: string | null;
          quota_total_bytes?: number | null;
          quota_used_bytes?: number | null;
          refresh_token_encrypted?: string | null;
          root_folder_id?: string | null;
          scopes?: string[];
          state?: string;
          token_expires_at?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "drive_account_connected_by_fkey";
            columns: ["connected_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "drive_account_connected_by_fkey";
            columns: ["connected_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "drive_account_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: true;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      drive_folder_claims: {
        Row: {
          account_sub: string;
          claim_key: string;
          claimed_at: string;
          drive_folder_id: string | null;
          made_at: string | null;
          org_id: string;
          state: string;
        };
        Insert: {
          account_sub: string;
          claim_key: string;
          claimed_at?: string;
          drive_folder_id?: string | null;
          made_at?: string | null;
          org_id: string;
          state: string;
        };
        Update: {
          account_sub?: string;
          claim_key?: string;
          claimed_at?: string;
          drive_folder_id?: string | null;
          made_at?: string | null;
          org_id?: string;
          state?: string;
        };
        Relationships: [
          {
            foreignKeyName: "drive_folder_claims_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      drive_folders: {
        Row: {
          account_sub: string;
          client_id: string | null;
          created_at: string;
          drive_folder_id: string;
          id: string;
          kind: string;
          month: string | null;
          name: string;
          org_id: string;
          parent_id: string | null;
          shared_at: string | null;
          task_id: string | null;
        };
        Insert: {
          account_sub: string;
          client_id?: string | null;
          created_at?: string;
          drive_folder_id: string;
          id?: string;
          kind: string;
          month?: string | null;
          name: string;
          org_id: string;
          parent_id?: string | null;
          shared_at?: string | null;
          task_id?: string | null;
        };
        Update: {
          account_sub?: string;
          client_id?: string | null;
          created_at?: string;
          drive_folder_id?: string;
          id?: string;
          kind?: string;
          month?: string | null;
          name?: string;
          org_id?: string;
          parent_id?: string | null;
          shared_at?: string | null;
          task_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "drive_folders_client_id_fkey";
            columns: ["client_id"];
            isOneToOne: false;
            referencedRelation: "client_labels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "drive_folders_client_id_fkey";
            columns: ["client_id"];
            isOneToOne: false;
            referencedRelation: "clients";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "drive_folders_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "drive_folders_parent_id_fkey";
            columns: ["parent_id"];
            isOneToOne: false;
            referencedRelation: "drive_folders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "drive_folders_task_id_fkey";
            columns: ["task_id"];
            isOneToOne: false;
            referencedRelation: "tasks";
            referencedColumns: ["id"];
          },
        ];
      };
      drive_link_alerts: {
        Row: {
          answers: string;
          id: string;
          kind: string;
          link_id: string;
          org_id: string;
          sent_at: string;
        };
        Insert: {
          answers: string;
          id?: string;
          kind: string;
          link_id: string;
          org_id: string;
          sent_at?: string;
        };
        Update: {
          answers?: string;
          id?: string;
          kind?: string;
          link_id?: string;
          org_id?: string;
          sent_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "drive_link_alerts_link_id_fkey";
            columns: ["link_id"];
            isOneToOne: false;
            referencedRelation: "drive_links";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "drive_link_alerts_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      drive_link_items: {
        Row: {
          again: number;
          arrived_at: string | null;
          aside_id: string | null;
          changed_at: string | null;
          copied_at: string | null;
          created_at: string;
          drive_id: string | null;
          failing_since: string | null;
          id: string;
          kept_id: string | null;
          kind: string;
          link_id: string;
          listed_round: number;
          md5: string | null;
          name: string;
          next_try_at: string | null;
          not_open: number;
          org_id: string;
          parent_id: string | null;
          path: string;
          reason: string | null;
          seen_round: number;
          size_bytes: number | null;
          source_id: string;
          source_key_sealed: string | null;
          state: string;
          tries: number;
        };
        Insert: {
          again?: number;
          arrived_at?: string | null;
          aside_id?: string | null;
          changed_at?: string | null;
          copied_at?: string | null;
          created_at?: string;
          drive_id?: string | null;
          failing_since?: string | null;
          id?: string;
          kept_id?: string | null;
          kind: string;
          link_id: string;
          listed_round?: number;
          md5?: string | null;
          name: string;
          next_try_at?: string | null;
          not_open?: number;
          org_id: string;
          parent_id?: string | null;
          path?: string;
          reason?: string | null;
          seen_round?: number;
          size_bytes?: number | null;
          source_id: string;
          source_key_sealed?: string | null;
          state?: string;
          tries?: number;
        };
        Update: {
          again?: number;
          arrived_at?: string | null;
          aside_id?: string | null;
          changed_at?: string | null;
          copied_at?: string | null;
          created_at?: string;
          drive_id?: string | null;
          failing_since?: string | null;
          id?: string;
          kept_id?: string | null;
          kind?: string;
          link_id?: string;
          listed_round?: number;
          md5?: string | null;
          name?: string;
          next_try_at?: string | null;
          not_open?: number;
          org_id?: string;
          parent_id?: string | null;
          path?: string;
          reason?: string | null;
          seen_round?: number;
          size_bytes?: number | null;
          source_id?: string;
          source_key_sealed?: string | null;
          state?: string;
          tries?: number;
        };
        Relationships: [
          {
            foreignKeyName: "drive_link_items_link_id_fkey";
            columns: ["link_id"];
            isOneToOne: false;
            referencedRelation: "drive_links";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "drive_link_items_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "drive_link_items_parent_id_fkey";
            columns: ["parent_id"];
            isOneToOne: false;
            referencedRelation: "drive_link_items";
            referencedColumns: ["id"];
          },
        ];
      };
      drive_links: {
        Row: {
          account_sub: string | null;
          bytes_copied: number;
          bytes_handed_in: number | null;
          bytes_total: number;
          cleanup: string | null;
          cleanup_by: string | null;
          cleanup_error: string | null;
          cleanup_failed_at: string | null;
          cleanup_for: string | null;
          created_at: string;
          done_at: string | null;
          drive_checked_at: string | null;
          drive_id: string | null;
          drive_name: string | null;
          empty_since: string | null;
          failing_since: string | null;
          failures: number;
          files_copied: number;
          files_handed_in: number | null;
          files_owned: number;
          files_refused: number;
          files_total: number;
          folders_total: number;
          id: string;
          kind: string | null;
          lease_token: string | null;
          lease_until: string | null;
          left_out_at: string | null;
          left_out_by: string | null;
          missing_seen_at: string | null;
          moved_at: string;
          name: string | null;
          next_at: string | null;
          not_open: number;
          on_behalf_of: string | null;
          org_id: string;
          parent_drive_id: string | null;
          pasted_at: string;
          pasted_by: string;
          placed_at: string | null;
          problem: string | null;
          relist_at: string | null;
          relists: number;
          round: number;
          rounds_done: number;
          said_missing: number;
          source_id: string;
          source_key_sealed: string | null;
          started_at: string | null;
          started_by: string | null;
          state: string;
          state_before: string | null;
          stuck_at: string | null;
          submission_id: string | null;
          task_id: string;
          trashed_at: string | null;
          updated_at: string;
          version: number;
          waiting_since: string | null;
        };
        Insert: {
          account_sub?: string | null;
          bytes_copied?: number;
          bytes_handed_in?: number | null;
          bytes_total?: number;
          cleanup?: string | null;
          cleanup_by?: string | null;
          cleanup_error?: string | null;
          cleanup_failed_at?: string | null;
          cleanup_for?: string | null;
          created_at?: string;
          done_at?: string | null;
          drive_checked_at?: string | null;
          drive_id?: string | null;
          drive_name?: string | null;
          empty_since?: string | null;
          failing_since?: string | null;
          failures?: number;
          files_copied?: number;
          files_handed_in?: number | null;
          files_owned?: number;
          files_refused?: number;
          files_total?: number;
          folders_total?: number;
          id?: string;
          kind?: string | null;
          lease_token?: string | null;
          lease_until?: string | null;
          left_out_at?: string | null;
          left_out_by?: string | null;
          missing_seen_at?: string | null;
          moved_at?: string;
          name?: string | null;
          next_at?: string | null;
          not_open?: number;
          on_behalf_of?: string | null;
          org_id: string;
          parent_drive_id?: string | null;
          pasted_at?: string;
          pasted_by: string;
          placed_at?: string | null;
          problem?: string | null;
          relist_at?: string | null;
          relists?: number;
          round?: number;
          rounds_done?: number;
          said_missing?: number;
          source_id: string;
          source_key_sealed?: string | null;
          started_at?: string | null;
          started_by?: string | null;
          state?: string;
          state_before?: string | null;
          stuck_at?: string | null;
          submission_id?: string | null;
          task_id: string;
          trashed_at?: string | null;
          updated_at?: string;
          version: number;
          waiting_since?: string | null;
        };
        Update: {
          account_sub?: string | null;
          bytes_copied?: number;
          bytes_handed_in?: number | null;
          bytes_total?: number;
          cleanup?: string | null;
          cleanup_by?: string | null;
          cleanup_error?: string | null;
          cleanup_failed_at?: string | null;
          cleanup_for?: string | null;
          created_at?: string;
          done_at?: string | null;
          drive_checked_at?: string | null;
          drive_id?: string | null;
          drive_name?: string | null;
          empty_since?: string | null;
          failing_since?: string | null;
          failures?: number;
          files_copied?: number;
          files_handed_in?: number | null;
          files_owned?: number;
          files_refused?: number;
          files_total?: number;
          folders_total?: number;
          id?: string;
          kind?: string | null;
          lease_token?: string | null;
          lease_until?: string | null;
          left_out_at?: string | null;
          left_out_by?: string | null;
          missing_seen_at?: string | null;
          moved_at?: string;
          name?: string | null;
          next_at?: string | null;
          not_open?: number;
          on_behalf_of?: string | null;
          org_id?: string;
          parent_drive_id?: string | null;
          pasted_at?: string;
          pasted_by?: string;
          placed_at?: string | null;
          problem?: string | null;
          relist_at?: string | null;
          relists?: number;
          round?: number;
          rounds_done?: number;
          said_missing?: number;
          source_id?: string;
          source_key_sealed?: string | null;
          started_at?: string | null;
          started_by?: string | null;
          state?: string;
          state_before?: string | null;
          stuck_at?: string | null;
          submission_id?: string | null;
          task_id?: string;
          trashed_at?: string | null;
          updated_at?: string;
          version?: number;
          waiting_since?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "drive_links_cleanup_by_fkey";
            columns: ["cleanup_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "drive_links_cleanup_by_fkey";
            columns: ["cleanup_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "drive_links_cleanup_for_fkey";
            columns: ["cleanup_for"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "drive_links_cleanup_for_fkey";
            columns: ["cleanup_for"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "drive_links_left_out_by_fkey";
            columns: ["left_out_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "drive_links_left_out_by_fkey";
            columns: ["left_out_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "drive_links_on_behalf_of_fkey";
            columns: ["on_behalf_of"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "drive_links_on_behalf_of_fkey";
            columns: ["on_behalf_of"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "drive_links_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "drive_links_pasted_by_fkey";
            columns: ["pasted_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "drive_links_pasted_by_fkey";
            columns: ["pasted_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "drive_links_started_by_fkey";
            columns: ["started_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "drive_links_started_by_fkey";
            columns: ["started_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "drive_links_submission_id_fkey";
            columns: ["submission_id"];
            isOneToOne: false;
            referencedRelation: "task_submissions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "drive_links_task_id_fkey";
            columns: ["task_id"];
            isOneToOne: false;
            referencedRelation: "tasks";
            referencedColumns: ["id"];
          },
        ];
      };
      early_leave_requests: {
        Row: {
          created_at: string;
          day_id: string;
          decided_at: string | null;
          decided_by: string | null;
          decision_reason: string | null;
          end_at: string;
          id: string;
          left_at: string | null;
          member_id: string;
          org_id: string;
          reason: string;
          requested_at: string;
          state: string;
          stay_reminded_at: string | null;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          day_id: string;
          decided_at?: string | null;
          decided_by?: string | null;
          decision_reason?: string | null;
          end_at: string;
          id?: string;
          left_at?: string | null;
          member_id: string;
          org_id: string;
          reason: string;
          requested_at?: string;
          state?: string;
          stay_reminded_at?: string | null;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          day_id?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          decision_reason?: string | null;
          end_at?: string;
          id?: string;
          left_at?: string | null;
          member_id?: string;
          org_id?: string;
          reason?: string;
          requested_at?: string;
          state?: string;
          stay_reminded_at?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "early_leave_requests_day_id_fkey";
            columns: ["day_id"];
            isOneToOne: false;
            referencedRelation: "attendance_days";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "early_leave_requests_decided_by_fkey";
            columns: ["decided_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "early_leave_requests_decided_by_fkey";
            columns: ["decided_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "early_leave_requests_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "early_leave_requests_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "early_leave_requests_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      eod_reports: {
        Row: {
          created_at: string;
          data: Json;
          generated_at: string;
          id: string;
          org_id: string;
          report_date: string;
        };
        Insert: {
          created_at?: string;
          data: Json;
          generated_at?: string;
          id?: string;
          org_id: string;
          report_date: string;
        };
        Update: {
          created_at?: string;
          data?: Json;
          generated_at?: string;
          id?: string;
          org_id?: string;
          report_date?: string;
        };
        Relationships: [
          {
            foreignKeyName: "eod_reports_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      expense_claims: {
        Row: {
          amount: number;
          category_id: string;
          created_at: string;
          decided_at: string | null;
          decided_by: string | null;
          decision_reason: string | null;
          expense_date: string;
          id: string;
          member_id: string;
          note: string;
          paid_at: string | null;
          paid_by: string | null;
          paid_on: string | null;
          receipt_file_id: string | null;
          state: string;
          updated_at: string;
        };
        Insert: {
          amount: number;
          category_id: string;
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          decision_reason?: string | null;
          expense_date: string;
          id?: string;
          member_id: string;
          note: string;
          paid_at?: string | null;
          paid_by?: string | null;
          paid_on?: string | null;
          receipt_file_id?: string | null;
          state?: string;
          updated_at?: string;
        };
        Update: {
          amount?: number;
          category_id?: string;
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          decision_reason?: string | null;
          expense_date?: string;
          id?: string;
          member_id?: string;
          note?: string;
          paid_at?: string | null;
          paid_by?: string | null;
          paid_on?: string | null;
          receipt_file_id?: string | null;
          state?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "expense_claims_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "list_items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "expense_claims_decided_by_fkey";
            columns: ["decided_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "expense_claims_decided_by_fkey";
            columns: ["decided_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "expense_claims_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "expense_claims_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "expense_claims_paid_by_fkey";
            columns: ["paid_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "expense_claims_paid_by_fkey";
            columns: ["paid_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "expense_claims_receipt_file_id_fkey";
            columns: ["receipt_file_id"];
            isOneToOne: true;
            referencedRelation: "files";
            referencedColumns: ["id"];
          },
        ];
      };
      extra_work_notes: {
        Row: {
          created_at: string;
          day_marked_worked: boolean;
          decided_at: string | null;
          decided_by: string | null;
          decision: string | null;
          duration_minutes: number | null;
          id: string;
          kind: string;
          member_id: string;
          note: string;
          state: string;
          updated_at: string;
          work_date: string;
        };
        Insert: {
          created_at?: string;
          day_marked_worked?: boolean;
          decided_at?: string | null;
          decided_by?: string | null;
          decision?: string | null;
          duration_minutes?: number | null;
          id?: string;
          kind: string;
          member_id: string;
          note: string;
          state?: string;
          updated_at?: string;
          work_date: string;
        };
        Update: {
          created_at?: string;
          day_marked_worked?: boolean;
          decided_at?: string | null;
          decided_by?: string | null;
          decision?: string | null;
          duration_minutes?: number | null;
          id?: string;
          kind?: string;
          member_id?: string;
          note?: string;
          state?: string;
          updated_at?: string;
          work_date?: string;
        };
        Relationships: [
          {
            foreignKeyName: "extra_work_notes_decided_by_fkey";
            columns: ["decided_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "extra_work_notes_decided_by_fkey";
            columns: ["decided_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "extra_work_notes_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "extra_work_notes_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      field_definitions: {
        Row: {
          archived_at: string | null;
          client_id: string | null;
          created_at: string;
          entity: string;
          help_text: string | null;
          id: string;
          key: string;
          label: string;
          options: Json;
          org_id: string;
          position: string;
          required: boolean;
          section: string | null;
          task_type_id: string | null;
          type: Database["public"]["Enums"]["field_type"];
          updated_at: string;
        };
        Insert: {
          archived_at?: string | null;
          client_id?: string | null;
          created_at?: string;
          entity: string;
          help_text?: string | null;
          id?: string;
          key: string;
          label: string;
          options?: Json;
          org_id?: string;
          position: string;
          required?: boolean;
          section?: string | null;
          task_type_id?: string | null;
          type: Database["public"]["Enums"]["field_type"];
          updated_at?: string;
        };
        Update: {
          archived_at?: string | null;
          client_id?: string | null;
          created_at?: string;
          entity?: string;
          help_text?: string | null;
          id?: string;
          key?: string;
          label?: string;
          options?: Json;
          org_id?: string;
          position?: string;
          required?: boolean;
          section?: string | null;
          task_type_id?: string | null;
          type?: Database["public"]["Enums"]["field_type"];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "field_definitions_client_id_fkey";
            columns: ["client_id"];
            isOneToOne: false;
            referencedRelation: "client_labels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "field_definitions_client_id_fkey";
            columns: ["client_id"];
            isOneToOne: false;
            referencedRelation: "clients";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "field_definitions_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "field_definitions_task_type_id_fkey";
            columns: ["task_type_id"];
            isOneToOne: false;
            referencedRelation: "task_types";
            referencedColumns: ["id"];
          },
        ];
      };
      files: {
        Row: {
          archived_at: string | null;
          created_at: string;
          id: string;
          mime: string;
          name: string;
          org_id: string;
          preview_of: string | null;
          sha256: string | null;
          size_bytes: number;
          status: string;
          storage_key: string;
          updated_at: string;
          uploaded_by: string | null;
        };
        Insert: {
          archived_at?: string | null;
          created_at?: string;
          id?: string;
          mime: string;
          name: string;
          org_id?: string;
          preview_of?: string | null;
          sha256?: string | null;
          size_bytes: number;
          status?: string;
          storage_key: string;
          updated_at?: string;
          uploaded_by?: string | null;
        };
        Update: {
          archived_at?: string | null;
          created_at?: string;
          id?: string;
          mime?: string;
          name?: string;
          org_id?: string;
          preview_of?: string | null;
          sha256?: string | null;
          size_bytes?: number;
          status?: string;
          storage_key?: string;
          updated_at?: string;
          uploaded_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "files_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "files_preview_of_fkey";
            columns: ["preview_of"];
            isOneToOne: false;
            referencedRelation: "files";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "files_uploaded_by_fkey";
            columns: ["uploaded_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "files_uploaded_by_fkey";
            columns: ["uploaded_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      handin_earlier_folders: {
        Row: {
          account_sub: string;
          created_at: string;
          drive_folder_id: string;
          id: string;
          org_id: string;
          task_id: string;
        };
        Insert: {
          account_sub: string;
          created_at?: string;
          drive_folder_id: string;
          id?: string;
          org_id: string;
          task_id: string;
        };
        Update: {
          account_sub?: string;
          created_at?: string;
          drive_folder_id?: string;
          id?: string;
          org_id?: string;
          task_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "handin_earlier_folders_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "handin_earlier_folders_task_id_fkey";
            columns: ["task_id"];
            isOneToOne: false;
            referencedRelation: "tasks";
            referencedColumns: ["id"];
          },
        ];
      };
      handin_files: {
        Row: {
          account_sub: string;
          added_by: string;
          bytes_at_google: number;
          bytes_reported: number;
          cancel_session_encrypted: string | null;
          check_kind: string | null;
          cleanup: string | null;
          cleanup_error: string | null;
          cleanup_failed_at: string | null;
          created_at: string;
          damaged_copies: string[];
          done_at: string | null;
          drive_checked_at: string | null;
          drive_file_id: string | null;
          drive_name: string | null;
          drive_parent_id: string | null;
          failed_reason: string | null;
          google_limit_at: string | null;
          id: string;
          last_moved_at: string | null;
          left_out_at: string | null;
          left_out_by: string | null;
          md5_drive: string | null;
          md5_page: string | null;
          mime_hint: string | null;
          missing_seen_at: string | null;
          name: string;
          on_behalf_of: string | null;
          org_id: string;
          relative_path: string;
          session_opened_at: string | null;
          session_uri_encrypted: string | null;
          size_bytes: number;
          state: string;
          submission_id: string | null;
          task_id: string;
          trashed_at: string | null;
          updated_at: string;
          version: number;
        };
        Insert: {
          account_sub: string;
          added_by: string;
          bytes_at_google?: number;
          bytes_reported?: number;
          cancel_session_encrypted?: string | null;
          check_kind?: string | null;
          cleanup?: string | null;
          cleanup_error?: string | null;
          cleanup_failed_at?: string | null;
          created_at?: string;
          damaged_copies?: string[];
          done_at?: string | null;
          drive_checked_at?: string | null;
          drive_file_id?: string | null;
          drive_name?: string | null;
          drive_parent_id?: string | null;
          failed_reason?: string | null;
          google_limit_at?: string | null;
          id?: string;
          last_moved_at?: string | null;
          left_out_at?: string | null;
          left_out_by?: string | null;
          md5_drive?: string | null;
          md5_page?: string | null;
          mime_hint?: string | null;
          missing_seen_at?: string | null;
          name: string;
          on_behalf_of?: string | null;
          org_id: string;
          relative_path?: string;
          session_opened_at?: string | null;
          session_uri_encrypted?: string | null;
          size_bytes: number;
          state?: string;
          submission_id?: string | null;
          task_id: string;
          trashed_at?: string | null;
          updated_at?: string;
          version: number;
        };
        Update: {
          account_sub?: string;
          added_by?: string;
          bytes_at_google?: number;
          bytes_reported?: number;
          cancel_session_encrypted?: string | null;
          check_kind?: string | null;
          cleanup?: string | null;
          cleanup_error?: string | null;
          cleanup_failed_at?: string | null;
          created_at?: string;
          damaged_copies?: string[];
          done_at?: string | null;
          drive_checked_at?: string | null;
          drive_file_id?: string | null;
          drive_name?: string | null;
          drive_parent_id?: string | null;
          failed_reason?: string | null;
          google_limit_at?: string | null;
          id?: string;
          last_moved_at?: string | null;
          left_out_at?: string | null;
          left_out_by?: string | null;
          md5_drive?: string | null;
          md5_page?: string | null;
          mime_hint?: string | null;
          missing_seen_at?: string | null;
          name?: string;
          on_behalf_of?: string | null;
          org_id?: string;
          relative_path?: string;
          session_opened_at?: string | null;
          session_uri_encrypted?: string | null;
          size_bytes?: number;
          state?: string;
          submission_id?: string | null;
          task_id?: string;
          trashed_at?: string | null;
          updated_at?: string;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "handin_files_added_by_fkey";
            columns: ["added_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "handin_files_added_by_fkey";
            columns: ["added_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "handin_files_left_out_by_fkey";
            columns: ["left_out_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "handin_files_left_out_by_fkey";
            columns: ["left_out_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "handin_files_on_behalf_of_fkey";
            columns: ["on_behalf_of"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "handin_files_on_behalf_of_fkey";
            columns: ["on_behalf_of"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "handin_files_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "handin_files_submission_id_fkey";
            columns: ["submission_id"];
            isOneToOne: false;
            referencedRelation: "task_submissions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "handin_files_task_id_fkey";
            columns: ["task_id"];
            isOneToOne: false;
            referencedRelation: "tasks";
            referencedColumns: ["id"];
          },
        ];
      };
      handin_folders: {
        Row: {
          account_sub: string;
          created_at: string;
          drive_folder_id: string;
          id: string;
          org_id: string;
          relative_path: string;
          task_id: string;
          version: number;
        };
        Insert: {
          account_sub: string;
          created_at?: string;
          drive_folder_id: string;
          id?: string;
          org_id: string;
          relative_path?: string;
          task_id: string;
          version: number;
        };
        Update: {
          account_sub?: string;
          created_at?: string;
          drive_folder_id?: string;
          id?: string;
          org_id?: string;
          relative_path?: string;
          task_id?: string;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "handin_folders_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "handin_folders_task_id_fkey";
            columns: ["task_id"];
            isOneToOne: false;
            referencedRelation: "tasks";
            referencedColumns: ["id"];
          },
        ];
      };
      handin_redo: {
        Row: {
          created_at: string;
          drive_link_id: string | null;
          file_id: string | null;
          id: string;
          move_claimed_at: string | null;
          move_error: string | null;
          move_failed_at: string | null;
          moved_at: string | null;
          org_id: string;
          redone_in: number | null;
          review_id: string;
          task_id: string;
          ticked_by: string;
          upload_file_id: string | null;
        };
        Insert: {
          created_at?: string;
          drive_link_id?: string | null;
          file_id?: string | null;
          id?: string;
          move_claimed_at?: string | null;
          move_error?: string | null;
          move_failed_at?: string | null;
          moved_at?: string | null;
          org_id: string;
          redone_in?: number | null;
          review_id: string;
          task_id: string;
          ticked_by: string;
          upload_file_id?: string | null;
        };
        Update: {
          created_at?: string;
          drive_link_id?: string | null;
          file_id?: string | null;
          id?: string;
          move_claimed_at?: string | null;
          move_error?: string | null;
          move_failed_at?: string | null;
          moved_at?: string | null;
          org_id?: string;
          redone_in?: number | null;
          review_id?: string;
          task_id?: string;
          ticked_by?: string;
          upload_file_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "handin_redo_drive_link_id_fkey";
            columns: ["drive_link_id"];
            isOneToOne: false;
            referencedRelation: "drive_links";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "handin_redo_file_id_fkey";
            columns: ["file_id"];
            isOneToOne: false;
            referencedRelation: "handin_files";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "handin_redo_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "handin_redo_review_id_fkey";
            columns: ["review_id"];
            isOneToOne: false;
            referencedRelation: "task_reviews";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "handin_redo_task_id_fkey";
            columns: ["task_id"];
            isOneToOne: false;
            referencedRelation: "tasks";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "handin_redo_ticked_by_fkey";
            columns: ["ticked_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "handin_redo_ticked_by_fkey";
            columns: ["ticked_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "handin_redo_upload_file_id_fkey";
            columns: ["upload_file_id"];
            isOneToOne: false;
            referencedRelation: "upload_files";
            referencedColumns: ["id"];
          },
        ];
      };
      holidays: {
        Row: {
          created_at: string;
          date: string;
          id: string;
          name: string;
          org_id: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          date: string;
          id?: string;
          name: string;
          org_id?: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          date?: string;
          id?: string;
          name?: string;
          org_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "holidays_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      item_billing: {
        Row: {
          added: boolean;
          created_at: string;
          item_id: string;
          org_id: string;
          updated_at: string;
          value: number | null;
        };
        Insert: {
          added?: boolean;
          created_at?: string;
          item_id: string;
          org_id: string;
          updated_at?: string;
          value?: number | null;
        };
        Update: {
          added?: boolean;
          created_at?: string;
          item_id?: string;
          org_id?: string;
          updated_at?: string;
          value?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "item_billing_item_id_fkey";
            columns: ["item_id"];
            isOneToOne: true;
            referencedRelation: "project_items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "item_billing_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      item_reviews: {
        Row: {
          at: string;
          decision: Database["public"]["Enums"]["review_decision"];
          id: string;
          item_id: string;
          org_id: string;
          reason: string | null;
          reviewer_id: string;
        };
        Insert: {
          at?: string;
          decision: Database["public"]["Enums"]["review_decision"];
          id?: string;
          item_id: string;
          org_id: string;
          reason?: string | null;
          reviewer_id: string;
        };
        Update: {
          at?: string;
          decision?: Database["public"]["Enums"]["review_decision"];
          id?: string;
          item_id?: string;
          org_id?: string;
          reason?: string | null;
          reviewer_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "item_reviews_item_id_fkey";
            columns: ["item_id"];
            isOneToOne: false;
            referencedRelation: "project_items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "item_reviews_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "item_reviews_reviewer_id_fkey";
            columns: ["reviewer_id"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "item_reviews_reviewer_id_fkey";
            columns: ["reviewer_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      job_runs: {
        Row: {
          job: string;
          quiet_after: string;
          ran_at: string | null;
          reported_at: string | null;
        };
        Insert: {
          job: string;
          quiet_after: string;
          ran_at?: string | null;
          reported_at?: string | null;
        };
        Update: {
          job?: string;
          quiet_after?: string;
          ran_at?: string | null;
          reported_at?: string | null;
        };
        Relationships: [];
      };
      leave_requests: {
        Row: {
          created_at: string;
          credit_days: number | null;
          decided_at: string | null;
          decided_by: string | null;
          decision_reason: string | null;
          end_date: string;
          half: string | null;
          id: string;
          member_id: string;
          pair_id: string | null;
          reason: string | null;
          requests_cancellation: boolean;
          source: string;
          start_date: string;
          state: Database["public"]["Enums"]["leave_state"];
          supersedes_id: string | null;
          type: Database["public"]["Enums"]["leave_type"];
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          credit_days?: number | null;
          decided_at?: string | null;
          decided_by?: string | null;
          decision_reason?: string | null;
          end_date: string;
          half?: string | null;
          id?: string;
          member_id: string;
          pair_id?: string | null;
          reason?: string | null;
          requests_cancellation?: boolean;
          source: string;
          start_date: string;
          state?: Database["public"]["Enums"]["leave_state"];
          supersedes_id?: string | null;
          type: Database["public"]["Enums"]["leave_type"];
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          credit_days?: number | null;
          decided_at?: string | null;
          decided_by?: string | null;
          decision_reason?: string | null;
          end_date?: string;
          half?: string | null;
          id?: string;
          member_id?: string;
          pair_id?: string | null;
          reason?: string | null;
          requests_cancellation?: boolean;
          source?: string;
          start_date?: string;
          state?: Database["public"]["Enums"]["leave_state"];
          supersedes_id?: string | null;
          type?: Database["public"]["Enums"]["leave_type"];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "leave_requests_decided_by_fkey";
            columns: ["decided_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "leave_requests_decided_by_fkey";
            columns: ["decided_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "leave_requests_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "leave_requests_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "leave_requests_supersedes_id_fkey";
            columns: ["supersedes_id"];
            isOneToOne: false;
            referencedRelation: "leave_requests";
            referencedColumns: ["id"];
          },
        ];
      };
      list_items: {
        Row: {
          archived_at: string | null;
          color: string | null;
          created_at: string;
          description: string | null;
          icon: string | null;
          id: string;
          is_system: boolean;
          list_key: string;
          meta: Json;
          name: string;
          org_id: string;
          position: string;
          updated_at: string;
        };
        Insert: {
          archived_at?: string | null;
          color?: string | null;
          created_at?: string;
          description?: string | null;
          icon?: string | null;
          id?: string;
          is_system?: boolean;
          list_key: string;
          meta?: Json;
          name: string;
          org_id?: string;
          position?: string;
          updated_at?: string;
        };
        Update: {
          archived_at?: string | null;
          color?: string | null;
          created_at?: string;
          description?: string | null;
          icon?: string | null;
          id?: string;
          is_system?: boolean;
          list_key?: string;
          meta?: Json;
          name?: string;
          org_id?: string;
          position?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "list_items_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      member_app_reports: {
        Row: {
          is_standalone: boolean;
          member_id: string;
          org_id: string;
          platform: string;
          reported_at: string;
        };
        Insert: {
          is_standalone: boolean;
          member_id: string;
          org_id: string;
          platform: string;
          reported_at?: string;
        };
        Update: {
          is_standalone?: boolean;
          member_id?: string;
          org_id?: string;
          platform?: string;
          reported_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "member_app_reports_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: true;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "member_app_reports_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: true;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "member_app_reports_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      member_coordinators: {
        Row: {
          coordinator_id: string;
          created_at: string;
          from_at: string;
          id: string;
          member_id: string;
          reason: string | null;
          set_by: string | null;
          to_at: string | null;
        };
        Insert: {
          coordinator_id: string;
          created_at?: string;
          from_at?: string;
          id?: string;
          member_id: string;
          reason?: string | null;
          set_by?: string | null;
          to_at?: string | null;
        };
        Update: {
          coordinator_id?: string;
          created_at?: string;
          from_at?: string;
          id?: string;
          member_id?: string;
          reason?: string | null;
          set_by?: string | null;
          to_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "member_coordinators_coordinator_id_fkey";
            columns: ["coordinator_id"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "member_coordinators_coordinator_id_fkey";
            columns: ["coordinator_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "member_coordinators_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "member_coordinators_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "member_coordinators_set_by_fkey";
            columns: ["set_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "member_coordinators_set_by_fkey";
            columns: ["set_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      member_onboarding: {
        Row: {
          finished_at: string | null;
          finished_via: string | null;
          member_id: string;
          org_id: string;
          started_at: string;
        };
        Insert: {
          finished_at?: string | null;
          finished_via?: string | null;
          member_id: string;
          org_id: string;
          started_at?: string;
        };
        Update: {
          finished_at?: string | null;
          finished_via?: string | null;
          member_id?: string;
          org_id?: string;
          started_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "member_onboarding_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: true;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "member_onboarding_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: true;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "member_onboarding_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      member_reachability: {
        Row: {
          alerted_at: string | null;
          created_at: string;
          member_id: string;
          org_id: string;
          since: string;
          state: string;
          updated_at: string;
        };
        Insert: {
          alerted_at?: string | null;
          created_at?: string;
          member_id: string;
          org_id: string;
          since: string;
          state: string;
          updated_at?: string;
        };
        Update: {
          alerted_at?: string | null;
          created_at?: string;
          member_id?: string;
          org_id?: string;
          since?: string;
          state?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "member_reachability_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: true;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "member_reachability_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: true;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "member_reachability_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      members: {
        Row: {
          avatar_file_id: string | null;
          created_at: string;
          deactivated_at: string | null;
          email: string | null;
          engagement: Database["public"]["Enums"]["engagement"];
          full_name: string;
          id: string;
          invited_at: string;
          job_title_id: string | null;
          joined_at: string | null;
          org_id: string;
          phone: string | null;
          role: Database["public"]["Enums"]["member_role"];
          second_step_since: string | null;
          signed_out_at: string | null;
          status: Database["public"]["Enums"]["member_status"];
          updated_at: string;
          two_step_offered: boolean | null;
          two_step_set_up: boolean | null;
        };
        Insert: {
          avatar_file_id?: string | null;
          created_at?: string;
          deactivated_at?: string | null;
          email?: string | null;
          engagement?: Database["public"]["Enums"]["engagement"];
          full_name: string;
          id: string;
          invited_at?: string;
          job_title_id?: string | null;
          joined_at?: string | null;
          org_id?: string;
          phone?: string | null;
          role: Database["public"]["Enums"]["member_role"];
          second_step_since?: string | null;
          signed_out_at?: string | null;
          status?: Database["public"]["Enums"]["member_status"];
          updated_at?: string;
        };
        Update: {
          avatar_file_id?: string | null;
          created_at?: string;
          deactivated_at?: string | null;
          email?: string | null;
          engagement?: Database["public"]["Enums"]["engagement"];
          full_name?: string;
          id?: string;
          invited_at?: string;
          job_title_id?: string | null;
          joined_at?: string | null;
          org_id?: string;
          phone?: string | null;
          role?: Database["public"]["Enums"]["member_role"];
          second_step_since?: string | null;
          signed_out_at?: string | null;
          status?: Database["public"]["Enums"]["member_status"];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "members_avatar_file_id_fkey";
            columns: ["avatar_file_id"];
            isOneToOne: false;
            referencedRelation: "files";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "members_job_title_id_fkey";
            columns: ["job_title_id"];
            isOneToOne: false;
            referencedRelation: "list_items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "members_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      month_snapshots: {
        Row: {
          closed_at: string;
          closed_by: string;
          correction_note: string | null;
          corrects_id: string | null;
          data: Json;
          id: string;
          month: string;
          org_id: string;
          version: number;
        };
        Insert: {
          closed_at?: string;
          closed_by: string;
          correction_note?: string | null;
          corrects_id?: string | null;
          data: Json;
          id?: string;
          month: string;
          org_id: string;
          version: number;
        };
        Update: {
          closed_at?: string;
          closed_by?: string;
          correction_note?: string | null;
          corrects_id?: string | null;
          data?: Json;
          id?: string;
          month?: string;
          org_id?: string;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "month_snapshots_closed_by_fkey";
            columns: ["closed_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "month_snapshots_closed_by_fkey";
            columns: ["closed_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "month_snapshots_corrects_id_fkey";
            columns: ["corrects_id"];
            isOneToOne: true;
            referencedRelation: "month_snapshots";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "month_snapshots_corrects_same_month_fkey";
            columns: ["org_id", "month", "corrects_id"];
            isOneToOne: false;
            referencedRelation: "month_snapshots";
            referencedColumns: ["org_id", "month", "id"];
          },
          {
            foreignKeyName: "month_snapshots_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      notification_deliveries: {
        Row: {
          attempts: number;
          batch_id: string | null;
          channel: string;
          created_at: string;
          id: string;
          last_error: string | null;
          next_attempt_at: string;
          notification_id: string;
          sent_at: string | null;
          state: string;
        };
        Insert: {
          attempts?: number;
          batch_id?: string | null;
          channel: string;
          created_at?: string;
          id?: string;
          last_error?: string | null;
          next_attempt_at?: string;
          notification_id: string;
          sent_at?: string | null;
          state?: string;
        };
        Update: {
          attempts?: number;
          batch_id?: string | null;
          channel?: string;
          created_at?: string;
          id?: string;
          last_error?: string | null;
          next_attempt_at?: string;
          notification_id?: string;
          sent_at?: string | null;
          state?: string;
        };
        Relationships: [
          {
            foreignKeyName: "notification_deliveries_notification_id_fkey";
            columns: ["notification_id"];
            isOneToOne: false;
            referencedRelation: "notifications";
            referencedColumns: ["id"];
          },
        ];
      };
      notification_kinds: {
        Row: {
          actionable: boolean;
          always_email: boolean;
          description: string;
          in_app: boolean;
          kind: string;
        };
        Insert: {
          actionable?: boolean;
          always_email?: boolean;
          description: string;
          in_app?: boolean;
          kind: string;
        };
        Update: {
          actionable?: boolean;
          always_email?: boolean;
          description?: string;
          in_app?: boolean;
          kind?: string;
        };
        Relationships: [];
      };
      notifications: {
        Row: {
          actor_id: string | null;
          body: string | null;
          created_at: string;
          entity: string | null;
          entity_id: string | null;
          escalation_level: number;
          id: string;
          kind: string;
          link: string | null;
          no_email: boolean;
          org_id: string;
          payload: Json;
          read_at: string | null;
          recipient_id: string;
          title: string;
        };
        Insert: {
          actor_id?: string | null;
          body?: string | null;
          created_at?: string;
          entity?: string | null;
          entity_id?: string | null;
          escalation_level?: number;
          id?: string;
          kind: string;
          link?: string | null;
          no_email?: boolean;
          org_id: string;
          payload?: Json;
          read_at?: string | null;
          recipient_id: string;
          title: string;
        };
        Update: {
          actor_id?: string | null;
          body?: string | null;
          created_at?: string;
          entity?: string | null;
          entity_id?: string | null;
          escalation_level?: number;
          id?: string;
          kind?: string;
          link?: string | null;
          no_email?: boolean;
          org_id?: string;
          payload?: Json;
          read_at?: string | null;
          recipient_id?: string;
          title?: string;
        };
        Relationships: [
          {
            foreignKeyName: "notifications_actor_id_fkey";
            columns: ["actor_id"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notifications_actor_id_fkey";
            columns: ["actor_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notifications_kind_fkey";
            columns: ["kind"];
            isOneToOne: false;
            referencedRelation: "notification_kinds";
            referencedColumns: ["kind"];
          },
          {
            foreignKeyName: "notifications_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notifications_recipient_id_fkey";
            columns: ["recipient_id"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notifications_recipient_id_fkey";
            columns: ["recipient_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      org_settings: {
        Row: {
          ack_escalate_hours: number;
          ack_escalate_owner_hours: number;
          ack_repeat_hours: number;
          approval_reminder_daily_time: string;
          approval_reminder_high_times: string[];
          approval_reminder_urgent_minutes: number;
          created_at: string;
          cycle_decide_escalate_days: number;
          default_task_reminders: Json;
          early_leave_wait_minutes: number;
          email_daily_cap_org: number;
          email_daily_cap_per_member: number;
          end_day_cutoff_time: string;
          expense_pay_day: number;
          expense_receipt_above: number;
          item_overdue_escalate_hours: number;
          late_grace_minutes: number;
          logout_reminder_time: string;
          org_id: string;
          overdue_escalate_hours: number;
          quiet_hours_end: string;
          quiet_hours_start: string;
          reachability_clock_from: string | null;
          updated_at: string;
          weekly_digest_day: number;
          weekly_off_days: number[];
          work_end_time: string;
          work_start_time: string;
          working_hours_on: boolean;
          workload_warning_threshold: number | null;
        };
        Insert: {
          ack_escalate_hours?: number;
          ack_escalate_owner_hours?: number;
          ack_repeat_hours?: number;
          approval_reminder_daily_time?: string;
          approval_reminder_high_times?: string[];
          approval_reminder_urgent_minutes?: number;
          created_at?: string;
          cycle_decide_escalate_days?: number;
          default_task_reminders?: Json;
          early_leave_wait_minutes?: number;
          email_daily_cap_org?: number;
          email_daily_cap_per_member?: number;
          end_day_cutoff_time?: string;
          expense_pay_day?: number;
          expense_receipt_above?: number;
          item_overdue_escalate_hours?: number;
          late_grace_minutes?: number;
          logout_reminder_time?: string;
          org_id: string;
          overdue_escalate_hours?: number;
          quiet_hours_end?: string;
          quiet_hours_start?: string;
          reachability_clock_from?: string | null;
          updated_at?: string;
          weekly_digest_day?: number;
          weekly_off_days?: number[];
          work_end_time?: string;
          work_start_time?: string;
          working_hours_on?: boolean;
          workload_warning_threshold?: number | null;
        };
        Update: {
          ack_escalate_hours?: number;
          ack_escalate_owner_hours?: number;
          ack_repeat_hours?: number;
          approval_reminder_daily_time?: string;
          approval_reminder_high_times?: string[];
          approval_reminder_urgent_minutes?: number;
          created_at?: string;
          cycle_decide_escalate_days?: number;
          default_task_reminders?: Json;
          early_leave_wait_minutes?: number;
          email_daily_cap_org?: number;
          email_daily_cap_per_member?: number;
          end_day_cutoff_time?: string;
          expense_pay_day?: number;
          expense_receipt_above?: number;
          item_overdue_escalate_hours?: number;
          late_grace_minutes?: number;
          logout_reminder_time?: string;
          org_id?: string;
          overdue_escalate_hours?: number;
          quiet_hours_end?: string;
          quiet_hours_start?: string;
          reachability_clock_from?: string | null;
          updated_at?: string;
          weekly_digest_day?: number;
          weekly_off_days?: number[];
          work_end_time?: string;
          work_start_time?: string;
          working_hours_on?: boolean;
          workload_warning_threshold?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "org_settings_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: true;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      organizations: {
        Row: {
          created_at: string;
          id: string;
          logo_file_id: string | null;
          name: string;
          timezone: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          logo_file_id?: string | null;
          name: string;
          timezone?: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          logo_file_id?: string | null;
          name?: string;
          timezone?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "organizations_logo_file_id_fkey";
            columns: ["logo_file_id"];
            isOneToOne: false;
            referencedRelation: "files";
            referencedColumns: ["id"];
          },
        ];
      };
      project_advances: {
        Row: {
          amount: number;
          id: string;
          note: string | null;
          org_id: string;
          project_id: string;
          received_on: string;
          recorded_at: string;
          recorded_by: string;
          return_note: string | null;
          returned_by: string | null;
          returned_on: string | null;
        };
        Insert: {
          amount: number;
          id?: string;
          note?: string | null;
          org_id: string;
          project_id: string;
          received_on: string;
          recorded_at?: string;
          recorded_by: string;
          return_note?: string | null;
          returned_by?: string | null;
          returned_on?: string | null;
        };
        Update: {
          amount?: number;
          id?: string;
          note?: string | null;
          org_id?: string;
          project_id?: string;
          received_on?: string;
          recorded_at?: string;
          recorded_by?: string;
          return_note?: string | null;
          returned_by?: string | null;
          returned_on?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "project_advances_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "project_advances_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "project_advances_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "revenue_project_lines_v";
            referencedColumns: ["project_id"];
          },
          {
            foreignKeyName: "project_advances_recorded_by_fkey";
            columns: ["recorded_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "project_advances_recorded_by_fkey";
            columns: ["recorded_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "project_advances_returned_by_fkey";
            columns: ["returned_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "project_advances_returned_by_fkey";
            columns: ["returned_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      project_billing: {
        Row: {
          billing_category: Database["public"]["Enums"]["billing_category"] | null;
          created_at: string;
          cycle_amount: number | null;
          fixed_amount: number | null;
          org_id: string;
          priced_from: string | null;
          project_id: string;
          updated_at: string;
        };
        Insert: {
          billing_category?: Database["public"]["Enums"]["billing_category"] | null;
          created_at?: string;
          cycle_amount?: number | null;
          fixed_amount?: number | null;
          org_id: string;
          priced_from?: string | null;
          project_id: string;
          updated_at?: string;
        };
        Update: {
          billing_category?: Database["public"]["Enums"]["billing_category"] | null;
          created_at?: string;
          cycle_amount?: number | null;
          fixed_amount?: number | null;
          org_id?: string;
          priced_from?: string | null;
          project_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "project_billing_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "project_billing_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: true;
            referencedRelation: "projects";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "project_billing_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: true;
            referencedRelation: "revenue_project_lines_v";
            referencedColumns: ["project_id"];
          },
        ];
      };
      project_cycles: {
        Row: {
          created_at: string;
          created_by: string | null;
          extras_decided_at: string | null;
          extras_decided_by: string | null;
          extras_kept: number | null;
          generated_by: string;
          id: string;
          item_list_copied: boolean;
          label: string | null;
          org_id: string;
          period_end: string | null;
          period_start: string | null;
          project_id: string;
          prompted_at: string | null;
          ready_armed_at: string | null;
          state: Database["public"]["Enums"]["cycle_state"];
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          extras_decided_at?: string | null;
          extras_decided_by?: string | null;
          extras_kept?: number | null;
          generated_by: string;
          id?: string;
          item_list_copied?: boolean;
          label?: string | null;
          org_id: string;
          period_end?: string | null;
          period_start?: string | null;
          project_id: string;
          prompted_at?: string | null;
          ready_armed_at?: string | null;
          state?: Database["public"]["Enums"]["cycle_state"];
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          extras_decided_at?: string | null;
          extras_decided_by?: string | null;
          extras_kept?: number | null;
          generated_by?: string;
          id?: string;
          item_list_copied?: boolean;
          label?: string | null;
          org_id?: string;
          period_end?: string | null;
          period_start?: string | null;
          project_id?: string;
          prompted_at?: string | null;
          ready_armed_at?: string | null;
          state?: Database["public"]["Enums"]["cycle_state"];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "project_cycles_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "project_cycles_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "project_cycles_extras_decided_by_fkey";
            columns: ["extras_decided_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "project_cycles_extras_decided_by_fkey";
            columns: ["extras_decided_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "project_cycles_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "project_cycles_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "project_cycles_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "revenue_project_lines_v";
            referencedColumns: ["project_id"];
          },
        ];
      };
      project_item_blueprints: {
        Row: {
          archived_at: string | null;
          created_at: string;
          id: string;
          org_id: string;
          position: string;
          project_id: string;
          stage_groups: Json | null;
          stages: string[];
          title: string;
          updated_at: string;
        };
        Insert: {
          archived_at?: string | null;
          created_at?: string;
          id?: string;
          org_id: string;
          position: string;
          project_id: string;
          stage_groups?: Json | null;
          stages?: string[];
          title: string;
          updated_at?: string;
        };
        Update: {
          archived_at?: string | null;
          created_at?: string;
          id?: string;
          org_id?: string;
          position?: string;
          project_id?: string;
          stage_groups?: Json | null;
          stages?: string[];
          title?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "project_item_blueprints_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "project_item_blueprints_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "project_item_blueprints_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "revenue_project_lines_v";
            referencedColumns: ["project_id"];
          },
        ];
      };
      project_item_stage_list: {
        Row: {
          archived_at: string | null;
          created_at: string;
          done_at: string | null;
          done_by: string | null;
          group_label: string | null;
          group_position: string | null;
          id: string;
          item_id: string;
          name: string;
          org_id: string;
          position: string;
          project_id: string;
          updated_at: string;
        };
        Insert: {
          archived_at?: string | null;
          created_at?: string;
          done_at?: string | null;
          done_by?: string | null;
          group_label?: string | null;
          group_position?: string | null;
          id?: string;
          item_id: string;
          name: string;
          org_id: string;
          position: string;
          project_id: string;
          updated_at?: string;
        };
        Update: {
          archived_at?: string | null;
          created_at?: string;
          done_at?: string | null;
          done_by?: string | null;
          group_label?: string | null;
          group_position?: string | null;
          id?: string;
          item_id?: string;
          name?: string;
          org_id?: string;
          position?: string;
          project_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "project_item_stage_list_done_by_fkey";
            columns: ["done_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "project_item_stage_list_done_by_fkey";
            columns: ["done_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "project_item_stage_list_item_id_fkey";
            columns: ["item_id"];
            isOneToOne: false;
            referencedRelation: "project_items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "project_item_stage_list_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "project_item_stage_list_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "project_item_stage_list_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "revenue_project_lines_v";
            referencedColumns: ["project_id"];
          },
        ];
      };
      project_item_stages: {
        Row: {
          created_at: string;
          done_at: string | null;
          done_by: string | null;
          item_id: string;
          org_id: string;
          stage_id: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          done_at?: string | null;
          done_by?: string | null;
          item_id: string;
          org_id: string;
          stage_id: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          done_at?: string | null;
          done_by?: string | null;
          item_id?: string;
          org_id?: string;
          stage_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "project_item_stages_done_by_fkey";
            columns: ["done_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "project_item_stages_done_by_fkey";
            columns: ["done_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "project_item_stages_item_id_fkey";
            columns: ["item_id"];
            isOneToOne: false;
            referencedRelation: "project_items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "project_item_stages_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "project_item_stages_stage_id_fkey";
            columns: ["stage_id"];
            isOneToOne: false;
            referencedRelation: "project_stages";
            referencedColumns: ["id"];
          },
        ];
      };
      project_items: {
        Row: {
          approved_at: string | null;
          approved_by: string | null;
          cancelled_at: string | null;
          cancelled_by: string | null;
          cancelled_reason: string | null;
          carried_from_item_id: string | null;
          carry_decided_at: string | null;
          carry_decided_by: string | null;
          carry_decision: Database["public"]["Enums"]["carry_decision"] | null;
          close_kind: string | null;
          created_at: string;
          created_by: string | null;
          custom_fields: Json;
          cycle_id: string;
          done_at: string | null;
          done_by: string | null;
          id: string;
          notes: string | null;
          org_id: string;
          origin_cycle_id: string;
          overdue_armed_at: string | null;
          planned_date: string | null;
          position: string;
          project_id: string;
          reopened_at: string | null;
          search: unknown;
          state: Database["public"]["Enums"]["item_state"];
          title: string;
          updated_at: string;
        };
        Insert: {
          approved_at?: string | null;
          approved_by?: string | null;
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          cancelled_reason?: string | null;
          carried_from_item_id?: string | null;
          carry_decided_at?: string | null;
          carry_decided_by?: string | null;
          carry_decision?: Database["public"]["Enums"]["carry_decision"] | null;
          close_kind?: string | null;
          created_at?: string;
          created_by?: string | null;
          custom_fields?: Json;
          cycle_id: string;
          done_at?: string | null;
          done_by?: string | null;
          id?: string;
          notes?: string | null;
          org_id: string;
          origin_cycle_id: string;
          overdue_armed_at?: string | null;
          planned_date?: string | null;
          position: string;
          project_id: string;
          reopened_at?: string | null;
          search?: unknown;
          state?: Database["public"]["Enums"]["item_state"];
          title: string;
          updated_at?: string;
        };
        Update: {
          approved_at?: string | null;
          approved_by?: string | null;
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          cancelled_reason?: string | null;
          carried_from_item_id?: string | null;
          carry_decided_at?: string | null;
          carry_decided_by?: string | null;
          carry_decision?: Database["public"]["Enums"]["carry_decision"] | null;
          close_kind?: string | null;
          created_at?: string;
          created_by?: string | null;
          custom_fields?: Json;
          cycle_id?: string;
          done_at?: string | null;
          done_by?: string | null;
          id?: string;
          notes?: string | null;
          org_id?: string;
          origin_cycle_id?: string;
          overdue_armed_at?: string | null;
          planned_date?: string | null;
          position?: string;
          project_id?: string;
          reopened_at?: string | null;
          search?: unknown;
          state?: Database["public"]["Enums"]["item_state"];
          title?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "project_items_approved_by_fkey";
            columns: ["approved_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "project_items_approved_by_fkey";
            columns: ["approved_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "project_items_cancelled_by_fkey";
            columns: ["cancelled_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "project_items_cancelled_by_fkey";
            columns: ["cancelled_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "project_items_carried_from_item_id_fkey";
            columns: ["carried_from_item_id"];
            isOneToOne: false;
            referencedRelation: "project_items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "project_items_carry_decided_by_fkey";
            columns: ["carry_decided_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "project_items_carry_decided_by_fkey";
            columns: ["carry_decided_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "project_items_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "project_items_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "project_items_cycle_id_fkey";
            columns: ["cycle_id"];
            isOneToOne: false;
            referencedRelation: "project_cycles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "project_items_done_by_fkey";
            columns: ["done_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "project_items_done_by_fkey";
            columns: ["done_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "project_items_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "project_items_origin_cycle_id_fkey";
            columns: ["origin_cycle_id"];
            isOneToOne: false;
            referencedRelation: "project_cycles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "project_items_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "project_items_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "revenue_project_lines_v";
            referencedColumns: ["project_id"];
          },
        ];
      };
      project_stages: {
        Row: {
          archived_at: string | null;
          created_at: string;
          group_label: string | null;
          group_position: string | null;
          id: string;
          name: string;
          org_id: string;
          position: string;
          project_id: string;
          updated_at: string;
        };
        Insert: {
          archived_at?: string | null;
          created_at?: string;
          group_label?: string | null;
          group_position?: string | null;
          id?: string;
          name: string;
          org_id: string;
          position: string;
          project_id: string;
          updated_at?: string;
        };
        Update: {
          archived_at?: string | null;
          created_at?: string;
          group_label?: string | null;
          group_position?: string | null;
          id?: string;
          name?: string;
          org_id?: string;
          position?: string;
          project_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "project_stages_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "project_stages_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "project_stages_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "revenue_project_lines_v";
            referencedColumns: ["project_id"];
          },
        ];
      };
      project_templates: {
        Row: {
          archived_at: string | null;
          created_at: string;
          created_by: string;
          deleted_at: string | null;
          deleted_by: string | null;
          deliverables: Json | null;
          description: string | null;
          field_defaults: Json;
          id: string;
          items: string[];
          name: string;
          org_id: string;
          recurrence: Database["public"]["Enums"]["recurrence"];
          stage_groups: Json | null;
          stages: string[];
          updated_at: string;
        };
        Insert: {
          archived_at?: string | null;
          created_at?: string;
          created_by?: string;
          deleted_at?: string | null;
          deleted_by?: string | null;
          deliverables?: Json | null;
          description?: string | null;
          field_defaults?: Json;
          id?: string;
          items?: string[];
          name: string;
          org_id?: string;
          recurrence: Database["public"]["Enums"]["recurrence"];
          stage_groups?: Json | null;
          stages?: string[];
          updated_at?: string;
        };
        Update: {
          archived_at?: string | null;
          created_at?: string;
          created_by?: string;
          deleted_at?: string | null;
          deleted_by?: string | null;
          deliverables?: Json | null;
          description?: string | null;
          field_defaults?: Json;
          id?: string;
          items?: string[];
          name?: string;
          org_id?: string;
          recurrence?: Database["public"]["Enums"]["recurrence"];
          stage_groups?: Json | null;
          stages?: string[];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "project_templates_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "project_templates_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "project_templates_deleted_by_fkey";
            columns: ["deleted_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "project_templates_deleted_by_fkey";
            columns: ["deleted_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "project_templates_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      projects: {
        Row: {
          archived_at: string | null;
          cancelled_at: string | null;
          cancelled_by: string | null;
          cancelled_reason: string | null;
          client_id: string;
          completed_at: string | null;
          completed_by: string | null;
          created_at: string;
          created_by: string;
          custom_fields: Json;
          delivery_armed_at: string | null;
          delivery_date: string | null;
          description: string | null;
          held_at: string | null;
          held_by: string | null;
          hold_reason: string | null;
          id: string;
          name: string;
          org_id: string;
          recurrence: Database["public"]["Enums"]["recurrence"];
          resumed_at: string | null;
          search: unknown;
          state: Database["public"]["Enums"]["project_state"];
          template_id: string | null;
          updated_at: string;
        };
        Insert: {
          archived_at?: string | null;
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          cancelled_reason?: string | null;
          client_id: string;
          completed_at?: string | null;
          completed_by?: string | null;
          created_at?: string;
          created_by: string;
          custom_fields?: Json;
          delivery_armed_at?: string | null;
          delivery_date?: string | null;
          description?: string | null;
          held_at?: string | null;
          held_by?: string | null;
          hold_reason?: string | null;
          id?: string;
          name: string;
          org_id: string;
          recurrence: Database["public"]["Enums"]["recurrence"];
          resumed_at?: string | null;
          search?: unknown;
          state?: Database["public"]["Enums"]["project_state"];
          template_id?: string | null;
          updated_at?: string;
        };
        Update: {
          archived_at?: string | null;
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          cancelled_reason?: string | null;
          client_id?: string;
          completed_at?: string | null;
          completed_by?: string | null;
          created_at?: string;
          created_by?: string;
          custom_fields?: Json;
          delivery_armed_at?: string | null;
          delivery_date?: string | null;
          description?: string | null;
          held_at?: string | null;
          held_by?: string | null;
          hold_reason?: string | null;
          id?: string;
          name?: string;
          org_id?: string;
          recurrence?: Database["public"]["Enums"]["recurrence"];
          resumed_at?: string | null;
          search?: unknown;
          state?: Database["public"]["Enums"]["project_state"];
          template_id?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "projects_cancelled_by_fkey";
            columns: ["cancelled_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "projects_cancelled_by_fkey";
            columns: ["cancelled_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "projects_client_id_fkey";
            columns: ["client_id"];
            isOneToOne: false;
            referencedRelation: "client_labels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "projects_client_id_fkey";
            columns: ["client_id"];
            isOneToOne: false;
            referencedRelation: "clients";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "projects_completed_by_fkey";
            columns: ["completed_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "projects_completed_by_fkey";
            columns: ["completed_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "projects_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "projects_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "projects_held_by_fkey";
            columns: ["held_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "projects_held_by_fkey";
            columns: ["held_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "projects_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "projects_template_id_fkey";
            columns: ["template_id"];
            isOneToOne: false;
            referencedRelation: "project_templates";
            referencedColumns: ["id"];
          },
        ];
      };
      push_subscriptions: {
        Row: {
          auth: string;
          created_at: string;
          disabled_at: string | null;
          disabled_reason: string | null;
          endpoint: string;
          failure_count: number;
          id: string;
          is_standalone: boolean;
          label: string | null;
          last_failure_at: string | null;
          last_seen_at: string;
          last_success_at: string | null;
          last_test_at: string | null;
          member_id: string;
          p256dh: string;
          platform: string;
          user_agent: string | null;
        };
        Insert: {
          auth: string;
          created_at?: string;
          disabled_at?: string | null;
          disabled_reason?: string | null;
          endpoint: string;
          failure_count?: number;
          id?: string;
          is_standalone?: boolean;
          label?: string | null;
          last_failure_at?: string | null;
          last_seen_at?: string;
          last_success_at?: string | null;
          last_test_at?: string | null;
          member_id?: string;
          p256dh: string;
          platform?: string;
          user_agent?: string | null;
        };
        Update: {
          auth?: string;
          created_at?: string;
          disabled_at?: string | null;
          disabled_reason?: string | null;
          endpoint?: string;
          failure_count?: number;
          id?: string;
          is_standalone?: boolean;
          label?: string | null;
          last_failure_at?: string | null;
          last_seen_at?: string;
          last_success_at?: string | null;
          last_test_at?: string | null;
          member_id?: string;
          p256dh?: string;
          platform?: string;
          user_agent?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "push_subscriptions_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "push_subscriptions_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      request_keys: {
        Row: {
          created_at: string;
          entity_id: string | null;
          kind: string;
          member_id: string;
          payload_hash: string;
          request_key: string;
        };
        Insert: {
          created_at?: string;
          entity_id?: string | null;
          kind: string;
          member_id: string;
          payload_hash: string;
          request_key: string;
        };
        Update: {
          created_at?: string;
          entity_id?: string | null;
          kind?: string;
          member_id?: string;
          payload_hash?: string;
          request_key?: string;
        };
        Relationships: [
          {
            foreignKeyName: "request_keys_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "request_keys_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      revenue_overrides: {
        Row: {
          adjusted_value: number;
          at: string;
          by_id: string;
          calculated_value: number;
          id: string;
          note: string;
          org_id: string;
          ref_id: string;
          scope: string;
          superseded_at: string | null;
          superseded_note: string | null;
        };
        Insert: {
          adjusted_value: number;
          at?: string;
          by_id: string;
          calculated_value: number;
          id?: string;
          note: string;
          org_id: string;
          ref_id: string;
          scope: string;
          superseded_at?: string | null;
          superseded_note?: string | null;
        };
        Update: {
          adjusted_value?: number;
          at?: string;
          by_id?: string;
          calculated_value?: number;
          id?: string;
          note?: string;
          org_id?: string;
          ref_id?: string;
          scope?: string;
          superseded_at?: string | null;
          superseded_note?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "revenue_overrides_by_id_fkey";
            columns: ["by_id"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "revenue_overrides_by_id_fkey";
            columns: ["by_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "revenue_overrides_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      role_permissions: {
        Row: {
          permission: string;
          role: Database["public"]["Enums"]["member_role"];
        };
        Insert: {
          permission: string;
          role: Database["public"]["Enums"]["member_role"];
        };
        Update: {
          permission?: string;
          role?: Database["public"]["Enums"]["member_role"];
        };
        Relationships: [];
      };
      session_events: {
        Row: {
          at: string;
          id: string;
          ip_hash: string | null;
          kind: string;
          member_id: string;
          user_agent: string | null;
        };
        Insert: {
          at?: string;
          id?: string;
          ip_hash?: string | null;
          kind: string;
          member_id: string;
          user_agent?: string | null;
        };
        Update: {
          at?: string;
          id?: string;
          ip_hash?: string | null;
          kind?: string;
          member_id?: string;
          user_agent?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "session_events_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "session_events_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      stage_presets: {
        Row: {
          archived_at: string | null;
          created_at: string;
          created_by: string | null;
          deleted_at: string | null;
          deleted_by: string | null;
          id: string;
          name: string;
          org_id: string;
          stages: string[];
          updated_at: string;
        };
        Insert: {
          archived_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          deleted_at?: string | null;
          deleted_by?: string | null;
          id?: string;
          name: string;
          org_id?: string;
          stages: string[];
          updated_at?: string;
        };
        Update: {
          archived_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          deleted_at?: string | null;
          deleted_by?: string | null;
          id?: string;
          name?: string;
          org_id?: string;
          stages?: string[];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "stage_presets_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stage_presets_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stage_presets_deleted_by_fkey";
            columns: ["deleted_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stage_presets_deleted_by_fkey";
            columns: ["deleted_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stage_presets_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      task_assignees: {
        Row: {
          acknowledged_at: string | null;
          acknowledged_by: string | null;
          assigned_at: string;
          assigned_by: string | null;
          is_primary: boolean;
          member_id: string;
          removed_at: string | null;
          task_id: string;
        };
        Insert: {
          acknowledged_at?: string | null;
          acknowledged_by?: string | null;
          assigned_at?: string;
          assigned_by?: string | null;
          is_primary?: boolean;
          member_id: string;
          removed_at?: string | null;
          task_id: string;
        };
        Update: {
          acknowledged_at?: string | null;
          acknowledged_by?: string | null;
          assigned_at?: string;
          assigned_by?: string | null;
          is_primary?: boolean;
          member_id?: string;
          removed_at?: string | null;
          task_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "task_assignees_acknowledged_by_fkey";
            columns: ["acknowledged_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "task_assignees_acknowledged_by_fkey";
            columns: ["acknowledged_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "task_assignees_assigned_by_fkey";
            columns: ["assigned_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "task_assignees_assigned_by_fkey";
            columns: ["assigned_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "task_assignees_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "task_assignees_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "task_assignees_task_id_fkey";
            columns: ["task_id"];
            isOneToOne: false;
            referencedRelation: "tasks";
            referencedColumns: ["id"];
          },
        ];
      };
      task_comments: {
        Row: {
          author_id: string;
          body: string;
          created_at: string;
          id: string;
          on_behalf_of: string | null;
          request_key: string | null;
          task_id: string;
        };
        Insert: {
          author_id?: string;
          body: string;
          created_at?: string;
          id?: string;
          on_behalf_of?: string | null;
          request_key?: string | null;
          task_id: string;
        };
        Update: {
          author_id?: string;
          body?: string;
          created_at?: string;
          id?: string;
          on_behalf_of?: string | null;
          request_key?: string | null;
          task_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "task_comments_author_id_fkey";
            columns: ["author_id"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "task_comments_author_id_fkey";
            columns: ["author_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "task_comments_on_behalf_of_fkey";
            columns: ["on_behalf_of"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "task_comments_on_behalf_of_fkey";
            columns: ["on_behalf_of"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "task_comments_task_id_fkey";
            columns: ["task_id"];
            isOneToOne: false;
            referencedRelation: "tasks";
            referencedColumns: ["id"];
          },
        ];
      };
      task_reads: {
        Row: {
          last_read_at: string;
          member_id: string;
          task_id: string;
        };
        Insert: {
          last_read_at?: string;
          member_id: string;
          task_id: string;
        };
        Update: {
          last_read_at?: string;
          member_id?: string;
          task_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "task_reads_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "task_reads_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "task_reads_task_id_fkey";
            columns: ["task_id"];
            isOneToOne: false;
            referencedRelation: "tasks";
            referencedColumns: ["id"];
          },
        ];
      };
      task_reminder_arms: {
        Row: {
          armed_at: string;
          task_id: string;
        };
        Insert: {
          armed_at?: string;
          task_id: string;
        };
        Update: {
          armed_at?: string;
          task_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "task_reminder_arms_task_id_fkey";
            columns: ["task_id"];
            isOneToOne: true;
            referencedRelation: "tasks";
            referencedColumns: ["id"];
          },
        ];
      };
      task_reminders: {
        Row: {
          cancelled_at: string | null;
          created_at: string;
          deadline: string | null;
          escalation_level: number | null;
          fire_at: string;
          held: boolean;
          id: string;
          kind: string;
          last_before_due: boolean;
          member_id: string | null;
          offset_minutes: number | null;
          org_id: string;
          sent_at: string | null;
          task_id: string;
        };
        Insert: {
          cancelled_at?: string | null;
          created_at?: string;
          deadline?: string | null;
          escalation_level?: number | null;
          fire_at: string;
          held?: boolean;
          id?: string;
          kind: string;
          last_before_due?: boolean;
          member_id?: string | null;
          offset_minutes?: number | null;
          org_id: string;
          sent_at?: string | null;
          task_id: string;
        };
        Update: {
          cancelled_at?: string | null;
          created_at?: string;
          deadline?: string | null;
          escalation_level?: number | null;
          fire_at?: string;
          held?: boolean;
          id?: string;
          kind?: string;
          last_before_due?: boolean;
          member_id?: string | null;
          offset_minutes?: number | null;
          org_id?: string;
          sent_at?: string | null;
          task_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "task_reminders_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "task_reminders_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "task_reminders_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "task_reminders_task_id_fkey";
            columns: ["task_id"];
            isOneToOne: false;
            referencedRelation: "tasks";
            referencedColumns: ["id"];
          },
        ];
      };
      task_requests: {
        Row: {
          client_id: string | null;
          created_at: string;
          decided_at: string | null;
          decided_by: string | null;
          decision_reason: string | null;
          details: string | null;
          id: string;
          org_id: string;
          requested_by: string;
          state: Database["public"]["Enums"]["request_state"];
          task_id: string | null;
          title: string;
          updated_at: string;
        };
        Insert: {
          client_id?: string | null;
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          decision_reason?: string | null;
          details?: string | null;
          id?: string;
          org_id?: string;
          requested_by: string;
          state?: Database["public"]["Enums"]["request_state"];
          task_id?: string | null;
          title: string;
          updated_at?: string;
        };
        Update: {
          client_id?: string | null;
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          decision_reason?: string | null;
          details?: string | null;
          id?: string;
          org_id?: string;
          requested_by?: string;
          state?: Database["public"]["Enums"]["request_state"];
          task_id?: string | null;
          title?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "task_requests_client_id_fkey";
            columns: ["client_id"];
            isOneToOne: false;
            referencedRelation: "client_labels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "task_requests_client_id_fkey";
            columns: ["client_id"];
            isOneToOne: false;
            referencedRelation: "clients";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "task_requests_decided_by_fkey";
            columns: ["decided_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "task_requests_decided_by_fkey";
            columns: ["decided_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "task_requests_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "task_requests_requested_by_fkey";
            columns: ["requested_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "task_requests_requested_by_fkey";
            columns: ["requested_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "task_requests_task_id_fkey";
            columns: ["task_id"];
            isOneToOne: false;
            referencedRelation: "tasks";
            referencedColumns: ["id"];
          },
        ];
      };
      task_reviews: {
        Row: {
          at: string;
          decision: Database["public"]["Enums"]["review_decision"];
          id: string;
          reason: string | null;
          reviewer_id: string;
          step: string;
          submission_id: string | null;
          task_id: string;
        };
        Insert: {
          at?: string;
          decision: Database["public"]["Enums"]["review_decision"];
          id?: string;
          reason?: string | null;
          reviewer_id: string;
          step: string;
          submission_id?: string | null;
          task_id: string;
        };
        Update: {
          at?: string;
          decision?: Database["public"]["Enums"]["review_decision"];
          id?: string;
          reason?: string | null;
          reviewer_id?: string;
          step?: string;
          submission_id?: string | null;
          task_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "task_reviews_reviewer_id_fkey";
            columns: ["reviewer_id"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "task_reviews_reviewer_id_fkey";
            columns: ["reviewer_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "task_reviews_submission_id_fkey";
            columns: ["submission_id"];
            isOneToOne: false;
            referencedRelation: "task_submissions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "task_reviews_task_id_fkey";
            columns: ["task_id"];
            isOneToOne: false;
            referencedRelation: "tasks";
            referencedColumns: ["id"];
          },
        ];
      };
      task_stages: {
        Row: {
          created_at: string;
          done_at: string | null;
          done_by: string | null;
          id: string;
          name: string;
          on_behalf_of: string | null;
          position: string;
          task_id: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          done_at?: string | null;
          done_by?: string | null;
          id?: string;
          name: string;
          on_behalf_of?: string | null;
          position?: string;
          task_id: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          done_at?: string | null;
          done_by?: string | null;
          id?: string;
          name?: string;
          on_behalf_of?: string | null;
          position?: string;
          task_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "task_stages_done_by_fkey";
            columns: ["done_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "task_stages_done_by_fkey";
            columns: ["done_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "task_stages_on_behalf_of_fkey";
            columns: ["on_behalf_of"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "task_stages_on_behalf_of_fkey";
            columns: ["on_behalf_of"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "task_stages_task_id_fkey";
            columns: ["task_id"];
            isOneToOne: false;
            referencedRelation: "tasks";
            referencedColumns: ["id"];
          },
        ];
      };
      task_submissions: {
        Row: {
          at: string;
          id: string;
          judged_at: string | null;
          note: string | null;
          on_behalf_of: string | null;
          submitted_by: string;
          task_id: string;
          version: number;
        };
        Insert: {
          at?: string;
          id?: string;
          judged_at?: string | null;
          note?: string | null;
          on_behalf_of?: string | null;
          submitted_by: string;
          task_id: string;
          version: number;
        };
        Update: {
          at?: string;
          id?: string;
          judged_at?: string | null;
          note?: string | null;
          on_behalf_of?: string | null;
          submitted_by?: string;
          task_id?: string;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "task_submissions_on_behalf_of_fkey";
            columns: ["on_behalf_of"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "task_submissions_on_behalf_of_fkey";
            columns: ["on_behalf_of"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "task_submissions_submitted_by_fkey";
            columns: ["submitted_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "task_submissions_submitted_by_fkey";
            columns: ["submitted_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "task_submissions_task_id_fkey";
            columns: ["task_id"];
            isOneToOne: false;
            referencedRelation: "tasks";
            referencedColumns: ["id"];
          },
        ];
      };
      task_templates: {
        Row: {
          archived_at: string | null;
          created_at: string;
          created_by: string;
          default_priority: Database["public"]["Enums"]["priority"];
          deleted_at: string | null;
          deleted_by: string | null;
          description: string | null;
          field_defaults: Json;
          id: string;
          name: string;
          org_id: string;
          reminder_rules: Json;
          stages: string[];
          task_type_id: string;
          updated_at: string;
        };
        Insert: {
          archived_at?: string | null;
          created_at?: string;
          created_by?: string;
          default_priority?: Database["public"]["Enums"]["priority"];
          deleted_at?: string | null;
          deleted_by?: string | null;
          description?: string | null;
          field_defaults?: Json;
          id?: string;
          name: string;
          org_id?: string;
          reminder_rules?: Json;
          stages?: string[];
          task_type_id: string;
          updated_at?: string;
        };
        Update: {
          archived_at?: string | null;
          created_at?: string;
          created_by?: string;
          default_priority?: Database["public"]["Enums"]["priority"];
          deleted_at?: string | null;
          deleted_by?: string | null;
          description?: string | null;
          field_defaults?: Json;
          id?: string;
          name?: string;
          org_id?: string;
          reminder_rules?: Json;
          stages?: string[];
          task_type_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "task_templates_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "task_templates_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "task_templates_deleted_by_fkey";
            columns: ["deleted_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "task_templates_deleted_by_fkey";
            columns: ["deleted_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "task_templates_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "task_templates_task_type_id_fkey";
            columns: ["task_type_id"];
            isOneToOne: false;
            referencedRelation: "task_types";
            referencedColumns: ["id"];
          },
        ];
      };
      task_types: {
        Row: {
          archived_at: string | null;
          color: string | null;
          created_at: string;
          default_reminders: Json;
          has_handin: boolean;
          has_location: boolean;
          icon: string | null;
          id: string;
          is_system: boolean;
          kind: Database["public"]["Enums"]["task_type_kind"];
          name: string;
          org_id: string;
          position: string;
          shows_on_calendar: boolean;
          updated_at: string;
        };
        Insert: {
          archived_at?: string | null;
          color?: string | null;
          created_at?: string;
          default_reminders?: Json;
          has_handin?: boolean;
          has_location?: boolean;
          icon?: string | null;
          id?: string;
          is_system?: boolean;
          kind?: Database["public"]["Enums"]["task_type_kind"];
          name: string;
          org_id?: string;
          position?: string;
          shows_on_calendar?: boolean;
          updated_at?: string;
        };
        Update: {
          archived_at?: string | null;
          color?: string | null;
          created_at?: string;
          default_reminders?: Json;
          has_handin?: boolean;
          has_location?: boolean;
          icon?: string | null;
          id?: string;
          is_system?: boolean;
          kind?: Database["public"]["Enums"]["task_type_kind"];
          name?: string;
          org_id?: string;
          position?: string;
          shows_on_calendar?: boolean;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "task_types_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      task_warnings: {
        Row: {
          at: string;
          details: Json;
          id: string;
          kind: string;
          member_id: string;
          overridden_by: string;
          task_id: string;
        };
        Insert: {
          at?: string;
          details?: Json;
          id?: string;
          kind: string;
          member_id: string;
          overridden_by: string;
          task_id: string;
        };
        Update: {
          at?: string;
          details?: Json;
          id?: string;
          kind?: string;
          member_id?: string;
          overridden_by?: string;
          task_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "task_warnings_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "task_warnings_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "task_warnings_overridden_by_fkey";
            columns: ["overridden_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "task_warnings_overridden_by_fkey";
            columns: ["overridden_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "task_warnings_task_id_fkey";
            columns: ["task_id"];
            isOneToOne: false;
            referencedRelation: "tasks";
            referencedColumns: ["id"];
          },
        ];
      };
      tasks: {
        Row: {
          admin_approved_at: string | null;
          admin_step: Database["public"]["Enums"]["admin_step"];
          approving_admin_id: string | null;
          archived_at: string | null;
          cancelled_at: string | null;
          cancelled_reason: string | null;
          client_id: string | null;
          completed_at: string | null;
          copying_since: string | null;
          created_at: string;
          created_by: string;
          custom_fields: Json;
          description: string | null;
          due_at: string;
          event_date: string | null;
          event_end_at: string | null;
          event_start_at: string | null;
          held_at: string | null;
          held_by: string | null;
          hold_reason: string | null;
          id: string;
          late_reason: string | null;
          location: string | null;
          org_id: string;
          primary_owner_id: string;
          priority: Database["public"]["Enums"]["priority"];
          purpose: string | null;
          reminder_rules: Json;
          resumed_at: string | null;
          search: unknown;
          state: Database["public"]["Enums"]["task_state"];
          submitted_at: string | null;
          submitted_by: string | null;
          submitted_on_behalf_of: string | null;
          task_type_id: string;
          template_id: string | null;
          title: string;
          updated_at: string;
        };
        Insert: {
          admin_approved_at?: string | null;
          admin_step?: Database["public"]["Enums"]["admin_step"];
          approving_admin_id?: string | null;
          archived_at?: string | null;
          cancelled_at?: string | null;
          cancelled_reason?: string | null;
          client_id?: string | null;
          completed_at?: string | null;
          copying_since?: string | null;
          created_at?: string;
          created_by: string;
          custom_fields?: Json;
          description?: string | null;
          due_at: string;
          event_date?: string | null;
          event_end_at?: string | null;
          event_start_at?: string | null;
          held_at?: string | null;
          held_by?: string | null;
          hold_reason?: string | null;
          id?: string;
          late_reason?: string | null;
          location?: string | null;
          org_id?: string;
          primary_owner_id: string;
          priority?: Database["public"]["Enums"]["priority"];
          purpose?: string | null;
          reminder_rules?: Json;
          resumed_at?: string | null;
          search?: unknown;
          state?: Database["public"]["Enums"]["task_state"];
          submitted_at?: string | null;
          submitted_by?: string | null;
          submitted_on_behalf_of?: string | null;
          task_type_id: string;
          template_id?: string | null;
          title: string;
          updated_at?: string;
        };
        Update: {
          admin_approved_at?: string | null;
          admin_step?: Database["public"]["Enums"]["admin_step"];
          approving_admin_id?: string | null;
          archived_at?: string | null;
          cancelled_at?: string | null;
          cancelled_reason?: string | null;
          client_id?: string | null;
          completed_at?: string | null;
          copying_since?: string | null;
          created_at?: string;
          created_by?: string;
          custom_fields?: Json;
          description?: string | null;
          due_at?: string;
          event_date?: string | null;
          event_end_at?: string | null;
          event_start_at?: string | null;
          held_at?: string | null;
          held_by?: string | null;
          hold_reason?: string | null;
          id?: string;
          late_reason?: string | null;
          location?: string | null;
          org_id?: string;
          primary_owner_id?: string;
          priority?: Database["public"]["Enums"]["priority"];
          purpose?: string | null;
          reminder_rules?: Json;
          resumed_at?: string | null;
          search?: unknown;
          state?: Database["public"]["Enums"]["task_state"];
          submitted_at?: string | null;
          submitted_by?: string | null;
          submitted_on_behalf_of?: string | null;
          task_type_id?: string;
          template_id?: string | null;
          title?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tasks_approving_admin_id_fkey";
            columns: ["approving_admin_id"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tasks_approving_admin_id_fkey";
            columns: ["approving_admin_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tasks_client_id_fkey";
            columns: ["client_id"];
            isOneToOne: false;
            referencedRelation: "client_labels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tasks_client_id_fkey";
            columns: ["client_id"];
            isOneToOne: false;
            referencedRelation: "clients";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tasks_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tasks_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tasks_held_by_fkey";
            columns: ["held_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tasks_held_by_fkey";
            columns: ["held_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tasks_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tasks_primary_owner_id_fkey";
            columns: ["primary_owner_id"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tasks_primary_owner_id_fkey";
            columns: ["primary_owner_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tasks_submitted_by_fkey";
            columns: ["submitted_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tasks_submitted_by_fkey";
            columns: ["submitted_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tasks_submitted_on_behalf_of_fkey";
            columns: ["submitted_on_behalf_of"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tasks_submitted_on_behalf_of_fkey";
            columns: ["submitted_on_behalf_of"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tasks_task_type_id_fkey";
            columns: ["task_type_id"];
            isOneToOne: false;
            referencedRelation: "task_types";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tasks_template_id_fkey";
            columns: ["template_id"];
            isOneToOne: false;
            referencedRelation: "task_templates";
            referencedColumns: ["id"];
          },
        ];
      };
      upload_alerts: {
        Row: {
          answers: string;
          file_id: string | null;
          id: string;
          kind: string;
          link_id: string;
          org_id: string;
          recipient_id: string | null;
          sent_at: string;
          uploader_id: string | null;
        };
        Insert: {
          answers: string;
          file_id?: string | null;
          id?: string;
          kind: string;
          link_id: string;
          org_id: string;
          recipient_id?: string | null;
          sent_at?: string;
          uploader_id?: string | null;
        };
        Update: {
          answers?: string;
          file_id?: string | null;
          id?: string;
          kind?: string;
          link_id?: string;
          org_id?: string;
          recipient_id?: string | null;
          sent_at?: string;
          uploader_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "upload_alerts_file_id_fkey";
            columns: ["file_id"];
            isOneToOne: false;
            referencedRelation: "upload_files";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "upload_alerts_link_id_fkey";
            columns: ["link_id"];
            isOneToOne: false;
            referencedRelation: "upload_links";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "upload_alerts_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "upload_alerts_recipient_id_fkey";
            columns: ["recipient_id"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "upload_alerts_recipient_id_fkey";
            columns: ["recipient_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "upload_alerts_uploader_id_fkey";
            columns: ["uploader_id"];
            isOneToOne: false;
            referencedRelation: "upload_uploaders";
            referencedColumns: ["id"];
          },
        ];
      };
      upload_files: {
        Row: {
          account_sub: string;
          after_stop: boolean;
          bytes_at_google: number;
          bytes_reported: number;
          check_kind: string | null;
          created_at: string;
          done_at: string | null;
          drive_checked_at: string | null;
          drive_file_id: string | null;
          drive_parent_id: string | null;
          failed_reason: string | null;
          google_checked_at: string | null;
          id: string;
          ip: unknown;
          last_moved_at: string | null;
          link_id: string;
          md5_drive: string | null;
          md5_page: string | null;
          mime_hint: string | null;
          missing_seen_at: string | null;
          name: string;
          org_id: string;
          relative_path: string;
          session_opened_at: string | null;
          session_uri_encrypted: string | null;
          size_bytes: number;
          state: string;
          submission_id: string | null;
          task_id: string;
          updated_at: string;
          uploader_id: string;
          user_agent: string | null;
          version: number | null;
        };
        Insert: {
          account_sub: string;
          after_stop?: boolean;
          bytes_at_google?: number;
          bytes_reported?: number;
          check_kind?: string | null;
          created_at?: string;
          done_at?: string | null;
          drive_checked_at?: string | null;
          drive_file_id?: string | null;
          drive_parent_id?: string | null;
          failed_reason?: string | null;
          google_checked_at?: string | null;
          id?: string;
          ip?: unknown;
          last_moved_at?: string | null;
          link_id: string;
          md5_drive?: string | null;
          md5_page?: string | null;
          mime_hint?: string | null;
          missing_seen_at?: string | null;
          name: string;
          org_id: string;
          relative_path?: string;
          session_opened_at?: string | null;
          session_uri_encrypted?: string | null;
          size_bytes: number;
          state: string;
          submission_id?: string | null;
          task_id: string;
          updated_at?: string;
          uploader_id: string;
          user_agent?: string | null;
          version?: number | null;
        };
        Update: {
          account_sub?: string;
          after_stop?: boolean;
          bytes_at_google?: number;
          bytes_reported?: number;
          check_kind?: string | null;
          created_at?: string;
          done_at?: string | null;
          drive_checked_at?: string | null;
          drive_file_id?: string | null;
          drive_parent_id?: string | null;
          failed_reason?: string | null;
          google_checked_at?: string | null;
          id?: string;
          ip?: unknown;
          last_moved_at?: string | null;
          link_id?: string;
          md5_drive?: string | null;
          md5_page?: string | null;
          mime_hint?: string | null;
          missing_seen_at?: string | null;
          name?: string;
          org_id?: string;
          relative_path?: string;
          session_opened_at?: string | null;
          session_uri_encrypted?: string | null;
          size_bytes?: number;
          state?: string;
          submission_id?: string | null;
          task_id?: string;
          updated_at?: string;
          uploader_id?: string;
          user_agent?: string | null;
          version?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "upload_files_link_id_fkey";
            columns: ["link_id"];
            isOneToOne: false;
            referencedRelation: "upload_links";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "upload_files_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "upload_files_submission_id_fkey";
            columns: ["submission_id"];
            isOneToOne: false;
            referencedRelation: "task_submissions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "upload_files_task_id_fkey";
            columns: ["task_id"];
            isOneToOne: false;
            referencedRelation: "tasks";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "upload_files_uploader_id_fkey";
            columns: ["uploader_id"];
            isOneToOne: false;
            referencedRelation: "upload_uploaders";
            referencedColumns: ["id"];
          },
        ];
      };
      upload_folders: {
        Row: {
          account_sub: string;
          created_at: string;
          drive_folder_id: string;
          id: string;
          org_id: string;
          relative_path: string;
          uploader_id: string;
        };
        Insert: {
          account_sub: string;
          created_at?: string;
          drive_folder_id: string;
          id?: string;
          org_id: string;
          relative_path?: string;
          uploader_id: string;
        };
        Update: {
          account_sub?: string;
          created_at?: string;
          drive_folder_id?: string;
          id?: string;
          org_id?: string;
          relative_path?: string;
          uploader_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "upload_folders_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "upload_folders_uploader_id_fkey";
            columns: ["uploader_id"];
            isOneToOne: false;
            referencedRelation: "upload_uploaders";
            referencedColumns: ["id"];
          },
        ];
      };
      upload_links: {
        Row: {
          created_at: string;
          created_by: string;
          files_received_at: string | null;
          files_received_by: string | null;
          id: string;
          key_version: number;
          org_id: string;
          pause_step: number;
          paused_day: string | null;
          paused_until: string | null;
          renewed_from_id: string | null;
          stop_reason: string | null;
          stopped_at: string | null;
          stopped_by: string | null;
          task_id: string;
          token_hash: string | null;
          token_salt: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          created_by: string;
          files_received_at?: string | null;
          files_received_by?: string | null;
          id?: string;
          key_version?: number;
          org_id: string;
          pause_step?: number;
          paused_day?: string | null;
          paused_until?: string | null;
          renewed_from_id?: string | null;
          stop_reason?: string | null;
          stopped_at?: string | null;
          stopped_by?: string | null;
          task_id: string;
          token_hash?: string | null;
          token_salt: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string;
          files_received_at?: string | null;
          files_received_by?: string | null;
          id?: string;
          key_version?: number;
          org_id?: string;
          pause_step?: number;
          paused_day?: string | null;
          paused_until?: string | null;
          renewed_from_id?: string | null;
          stop_reason?: string | null;
          stopped_at?: string | null;
          stopped_by?: string | null;
          task_id?: string;
          token_hash?: string | null;
          token_salt?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "upload_links_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "upload_links_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "upload_links_files_received_by_fkey";
            columns: ["files_received_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "upload_links_files_received_by_fkey";
            columns: ["files_received_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "upload_links_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "upload_links_renewed_from_id_fkey";
            columns: ["renewed_from_id"];
            isOneToOne: false;
            referencedRelation: "upload_links";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "upload_links_stopped_by_fkey";
            columns: ["stopped_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "upload_links_stopped_by_fkey";
            columns: ["stopped_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "upload_links_task_id_fkey";
            columns: ["task_id"];
            isOneToOne: false;
            referencedRelation: "tasks";
            referencedColumns: ["id"];
          },
        ];
      };
      upload_rate_hits: {
        Row: {
          blocked_until: string | null;
          bucket: string;
          hits: number;
          key_hash: string;
          window_start: string;
        };
        Insert: {
          blocked_until?: string | null;
          bucket: string;
          hits?: number;
          key_hash: string;
          window_start: string;
        };
        Update: {
          blocked_until?: string | null;
          bucket?: string;
          hits?: number;
          key_hash?: string;
          window_start?: string;
        };
        Relationships: [];
      };
      upload_uploaders: {
        Row: {
          created_at: string;
          declared_at: string | null;
          declared_files: number | null;
          device_key_hash: string | null;
          device_label: string | null;
          first_file_at: string | null;
          folder_name: string;
          hidden_skipped: number | null;
          id: string;
          ip: unknown;
          last_activity_at: string;
          link_id: string;
          matched_member_id: string | null;
          name: string;
          name_key: string;
          network_erased_at: string | null;
          on_task: boolean;
          org_id: string;
          said_done_at: string | null;
          task_id: string;
          user_agent: string | null;
        };
        Insert: {
          created_at?: string;
          declared_at?: string | null;
          declared_files?: number | null;
          device_key_hash?: string | null;
          device_label?: string | null;
          first_file_at?: string | null;
          folder_name: string;
          hidden_skipped?: number | null;
          id?: string;
          ip?: unknown;
          last_activity_at?: string;
          link_id: string;
          matched_member_id?: string | null;
          name: string;
          name_key: string;
          network_erased_at?: string | null;
          on_task?: boolean;
          org_id: string;
          said_done_at?: string | null;
          task_id: string;
          user_agent?: string | null;
        };
        Update: {
          created_at?: string;
          declared_at?: string | null;
          declared_files?: number | null;
          device_key_hash?: string | null;
          device_label?: string | null;
          first_file_at?: string | null;
          folder_name?: string;
          hidden_skipped?: number | null;
          id?: string;
          ip?: unknown;
          last_activity_at?: string;
          link_id?: string;
          matched_member_id?: string | null;
          name?: string;
          name_key?: string;
          network_erased_at?: string | null;
          on_task?: boolean;
          org_id?: string;
          said_done_at?: string | null;
          task_id?: string;
          user_agent?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "upload_uploaders_link_id_fkey";
            columns: ["link_id"];
            isOneToOne: false;
            referencedRelation: "upload_links";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "upload_uploaders_matched_member_id_fkey";
            columns: ["matched_member_id"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "upload_uploaders_matched_member_id_fkey";
            columns: ["matched_member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "upload_uploaders_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "upload_uploaders_task_id_fkey";
            columns: ["task_id"];
            isOneToOne: false;
            referencedRelation: "tasks";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      client_labels: {
        Row: {
          brand_notes: string | null;
          colors: Json | null;
          fonts: Json | null;
          id: string | null;
          logo_file_id: string | null;
          name: string | null;
          state: Database["public"]["Enums"]["client_state"] | null;
          tone_of_voice: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "client_brand_logo_file_id_fkey";
            columns: ["logo_file_id"];
            isOneToOne: false;
            referencedRelation: "files";
            referencedColumns: ["id"];
          },
        ];
      };
      coordinated_freelancers: {
        Row: {
          coordinator_id: string | null;
          created_at: string | null;
          from_at: string | null;
          id: string | null;
          member_id: string | null;
          set_by: string | null;
          to_at: string | null;
        };
        Insert: {
          coordinator_id?: string | null;
          created_at?: string | null;
          from_at?: string | null;
          id?: string | null;
          member_id?: string | null;
          set_by?: string | null;
          to_at?: string | null;
        };
        Update: {
          coordinator_id?: string | null;
          created_at?: string | null;
          from_at?: string | null;
          id?: string | null;
          member_id?: string | null;
          set_by?: string | null;
          to_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "member_coordinators_coordinator_id_fkey";
            columns: ["coordinator_id"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "member_coordinators_coordinator_id_fkey";
            columns: ["coordinator_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "member_coordinators_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "member_coordinators_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "member_coordinators_set_by_fkey";
            columns: ["set_by"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "member_coordinators_set_by_fkey";
            columns: ["set_by"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      freelancer_coordinators: {
        Row: {
          coordinator_id: string | null;
          from_at: string | null;
          member_id: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "member_coordinators_coordinator_id_fkey";
            columns: ["coordinator_id"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "member_coordinators_coordinator_id_fkey";
            columns: ["coordinator_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "member_coordinators_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "member_directory";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "member_coordinators_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      item_values_v: {
        Row: {
          achieved: boolean | null;
          client_id: string | null;
          closed_not_achieved: boolean | null;
          cycle_id: string | null;
          in_potential: boolean | null;
          item_id: string | null;
          kind: string | null;
          leaf_approved_at: string | null;
          leaf_item_id: string | null;
          leaf_state: Database["public"]["Enums"]["item_state"] | null;
          method: string | null;
          month: string | null;
          org_id: string | null;
          position: string | null;
          project_id: string | null;
          title: string | null;
          value: number | null;
        };
        Relationships: [];
      };
      member_directory: {
        Row: {
          avatar_file_id: string | null;
          created_at: string | null;
          engagement: Database["public"]["Enums"]["engagement"] | null;
          full_name: string | null;
          id: string | null;
          job_title_id: string | null;
          org_id: string | null;
          phone: string | null;
          role: Database["public"]["Enums"]["member_role"] | null;
          status: Database["public"]["Enums"]["member_status"] | null;
        };
        Insert: {
          avatar_file_id?: string | null;
          created_at?: string | null;
          engagement?: Database["public"]["Enums"]["engagement"] | null;
          full_name?: string | null;
          id?: string | null;
          job_title_id?: string | null;
          org_id?: string | null;
          phone?: never;
          role?: Database["public"]["Enums"]["member_role"] | null;
          status?: Database["public"]["Enums"]["member_status"] | null;
        };
        Update: {
          avatar_file_id?: string | null;
          created_at?: string | null;
          engagement?: Database["public"]["Enums"]["engagement"] | null;
          full_name?: string | null;
          id?: string | null;
          job_title_id?: string | null;
          org_id?: string | null;
          phone?: never;
          role?: Database["public"]["Enums"]["member_role"] | null;
          status?: Database["public"]["Enums"]["member_status"] | null;
        };
        Relationships: [
          {
            foreignKeyName: "members_avatar_file_id_fkey";
            columns: ["avatar_file_id"];
            isOneToOne: false;
            referencedRelation: "files";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "members_job_title_id_fkey";
            columns: ["job_title_id"];
            isOneToOne: false;
            referencedRelation: "list_items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "members_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      revenue_advances_v: {
        Row: {
          advance_id: string | null;
          amount: number | null;
          client_id: string | null;
          event: string | null;
          month: string | null;
          note: string | null;
          on_date: string | null;
          org_id: string | null;
          project_id: string | null;
          returned: boolean | null;
        };
        Relationships: [];
      };
      revenue_by_client_month_v: {
        Row: {
          achieved: number | null;
          achieved_calculated: number | null;
          billing_category: Database["public"]["Enums"]["billing_category"] | null;
          client_id: string | null;
          closed_not_achieved: number | null;
          line_count: number | null;
          month: string | null;
          no_amount_count: number | null;
          not_priced_count: number | null;
          org_id: string | null;
          potential: number | null;
          remaining: number | null;
        };
        Relationships: [];
      };
      revenue_by_cycle_v: {
        Row: {
          achieved: number | null;
          achieved_calculated: number | null;
          added_count: number | null;
          added_value: number | null;
          amount: number | null;
          billed_on: string | null;
          billing_category: Database["public"]["Enums"]["billing_category"] | null;
          billing_note: string | null;
          billing_status: Database["public"]["Enums"]["billing_status"] | null;
          client_id: string | null;
          closed_not_achieved: number | null;
          cycle_id: string | null;
          done_count: number | null;
          held: boolean | null;
          label: string | null;
          month: string | null;
          not_priced_count: number | null;
          org_id: string | null;
          override_id: string | null;
          period_end: string | null;
          period_start: string | null;
          plan_count: number | null;
          potential: number | null;
          project_id: string | null;
          remaining: number | null;
        };
        Relationships: [];
      };
      revenue_project_lines_v: {
        Row: {
          achieved: number | null;
          achieved_calculated: number | null;
          advances_kept: number | null;
          advances_returned: number | null;
          amount: number | null;
          billed_on: string | null;
          billing_category: Database["public"]["Enums"]["billing_category"] | null;
          billing_note: string | null;
          billing_status: Database["public"]["Enums"]["billing_status"] | null;
          client_id: string | null;
          closed_not_achieved: number | null;
          cycle_id: string | null;
          delivery_date: string | null;
          held: boolean | null;
          month: string | null;
          name: string | null;
          org_id: string | null;
          override_id: string | null;
          potential: number | null;
          project_id: string | null;
          ready_to_complete: boolean | null;
          state: Database["public"]["Enums"]["project_state"] | null;
          was_due: boolean | null;
        };
        Relationships: [
          {
            foreignKeyName: "projects_client_id_fkey";
            columns: ["client_id"];
            isOneToOne: false;
            referencedRelation: "client_labels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "projects_client_id_fkey";
            columns: ["client_id"];
            isOneToOne: false;
            referencedRelation: "clients";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "projects_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Functions: {
      access_refusal_note: { Args: never; Returns: undefined };
      access_refusals_daily: { Args: { p_now: string }; Returns: number };
      advance_record: {
        Args: {
          amount: number;
          note: string;
          project_id: string;
          received_on: string;
        };
        Returns: string;
      };
      advance_return: {
        Args: { advance_id: string; note: string; returned_on: string };
        Returns: boolean;
      };
      app_open_report: {
        Args: { is_standalone: boolean; platform: string };
        Returns: boolean;
      };
      app_speed: {
        Args: never;
        Returns: {
          before_ms: number;
          days: number[];
          now_ms: number;
          screen: string;
          since: string;
        }[];
      };
      app_speed_add: {
        Args: { p_times: Json; p_version: string };
        Returns: undefined;
      };
      app_speed_add_laptop: {
        Args: { p_times: Json; p_version: string };
        Returns: undefined;
      };
      app_speed_devices: {
        Args: never;
        Returns: {
          before_ms: number;
          days: number[];
          laptop: boolean;
          now_ms: number;
          screen: string;
          since: string;
        }[];
      };
      app_speed_recent: {
        Args: never;
        Returns: {
          before_ms: number;
          days: number[];
          now_ms: number;
          screen: string;
          since: string;
        }[];
      };
      attendance_ask_leave_early: { Args: { reason: string }; Returns: string };
      attendance_board_today: { Args: never; Returns: Json };
      attendance_choose_leave_today: {
        Args: {
          choice: Database["public"]["Enums"]["attendance_choice"];
          half?: string;
          reason?: string;
        };
        Returns: Database["public"]["Enums"]["attendance_state"];
      };
      attendance_clear_late: {
        Args: { day_id: string; undo?: boolean };
        Returns: undefined;
      };
      attendance_decide: {
        Args: {
          comp_half?: string;
          day_id: string;
          decision: string;
          half?: string;
          reason?: string;
          status?: Database["public"]["Enums"]["day_status"];
        };
        Returns: Database["public"]["Enums"]["attendance_state"];
      };
      attendance_end_day: {
        Args: { overtime_minutes?: number; overtime_note?: string };
        Returns: {
          day_id: string;
          note_id: string;
          work_date: string;
        }[];
      };
      attendance_end_not_recorded_yesterday: {
        Args: never;
        Returns: {
          day_id: string;
          end_not_recorded: boolean;
          ended_at: string;
          final_status: Database["public"]["Enums"]["day_status"];
          full_name: string;
          is_day_off: boolean;
          job_title: string;
          leave_type: Database["public"]["Enums"]["leave_type"];
          member_id: string;
          on_leave: boolean;
          overtime_flag: boolean;
          proposed_by_system: boolean;
          started: boolean;
          started_at: string;
          state: Database["public"]["Enums"]["attendance_state"];
          submitted_choice: Database["public"]["Enums"]["attendance_choice"];
        }[];
      };
      attendance_flag_overtime: {
        Args: { day_id: string; reason?: string };
        Returns: boolean;
      };
      attendance_flag_overtime_today: {
        Args: { reason?: string };
        Returns: string;
      };
      attendance_hours_today: {
        Args: never;
        Returns: {
          early_leave_id: string;
          early_leave_reason: string;
          early_leave_requested_at: string;
          early_leave_state: string;
          end_at: string;
          end_source: string;
          ended_after_end: boolean;
          ended_at: string;
          full_name: string;
          late_minutes: number;
          late_reason: string;
          left_early: boolean;
          member_id: string;
          rules_on: boolean;
          started_at: string;
          stay_until: string;
        }[];
      };
      attendance_late_reason: { Args: { reason: string }; Returns: string };
      attendance_note_offline_try: {
        Args: { phone_now: string; tried_at: string };
        Returns: boolean;
      };
      attendance_own_hours: {
        Args: never;
        Returns: {
          can_end_now: boolean;
          early_applies: boolean;
          early_leave_end_from: string;
          early_leave_id: string;
          early_leave_reason: string;
          early_leave_requested_at: string;
          early_leave_state: string;
          end_at: string;
          end_source: string;
          half: string;
          late_after: string;
          late_applies: boolean;
          late_minutes: number;
          late_reason: string;
          late_reason_suggestion: string;
          rules_on: boolean;
          start_at: string;
          stay_until: string;
          work_date: string;
        }[];
      };
      attendance_own_today: {
        Args: never;
        Returns: {
          attendance_started: boolean;
          covering_leave_type: Database["public"]["Enums"]["leave_type"];
          day_id: string;
          decided_by_system: boolean;
          decision_reason: string;
          end_not_recorded: boolean;
          ended_at: string;
          final_status: Database["public"]["Enums"]["day_status"];
          is_day_off: boolean;
          is_working_day: boolean;
          leave_type: Database["public"]["Enums"]["leave_type"];
          overtime_flag: boolean;
          overtime_reason: string;
          proposed_by_system: boolean;
          started_at: string;
          state: Database["public"]["Enums"]["attendance_state"];
          submitted_choice: Database["public"]["Enums"]["attendance_choice"];
          work_date: string;
          worked_on_leave: boolean;
          yesterday_open_day_id: string;
          yesterday_started_at: string;
        }[];
      };
      attendance_start_day: { Args: never; Returns: string };
      attendance_stay_plan_clear: {
        Args: { plan_id: string };
        Returns: undefined;
      };
      attendance_stay_plan_move: {
        Args: { plan_id: string; until: string; work_date: string };
        Returns: string;
      };
      attendance_stay_plan_set: {
        Args: { member_id: string; until: string; work_date: string };
        Returns: string;
      };
      attendance_stay_plans_ahead: {
        Args: { member_id: string };
        Returns: {
          id: string;
          not_used: string;
          until: string;
          work_date: string;
        }[];
      };
      attendance_stay_until: {
        Args: { member_id: string; until: string };
        Returns: string;
      };
      attendance_submit: {
        Args: {
          choice: Database["public"]["Enums"]["attendance_choice"];
          for_date?: string;
          half?: string;
          reason?: string;
        };
        Returns: Database["public"]["Enums"]["attendance_state"];
      };
      attendance_today_detail: {
        Args: never;
        Returns: {
          day_id: string;
          end_not_recorded: boolean;
          ended_at: string;
          final_status: Database["public"]["Enums"]["day_status"];
          full_name: string;
          is_day_off: boolean;
          job_title: string;
          leave_type: Database["public"]["Enums"]["leave_type"];
          member_id: string;
          on_leave: boolean;
          overtime_flag: boolean;
          proposed_by_system: boolean;
          started: boolean;
          started_at: string;
          state: Database["public"]["Enums"]["attendance_state"];
          submitted_choice: Database["public"]["Enums"]["attendance_choice"];
        }[];
      };
      billing_mark: {
        Args: {
          billed: boolean;
          billed_on: string;
          cycle_ids: string[];
          note: string;
        };
        Returns: number;
      };
      billing_mark_unbilled: {
        Args: { billed_on: string; cycle_ids: string[] };
        Returns: number;
      };
      billing_set_cycle_amount: {
        Args: { amount: number; cycle_id: string };
        Returns: boolean;
      };
      billing_set_project: {
        Args: {
          amount: number;
          category: Database["public"]["Enums"]["billing_category"];
          project_id: string;
          set_amount: boolean;
        };
        Returns: boolean;
      };
      bootstrap_owner: {
        Args: {
          email: string;
          full_name: string;
          org_name: string;
          user_id: string;
        };
        Returns: string;
      };
      client_activate: {
        Args: { client_id: string };
        Returns: Database["public"]["Enums"]["client_state"];
      };
      client_assign_admin: {
        Args: { admin_id: string; client_id: string };
        Returns: string;
      };
      client_close: {
        Args: { client_id: string; reason?: string };
        Returns: Database["public"]["Enums"]["client_state"];
      };
      client_contact_archive: {
        Args: { contact_id: string; next_primary_id?: string };
        Returns: undefined;
      };
      client_contact_restore: {
        Args: { contact_id: string };
        Returns: undefined;
      };
      client_contact_set_primary: {
        Args: { contact_id: string };
        Returns: undefined;
      };
      client_create: { Args: { details: Json }; Returns: string };
      client_create_once: {
        Args: { details: Json; request_key: string };
        Returns: string;
      };
      client_hand_over: {
        Args: { from_admin: string; moves: Json };
        Returns: number;
      };
      client_overview: { Args: { p_client_id: string }; Returns: Json };
      client_pause: {
        Args: { client_id: string };
        Returns: Database["public"]["Enums"]["client_state"];
      };
      client_reactivate: {
        Args: { client_id: string };
        Returns: Database["public"]["Enums"]["client_state"];
      };
      client_work_counts: {
        Args: { on_date?: string };
        Returns: {
          client_id: string;
          closed: number;
          done: number;
          late: number;
          next_planned: string;
          open_items: number;
          total: number;
        }[];
      };
      client_work_on_hold: {
        Args: { from_date?: string; to_date?: string };
        Returns: {
          client_id: string;
          deliverables: number;
          held_at: string;
          held_by: string;
          hold_reason: string;
          project_id: string;
        }[];
      };
      client_work_summary: {
        Args: { on_date?: string };
        Returns: {
          client_id: string;
          closed: number;
          done: number;
          late: number;
          next_planned: string;
          total: number;
        }[];
      };
      comp_leave_balance: {
        Args: { member_id?: string };
        Returns: {
          available_days: number;
          parts: Json;
          use_by: string;
        }[];
      };
      comp_leave_dates: {
        Args: never;
        Returns: {
          available_days: number;
          work_date: string;
        }[];
      };
      comp_leave_grant: {
        Args: {
          days: number;
          member_id: string;
          note?: string;
          request_key?: string;
          use_by?: string;
        };
        Returns: string;
      };
      comp_leave_revoke: {
        Args: { credit_id: string; reason?: string };
        Returns: undefined;
      };
      cycle_carry_decide: {
        Args: {
          close_kind?: string;
          decision: Database["public"]["Enums"]["carry_decision"];
          item_ids: string[];
          reason?: string;
        };
        Returns: Json;
      };
      cycle_keep_extras: {
        Args: { cycle_id: string; keep: boolean };
        Returns: number;
      };
      cycle_start_next: { Args: { project_id: string }; Returns: string };
      dashboard_not_noted: {
        Args: never;
        Returns: {
          member_id: string;
          task_id: string;
          waiting_since: string;
        }[];
      };
      dashboard_unreachable: {
        Args: never;
        Returns: {
          full_name: string;
          member_id: string;
          open_tasks: number;
          since: string;
          state: string;
        }[];
      };
      deliverables_behind: {
        Args: never;
        Returns: {
          admin_id: string;
          name: string;
          overdue: number;
          status: string;
        }[];
      };
      digest_daily: { Args: { p_now?: string }; Returns: number };
      digest_weekly: { Args: { p_now?: string }; Returns: number };
      drive_connect_complete:
        | {
            Args: {
              p_access_enc: string;
              p_email: string;
              p_expires_at: string;
              p_refresh_enc: string;
              p_root_folder_id: string;
              p_scopes: string[];
              p_sub: string;
            };
            Returns: string;
          }
        | {
            Args: {
              p_access_enc: string;
              p_email: string;
              p_expires_at: string;
              p_grant_ends_at: string;
              p_oauth_app: string;
              p_refresh_enc: string;
              p_root_folder_id: string;
              p_scopes: string[];
              p_sub: string;
            };
            Returns: string;
          };
      drive_disconnect: { Args: never; Returns: undefined };
      drive_folder_claim: {
        Args: {
          p_account_sub: string;
          p_key: string;
          p_now: string;
          p_org: string;
        };
        Returns: Json;
      };
      drive_folder_claim_done: {
        Args: {
          p_account_sub: string;
          p_drive_folder_id: string;
          p_key: string;
          p_now: string;
          p_org: string;
        };
        Returns: string;
      };
      drive_folder_claim_release: {
        Args: { p_account_sub: string; p_key: string; p_org: string };
        Returns: undefined;
      };
      drive_folder_find: {
        Args: {
          p_account_sub: string;
          p_client: string;
          p_kind: string;
          p_month: string;
          p_org: string;
          p_task: string;
        };
        Returns: {
          account_sub: string;
          client_id: string | null;
          created_at: string;
          drive_folder_id: string;
          id: string;
          kind: string;
          month: string | null;
          name: string;
          org_id: string;
          parent_id: string | null;
          shared_at: string | null;
          task_id: string | null;
        };
        SetofOptions: {
          from: "*";
          to: "drive_folders";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      drive_folder_mark_shared: {
        Args: { p_id: string; p_org: string };
        Returns: undefined;
      };
      drive_folder_put: {
        Args: {
          p_account_sub: string;
          p_client: string;
          p_drive_folder_id: string;
          p_kind: string;
          p_month: string;
          p_name: string;
          p_org: string;
          p_parent: string;
          p_task: string;
        };
        Returns: {
          account_sub: string;
          client_id: string | null;
          created_at: string;
          drive_folder_id: string;
          id: string;
          kind: string;
          month: string | null;
          name: string;
          org_id: string;
          parent_id: string | null;
          shared_at: string | null;
          task_id: string | null;
        };
        SetofOptions: {
          from: "*";
          to: "drive_folders";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      drive_folder_rename: {
        Args: { p_id: string; p_name: string; p_org: string };
        Returns: {
          account_sub: string;
          client_id: string | null;
          created_at: string;
          drive_folder_id: string;
          id: string;
          kind: string;
          month: string | null;
          name: string;
          org_id: string;
          parent_id: string | null;
          shared_at: string | null;
          task_id: string | null;
        };
        SetofOptions: {
          from: "*";
          to: "drive_folders";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      drive_folder_replace: {
        Args: { p_drive_folder_id: string; p_id: string; p_org: string };
        Returns: {
          account_sub: string;
          client_id: string | null;
          created_at: string;
          drive_folder_id: string;
          id: string;
          kind: string;
          month: string | null;
          name: string;
          org_id: string;
          parent_id: string | null;
          shared_at: string | null;
          task_id: string | null;
        };
        SetofOptions: {
          from: "*";
          to: "drive_folders";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      drive_ids_elsewhere: {
        Args: { p_file_id: string; p_ids: string[] };
        Returns: string[];
      };
      drive_link_asided: {
        Args: { p_items: string[]; p_lease: string; p_link_id: string };
        Returns: undefined;
      };
      drive_link_cleaned: {
        Args: {
          p_error?: string;
          p_lease: string;
          p_link_id: string;
          p_ok: boolean;
          p_there?: boolean;
        };
        Returns: undefined;
      };
      drive_link_copied: {
        Args: {
          p_copy: Json;
          p_item: string;
          p_lease: string;
          p_link_id: string;
          p_source?: Json;
        };
        Returns: string;
      };
      drive_link_fails: {
        Args: { p_lease: string; p_link_id: string; p_problem: string };
        Returns: undefined;
      };
      drive_link_folder_gone: {
        Args: { p_drive_id: string; p_lease: string; p_link_id: string };
        Returns: undefined;
      };
      drive_link_left_out: {
        Args: {
          p_link_id: string;
          p_on_behalf_of?: string;
          p_unstarted?: boolean;
        };
        Returns: undefined;
      };
      drive_link_listed: {
        Args: {
          p_done: boolean;
          p_folder: string;
          p_items: Json;
          p_lease: string;
          p_link_id: string;
          p_not_open?: number;
        };
        Returns: number;
      };
      drive_link_looked: {
        Args: { p_found: Json; p_lease: string; p_link_id: string };
        Returns: string;
      };
      drive_link_made: {
        Args: { p_items: string[]; p_lease: string; p_link_id: string };
        Returns: undefined;
      };
      drive_link_missed: {
        Args: {
          p_item: string;
          p_lease: string;
          p_link_id: string;
          p_reason: string;
        };
        Returns: string;
      };
      drive_link_next: {
        Args: {
          p_ids?: string[];
          p_lease: string;
          p_link_id: string;
          p_slots?: number;
        };
        Returns: Json;
      };
      drive_link_not_copied: {
        Args: { p_link_id: string };
        Returns: {
          kind: string;
          name: string;
          path: string;
          reason: string;
        }[];
      };
      drive_link_paste: {
        Args: {
          p_on_behalf_of?: string;
          p_source_id: string;
          p_source_key_sealed?: string;
          p_task_id: string;
        };
        Returns: string;
      };
      drive_link_placed: {
        Args: {
          p_account_sub: string;
          p_lease: string;
          p_link_id: string;
          p_parent_id: string;
        };
        Returns: string;
      };
      drive_link_put_back: {
        Args: { p_link_id: string; p_on_behalf_of?: string };
        Returns: undefined;
      };
      drive_link_release: {
        Args: { p_again?: boolean; p_lease: string; p_link_id: string };
        Returns: undefined;
      };
      drive_link_rests: {
        Args: {
          p_items: string[];
          p_lease: string;
          p_link_id: string;
          p_why: string;
        };
        Returns: string;
      };
      drive_link_retry: {
        Args: { p_link_id: string; p_on_behalf_of?: string };
        Returns: string;
      };
      drive_link_seen: {
        Args: { p_link_id: string; p_seen: string };
        Returns: boolean;
      };
      drive_link_start: {
        Args: { p_link_id: string; p_on_behalf_of?: string };
        Returns: string;
      };
      drive_link_waits: {
        Args: { p_busy?: boolean; p_lease: string; p_link_id: string };
        Returns: string;
      };
      drive_links_check_claim: {
        Args: { p_link_ids: string[] };
        Returns: {
          drive_id: string;
          link_id: string;
        }[];
      };
      drive_links_check_daily: {
        Args: { p_limit?: number; p_now: string };
        Returns: {
          drive_id: string;
          link_id: string;
          org_id: string;
        }[];
      };
      drive_links_claim: {
        Args: { p_limit?: number; p_link_id?: string };
        Returns: {
          lease: string;
          link_id: string;
          org_id: string;
        }[];
      };
      drive_mark_needs_reconnect:
        | { Args: { p_error: string; p_org: string }; Returns: boolean }
        | {
            Args: { p_error: string; p_org: string; p_read_refresh_enc: string };
            Returns: boolean;
          };
      drive_record_quota:
        | {
            Args: {
              p_org: string;
              p_read_refresh_enc: string;
              p_total: number;
              p_used: number;
            };
            Returns: number;
          }
        | {
            Args: { p_org: string; p_total: number; p_used: number };
            Returns: number;
          };
      drive_status: { Args: never; Returns: Json };
      drive_store_access_token:
        | {
            Args: { p_access_enc: string; p_expires_at: string; p_org: string };
            Returns: undefined;
          }
        | {
            Args: {
              p_access_enc: string;
              p_expires_at: string;
              p_org: string;
              p_read_refresh_enc: string;
            };
            Returns: boolean;
          };
      early_leave_decide: {
        Args: {
          decision: string;
          reason?: string;
          request_id: string;
          status?: Database["public"]["Enums"]["day_status"];
        };
        Returns: string;
      };
      early_leave_over: {
        Args: {
          request: Database["public"]["Tables"]["early_leave_requests"]["Row"];
        };
        Returns: boolean;
      };
      early_leave_settle: {
        Args: {
          comp_half?: string;
          decision: string;
          half?: string;
          reason?: string;
          request_id: string;
          status?: Database["public"]["Enums"]["day_status"];
        };
        Returns: string;
      };
      email_claim: {
        Args: { p_limit?: number; p_now?: string };
        Returns: {
          attempts: number;
          batch_id: string;
          body: string;
          delivery_id: string;
          email: string;
          escalation_level: number;
          kind: string;
          link: string;
          notification_id: string;
          payload: Json;
          recipient_id: string;
          title: string;
        }[];
      };
      email_record: {
        Args: {
          p_error?: string;
          p_id: string;
          p_now?: string;
          p_outcome: string;
        };
        Returns: number;
      };
      emails_held_back: {
        Args: never;
        Returns: {
          cap: string;
          held: number;
          yesterday: boolean;
        }[];
      };
      emails_held_today: {
        Args: never;
        Returns: {
          cap: string;
          held: number;
        }[];
      };
      eod_report_preview: { Args: { p_date: string }; Returns: Json };
      expense_claim_decide: {
        Args: { claim_id: string; decision: string; reason?: string };
        Returns: string;
      };
      expense_claim_mark_paid: {
        Args: { claim_id: string; paid_on?: string };
        Returns: string;
      };
      expense_claim_submit: {
        Args: {
          amount: number;
          category_id: string;
          expense_date: string;
          note: string;
          receipt_file_id?: string;
        };
        Returns: string;
      };
      expense_claim_submit_once: {
        Args: {
          amount: number;
          category_id: string;
          expense_date: string;
          note: string;
          receipt_file_id?: string;
          request_key: string;
        };
        Returns: string;
      };
      expense_claim_withdraw: { Args: { claim_id: string }; Returns: string };
      export_record:
        | {
            Args: {
              p_action: string;
              p_bytes: number;
              p_kind: string;
              p_mode: string;
              p_sections: string[];
            };
            Returns: string;
          }
        | {
            Args: {
              p_bytes: number;
              p_kind: string;
              p_mode: string;
              p_sections: string[];
            };
            Returns: string;
          };
      export_state: {
        Args: { p_kind: string };
        Returns: {
          last_at: string;
          suggest_full: boolean;
        }[];
      };
      extra_work_note_decide: {
        Args: {
          days?: number;
          decision: string;
          mark_day_worked?: boolean;
          note?: string;
          note_id: string;
          use_by?: string;
        };
        Returns: string;
      };
      extra_work_note_submit: {
        Args: {
          duration_minutes?: number;
          kind: string;
          note: string;
          work_date: string;
        };
        Returns: string;
      };
      file_begin: {
        Args: {
          file_id: string;
          mime: string;
          name: string;
          preview_of?: string;
          size_bytes: number;
          uploader: string;
        };
        Returns: {
          archived_at: string | null;
          created_at: string;
          id: string;
          mime: string;
          name: string;
          org_id: string;
          preview_of: string | null;
          sha256: string | null;
          size_bytes: number;
          status: string;
          storage_key: string;
          updated_at: string;
          uploaded_by: string | null;
        };
        SetofOptions: {
          from: "*";
          to: "files";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      file_cleanup_candidates: {
        Args: {
          archived_before: string;
          batch?: number;
          orphaned_before: string;
          pending_before: string;
        };
        Returns: {
          archived_at: string | null;
          created_at: string;
          id: string;
          mime: string;
          name: string;
          org_id: string;
          preview_of: string | null;
          sha256: string | null;
          size_bytes: number;
          status: string;
          storage_key: string;
          updated_at: string;
          uploaded_by: string | null;
        }[];
        SetofOptions: {
          from: "*";
          to: "files";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      file_complete: {
        Args: {
          file_id: string;
          sha256?: string;
          size_bytes: number;
          uploader: string;
        };
        Returns: string;
      };
      file_fail: { Args: { file_id: string }; Returns: string };
      file_mark_deleted: { Args: { file_id: string }; Returns: string };
      handin_cleanup_done: {
        Args: { p_error?: string; p_file_id: string; p_ok: boolean };
        Returns: undefined;
      };
      handin_cleanup_retry: {
        Args: { p_file_id: string; p_on_behalf_of?: string };
        Returns: string;
      };
      handin_counts: {
        Args: { p_submission_ids: string[] };
        Returns: {
          bytes: number;
          files: number;
          submission_id: string;
        }[];
      };
      handin_damaged_put_away: {
        Args: { p_drive_file_id: string; p_file_id: string; p_trashed: boolean };
        Returns: undefined;
      };
      handin_drive_check_claim: {
        Args: { p_file_ids: string[] };
        Returns: {
          account_sub: string;
          drive_file_id: string;
          file_id: string;
        }[];
      };
      handin_drive_check_daily: {
        Args: { p_limit?: number; p_now: string };
        Returns: {
          drive_file_id: string;
          file_id: string;
          org_id: string;
        }[];
      };
      handin_drive_seen: {
        Args: { p_file_id: string; p_seen: string };
        Returns: string;
      };
      handin_earlier_folder_find: {
        Args: { p_account_sub: string; p_task_id: string };
        Returns: string;
      };
      handin_earlier_folder_put: {
        Args: {
          p_account_sub: string;
          p_folder_id: string;
          p_replace?: boolean;
          p_task_id: string;
        };
        Returns: string;
      };
      handin_file_at_limit: { Args: { p_file_id: string }; Returns: undefined };
      handin_file_done: {
        Args: {
          p_drive_file_id: string;
          p_file_id: string;
          p_md5_drive: string;
          p_md5_page?: string;
          p_parent_id: string;
          p_size: number;
        };
        Returns: string;
      };
      handin_file_drive: {
        Args: { p_file_id: string };
        Returns: {
          account_sub: string;
          cancel_session_encrypted: string;
          cleanup: string;
          drive_file_id: string;
          drive_name: string;
          drive_parent_id: string;
          state: string;
          task_id: string;
          trashed_at: string;
          version: number;
        }[];
      };
      handin_file_failed: {
        Args: { p_file_id: string; p_reason: string };
        Returns: undefined;
      };
      handin_file_left_out: {
        Args: { p_file_id: string; p_on_behalf_of?: string };
        Returns: undefined;
      };
      handin_file_no_room: { Args: { p_file_id: string }; Returns: undefined };
      handin_file_put_back: {
        Args: { p_file_id: string; p_on_behalf_of?: string };
        Returns: undefined;
      };
      handin_file_start: {
        Args: {
          p_mime_hint?: string;
          p_name: string;
          p_on_behalf_of?: string;
          p_relative_path: string;
          p_size_bytes: number;
          p_task_id: string;
        };
        Returns: Json;
      };
      handin_folder_find: {
        Args: {
          p_account_sub: string;
          p_relative_path: string;
          p_task_id: string;
          p_version: number;
        };
        Returns: string;
      };
      handin_folder_put: {
        Args: {
          p_account_sub: string;
          p_drive_folder_id: string;
          p_relative_path: string;
          p_task_id: string;
          p_version: number;
        };
        Returns: string;
      };
      handin_folder_replace: {
        Args: {
          p_account_sub: string;
          p_drive_folder_id: string;
          p_relative_path: string;
          p_task_id: string;
          p_version: number;
        };
        Returns: string;
      };
      handin_left_out_finished: {
        Args: { p_drive_file_id: string; p_file_id: string };
        Returns: boolean;
      };
      handin_progress: {
        Args: { p_bytes: number; p_file_id: string };
        Returns: undefined;
      };
      handin_redo_claim: {
        Args: { p_task_id: string };
        Returns: {
          account_sub: string;
          drive_file_id: string;
          drive_name: string;
          drive_parent_id: string;
          file_id: string;
          name: string;
          redo_id: string;
          task_id: string;
          version: number;
        }[];
      };
      handin_redo_due: {
        Args: { p_limit?: number };
        Returns: {
          task_id: string;
        }[];
      };
      handin_redo_moved: {
        Args: { p_error?: string; p_ok: boolean; p_redo_id: string };
        Returns: undefined;
      };
      handin_session_get: {
        Args: { p_file_id: string };
        Returns: {
          account_sub: string;
          drive_parent_id: string;
          name: string;
          relative_path: string;
          session_uri_encrypted: string;
          size_bytes: number;
          state: string;
          task_id: string;
          version: number;
        }[];
      };
      handin_session_set: {
        Args: {
          p_account_sub: string;
          p_drive_parent_id: string;
          p_file_id: string;
          p_session_uri_encrypted: string;
        };
        Returns: undefined;
      };
      handin_versions: { Args: { p_task_id: string }; Returns: Json };
      holiday_delete: { Args: { holiday_id: string }; Returns: undefined };
      item_add: {
        Args: {
          custom_fields?: Json;
          cycle_id: string;
          notes?: string;
          planned_date?: string;
          title: string;
        };
        Returns: string;
      };
      item_add_grouped: {
        Args: {
          custom_fields?: Json;
          cycle_id: string;
          notes?: string;
          planned_date?: string;
          stage_groups?: Json;
          title: string;
        };
        Returns: string;
      };
      item_add_grouped_once: {
        Args: {
          custom_fields?: Json;
          cycle_id: string;
          notes?: string;
          planned_date?: string;
          request_key: string;
          stage_groups?: Json;
          title: string;
        };
        Returns: string;
      };
      item_add_once: {
        Args: {
          custom_fields?: Json;
          cycle_id: string;
          notes?: string;
          planned_date?: string;
          request_key: string;
          title: string;
        };
        Returns: string;
      };
      item_add_revision_round: { Args: { item_id: string }; Returns: string };
      item_approve: { Args: { item_ids: string[] }; Returns: Json };
      item_cancel: {
        Args: { close_kind?: string; item_id: string; reason: string };
        Returns: Database["public"]["Enums"]["item_state"];
      };
      item_last_changes: {
        Args: { item_ids: string[] };
        Returns: {
          action: string;
          actor_id: string;
          at: string;
          diff: Json;
          entity: string;
          entity_id: string;
          id: number;
          meta: Json;
        }[];
      };
      item_mark_done: {
        Args: { item_id: string };
        Returns: Database["public"]["Enums"]["item_state"];
      };
      item_mark_done_and_complete: {
        Args: { item_id: string };
        Returns: Database["public"]["Enums"]["project_state"];
      };
      item_reject: {
        Args: { item_id: string; reason: string };
        Returns: Database["public"]["Enums"]["item_state"];
      };
      item_reopen: {
        Args: { item_id: string; reason: string };
        Returns: Database["public"]["Enums"]["item_state"];
      };
      item_save_as_template: {
        Args: { item_id: string; name: string };
        Returns: string;
      };
      item_set_close_kind: {
        Args: { close_kind: string; item_id: string };
        Returns: boolean;
      };
      item_stage_add:
        | { Args: { item_id: string; name: string }; Returns: string }
        | {
            Args: { group_label: string; item_id: string; name: string };
            Returns: string;
          };
      item_stage_archive: { Args: { stage_id: string }; Returns: undefined };
      item_stage_group_add: {
        Args: { item_id: string; label: string; stages: string[] };
        Returns: undefined;
      };
      item_stage_group_archive: {
        Args: { item_id: string; label: string };
        Returns: undefined;
      };
      item_stage_group_update: {
        Args: { changes: Json; item_id: string; label: string };
        Returns: string[];
      };
      item_stage_tick: {
        Args: { done?: boolean; stage_id: string };
        Returns: boolean;
      };
      item_stage_update: {
        Args: { changes: Json; stage_id: string };
        Returns: string[];
      };
      item_stages_group: {
        Args: { item_id: string; labels: string[]; starts: string[] };
        Returns: number;
      };
      item_tick_stage: {
        Args: { done?: boolean; item_id: string; stage_id: string };
        Returns: boolean;
      };
      item_unmark_done: {
        Args: { item_id: string };
        Returns: Database["public"]["Enums"]["item_state"];
      };
      item_update: {
        Args: { changes: Json; item_id: string };
        Returns: string[];
      };
      item_value_set: {
        Args: { item_id: string; value: number };
        Returns: boolean;
      };
      items_add_stage_groups: {
        Args: { item_ids: string[]; stage_groups: Json };
        Returns: number;
      };
      items_rename: {
        Args: {
          apply?: boolean;
          item_ids: string[];
          pattern: string;
          start_at?: number;
        };
        Returns: Json;
      };
      items_set_planned_date: {
        Args: { item_ids: string[]; planned_date: string };
        Returns: number;
      };
      items_shift_planned_dates: {
        Args: { days: number; item_ids: string[] };
        Returns: number;
      };
      job_ran: { Args: { p_job: string }; Returns: undefined };
      jobs_stopped: {
        Args: never;
        Returns: {
          job: string;
          ran_at: string;
        }[];
      };
      leave_decide: {
        Args: { decision: string; reason?: string; request_id: string };
        Returns: {
          kept_dates: string[];
          state: Database["public"]["Enums"]["leave_state"];
        }[];
      };
      leave_owner_cancel: {
        Args: { reason?: string; request_id: string };
        Returns: Database["public"]["Enums"]["leave_state"];
      };
      leave_owner_edit: {
        Args: {
          comp?: boolean;
          end_date: string;
          half?: string;
          reason?: string;
          request_id: string;
          start_date: string;
          type: Database["public"]["Enums"]["leave_type"];
        };
        Returns: {
          kept_dates: string[];
          new_id: string;
        }[];
      };
      leave_request_change: {
        Args: {
          cancel?: boolean;
          end_date?: string;
          half?: string;
          reason?: string;
          request_id: string;
          start_date?: string;
          type?: Database["public"]["Enums"]["leave_type"];
        };
        Returns: string;
      };
      leave_submit: {
        Args: {
          end_date: string;
          half?: string;
          reason?: string;
          start_date: string;
          type: Database["public"]["Enums"]["leave_type"];
        };
        Returns: string;
      };
      leave_submit_comp: {
        Args: {
          half?: string;
          half_day?: boolean;
          reason?: string;
          start_date: string;
        };
        Returns: string;
      };
      leave_submit_split: {
        Args: { comp_half: string; reason?: string; work_date: string };
        Returns: string;
      };
      leave_withdraw: {
        Args: { request_id: string };
        Returns: Database["public"]["Enums"]["leave_state"];
      };
      list_item_move: {
        Args: { direction: string; item_id: string; list_key: string };
        Returns: string;
      };
      member_accept_invite: { Args: never; Returns: string };
      member_add_freelancer: {
        Args: {
          coordinator_id?: string;
          full_name: string;
          job_title_id?: string;
          phone?: string;
        };
        Returns: string;
      };
      member_availability: {
        Args: { from_date: string; member_ids?: string[]; to_date: string };
        Returns: {
          day: string;
          engagement: Database["public"]["Enums"]["engagement"];
          event_blocks: Json;
          leave: string;
          member_id: string;
          open_tasks_due: number;
          present: boolean;
        }[];
      };
      member_change_email: {
        Args: { member_id: string; new_email: string };
        Returns: string;
      };
      member_deactivate: {
        Args: { member_id: string; reason?: string };
        Returns: string;
      };
      member_invite: {
        Args: {
          email: string;
          full_name: string;
          job_title_id?: string;
          role: Database["public"]["Enums"]["member_role"];
          user_id: string;
        };
        Returns: string;
      };
      member_invite_employee: {
        Args: { email: string; member_id: string };
        Returns: string;
      };
      member_invite_refresh: { Args: { member_id: string }; Returns: string };
      member_leave: {
        Args: {
          client_moves?: Json;
          freelancer_moves?: Json;
          member_id: string;
          reason?: string;
          task_moves?: Json;
        };
        Returns: Json;
      };
      member_leave_page: {
        Args: { p_limit: number; p_member: string; p_offset: number };
        Returns: {
          created_at: string;
          credit_days: number;
          decision_reason: string;
          end_date: string;
          half: string;
          has_open_change: boolean;
          id: string;
          original_end: string;
          original_start: string;
          original_type: Database["public"]["Enums"]["leave_type"];
          pair_id: string;
          reason: string;
          requests_cancellation: boolean;
          source: string;
          start_date: string;
          state: Database["public"]["Enums"]["leave_state"];
          supersedes_id: string;
          total: number;
          type: Database["public"]["Enums"]["leave_type"];
        }[];
      };
      member_leaving: { Args: { member_id: string }; Returns: Json };
      member_next_booking: {
        Args: { after_date: string; days?: number };
        Returns: {
          all_day: boolean;
          booked_by: string;
          booked_by_name: string;
          end_at: string;
          member_id: string;
          on_date: string;
          start_at: string;
          type_id: string;
          type_name: string;
        }[];
      };
      member_people_glance: {
        Args: { after_date: string; days?: number };
        Returns: {
          all_day: boolean;
          back_on: string;
          booked_by: string;
          booked_by_name: string;
          end_at: string;
          member_id: string;
          on_date: string;
          start_at: string;
          type_id: string;
          type_name: string;
        }[];
      };
      member_reactivate: { Args: { member_id: string }; Returns: string };
      member_self_status: {
        Args: never;
        Returns: Database["public"]["Enums"]["member_status"];
      };
      member_set_coordinator: {
        Args: { coordinator_id: string; member_id: string; reason?: string };
        Returns: string;
      };
      month_close: { Args: { month: string }; Returns: number };
      month_close_line: { Args: never; Returns: Json };
      month_close_read: { Args: { month: string }; Returns: Json };
      month_close_reminder: { Args: never; Returns: Json };
      month_close_states: { Args: { last_month?: string }; Returns: Json };
      month_correct: { Args: { month: string; note: string }; Returns: number };
      month_saved_report: {
        Args: { month: string; report: string };
        Returns: Json;
      };
      month_snapshots_read: { Args: { month: string }; Returns: Json };
      month_summary: {
        Args: { member_id?: string; month: string };
        Returns: {
          absent_days: number;
          additional_leave: number;
          comp_leave_days: number;
          credits_expired: number;
          credits_granted: number;
          credits_used: number;
          days_off_worked: number;
          days_worked: number;
          full_name: string;
          half_days: number;
          id: string;
          leave_days: number;
          overtime_granted: number;
          overtime_notes: number;
          pending_days: number;
          present_days: number;
          role: Database["public"]["Enums"]["member_role"];
          status: Database["public"]["Enums"]["member_status"];
          working_days: number;
        }[];
      };
      month_summary_hours: {
        Args: { member_id?: string; month: string };
        Returns: {
          early_leaves: number;
          early_leaves_approved: number;
          half_days_afternoon: number;
          half_days_morning: number;
          id: string;
          late_days: number;
          late_minutes: number;
          left_unanswered: number;
        }[];
      };
      month_summary_v2: {
        Args: { member_id?: string; month: string };
        Returns: {
          absent_days: number;
          additional_leave: number;
          comp_leave_days: number;
          credits_expired: number;
          credits_granted: number;
          credits_used: number;
          days_off_worked: number;
          days_worked: number;
          full_name: string;
          half_days: number;
          id: string;
          leave_days: number;
          overtime_granted: number;
          overtime_notes: number;
          pending_days: number;
          present_days: number;
          role: Database["public"]["Enums"]["member_role"];
          status: Database["public"]["Enums"]["member_status"];
          working_days: number;
        }[];
      };
      morning_message_preview: { Args: never; Returns: Json };
      my_undated_deliverables: {
        Args: never;
        Returns: {
          client_id: string;
          client_name: string;
          cycle_label: string;
          item_id: string;
          project_id: string;
          project_name: string;
          since: string;
          title: string;
        }[];
      };
      notifications_inbox: {
        Args: { p_limit: number; p_offset: number; p_unread_only: boolean };
        Returns: {
          body: string;
          created_at: string;
          id: string;
          kind: string;
          link: string;
          run_kinds: string[];
          run_size: number;
          run_unread: string[];
          title: string;
          total: number;
        }[];
      };
      notifications_inbox_page: {
        Args: {
          p_before_at: string;
          p_before_id: string;
          p_limit: number;
          p_unread_only: boolean;
        };
        Returns: {
          actor_avatar_file_id: string;
          actor_id: string;
          actor_name: string;
          body: string;
          created_at: string;
          id: string;
          kind: string;
          link: string;
          more: boolean;
          one_actor: boolean;
          record: string;
          roster: string[];
          run_kinds: string[];
          run_size: number;
          run_unread: string[];
          title: string;
          waiting: boolean;
        }[];
      };
      notifications_mark_all_read: { Args: never; Returns: number };
      notifications_mark_read: {
        Args: { entity: string; entity_id: string };
        Returns: number;
      };
      notifications_remove_read: {
        Args: { p_dry_run?: boolean; p_now?: string };
        Returns: {
          deliveries: number;
          notifications: number;
        }[];
      };
      onboarding_finish: { Args: { p_via: string }; Returns: boolean };
      own_comp_leave: { Args: never; Returns: Json };
      own_leave_page: {
        Args: { p_limit: number; p_offset: number };
        Returns: {
          created_at: string;
          credit_days: number;
          decision_reason: string;
          end_date: string;
          half: string;
          has_open_change: boolean;
          id: string;
          original_end: string;
          original_start: string;
          original_type: Database["public"]["Enums"]["leave_type"];
          pair_id: string;
          reason: string;
          requests_cancellation: boolean;
          source: string;
          start_date: string;
          state: Database["public"]["Enums"]["leave_state"];
          supersedes_id: string;
          total: number;
          type: Database["public"]["Enums"]["leave_type"];
        }[];
      };
      own_week: { Args: { from_date: string; to_date: string }; Returns: Json };
      owner_digest_preview: { Args: never; Returns: Json };
      owner_digest_weekly_preview: { Args: never; Returns: Json };
      person_waiting: { Args: { p_member: string }; Returns: Json };
      project_activity: {
        Args: {
          before_at?: string;
          before_id?: number;
          item_id?: string;
          kind?: string;
          max_rows?: number;
          project_id: string;
        };
        Returns: {
          action: string;
          actor_id: string;
          at: string;
          diff: Json;
          entity: string;
          entity_id: string;
          id: number;
          meta: Json;
        }[];
      };
      project_billing_history: {
        Args: { limit_count?: number; project_id: string };
        Returns: Json;
      };
      project_billing_read: {
        Args: { cycle_id?: string; project_id: string };
        Returns: Json;
      };
      project_blueprint_add: {
        Args: { project_id: string; title: string };
        Returns: string;
      };
      project_blueprint_add_to_cycle: {
        Args: { cycle_id: string; project_id: string; title: string };
        Returns: Json;
      };
      project_blueprint_archive: {
        Args: { blueprint_id: string };
        Returns: undefined;
      };
      project_blueprint_update: {
        Args: { blueprint_id: string; changes: Json };
        Returns: string[];
      };
      project_cancel: {
        Args: { project_id: string; reason: string };
        Returns: Database["public"]["Enums"]["project_state"];
      };
      project_complete: {
        Args: { project_id: string };
        Returns: Database["public"]["Enums"]["project_state"];
      };
      project_create: {
        Args: {
          client_id: string;
          custom_fields?: Json;
          delivery_date?: string;
          description?: string;
          items?: string[];
          name: string;
          recurrence: Database["public"]["Enums"]["recurrence"];
          stages?: string[];
          template_id?: string;
        };
        Returns: string;
      };
      project_create_grouped: {
        Args: {
          client_id: string;
          custom_fields?: Json;
          deliverables?: Json;
          delivery_date?: string;
          description?: string;
          name: string;
          recurrence: Database["public"]["Enums"]["recurrence"];
          stage_groups?: Json;
          template_id?: string;
        };
        Returns: string;
      };
      project_create_grouped_once: {
        Args: {
          client_id: string;
          custom_fields?: Json;
          deliverables?: Json;
          delivery_date?: string;
          description?: string;
          name: string;
          recurrence: Database["public"]["Enums"]["recurrence"];
          request_key: string;
          stage_groups?: Json;
          template_id?: string;
        };
        Returns: string;
      };
      project_create_once: {
        Args: {
          client_id: string;
          custom_fields?: Json;
          delivery_date?: string;
          description?: string;
          items?: string[];
          name: string;
          recurrence: Database["public"]["Enums"]["recurrence"];
          request_key: string;
          stages?: string[];
          template_id?: string;
        };
        Returns: string;
      };
      project_hold: {
        Args: { project_id: string; reason: string };
        Returns: string;
      };
      project_page: { Args: { p_project_id: string }; Returns: Json };
      project_reopen: {
        Args: { project_id: string; reason: string };
        Returns: Database["public"]["Enums"]["project_state"];
      };
      project_resume: {
        Args: { items?: Json; new_delivery_date?: string; project_id: string };
        Returns: Json;
      };
      project_resume_list: {
        Args: { project_id: string };
        Returns: {
          carry_forward_allowed: boolean;
          cycle_id: string;
          cycle_label: string;
          item_id: string;
          left_pending: boolean;
          month_ended: boolean;
          needs_choice: boolean;
          needs_date: boolean;
          period_end: string;
          planned_date: string;
          title: string;
        }[];
      };
      project_save_as_template: {
        Args: { name: string; project_id: string };
        Returns: string;
      };
      project_stage_add:
        | { Args: { name: string; project_id: string }; Returns: string }
        | {
            Args: { group_label: string; name: string; project_id: string };
            Returns: string;
          };
      project_stage_archive: { Args: { stage_id: string }; Returns: undefined };
      project_stage_group_add: {
        Args: { label: string; project_id: string; stages: string[] };
        Returns: undefined;
      };
      project_stage_group_archive: {
        Args: { label: string; project_id: string };
        Returns: undefined;
      };
      project_stage_group_update: {
        Args: { changes: Json; label: string; project_id: string };
        Returns: string[];
      };
      project_stage_update: {
        Args: { changes: Json; stage_id: string };
        Returns: string[];
      };
      project_update: {
        Args: { changes: Json; project_id: string };
        Returns: string[];
      };
      push_band_census: {
        Args: never;
        Returns: {
          devices: number;
          people: number;
        }[];
      };
      push_claim: {
        Args: { p_limit?: number; p_now?: string };
        Returns: {
          attempts: number;
          body: string;
          delivery_ids: string[];
          held_count: number;
          is_summary: boolean;
          kind: string;
          link: string;
          notification_id: string;
          org_id: string;
          recipient_id: string;
          title: string;
        }[];
      };
      push_quiet: { Args: { p_at: string; p_org: string }; Returns: boolean };
      push_record: {
        Args: {
          p_error?: string;
          p_ids: string[];
          p_now?: string;
          p_outcome: string;
        };
        Returns: number;
      };
      push_status_own: {
        Args: never;
        Returns: {
          band: string;
          endpoints: string[];
        }[];
      };
      push_subscription_remove: { Args: { endpoint: string }; Returns: boolean };
      push_subscription_remove_own: { Args: { p_id: string }; Returns: boolean };
      push_subscription_result: {
        Args: { p_id: string; p_now?: string; p_outcome: string };
        Returns: string;
      };
      push_subscription_turn_on: {
        Args: {
          auth: string;
          endpoint: string;
          is_standalone?: boolean;
          label?: string;
          p256dh: string;
          platform?: string;
          user_agent?: string;
        };
        Returns: string;
      };
      push_subscription_upsert: {
        Args: {
          auth: string;
          endpoint: string;
          is_standalone?: boolean;
          label?: string;
          p256dh: string;
          platform?: string;
          user_agent?: string;
        };
        Returns: string;
      };
      push_subscriptions_tested: { Args: never; Returns: number };
      push_targets: {
        Args: { p_recipient: string };
        Returns: {
          auth: string;
          endpoint: string;
          id: string;
          p256dh: string;
        }[];
      };
      push_test_claim: { Args: never; Returns: number };
      reachability_check: { Args: { p_now?: string }; Returns: number };
      reachability_overview: {
        Args: never;
        Returns: {
          full_name: string;
          last_success_at: string;
          member_id: string;
          platform: string;
          role: Database["public"]["Enums"]["member_role"];
          since: string;
          state: string;
        }[];
      };
      report_admin_facts: {
        Args: { p_from: string; p_to: string };
        Returns: {
          admin_id: string;
          approve_median_hours: number;
          escalated: number;
          sent_back: number;
          told_at: string;
        }[];
      };
      report_admin_facts_v2: {
        Args: { p_from: string; p_to: string };
        Returns: {
          admin_id: string;
          approve_median_hours: number;
          due_this_week: number;
          escalated: number;
          next_due_client_id: string;
          next_due_client_name: string;
          next_due_cycle_id: string;
          next_due_date: string;
          next_due_item_id: string;
          next_due_project_id: string;
          next_due_title: string;
          oldest_overdue_client_id: string;
          oldest_overdue_client_name: string;
          oldest_overdue_cycle_id: string;
          oldest_overdue_days: number;
          oldest_overdue_item_id: string;
          oldest_overdue_project_id: string;
          oldest_overdue_title: string;
          overdue_earlier: number;
          sent_back: number;
          told_at: string;
        }[];
      };
      report_client_board: {
        Args: {
          p_client_id?: string;
          p_from: string;
          p_prev_from: string;
          p_prev_to: string;
          p_to: string;
        };
        Returns: {
          admin_id: string;
          client_id: string;
          client_name: string;
          done: number;
          done_on_time: number;
          due_next_3_days: number;
          due_so_far: number;
          held: number;
          oldest_overdue_days: number;
          on_track: number;
          overdue: number;
          overdue_outside: number;
          planned: number;
          prev_done: number;
          prev_done_on_time: number;
          prev_open: number;
          prev_planned: number;
          projects_completed: number;
        }[];
      };
      report_client_board_v2: {
        Args: {
          p_client_id?: string;
          p_from: string;
          p_prev_from: string;
          p_prev_to: string;
          p_to: string;
        };
        Returns: {
          admin_id: string;
          client_id: string;
          client_name: string;
          done: number;
          done_on_time: number;
          due_next_3_days: number;
          due_so_far: number;
          held: number;
          no_date: number;
          oldest_overdue_days: number;
          on_track: number;
          overdue: number;
          overdue_outside: number;
          planned: number;
          prev_done: number;
          prev_done_on_time: number;
          prev_open: number;
          prev_planned: number;
          projects_completed: number;
        }[];
      };
      report_client_board_v3: {
        Args: {
          p_client_id?: string;
          p_from: string;
          p_prev_from: string;
          p_prev_to: string;
          p_to: string;
        };
        Returns: {
          active: boolean;
          admin_id: string;
          admin_name: string;
          client_id: string;
          client_name: string;
          delivery_date: string;
          done: number;
          done_on_time: number;
          due_next_3_days: number;
          due_so_far: number;
          held: number;
          no_date: number;
          oldest_overdue_days: number;
          on_track: number;
          overdue: number;
          overdue_outside: number;
          planned: number;
          prev_done: number;
          prev_done_on_time: number;
          prev_open: number;
          prev_planned: number;
          project_id: string;
          project_name: string;
          projects_completed: number;
          recurrence: string;
          sent_back: number;
          stuck: number;
          stuck_oldest_days: number;
          stuck_oldest_stage: string;
        }[];
      };
      report_client_deliverables: {
        Args: { p_client_id: string; p_from: string; p_to: string };
        Returns: {
          done: number;
          done_on_time: number;
          on_hold: number;
          overdue_now: number;
          pending: number;
          pending_overdue: number;
          planned: number;
          projects_completed: number;
        }[];
      };
      report_client_pace: {
        Args: {
          p_from: string;
          p_prev_from: string;
          p_prev_to: string;
          p_to: string;
        };
        Returns: {
          client_id: string;
          due_next_3_days: number;
          due_so_far: number;
          oldest_overdue_days: number;
          prev_done: number;
          prev_done_on_time: number;
          prev_pending: number;
          prev_planned: number;
        }[];
      };
      report_client_work: {
        Args: { p_from: string; p_to: string };
        Returns: {
          client_id: string;
          client_name: string;
          done: number;
          done_in_period: number;
          done_on_time: number;
          on_hold: number;
          overdue_now: number;
          planned: number;
          projects_completed: number;
        }[];
      };
      report_client_work_by_admin: {
        Args: { p_from: string; p_to: string };
        Returns: {
          admin_id: string;
          client_id: string;
          client_name: string;
          done: number;
          done_on_time: number;
          on_hold: number;
          overdue_now: number;
          pending: number;
          pending_overdue: number;
          planned: number;
          projects_completed: number;
        }[];
      };
      report_client_work_v2: {
        Args: { p_from: string; p_to: string };
        Returns: {
          client_id: string;
          client_name: string;
          done: number;
          done_in_period: number;
          done_on_time: number;
          no_date: number;
          on_hold: number;
          overdue_now: number;
          planned: number;
          projects_completed: number;
        }[];
      };
      report_landing_work: {
        Args: never;
        Returns: {
          red: number;
          total: number;
          unplanned_clients: number;
          working_days: number;
          working_days_gone: number;
          working_days_so_far: number;
        }[];
      };
      report_my_admin_facts: {
        Args: {
          p_from: string;
          p_prev_from: string;
          p_prev_to: string;
          p_to: string;
        };
        Returns: {
          approve_median_hours: number;
          due_this_week: number;
          next_due_client_id: string;
          next_due_client_name: string;
          next_due_cycle_id: string;
          next_due_date: string;
          next_due_item_id: string;
          next_due_project_id: string;
          next_due_title: string;
          oldest_overdue_client_id: string;
          oldest_overdue_client_name: string;
          oldest_overdue_cycle_id: string;
          oldest_overdue_days: number;
          oldest_overdue_item_id: string;
          oldest_overdue_project_id: string;
          oldest_overdue_title: string;
          overdue_earlier: number;
          prev_approve_median_hours: number;
          sent_back: number;
          working_days: number;
          working_days_gone: number;
        }[];
      };
      report_my_client_board: {
        Args: {
          p_client_id?: string;
          p_from: string;
          p_prev_from: string;
          p_prev_to: string;
          p_to: string;
        };
        Returns: {
          active: boolean;
          admin_id: string;
          admin_name: string;
          client_id: string;
          client_name: string;
          delivery_date: string;
          done: number;
          done_on_time: number;
          due_next_3_days: number;
          due_so_far: number;
          held: number;
          held_since: string;
          no_date: number;
          oldest_overdue_days: number;
          on_track: number;
          overdue: number;
          overdue_outside: number;
          planned: number;
          prev_done: number;
          prev_done_on_time: number;
          prev_open: number;
          prev_planned: number;
          project_id: string;
          project_name: string;
          projects_completed: number;
          recurrence: string;
          sent_back: number;
          stuck: number;
          stuck_oldest_days: number;
          stuck_oldest_stage: string;
        }[];
      };
      report_people: {
        Args: { p_from: string; p_to: string };
        Returns: {
          ack_lag_hours: number;
          completed: number;
          hand_in_hours: number;
          member_id: string;
          on_time: number;
          open_now: number;
          overdue_now: number;
          owned_completed: number;
          revision_loops: number;
        }[];
      };
      report_people_days: {
        Args: { p_from: string; p_to: string };
        Returns: {
          member_id: string;
          status: string;
          work_date: string;
        }[];
      };
      report_people_days_v2: {
        Args: { p_from: string; p_to: string };
        Returns: {
          member_id: string;
          statuses: string[];
        }[];
      };
      report_people_v2: {
        Args: { p_from: string; p_to: string };
        Returns: {
          completed_late: number;
          due: number;
          due_done: number;
          engagement: string;
          full_name: string;
          hand_in_hours: number;
          helped: number;
          member_id: string;
          noted_in_hours: number;
          on_time: number;
          open_now: number;
          overdue_now: number;
          owned_completed: number;
          revision_loops: number;
          status: string;
        }[];
      };
      report_stage_durations: {
        Args: { p_from: string; p_to: string };
        Returns: {
          client_name: string;
          longest_days: number;
          median_days: number;
          project_id: string;
          project_name: string;
          stage_key: string;
          stage_name: string;
          ticks: number;
        }[];
      };
      report_task_delays: {
        Args: { p_from: string; p_to: string };
        Returns: {
          client_name: string;
          due_at: string;
          handed_in_at: string;
          late_reason: string;
          open: boolean;
          primary_owner_id: string;
          task_id: string;
          title: string;
          type_name: string;
        }[];
      };
      report_task_delays_v2: {
        Args: { p_from: string; p_to: string };
        Returns: {
          client_name: string;
          due_at: string;
          handed_in_at: string;
          late_reason: string;
          open: boolean;
          primary_owner_id: string;
          task_id: string;
          title: string;
          type_name: string;
        }[];
      };
      report_tasks_month: {
        Args: { p_month: string };
        Returns: {
          completed_late: number;
          due: number;
          due_done: number;
          on_time: number;
          open_top: Json;
          owned_completed: number;
          prev_on_time: number;
          prev_owned_completed: number;
          revision_loops: number;
        }[];
      };
      report_work_stuck: {
        Args: { p_from: string; p_to: string };
        Returns: {
          admin_id: string;
          admin_name: string;
          client_id: string;
          client_name: string;
          cycle_id: string;
          item_id: string;
          item_title: string;
          kind: string;
          longest_days: number;
          median_days: number;
          project_id: string;
          project_name: string;
          stage_key: string;
          stage_name: string;
          ticks: number;
          waiting_days: number;
        }[];
      };
      report_work_stuck_count: {
        Args: never;
        Returns: {
          red: number;
          total: number;
        }[];
      };
      report_work_waiting: {
        Args: never;
        Returns: {
          b_1_2: number;
          b_2_3: number;
          b_3_5: number;
          b_ge5: number;
          b_lt1: number;
          open: number;
          stage_name: string;
        }[];
      };
      revenue_client_month_read: { Args: { client_id: string }; Returns: Json };
      revenue_month_read: { Args: { month?: string }; Returns: Json };
      revenue_month_totals: { Args: never; Returns: Json };
      revenue_months_summary: {
        Args: { last_month?: string };
        Returns: {
          achieved: number;
          closed_not_achieved: number;
          month: string;
          on_hold: number;
          potential: number;
          remaining: number;
        }[];
      };
      revenue_override_clear: {
        Args: { note: string; ref_id: string; scope: string };
        Returns: boolean;
      };
      revenue_override_set: {
        Args: {
          adjusted_value: number;
          note: string;
          ref_id: string;
          scope: string;
        };
        Returns: string;
      };
      second_step_choose: { Args: { p_on: boolean }; Returns: undefined };
      second_step_reset: { Args: { p_member_id: string }; Returns: undefined };
      second_step_switch: { Args: { p_on: boolean }; Returns: undefined };
      session_bundle: {
        Args: never;
        Returns: {
          badge: number;
          changes_requested: number;
          not_noted: number;
          pending_claims: number;
          pending_days: number;
          pending_early_leaves: number;
          pending_notes: number;
          pending_requests: number;
          to_decide: number;
          unread: number;
        }[];
      };
      session_early: { Args: never; Returns: Json };
      session_login: {
        Args: { ip_hash?: string; user_agent?: string };
        Returns: string;
      };
      session_sign_out: {
        Args: { ip_hash?: string; user_agent?: string };
        Returns: string;
      };
      settings_overview: { Args: never; Returns: Json };
      sign_in_status: { Args: never; Returns: Json };
      task_acknowledge: {
        Args: { on_behalf_of?: string; task_id: string };
        Returns: string;
      };
      task_cancel: {
        Args: { reason: string; task_id: string };
        Returns: Database["public"]["Enums"]["task_state"];
      };
      task_counts: {
        Args: never;
        Returns: {
          badge: number;
          changes_requested: number;
          not_noted: number;
          to_decide: number;
        }[];
      };
      task_create: {
        Args: {
          approving_admin_id?: string;
          assignee_ids: string[];
          client_id: string;
          custom_fields?: Json;
          description: string;
          due_at: string;
          event_date?: string;
          event_end_at?: string;
          event_start_at?: string;
          location?: string;
          primary_owner_id: string;
          priority: Database["public"]["Enums"]["priority"];
          purpose?: string;
          reminder_rules?: Json;
          stages?: string[];
          task_type_id: string;
          template_id?: string;
          title: string;
          warnings?: Json;
        };
        Returns: string;
      };
      task_create_once: {
        Args: {
          approving_admin_id?: string;
          assignee_ids: string[];
          client_id: string;
          custom_fields?: Json;
          description: string;
          due_at: string;
          event_date?: string;
          event_end_at?: string;
          event_start_at?: string;
          location?: string;
          primary_owner_id: string;
          priority: Database["public"]["Enums"]["priority"];
          purpose?: string;
          reminder_rules?: Json;
          request_key: string;
          stages?: string[];
          task_type_id: string;
          template_id?: string;
          title: string;
          warnings?: Json;
        };
        Returns: string;
      };
      task_hold: { Args: { reason: string; task_id: string }; Returns: string };
      task_mark_read: {
        Args: { task_id: string; up_to?: string };
        Returns: string;
      };
      task_page: {
        Args: { p_activity: number; p_comments: number; p_task_id: string };
        Returns: Json;
      };
      task_remind: { Args: { task_id: string }; Returns: string };
      task_reopen: {
        Args: { reason: string; task_id: string };
        Returns: Database["public"]["Enums"]["task_state"];
      };
      task_request_convert: {
        Args: {
          approving_admin_id?: string;
          assignee_ids: string[];
          client_id: string;
          custom_fields?: Json;
          description: string;
          due_at: string;
          event_date?: string;
          event_end_at?: string;
          event_start_at?: string;
          location?: string;
          primary_owner_id: string;
          priority: Database["public"]["Enums"]["priority"];
          purpose?: string;
          reminder_rules?: Json;
          request_id: string;
          stages?: string[];
          task_type_id: string;
          template_id?: string;
          title: string;
          warnings?: Json;
        };
        Returns: string;
      };
      task_request_create: {
        Args: { client_id?: string; details?: string; title: string };
        Returns: string;
      };
      task_request_create_once: {
        Args: {
          client_id?: string;
          details?: string;
          request_key: string;
          title: string;
        };
        Returns: string;
      };
      task_request_decline: {
        Args: { reason: string; request_id: string };
        Returns: Database["public"]["Enums"]["request_state"];
      };
      task_request_withdraw: {
        Args: { request_id: string };
        Returns: Database["public"]["Enums"]["request_state"];
      };
      task_resume: {
        Args: { new_due_at?: string; task_id: string };
        Returns: string;
      };
      task_review: {
        Args: {
          decision: Database["public"]["Enums"]["review_decision"];
          reason?: string;
          task_id: string;
        };
        Returns: Database["public"]["Enums"]["task_state"];
      };
      task_review_files: {
        Args: { p_file_ids?: string[]; p_reason: string; p_task_id: string };
        Returns: Database["public"]["Enums"]["task_state"];
      };
      task_set_approver: {
        Args: { approving_admin_id: string; task_id: string };
        Returns: Database["public"]["Enums"]["task_state"];
      };
      task_stage_move: {
        Args: {
          after_stage_id?: string;
          on_behalf_of?: string;
          stage_id: string;
          task_id: string;
        };
        Returns: undefined;
      };
      task_start: {
        Args: { on_behalf_of?: string; task_id: string };
        Returns: Database["public"]["Enums"]["task_state"];
      };
      task_submit_done: {
        Args: {
          late_reason?: string;
          note?: string;
          on_behalf_of?: string;
          task_id: string;
        };
        Returns: Database["public"]["Enums"]["task_state"];
      };
      task_type_move: {
        Args: { direction: string; task_type_id: string };
        Returns: string;
      };
      task_unread_counts: {
        Args: { task_ids?: string[] };
        Returns: {
          task_id: string;
          unread: number;
        }[];
      };
      task_update_assignment: {
        Args: { changes: Json; task_id: string; warnings?: Json };
        Returns: string[];
      };
      template_delete: {
        Args: { kind: string; template_id: string };
        Returns: Json;
      };
      template_usage: {
        Args: { kind: string; template_id: string };
        Returns: Json;
      };
      templates_library: { Args: never; Returns: Json };
      two_step_offered: {
        Args: { "": Database["public"]["Tables"]["members"]["Row"] };
        Returns: {
          error: true;
        } & "the function public.two_step_offered with parameter or with a single unnamed json/jsonb parameter, but no matches were found in the schema cache";
      };
      two_step_set_up: {
        Args: { "": Database["public"]["Tables"]["members"]["Row"] };
        Returns: {
          error: true;
        } & "the function public.two_step_set_up with parameter or with a single unnamed json/jsonb parameter, but no matches were found in the schema cache";
      };
      unused_delete: {
        Args: { kind: string; target_id: string };
        Returns: undefined;
      };
      unused_usage: { Args: { kind: string; target_id: string }; Returns: Json };
      upload_already_sent_file: {
        Args: {
          p_device_key_hash: string;
          p_name: string;
          p_relative_path: string;
          p_size_bytes: number;
          p_token_hash: string;
        };
        Returns: {
          drive_file_id: string;
          file_id: string;
          org_id: string;
        }[];
      };
      upload_card: { Args: { p_task_id: string }; Returns: Json };
      upload_daily_limit_hit: {
        Args: { p_at: string; p_link_id: string };
        Returns: string;
      };
      upload_declare: {
        Args: {
          p_device_key_hash: string;
          p_hidden_skipped?: number;
          p_pending: number;
          p_token_hash: string;
        };
        Returns: undefined;
      };
      upload_done_check_claim: {
        Args: { p_file_id: string; p_now: string };
        Returns: boolean;
      };
      upload_drive_check_claim: {
        Args: { p_file_ids: string[]; p_now: string; p_uploader_id: string };
        Returns: {
          drive_file_id: string;
          file_id: string;
        }[];
      };
      upload_drive_check_daily: {
        Args: { p_limit?: number; p_now: string };
        Returns: {
          drive_file_id: string;
          file_id: string;
          state: string;
        }[];
      };
      upload_drive_seen: {
        Args: { p_at: string; p_file_id: string; p_outcome: string };
        Returns: string;
      };
      upload_file_done: {
        Args: {
          p_drive_file_id: string;
          p_file_id: string;
          p_md5_drive: string;
          p_md5_page: string;
          p_parent_id: string;
          p_size: number;
        };
        Returns: string;
      };
      upload_file_failed: {
        Args: {
          p_device_key_hash: string;
          p_file_id: string;
          p_reason: string;
          p_token_hash: string;
        };
        Returns: string;
      };
      upload_file_start: {
        Args: {
          p_device_key_hash: string;
          p_ip: unknown;
          p_mime_hint: string;
          p_name: string;
          p_relative_path: string;
          p_size_bytes: number;
          p_token_hash: string;
          p_user_agent: string;
        };
        Returns: Json;
      };
      upload_file_start_v2: {
        Args: {
          p_device_key_hash: string;
          p_ip: unknown;
          p_mime_hint: string;
          p_name: string;
          p_relative_path: string;
          p_size_bytes: number;
          p_space_reserve: number;
          p_space_step: number;
          p_token_hash: string;
          p_user_agent: string;
        };
        Returns: Json;
      };
      upload_files_received: {
        Args: { p_late_reason: string; p_link_id: string; p_mark_done: boolean };
        Returns: string;
      };
      upload_folder_put: {
        Args: {
          p_account_sub: string;
          p_drive_folder_id: string;
          p_relative_path: string;
          p_uploader_id: string;
        };
        Returns: {
          account_sub: string;
          created_at: string;
          drive_folder_id: string;
          id: string;
          org_id: string;
          relative_path: string;
          uploader_id: string;
        };
        SetofOptions: {
          from: "*";
          to: "upload_folders";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      upload_folder_replace: {
        Args: {
          p_account_sub: string;
          p_drive_folder_id: string;
          p_relative_path: string;
          p_uploader_id: string;
        };
        Returns: string;
      };
      upload_link_create: { Args: { p_task_id: string }; Returns: string };
      upload_link_renew: { Args: { p_task_id: string }; Returns: string };
      upload_link_seal: {
        Args: { p_link_id: string; p_token_hash: string };
        Returns: boolean;
      };
      upload_link_secret: {
        Args: { p_copy: boolean; p_link_id: string };
        Returns: {
          key_version: number;
          link_id: string;
          token_salt: string;
        }[];
      };
      upload_link_stop: { Args: { p_link_id: string }; Returns: undefined };
      upload_progress: {
        Args: {
          p_bytes: number;
          p_device_key_hash: string;
          p_file_id: string;
          p_token_hash: string;
        };
        Returns: boolean;
      };
      upload_quota_claim: {
        Args: { p_max_age: string; p_token_hash: string };
        Returns: string;
      };
      upload_quota_stale: {
        Args: { p_max_age: string; p_token_hash: string };
        Returns: string;
      };
      upload_rate_gate: {
        Args: { p_at: string; p_key_hash: string; p_open: boolean };
        Returns: Json;
      };
      upload_rate_hit: {
        Args: { p_at: string; p_bucket: string; p_key_hash: string };
        Returns: string;
      };
      upload_record_offset: {
        Args: { p_at: string; p_bytes: number; p_file_id: string };
        Returns: boolean;
      };
      upload_register: {
        Args: {
          p_device_key_hash: string;
          p_ip: unknown;
          p_name: string;
          p_token_hash: string;
          p_user_agent: string;
        };
        Returns: Json;
      };
      upload_resolve: {
        Args: { p_device_key_hash: string; p_token_hash: string };
        Returns: Json;
      };
      upload_said_done: {
        Args: { p_device_key_hash: string; p_token_hash: string };
        Returns: undefined;
      };
      upload_session_put: {
        Args: {
          p_account_sub: string;
          p_drive_parent_id: string;
          p_file_id: string;
          p_replace?: boolean;
          p_session_uri_encrypted: string;
        };
        Returns: string;
      };
      upload_session_set: {
        Args: {
          p_account_sub: string;
          p_drive_parent_id: string;
          p_file_id: string;
          p_session_uri_encrypted: string;
        };
        Returns: string;
      };
      upload_signals: { Args: { p_now: string }; Returns: Json };
      upload_token_known: { Args: { p_token_hash: string }; Returns: boolean };
      upload_uploader_erase_network: {
        Args: { p_uploader_id: string };
        Returns: boolean;
      };
      upload_uploader_files: { Args: { p_uploader_id: string }; Returns: Json };
      upload_watch_due: {
        Args: { p_now: string };
        Returns: {
          account_sub: string;
          bytes_at_google: number;
          file_id: string;
          org_id: string;
          session_uri_encrypted: string;
          size_bytes: number;
        }[];
      };
      working_day_rule: {
        Args: { from_date: string; to_date: string };
        Returns: Json;
      };
    };
    Enums: {
      admin_step: "required" | "none" | "skipped";
      attendance_choice: "present" | "leave" | "half_day" | "comp_leave";
      attendance_state: "awaiting_choice" | "pending_review" | "approved" | "corrected";
      billing_category: "retainer" | "project" | "additional_work";
      billing_status: "not_billed" | "billed";
      carry_decision: "carry_forward" | "close" | "leave_pending";
      client_state: "draft" | "active" | "paused" | "inactive";
      cycle_state: "open" | "settled";
      day_status: "present" | "leave" | "half_day" | "comp_leave" | "absent";
      engagement: "permanent" | "freelance";
      field_type:
        | "text"
        | "long_text"
        | "number"
        | "date"
        | "datetime"
        | "checkbox"
        | "select"
        | "multi_select"
        | "url"
        | "email"
        | "phone"
        | "color"
        | "member"
        | "rating";
      item_state: "open" | "done" | "approved" | "cancelled" | "carried";
      leave_state: "submitted" | "approved" | "rejected" | "withdrawn" | "superseded" | "cancelled";
      leave_type: "leave" | "half_day" | "comp_leave";
      member_role: "owner" | "admin" | "staff";
      member_status: "invited" | "active" | "deactivated";
      priority: "low" | "medium" | "high" | "urgent";
      project_state: "open" | "in_progress" | "completed" | "cancelled";
      recurrence: "one_time" | "weekly" | "monthly";
      request_state: "pending" | "converted" | "declined" | "withdrawn";
      review_decision: "approved" | "rejected";
      task_state:
        | "todo"
        | "in_progress"
        | "submitted"
        | "admin_approved"
        | "changes_requested"
        | "completed"
        | "cancelled";
      task_type_kind: "normal" | "event" | "custom";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      admin_step: ["required", "none", "skipped"],
      attendance_choice: ["present", "leave", "half_day", "comp_leave"],
      attendance_state: ["awaiting_choice", "pending_review", "approved", "corrected"],
      billing_category: ["retainer", "project", "additional_work"],
      billing_status: ["not_billed", "billed"],
      carry_decision: ["carry_forward", "close", "leave_pending"],
      client_state: ["draft", "active", "paused", "inactive"],
      cycle_state: ["open", "settled"],
      day_status: ["present", "leave", "half_day", "comp_leave", "absent"],
      engagement: ["permanent", "freelance"],
      field_type: [
        "text",
        "long_text",
        "number",
        "date",
        "datetime",
        "checkbox",
        "select",
        "multi_select",
        "url",
        "email",
        "phone",
        "color",
        "member",
        "rating",
      ],
      item_state: ["open", "done", "approved", "cancelled", "carried"],
      leave_state: ["submitted", "approved", "rejected", "withdrawn", "superseded", "cancelled"],
      leave_type: ["leave", "half_day", "comp_leave"],
      member_role: ["owner", "admin", "staff"],
      member_status: ["invited", "active", "deactivated"],
      priority: ["low", "medium", "high", "urgent"],
      project_state: ["open", "in_progress", "completed", "cancelled"],
      recurrence: ["one_time", "weekly", "monthly"],
      request_state: ["pending", "converted", "declined", "withdrawn"],
      review_decision: ["approved", "rejected"],
      task_state: [
        "todo",
        "in_progress",
        "submitted",
        "admin_approved",
        "changes_requested",
        "completed",
        "cancelled",
      ],
      task_type_kind: ["normal", "event", "custom"],
    },
  },
} as const;
