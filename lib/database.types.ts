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
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      account_access: {
        Row: { ai_enabled: boolean; disabled_at: string | null; reason: string | null; tokens_revoked_at: string | null; updated_at: string; user_id: string }
        Insert: { ai_enabled?: boolean; disabled_at?: string | null; reason?: string | null; tokens_revoked_at?: string | null; updated_at?: string; user_id?: string }
        Update: { ai_enabled?: boolean; disabled_at?: string | null; reason?: string | null; tokens_revoked_at?: string | null; updated_at?: string; user_id?: string }
        Relationships: []
      }
      about_edits: {
        Row: {
          id: number
          texts: Json
          updated_at: string
          user_id: string
        }
        Insert: {
          id?: number
          texts?: Json
          updated_at?: string
          user_id?: string
        }
        Update: {
          id?: number
          texts?: Json
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      actions: {
        Row: {
          after: Json | null
          before: Json | null
          created_at: string
          id: string
          reverts: string | null
          row_id: string | null
          source_text: string | null
          table_name: string
          tool: string
          undone_at: string | null
          user_id: string
        }
        Insert: {
          after?: Json | null
          before?: Json | null
          created_at?: string
          id?: string
          reverts?: string | null
          row_id?: string | null
          source_text?: string | null
          table_name: string
          tool: string
          undone_at?: string | null
          user_id?: string
        }
        Update: {
          after?: Json | null
          before?: Json | null
          created_at?: string
          id?: string
          reverts?: string | null
          row_id?: string | null
          source_text?: string | null
          table_name?: string
          tool?: string
          undone_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "actions_reverts_fkey"
            columns: ["reverts"]
            isOneToOne: false
            referencedRelation: "actions"
            referencedColumns: ["id"]
          },
        ]
      }
      api_caps: {
        Row: { daily_usd: number | null; monthly_usd: number | null; updated_at: string; user_id: string }
        Insert: { daily_usd?: number | null; monthly_usd?: number | null; updated_at?: string; user_id?: string }
        Update: { daily_usd?: number | null; monthly_usd?: number | null; updated_at?: string; user_id?: string }
        Relationships: []
      }
      api_usage: {
        Row: {
          cache_creation_input_tokens: number
          cache_read_input_tokens: number
          created_at: string
          id: string
          input_tokens: number
          model: string
          output_tokens: number
          user_id: string
        }
        Insert: {
          cache_creation_input_tokens?: number
          cache_read_input_tokens?: number
          created_at?: string
          id?: string
          input_tokens: number
          model: string
          output_tokens: number
          user_id?: string
        }
        Update: {
          cache_creation_input_tokens?: number
          cache_read_input_tokens?: number
          created_at?: string
          id?: string
          input_tokens?: number
          model?: string
          output_tokens?: number
          user_id?: string
        }
        Relationships: []
      }
      app_errors: {
        Row: {
          alerted_at: string | null
          at: string
          digest: string | null
          fingerprint: string
          id: string
          message: string
          route: string | null
          source: string
          stack: string | null
          user_agent: string | null
          user_id: string | null
        }
        Insert: {
          alerted_at?: string | null
          at?: string
          digest?: string | null
          fingerprint: string
          id?: string
          message: string
          route?: string | null
          source: string
          stack?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Update: {
          alerted_at?: string | null
          at?: string
          digest?: string | null
          fingerprint?: string
          id?: string
          message?: string
          route?: string | null
          source?: string
          stack?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      application_reminders: {
        Row: {
          application_id: string | null
          company: string
          created_at: string
          deleted_at: string | null
          id: string
          job_description: string | null
          job_description_updated_at: string | null
          noted_date: string
          position: string
          posting_url: string | null
          reminder_id: string | null
          user_id: string
        }
        Insert: {
          application_id?: string | null
          company: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          job_description?: string | null
          job_description_updated_at?: string | null
          noted_date: string
          position: string
          posting_url?: string | null
          reminder_id?: string | null
          user_id?: string
        }
        Update: {
          application_id?: string | null
          company?: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          job_description?: string | null
          job_description_updated_at?: string | null
          noted_date?: string
          position?: string
          posting_url?: string | null
          reminder_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "application_reminders_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
        ]
      }
      application_resumes: {
        Row: {
          application_id: string | null
          created_at: string
          deleted_at: string | null
          id: string
          pdf_bytes: number | null
          pdf_name: string | null
          pdf_path: string | null
          pdf_purged_at: string | null
          reminder_id: string | null
          selection: Json | null
          template_id: string | null
          tex: string | null
          tex_hash: string | null
          user_id: string
        }
        Insert: {
          application_id?: string | null
          created_at?: string
          deleted_at?: string | null
          id?: string
          pdf_bytes?: number | null
          pdf_name?: string | null
          pdf_path?: string | null
          pdf_purged_at?: string | null
          reminder_id?: string | null
          selection?: Json | null
          template_id?: string | null
          tex?: string | null
          tex_hash?: string | null
          user_id?: string
        }
        Update: {
          application_id?: string | null
          created_at?: string
          deleted_at?: string | null
          id?: string
          pdf_bytes?: number | null
          pdf_name?: string | null
          pdf_path?: string | null
          pdf_purged_at?: string | null
          reminder_id?: string | null
          selection?: Json | null
          template_id?: string | null
          tex?: string | null
          tex_hash?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "application_resumes_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "application_resumes_reminder_id_fkey"
            columns: ["reminder_id"]
            isOneToOne: false
            referencedRelation: "application_reminders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "application_resumes_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "resume_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      applications: {
        Row: {
          applied_date: string
          company: string
          created_at: string
          deleted_at: string | null
          id: string
          import_id: string | null
          job_description: string | null
          job_description_updated_at: string | null
          position: string
          posting_url: string | null
          reminder_id: string | null
          resume_name: string | null
          source: string | null
          status: string
          user_id: string
        }
        Insert: {
          applied_date: string
          company: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          import_id?: string | null
          job_description?: string | null
          job_description_updated_at?: string | null
          position: string
          posting_url?: string | null
          reminder_id?: string | null
          resume_name?: string | null
          source?: string | null
          status: string
          user_id?: string
        }
        Update: {
          applied_date?: string
          company?: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          import_id?: string | null
          job_description?: string | null
          job_description_updated_at?: string | null
          position?: string
          posting_url?: string | null
          reminder_id?: string | null
          resume_name?: string | null
          source?: string | null
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      breaks: {
        Row: {
          created_at: string
          deleted_at: string | null
          end_date: string | null
          id: string
          label: string
          start_date: string
          user_id: string
        }
        Insert: {
          created_at?: string
          deleted_at?: string | null
          end_date?: string | null
          id?: string
          label: string
          start_date: string
          user_id?: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          end_date?: string | null
          id?: string
          label?: string
          start_date?: string
          user_id?: string
        }
        Relationships: []
      }
      callback_updates: {
        Row: {
          body: string
          callback_id: string
          created_at: string
          deleted_at: string | null
          edited_at: string | null
          id: string
          parent_id: string | null
          user_id: string
        }
        Insert: {
          body: string
          callback_id: string
          created_at?: string
          deleted_at?: string | null
          edited_at?: string | null
          id?: string
          parent_id?: string | null
          user_id?: string
        }
        Update: {
          body?: string
          callback_id?: string
          created_at?: string
          deleted_at?: string | null
          edited_at?: string | null
          id?: string
          parent_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "callback_updates_callback_id_fkey"
            columns: ["callback_id"]
            isOneToOne: false
            referencedRelation: "callbacks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "callback_updates_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "callback_updates"
            referencedColumns: ["id"]
          },
        ]
      }
      callbacks: {
        Row: {
          application_id: string | null
          company: string
          created_at: string
          debrief: string | null
          deleted_at: string | null
          id: string
          kind: string
          logical_date: string | null
          outcome: string | null
          score: string | null
          user_id: string
        }
        Insert: {
          application_id?: string | null
          company: string
          created_at?: string
          debrief?: string | null
          deleted_at?: string | null
          id?: string
          kind: string
          logical_date?: string | null
          outcome?: string | null
          score?: string | null
          user_id?: string
        }
        Update: {
          application_id?: string | null
          company?: string
          created_at?: string
          debrief?: string | null
          deleted_at?: string | null
          id?: string
          kind?: string
          logical_date?: string | null
          outcome?: string | null
          score?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "callbacks_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
        ]
      }
      checking_balances: {
        Row: {
          balance: number
          created_at: string
          deleted_at: string | null
          id: string
          logical_date: string
          plaid_item: string | null
          user_id: string
        }
        Insert: {
          balance: number
          created_at?: string
          deleted_at?: string | null
          id?: string
          logical_date: string
          plaid_item?: string | null
          user_id?: string
        }
        Update: {
          balance?: number
          created_at?: string
          deleted_at?: string | null
          id?: string
          logical_date?: string
          plaid_item?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "checking_balances_plaid_item_fkey"
            columns: ["plaid_item"]
            isOneToOne: false
            referencedRelation: "plaid_items"
            referencedColumns: ["id"]
          },
        ]
      }
      chess_notes: {
        Row: {
          body: string
          created_at: string
          deleted_at: string | null
          game_url: string
          id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          body: string
          created_at?: string
          deleted_at?: string | null
          game_url: string
          id?: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          body?: string
          created_at?: string
          deleted_at?: string | null
          game_url?: string
          id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      curriculum_modules: {
        Row: {
          bullets: string[]
          completed_at: string | null
          completed_by: string | null
          created_at: string
          curriculum_id: string
          diagram: string
          diagram_caption: string | null
          id: string
          objective: string
          opening_question: string
          position: number
          replaced_at: string | null
          scheduled_date: string | null
          title: string
          user_id: string
        }
        Insert: {
          bullets: string[]
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          curriculum_id: string
          diagram: string
          diagram_caption?: string | null
          id?: string
          objective: string
          opening_question: string
          position: number
          replaced_at?: string | null
          scheduled_date?: string | null
          title: string
          user_id?: string
        }
        Update: {
          bullets?: string[]
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          curriculum_id?: string
          diagram?: string
          diagram_caption?: string | null
          id?: string
          objective?: string
          opening_question?: string
          position?: number
          replaced_at?: string | null
          scheduled_date?: string | null
          title?: string
          user_id?: string
        }
        Relationships: []
      }
      curriculums: {
        Row: {
          cadence: number[]
          context: string
          created_at: string
          deleted_at: string | null
          error: string | null
          goal: string | null
          id: string
          status: string
          target_date: string | null
          title: string | null
          topic: string
          user_id: string
        }
        Insert: {
          cadence: number[]
          context?: string
          created_at?: string
          deleted_at?: string | null
          error?: string | null
          goal?: string | null
          id?: string
          status?: string
          target_date?: string | null
          title?: string | null
          topic: string
          user_id?: string
        }
        Update: {
          cadence?: number[]
          context?: string
          created_at?: string
          deleted_at?: string | null
          error?: string | null
          goal?: string | null
          id?: string
          status?: string
          target_date?: string | null
          title?: string | null
          topic?: string
          user_id?: string
        }
        Relationships: []
      }
      custom_tools: {
        Row: {
          body: string
          created_at: string
          decided_at: string | null
          description: string
          id: string
          input_schema: Json
          name: string
          read_only: boolean
          status: string
          title: string
          user_id: string
          version: number
          why: string | null
        }
        Insert: {
          body: string
          created_at?: string
          decided_at?: string | null
          description: string
          id?: string
          input_schema: Json
          name: string
          read_only: boolean
          status?: string
          title: string
          user_id?: string
          version: number
          why?: string | null
        }
        Update: {
          body?: string
          created_at?: string
          decided_at?: string | null
          description?: string
          id?: string
          input_schema?: Json
          name?: string
          read_only?: boolean
          status?: string
          title?: string
          user_id?: string
          version?: number
          why?: string | null
        }
        Relationships: []
      }
      daily_targets: {
        Row: { calorie_target: number; logical_date: string; protein_target_g: number; updated_at: string; user_id: string }
        Insert: { calorie_target: number; logical_date: string; protein_target_g: number; updated_at?: string; user_id?: string }
        Update: { calorie_target?: number; logical_date?: string; protein_target_g?: number; updated_at?: string; user_id?: string }
        Relationships: []
      }
      eod_answers: {
        Row: {
          body: string
          created_at: string
          deleted_at: string | null
          id: string
          logical_date: string
          prompt: string
          question_id: string | null
          user_id: string
        }
        Insert: {
          body: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          logical_date: string
          prompt: string
          question_id?: string | null
          user_id?: string
        }
        Update: {
          body?: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          logical_date?: string
          prompt?: string
          question_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "eod_answers_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "eod_questions"
            referencedColumns: ["id"]
          },
        ]
      }
      eod_questions: {
        Row: {
          created_at: string
          enabled: boolean
          id: string
          position: number
          prompt: string
          target: string
          user_id: string
        }
        Insert: {
          created_at?: string
          enabled?: boolean
          id?: string
          position?: number
          prompt: string
          target: string
          user_id?: string
        }
        Update: {
          created_at?: string
          enabled?: boolean
          id?: string
          position?: number
          prompt?: string
          target?: string
          user_id?: string
        }
        Relationships: []
      }
      exercises: {
        Row: {
          aliases: string[]
          created_at: string
          deleted_at: string | null
          id: string
          name: string
          user_id: string
        }
        Insert: {
          aliases?: string[]
          created_at?: string
          deleted_at?: string | null
          id?: string
          name: string
          user_id?: string
        }
        Update: {
          aliases?: string[]
          created_at?: string
          deleted_at?: string | null
          id?: string
          name?: string
          user_id?: string
        }
        Relationships: []
      }
      finance_transactions: {
        Row: {
          amount: number
          category: string | null
          created_at: string
          deleted_at: string | null
          description: string
          id: string
          logical_date: string
          note: string | null
          pending: boolean
          plaid_item: string | null
          plaid_transaction_id: string | null
          user_id: string
        }
        Insert: {
          amount: number
          category?: string | null
          created_at?: string
          deleted_at?: string | null
          description: string
          id?: string
          logical_date: string
          note?: string | null
          pending?: boolean
          plaid_item?: string | null
          plaid_transaction_id?: string | null
          user_id?: string
        }
        Update: {
          amount?: number
          category?: string | null
          created_at?: string
          deleted_at?: string | null
          description?: string
          id?: string
          logical_date?: string
          note?: string | null
          pending?: boolean
          plaid_item?: string | null
          plaid_transaction_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_transactions_plaid_item_fkey"
            columns: ["plaid_item"]
            isOneToOne: false
            referencedRelation: "plaid_items"
            referencedColumns: ["id"]
          },
        ]
      }
      food_log: {
        Row: {
          amount: number | null
          calories: number
          calories_high: number | null
          calories_low: number | null
          carbs_g: number | null
          created_at: string
          deleted_at: string | null
          description: string
          fat_g: number | null
          food_id: string | null
          id: string
          is_estimate: boolean
          logical_date: string
          protein_g: number
          protein_high: number | null
          protein_low: number | null
          saved_meal_id: string | null
          saved_meal_name: string | null
          source: string
          unit: string | null
          user_id: string
        }
        Insert: {
          amount?: number | null
          calories: number
          calories_high?: number | null
          calories_low?: number | null
          carbs_g?: number | null
          created_at?: string
          deleted_at?: string | null
          description: string
          fat_g?: number | null
          food_id?: string | null
          id?: string
          is_estimate?: boolean
          logical_date: string
          protein_g: number
          protein_high?: number | null
          protein_low?: number | null
          saved_meal_id?: string | null
          saved_meal_name?: string | null
          source: string
          unit?: string | null
          user_id?: string
        }
        Update: {
          amount?: number | null
          calories?: number
          calories_high?: number | null
          calories_low?: number | null
          carbs_g?: number | null
          created_at?: string
          deleted_at?: string | null
          description?: string
          fat_g?: number | null
          food_id?: string | null
          id?: string
          is_estimate?: boolean
          logical_date?: string
          protein_g?: number
          protein_high?: number | null
          protein_low?: number | null
          saved_meal_id?: string | null
          saved_meal_name?: string | null
          source?: string
          unit?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "food_log_food_id_fkey"
            columns: ["food_id"]
            isOneToOne: false
            referencedRelation: "foods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "food_log_saved_meal_id_fkey"
            columns: ["saved_meal_id"]
            isOneToOne: false
            referencedRelation: "saved_meals"
            referencedColumns: ["id"]
          },
        ]
      }
      foods: {
        Row: {
          aliases: string[]
          calories: number
          carbs_g: number | null
          created_at: string
          deleted_at: string | null
          fat_g: number | null
          id: string
          name: string
          protein_g: number
          serving_amount: number
          serving_unit: string
          source: string
          user_id: string
        }
        Insert: {
          aliases?: string[]
          calories: number
          carbs_g?: number | null
          created_at?: string
          deleted_at?: string | null
          fat_g?: number | null
          id?: string
          name: string
          protein_g: number
          serving_amount: number
          serving_unit: string
          source?: string
          user_id?: string
        }
        Update: {
          aliases?: string[]
          calories?: number
          carbs_g?: number | null
          created_at?: string
          deleted_at?: string | null
          fat_g?: number | null
          id?: string
          name?: string
          protein_g?: number
          serving_amount?: number
          serving_unit?: string
          source?: string
          user_id?: string
        }
        Relationships: []
      }
      extension_capture_actions: {
        Row: {
          action_id: string
          capture_action_id: string
          user_id: string
        }
        Insert: {
          action_id: string
          capture_action_id: string
          user_id?: string
        }
        Update: {
          action_id?: string
          capture_action_id?: string
          user_id?: string
        }
        Relationships: []
      }
      extension_tokens: {
        Row: {
          created_at: string
          id: string
          last_used_at: string | null
          revoked_at: string | null
          token_hash: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          last_used_at?: string | null
          revoked_at?: string | null
          token_hash: string
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          last_used_at?: string | null
          revoked_at?: string | null
          token_hash?: string
          user_id?: string
        }
        Relationships: []
      }
      future_letter_ids: {
        Row: {
          deleted_at: string | null
          id: string
          pictures_removed_at: string | null
          user_id: string
        }
        Insert: {
          deleted_at?: string | null
          id: string
          pictures_removed_at?: string | null
          user_id?: string
        }
        Update: {
          deleted_at?: string | null
          id?: string
          pictures_removed_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      future_letters: {
        Row: {
          body: string
          created_at: string
          deliver_at: string
          email_error: string | null
          emailed_at: string | null
          id: string
          opened_at: string | null
          user_id: string
          written_at: string
        }
        Insert: {
          body: string
          created_at?: string
          deliver_at: string
          email_error?: string | null
          emailed_at?: string | null
          id?: string
          opened_at?: string | null
          user_id?: string
          written_at?: string
        }
        Update: {
          body?: string
          created_at?: string
          deliver_at?: string
          email_error?: string | null
          emailed_at?: string | null
          id?: string
          opened_at?: string | null
          user_id?: string
          written_at?: string
        }
        Relationships: []
      }
      google_auth: {
        Row: {
          email: string | null
          id: number
          refresh_token: string
          scope: string
          updated_at: string
          user_id: string
        }
        Insert: {
          email?: string | null
          id?: number
          refresh_token: string
          scope: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          email?: string | null
          id?: number
          refresh_token?: string
          scope?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      inbox_messages: {
        Row: { created_at: string; kind: string; message_id: string; received_at: string | null; user_id: string }
        Insert: { created_at?: string; kind: string; message_id: string; received_at?: string | null; user_id?: string }
        Update: { created_at?: string; kind?: string; message_id?: string; received_at?: string | null; user_id?: string }
        Relationships: []
      }
      inbox_scan: {
        Row: { enabled: boolean; id: number; last_error: string | null; last_scanned_at: string | null; opted_in_at: string | null; started_at: string; updated_at: string; user_id: string }
        Insert: { enabled?: boolean; id?: number; last_error?: string | null; last_scanned_at?: string | null; opted_in_at?: string | null; started_at?: string; updated_at?: string; user_id?: string }
        Update: { enabled?: boolean; id?: number; last_error?: string | null; last_scanned_at?: string | null; opted_in_at?: string | null; started_at?: string; updated_at?: string; user_id?: string }
        Relationships: []
      }
      journals: {
        Row: {
          created_at: string
          icon: string | null
          dashboard_pinned: boolean | null
          deleted_at: string | null
          id: string
          name: string
          position: number
          user_id: string
        }
        Insert: {
          created_at?: string
          icon?: string | null
          dashboard_pinned?: boolean | null
          deleted_at?: string | null
          id?: string
          name: string
          position: number
          user_id?: string
        }
        Update: {
          created_at?: string
          icon?: string | null
          dashboard_pinned?: boolean | null
          deleted_at?: string | null
          id?: string
          name?: string
          position?: number
          user_id?: string
        }
        Relationships: []
      }
      pending_inbox_updates: {
        Row: {
          application_id: string | null
          company: string
          created_at: string
          email_date: string
          id: string
          kind: string
          message_id: string
          proposed_status: string
          role: string | null
          sender: string | null
          subject: string | null
          user_id: string
        }
        Insert: {
          application_id?: string | null
          company: string
          created_at?: string
          email_date: string
          id?: string
          kind: string
          message_id: string
          proposed_status: string
          role?: string | null
          sender?: string | null
          subject?: string | null
          user_id?: string
        }
        Update: {
          application_id?: string | null
          company?: string
          created_at?: string
          email_date?: string
          id?: string
          kind?: string
          message_id?: string
          proposed_status?: string
          role?: string | null
          sender?: string | null
          subject?: string | null
          user_id?: string
        }
        Relationships: []
      }
      job_attachments: {
        Row: {
          application_id: string | null
          body: string | null
          created_at: string
          deleted_at: string | null
          file_bytes: number | null
          file_name: string | null
          file_path: string | null
          file_purged_at: string | null
          file_type: string | null
          id: string
          kind: string
          label: string
          reminder_id: string | null
          updated_at: string
          url: string | null
          user_id: string
        }
        Insert: {
          application_id?: string | null
          body?: string | null
          created_at?: string
          deleted_at?: string | null
          file_bytes?: number | null
          file_name?: string | null
          file_path?: string | null
          file_purged_at?: string | null
          file_type?: string | null
          id?: string
          kind: string
          label: string
          reminder_id?: string | null
          updated_at?: string
          url?: string | null
          user_id?: string
        }
        Update: {
          application_id?: string | null
          body?: string | null
          created_at?: string
          deleted_at?: string | null
          file_bytes?: number | null
          file_name?: string | null
          file_path?: string | null
          file_purged_at?: string | null
          file_type?: string | null
          id?: string
          kind?: string
          label?: string
          reminder_id?: string | null
          updated_at?: string
          url?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "job_attachments_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_attachments_reminder_id_fkey"
            columns: ["reminder_id"]
            isOneToOne: false
            referencedRelation: "application_reminders"
            referencedColumns: ["id"]
          },
        ]
      }
      lc_catalog: {
        Row: {
          aliases: string[]
          created_at: string
          difficulty: string
          id: string
          title: string
          topic: string
        }
        Insert: {
          aliases?: string[]
          created_at?: string
          difficulty: string
          id?: string
          title: string
          topic: string
        }
        Update: {
          aliases?: string[]
          created_at?: string
          difficulty?: string
          id?: string
          title?: string
          topic?: string
        }
        Relationships: []
      }
      leetcode_log: {
        Row: {
          catalog_id: string | null
          created_at: string
          deleted_at: string | null
          difficulty: string | null
          hints: string | null
          id: string
          inferred: boolean
          logical_date: string
          minutes: number | null
          notes: string | null
          redo: boolean
          result: string | null
          title: string
          topic: string | null
          user_id: string
        }
        Insert: {
          catalog_id?: string | null
          created_at?: string
          deleted_at?: string | null
          difficulty?: string | null
          hints?: string | null
          id?: string
          inferred?: boolean
          logical_date: string
          minutes?: number | null
          notes?: string | null
          redo?: boolean
          result?: string | null
          title: string
          topic?: string | null
          user_id?: string
        }
        Update: {
          catalog_id?: string | null
          created_at?: string
          deleted_at?: string | null
          difficulty?: string | null
          hints?: string | null
          id?: string
          inferred?: boolean
          logical_date?: string
          minutes?: number | null
          notes?: string | null
          redo?: boolean
          result?: string | null
          title?: string
          topic?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "leetcode_log_catalog_id_fkey"
            columns: ["catalog_id"]
            isOneToOne: false
            referencedRelation: "lc_catalog"
            referencedColumns: ["id"]
          },
        ]
      }
      life_experiences: {
        Row: {
          category: string
          completed_at: string | null
          created_at: string
          deleted_at: string | null
          id: string
          note: string | null
          rating: number | null
          recommended_by: string | null
          status: string
          title: string
          user_id: string
        }
        Insert: {
          category: string
          completed_at?: string | null
          created_at?: string
          deleted_at?: string | null
          id?: string
          note?: string | null
          rating?: number | null
          recommended_by?: string | null
          status?: string
          title: string
          user_id?: string
        }
        Update: {
          category?: string
          completed_at?: string | null
          created_at?: string
          deleted_at?: string | null
          id?: string
          note?: string | null
          rating?: number | null
          recommended_by?: string | null
          status?: string
          title?: string
          user_id?: string
        }
        Relationships: []
      }
      message_followups: {
        Row: {
          cards: Json
          created_at: string
          id: string
          message_id: string
          user_id: string
        }
        Insert: {
          cards: Json
          created_at?: string
          id?: string
          message_id: string
          user_id?: string
        }
        Update: {
          cards?: Json
          created_at?: string
          id?: string
          message_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "message_followups_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "message_log"
            referencedColumns: ["id"]
          },
        ]
      }
      message_log: {
        Row: {
          client_msg_id: string
          corrected: boolean
          corrected_tab: string | null
          created_at: string
          id: string
          model: string | null
          response: Json | null
          route: string | null
          tab: string | null
          text: string
          tool_calls: Json | null
          user_id: string
        }
        Insert: {
          client_msg_id: string
          corrected?: boolean
          corrected_tab?: string | null
          created_at?: string
          id?: string
          model?: string | null
          response?: Json | null
          route?: string | null
          tab?: string | null
          text: string
          tool_calls?: Json | null
          user_id?: string
        }
        Update: {
          client_msg_id?: string
          corrected?: boolean
          corrected_tab?: string | null
          created_at?: string
          id?: string
          model?: string | null
          response?: Json | null
          route?: string | null
          tab?: string | null
          text?: string
          tool_calls?: Json | null
          user_id?: string
        }
        Relationships: []
      }
      module_messages: {
        Row: {
          content: string
          created_at: string
          id: string
          module_id: string
          role: string
          user_id: string
        }
        Insert: {
          content: string
          created_at?: string
          id?: string
          module_id: string
          role: string
          user_id?: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          module_id?: string
          role?: string
          user_id?: string
        }
        Relationships: []
      }
      net_worth_snapshots: {
        Row: {
          checking: number | null
          created_at: string
          snapshot_date: string
          total: number
          user_id: string
          vanguard: number | null
        }
        Insert: {
          checking?: number | null
          created_at?: string
          snapshot_date: string
          total: number
          user_id?: string
          vanguard?: number | null
        }
        Update: {
          checking?: number | null
          created_at?: string
          snapshot_date?: string
          total?: number
          user_id?: string
          vanguard?: number | null
        }
        Relationships: []
      }
      notes: {
        Row: {
          body_format: string | null
          body: string
          created_at: string
          deleted_at: string | null
          done_at: string | null
          id: string
          journal_id: string | null
          kind: string
          logical_date: string
          title: string | null
          user_id: string
        }
        Insert: {
          body_format: string | null
          body: string
          created_at?: string
          deleted_at?: string | null
          done_at?: string | null
          id?: string
          journal_id?: string | null
          kind: string
          logical_date: string
          title?: string | null
          user_id?: string
        }
        Update: {
          body_format?: string | null
          body?: string
          created_at?: string
          deleted_at?: string | null
          done_at?: string | null
          id?: string
          journal_id?: string | null
          kind?: string
          logical_date?: string
          title?: string | null
          user_id?: string
        }
        Relationships: []
      }
      pending_proposals: {
        Row: {
          args: Json
          created_at: string
          expires_at: string
          id: string
          message_id: string | null
          tool: string
          used_at: string | null
          user_id: string
        }
        Insert: {
          args: Json
          created_at?: string
          expires_at?: string
          id?: string
          message_id?: string | null
          tool: string
          used_at?: string | null
          user_id?: string
        }
        Update: {
          args?: Json
          created_at?: string
          expires_at?: string
          id?: string
          message_id?: string | null
          tool?: string
          used_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pending_proposals_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "message_log"
            referencedColumns: ["id"]
          },
        ]
      }
      phases: {
        Row: {
          calorie_target: number | null
          created_at: string
          deleted_at: string | null
          description: string | null
          end_date: string | null
          id: string
          name: string | null
          protein_target_g: number | null
          start_date: string
          user_id: string
        }
        Insert: {
          calorie_target?: number | null
          created_at?: string
          deleted_at?: string | null
          description?: string | null
          end_date?: string | null
          id?: string
          name?: string | null
          protein_target_g?: number | null
          start_date: string
          user_id?: string
        }
        Update: {
          calorie_target?: number | null
          created_at?: string
          deleted_at?: string | null
          description?: string | null
          end_date?: string | null
          id?: string
          name?: string | null
          protein_target_g?: number | null
          start_date?: string
          user_id?: string
        }
        Relationships: []
      }
      plaid_items: {
        Row: {
          access_token: string
          created_at: string
          cursor: string | null
          env: string
          error_code: string | null
          id: string
          institution_name: string | null
          item_id: string
          kind: string
          last_synced_at: string | null
          status: string
          user_id: string
        }
        Insert: {
          access_token: string
          created_at?: string
          cursor?: string | null
          env: string
          error_code?: string | null
          id?: string
          institution_name?: string | null
          item_id: string
          kind: string
          last_synced_at?: string | null
          status?: string
          user_id?: string
        }
        Update: {
          access_token?: string
          created_at?: string
          cursor?: string | null
          env?: string
          error_code?: string | null
          id?: string
          institution_name?: string | null
          item_id?: string
          kind?: string
          last_synced_at?: string | null
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      plan_exercises: {
        Row: {
          created_at: string
          deleted_at: string | null
          exercise_id: string
          id: string
          plan_id: string
          position: number
          user_id: string
        }
        Insert: {
          created_at?: string
          deleted_at?: string | null
          exercise_id: string
          id?: string
          plan_id: string
          position: number
          user_id?: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          exercise_id?: string
          id?: string
          plan_id?: string
          position?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "plan_exercises_exercise_id_fkey"
            columns: ["exercise_id"]
            isOneToOne: false
            referencedRelation: "exercises"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "plan_exercises_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
        ]
      }
      plans: {
        Row: {
          created_at: string
          deleted_at: string | null
          id: string
          name: string
          user_id: string
        }
        Insert: {
          created_at?: string
          deleted_at?: string | null
          id?: string
          name: string
          user_id?: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          id?: string
          name?: string
          user_id?: string
        }
        Relationships: []
      }
      prep_completions: {
        Row: {
          curriculum_id: string
          done_at: string
          session: number
          user_id: string
        }
        Insert: {
          curriculum_id: string
          done_at?: string
          session: number
          user_id?: string
        }
        Update: {
          curriculum_id?: string
          done_at?: string
          session?: number
          user_id?: string
        }
        Relationships: []
      }
      recurring_reminder_occurrences: {
        Row: {
          created_at: string
          id: string
          occurrence: string
          recurring_id: string
          reminder_id: string | null
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          occurrence: string
          recurring_id: string
          reminder_id?: string | null
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          occurrence?: string
          recurring_id?: string
          reminder_id?: string | null
          user_id?: string
        }
        Relationships: []
      }
      recurring_reminders: {
        Row: {
          body: string
          created_at: string
          deleted_at: string | null
          id: string
          month: number | null
          month_day: number | null
          repeats: string
          saved_on: string
          start_date: string
          user_id: string
          weekdays: number[] | null
        }
        Insert: {
          body: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          month?: number | null
          month_day?: number | null
          repeats: string
          saved_on: string
          start_date: string
          user_id?: string
          weekdays?: number[] | null
        }
        Update: {
          body?: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          month?: number | null
          month_day?: number | null
          repeats?: string
          saved_on?: string
          start_date?: string
          user_id?: string
          weekdays?: number[] | null
        }
        Relationships: []
      }
      reminders: {
        Row: {
          body: string
          created_at: string
          deleted_at: string | null
          done_at: string | null
          due_date: string | null
          id: string
          noted_date: string
          surface_date: string | null
          user_id: string
        }
        Insert: {
          body: string
          created_at?: string
          deleted_at?: string | null
          done_at?: string | null
          due_date?: string | null
          id?: string
          noted_date: string
          surface_date?: string | null
          user_id?: string
        }
        Update: {
          body?: string
          created_at?: string
          deleted_at?: string | null
          done_at?: string | null
          due_date?: string | null
          id?: string
          noted_date?: string
          surface_date?: string | null
          user_id?: string
        }
        Relationships: []
      }
      resume_entries: {
        Row: {
          created_at: string
          dates_text: string | null
          deleted_at: string | null
          id: string
          kind: string
          org: string | null
          raw_tex: string | null
          tags: string[]
          tech: string | null
          title: string | null
          updated_at: string
          url: string | null
          user_id: string
        }
        Insert: {
          created_at?: string
          dates_text?: string | null
          deleted_at?: string | null
          id?: string
          kind: string
          org?: string | null
          raw_tex?: string | null
          tags?: string[]
          tech?: string | null
          title?: string | null
          updated_at?: string
          url?: string | null
          user_id?: string
        }
        Update: {
          created_at?: string
          dates_text?: string | null
          deleted_at?: string | null
          id?: string
          kind?: string
          org?: string | null
          raw_tex?: string | null
          tags?: string[]
          tech?: string | null
          title?: string | null
          updated_at?: string
          url?: string | null
          user_id?: string
        }
        Relationships: []
      }
      resume_bullets: {
        Row: {
          body: string
          created_at: string
          deleted_at: string | null
          entry_id: string
          format: string
          id: string
          source: string
          tags: string[]
          updated_at: string
          user_id: string
        }
        Insert: {
          body: string
          created_at?: string
          deleted_at?: string | null
          entry_id: string
          format?: string
          id?: string
          source?: string
          tags?: string[]
          updated_at?: string
          user_id?: string
        }
        Update: {
          body?: string
          created_at?: string
          deleted_at?: string | null
          entry_id?: string
          format?: string
          id?: string
          source?: string
          tags?: string[]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "resume_bullets_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: false
            referencedRelation: "resume_entries"
            referencedColumns: ["id"]
          },
        ]
      }
      resume_skill_lines: {
        Row: {
          body: string
          category: string
          created_at: string
          deleted_at: string | null
          id: string
          tags: string[]
          updated_at: string
          user_id: string
        }
        Insert: {
          body: string
          category: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          tags?: string[]
          updated_at?: string
          user_id?: string
        }
        Update: {
          body?: string
          category?: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          tags?: string[]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      resume_templates: {
        Row: {
          base_selection: Json
          base_text: string | null
          created_at: string
          deleted_at: string | null
          header_tex: string
          id: string
          line_fit: Json | null
          name: string
          preamble_tex: string
          skills_open_tex: string
          section_order: string[]
          tag_key: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          base_selection?: Json
          base_text?: string | null
          created_at?: string
          deleted_at?: string | null
          header_tex?: string
          id?: string
          line_fit?: Json | null
          name: string
          preamble_tex?: string
          skills_open_tex?: string
          section_order?: string[]
          tag_key?: string | null
          updated_at?: string
          user_id?: string
        }
        Update: {
          base_selection?: Json
          base_text?: string | null
          created_at?: string
          deleted_at?: string | null
          header_tex?: string
          id?: string
          line_fit?: Json | null
          name?: string
          preamble_tex?: string
          skills_open_tex?: string
          section_order?: string[]
          tag_key?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      runs: {
        Row: {
          calories_est: number | null
          created_at: string
          deleted_at: string | null
          distance_mi: number
          duration_sec: number
          id: string
          logical_date: string
          note: string | null
          user_id: string
          weight_lb_used: number | null
        }
        Insert: {
          calories_est?: number | null
          created_at?: string
          deleted_at?: string | null
          distance_mi: number
          duration_sec: number
          id?: string
          logical_date: string
          note?: string | null
          user_id?: string
          weight_lb_used?: number | null
        }
        Update: {
          calories_est?: number | null
          created_at?: string
          deleted_at?: string | null
          distance_mi?: number
          duration_sec?: number
          id?: string
          logical_date?: string
          note?: string | null
          user_id?: string
          weight_lb_used?: number | null
        }
        Relationships: []
      }
      saved_meal_items: {
        Row: {
          created_at: string
          deleted_at: string | null
          food_id: string
          id: string
          saved_meal_id: string
          servings: number
          user_id: string
        }
        Insert: {
          created_at?: string
          deleted_at?: string | null
          food_id: string
          id?: string
          saved_meal_id: string
          servings?: number
          user_id?: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          food_id?: string
          id?: string
          saved_meal_id?: string
          servings?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "saved_meal_items_food_id_fkey"
            columns: ["food_id"]
            isOneToOne: false
            referencedRelation: "foods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "saved_meal_items_saved_meal_id_fkey"
            columns: ["saved_meal_id"]
            isOneToOne: false
            referencedRelation: "saved_meals"
            referencedColumns: ["id"]
          },
        ]
      }
      application_status_stages: {
        Row: {
          closure_reason: string | null
          created_at: string
          deleted_at: string | null
          id: string
          stage: string | null
          status_id: string
          user_id: string
        }
        Insert: {
          closure_reason?: string | null
          created_at?: string
          deleted_at?: string | null
          id?: string
          stage?: string | null
          status_id: string
          user_id?: string
        }
        Update: {
          closure_reason?: string | null
          created_at?: string
          deleted_at?: string | null
          id?: string
          stage?: string | null
          status_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "application_status_stages_status_id_fkey"
            columns: ["status_id"]
            isOneToOne: false
            referencedRelation: "application_statuses"
            referencedColumns: ["id"]
          },
        ]
      }
      opportunity_details: {
        Row: {
          created_at: string
          deleted_at: string | null
          employment_type: string | null
          id: string
          location: string | null
          opportunity_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          deleted_at?: string | null
          employment_type?: string | null
          id?: string
          location?: string | null
          opportunity_id: string
          user_id?: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          employment_type?: string | null
          id?: string
          location?: string | null
          opportunity_id?: string
          user_id?: string
        }
        Relationships: []
      }
      documents: {
        Row: { id: string; user_id: string; kind: string; name: string; current_version_id: string | null; archived_at: string | null; deleted_at: string | null; created_at: string; updated_at: string }
        Insert: { id?: string; user_id?: string; kind: string; name: string; current_version_id?: string | null; archived_at?: string | null; deleted_at?: string | null; created_at?: string; updated_at?: string }
        Update: { id?: string; user_id?: string; kind?: string; name?: string; current_version_id?: string | null; archived_at?: string | null; deleted_at?: string | null; created_at?: string; updated_at?: string }
        Relationships: []
      }
      document_versions: {
        Row: { id: string; user_id: string; document_id: string; format: string; source: string; label: string | null; file_path: string | null; file_name: string | null; file_type: string | null; file_bytes: number | null; url: string | null; duplicated_from_id: string | null; copied_from_table: string | null; copied_from_id: string | null; archived_at: string | null; deleted_at: string | null; created_at: string; updated_at: string }
        Insert: { id?: string; user_id?: string; document_id: string; format: string; source: string; label?: string | null; file_path?: string | null; file_name?: string | null; file_type?: string | null; file_bytes?: number | null; url?: string | null; duplicated_from_id?: string | null; copied_from_table?: string | null; copied_from_id?: string | null; archived_at?: string | null; deleted_at?: string | null; created_at?: string; updated_at?: string }
        Update: { id?: string; user_id?: string; document_id?: string; format?: string; source?: string; label?: string | null; file_path?: string | null; file_name?: string | null; file_type?: string | null; file_bytes?: number | null; url?: string | null; duplicated_from_id?: string | null; copied_from_table?: string | null; copied_from_id?: string | null; archived_at?: string | null; deleted_at?: string | null; created_at?: string; updated_at?: string }
        Relationships: []
      }
      contacts: {
        Row: { id: string; user_id: string; name: string; organization: string | null; role: string | null; kind: string | null; email: string | null; phone: string | null; link: string | null; notes: string | null; reminder_id: string | null; archived_at: string | null; deleted_at: string | null; created_at: string; updated_at: string }
        Insert: { id?: string; user_id?: string; name: string; organization?: string | null; role?: string | null; kind?: string | null; email?: string | null; phone?: string | null; link?: string | null; notes?: string | null; reminder_id?: string | null; archived_at?: string | null; deleted_at?: string | null; created_at?: string; updated_at?: string }
        Update: { id?: string; user_id?: string; name?: string; organization?: string | null; role?: string | null; kind?: string | null; email?: string | null; phone?: string | null; link?: string | null; notes?: string | null; reminder_id?: string | null; archived_at?: string | null; deleted_at?: string | null; created_at?: string; updated_at?: string }
        Relationships: [
          { foreignKeyName: "contacts_reminder_id_fkey"; columns: ["reminder_id"]; isOneToOne: false; referencedRelation: "reminders"; referencedColumns: ["id"] },
        ]
      }
      contact_opportunities: {
        Row: { id: string; user_id: string; contact_id: string; opportunity_id: string; relationship: string | null; created_at: string; updated_at: string; deleted_at: string | null }
        Insert: { id?: string; user_id?: string; contact_id: string; opportunity_id: string; relationship?: string | null; created_at?: string; updated_at?: string; deleted_at?: string | null }
        Update: { id?: string; user_id?: string; contact_id?: string; opportunity_id?: string; relationship?: string | null; created_at?: string; updated_at?: string; deleted_at?: string | null }
        Relationships: [
          { foreignKeyName: "contact_opportunities_contact_id_fkey"; columns: ["contact_id"]; isOneToOne: false; referencedRelation: "contacts"; referencedColumns: ["id"] },
        ]
      }
      private_journal_keys: {
        Row: { id: string; user_id: string; public_key: string; wrapped_private_key: string; recovery_wrapped_data_key: string; wrapped_recovery_key: string; encrypted_at: string | null; history_forgotten_at: string | null; created_at: string; deleted_at: string | null }
        Insert: { id?: string; user_id?: string; public_key: string; wrapped_private_key: string; recovery_wrapped_data_key: string; wrapped_recovery_key: string; encrypted_at?: string | null; history_forgotten_at?: string | null; created_at?: string; deleted_at?: string | null }
        Update: { encrypted_at?: string | null }
        Relationships: []
      }
      private_journal_passkeys: {
        Row: { id: string; user_id: string; credential_id: string; prf_salt: string; wrapped_data_key: string; created_at: string; deleted_at: string | null }
        Insert: { id?: string; user_id?: string; credential_id: string; prf_salt: string; wrapped_data_key: string; created_at?: string; deleted_at?: string | null }
        Update: { deleted_at?: string | null }
        Relationships: []
      }
      contact_interactions: {
        Row: { id: string; user_id: string; contact_id: string; occurred_on: string; kind: string; summary: string | null; opportunity_id: string | null; created_at: string; updated_at: string; deleted_at: string | null }
        Insert: { id?: string; user_id?: string; contact_id: string; occurred_on: string; kind: string; summary?: string | null; opportunity_id?: string | null; created_at?: string; updated_at?: string; deleted_at?: string | null }
        Update: { id?: string; user_id?: string; contact_id?: string; occurred_on?: string; kind?: string; summary?: string | null; opportunity_id?: string | null; created_at?: string; updated_at?: string; deleted_at?: string | null }
        Relationships: [
          { foreignKeyName: "contact_interactions_contact_id_fkey"; columns: ["contact_id"]; isOneToOne: false; referencedRelation: "contacts"; referencedColumns: ["id"] },
        ]
      }
      opportunity_documents: {
        Row: { id: string; user_id: string; opportunity_id: string; version_id: string; document_id: string; use: string; submitted_at: string | null; document_name: string; document_kind: string; version_label: string | null; format: string; file_path: string | null; file_name: string | null; file_type: string | null; file_bytes: number | null; url: string | null; created_at: string; updated_at: string; deleted_at: string | null }
        Insert: { id?: string; user_id?: string; opportunity_id: string; version_id: string; document_id: string; use: string; submitted_at?: string | null; document_name: string; document_kind: string; version_label?: string | null; format: string; file_path?: string | null; file_name?: string | null; file_type?: string | null; file_bytes?: number | null; url?: string | null; created_at?: string; updated_at?: string; deleted_at?: string | null }
        Update: { id?: string; user_id?: string; opportunity_id?: string; version_id?: string; document_id?: string; use?: string; submitted_at?: string | null; document_name?: string; document_kind?: string; version_label?: string | null; format?: string; file_path?: string | null; file_name?: string | null; file_type?: string | null; file_bytes?: number | null; url?: string | null; created_at?: string; updated_at?: string; deleted_at?: string | null }
        Relationships: []
      }
      interview_events: {
        Row: { id: string; user_id: string; callback_id: string; opportunity_id: string | null; status: string; starts_at: string | null; time_zone: string | null; duration_minutes: number | null; round_label: string | null; meeting_details: string | null; contact_details: string | null; prep_notes: string | null; reminder_id: string | null; created_at: string; updated_at: string; deleted_at: string | null }
        Insert: { id?: string; user_id?: string; callback_id: string; opportunity_id?: string | null; status?: string; starts_at?: string | null; time_zone?: string | null; duration_minutes?: number | null; round_label?: string | null; meeting_details?: string | null; contact_details?: string | null; prep_notes?: string | null; reminder_id?: string | null; created_at?: string; updated_at?: string; deleted_at?: string | null }
        Update: { id?: string; user_id?: string; callback_id?: string; opportunity_id?: string | null; status?: string; starts_at?: string | null; time_zone?: string | null; duration_minutes?: number | null; round_label?: string | null; meeting_details?: string | null; contact_details?: string | null; prep_notes?: string | null; reminder_id?: string | null; created_at?: string; updated_at?: string; deleted_at?: string | null }
        Relationships: []
      }
      interview_event_changes: {
        Row: { id: string; user_id: string; event_id: string; callback_id: string; change: string; from_date: string | null; from_starts_at: string | null; from_time_zone: string | null; to_date: string | null; to_starts_at: string | null; to_time_zone: string | null; note: string | null; created_at: string; deleted_at: string | null }
        Insert: { id?: string; user_id?: string; event_id: string; callback_id: string; change: string; from_date?: string | null; from_starts_at?: string | null; from_time_zone?: string | null; to_date?: string | null; to_starts_at?: string | null; to_time_zone?: string | null; note?: string | null; created_at?: string; deleted_at?: string | null }
        Update: { id?: string; user_id?: string; event_id?: string; callback_id?: string; change?: string; from_date?: string | null; from_starts_at?: string | null; from_time_zone?: string | null; to_date?: string | null; to_starts_at?: string | null; to_time_zone?: string | null; note?: string | null; created_at?: string; deleted_at?: string | null }
        Relationships: []
      }
      prep_activity_types: {
        Row: { id: string; user_id: string; name: string; position: number; archived_at: string | null; created_at: string; updated_at: string; deleted_at: string | null }
        Insert: { id?: string; user_id?: string; name: string; position: number; archived_at?: string | null; created_at?: string; updated_at?: string; deleted_at?: string | null }
        Update: { id?: string; user_id?: string; name?: string; position?: number; archived_at?: string | null; created_at?: string; updated_at?: string; deleted_at?: string | null }
        Relationships: []
      }
      prep_entries: {
        Row: { id: string; user_id: string; logical_date: string; activity_type_id: string; duration_minutes: number | null; quantity: number | null; unit: string | null; notes: string | null; resources: string | null; opportunity_id: string | null; created_at: string; updated_at: string; deleted_at: string | null }
        Insert: { id?: string; user_id?: string; logical_date: string; activity_type_id: string; duration_minutes?: number | null; quantity?: number | null; unit?: string | null; notes?: string | null; resources?: string | null; opportunity_id?: string | null; created_at?: string; updated_at?: string; deleted_at?: string | null }
        Update: { id?: string; user_id?: string; logical_date?: string; activity_type_id?: string; duration_minutes?: number | null; quantity?: number | null; unit?: string | null; notes?: string | null; resources?: string | null; opportunity_id?: string | null; created_at?: string; updated_at?: string; deleted_at?: string | null }
        Relationships: []
      }
      application_statuses: {
        Row: { created_at: string; deleted_at: string | null; id: string; key: string | null; name: string; position: number; user_id: string }
        Insert: { created_at?: string; deleted_at?: string | null; id?: string; key?: string | null; name: string; position: number; user_id?: string }
        Update: { created_at?: string; deleted_at?: string | null; id?: string; key?: string | null; name?: string; position?: number; user_id?: string }
        Relationships: []
      }
      experience_categories: {
        Row: { created_at: string; deleted_at: string | null; id: string; key: string | null; name: string; position: number; user_id: string }
        Insert: { created_at?: string; deleted_at?: string | null; id?: string; key?: string | null; name: string; position: number; user_id?: string }
        Update: { created_at?: string; deleted_at?: string | null; id?: string; key?: string | null; name?: string; position?: number; user_id?: string }
        Relationships: []
      }
      spend_categories: {
        Row: { created_at: string; deleted_at: string | null; id: string; key: string | null; name: string; position: number; user_id: string }
        Insert: { created_at?: string; deleted_at?: string | null; id?: string; key?: string | null; name: string; position: number; user_id?: string }
        Update: { created_at?: string; deleted_at?: string | null; id?: string; key?: string | null; name?: string; position?: number; user_id?: string }
        Relationships: []
      }
      saved_spends: {
        Row: { aliases: string[]; amount: number | null; category: string; created_at: string; deleted_at: string | null; id: string; meal_id: string | null; name: string; user_id: string }
        Insert: { aliases?: string[]; amount?: number | null; category?: string; created_at?: string; deleted_at?: string | null; id?: string; meal_id?: string | null; name: string; user_id?: string }
        Update: { aliases?: string[]; amount?: number | null; category?: string; created_at?: string; deleted_at?: string | null; id?: string; meal_id?: string | null; name?: string; user_id?: string }
        Relationships: [
          { foreignKeyName: "saved_spends_meal_id_fkey"; columns: ["meal_id"]; isOneToOne: false; referencedRelation: "saved_meals"; referencedColumns: ["id"] },
        ]
      }
      macro_targets: {
        Row: { user_id: string; effective_on: string; carbs_g: number | null; fat_g: number | null }
        Insert: { user_id?: string; effective_on: string; carbs_g?: number | null; fat_g?: number | null }
        Update: { user_id?: string; effective_on?: string; carbs_g?: number | null; fat_g?: number | null }
        Relationships: []
      }
      saved_meals: {
        Row: {
          aliases: string[]
          calories: number
          carbs_g: number | null
          created_at: string
          deleted_at: string | null
          fat_g: number | null
          id: string
          name: string
          portion_unit: string
          price: number | null
          protein_g: number
          user_id: string
        }
        Insert: {
          aliases?: string[]
          calories: number
          carbs_g?: number | null
          created_at?: string
          deleted_at?: string | null
          fat_g?: number | null
          id?: string
          name: string
          portion_unit?: string
          price?: number | null
          protein_g: number
          user_id?: string
        }
        Update: {
          aliases?: string[]
          calories?: number
          carbs_g?: number | null
          created_at?: string
          deleted_at?: string | null
          fat_g?: number | null
          id?: string
          name?: string
          portion_unit?: string
          price?: number | null
          protein_g?: number
          user_id?: string
        }
        Relationships: []
      }
      season_endings: {
        Row: {
          created_at: string
          deleted_at: string | null
          emailed_at: string | null
          ends_on: string
          id: string
          last_error: string | null
          nudged_at: string | null
          recap_seen_at: string | null
          season_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          deleted_at?: string | null
          emailed_at?: string | null
          ends_on: string
          id?: string
          last_error?: string | null
          nudged_at?: string | null
          recap_seen_at?: string | null
          season_id: string
          user_id?: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          emailed_at?: string | null
          ends_on?: string
          id?: string
          last_error?: string | null
          nudged_at?: string | null
          recap_seen_at?: string | null
          season_id?: string
          user_id?: string
        }
        Relationships: []
      }
      season_journals: {
        Row: {
          created_at: string
          deleted_at: string | null
          id: string
          journal_id: string | null
          kind: string
          season_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          deleted_at?: string | null
          id?: string
          journal_id?: string | null
          kind: string
          season_id: string
          user_id?: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          id?: string
          journal_id?: string | null
          kind?: string
          season_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "season_journals_journal_id_fkey"
            columns: ["journal_id"]
            isOneToOne: false
            referencedRelation: "journals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "season_journals_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: false
            referencedRelation: "seasons"
            referencedColumns: ["id"]
          },
        ]
      }
      season_notes: {
        Row: {
          body: string
          created_at: string
          deleted_at: string | null
          id: string
          label: string | null
          noted_on: string | null
          position: number
          season_id: string
          user_id: string
        }
        Insert: {
          body: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          label?: string | null
          noted_on?: string | null
          position: number
          season_id: string
          user_id?: string
        }
        Update: {
          body?: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          label?: string | null
          noted_on?: string | null
          position?: number
          season_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "season_notes_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: false
            referencedRelation: "seasons"
            referencedColumns: ["id"]
          },
        ]
      }
      seasons: {
        Row: {
          created_at: string
          deleted_at: string | null
          ends_on: string | null
          id: string
          name: string
          plan: string
          position: number
          starts_on: string | null
          user_id: string
        }
        Insert: {
          created_at?: string
          deleted_at?: string | null
          ends_on?: string | null
          id?: string
          name: string
          plan?: string
          position: number
          starts_on?: string | null
          user_id?: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          ends_on?: string | null
          id?: string
          name?: string
          plan?: string
          position?: number
          starts_on?: string | null
          user_id?: string
        }
        Relationships: []
      }
      sets: {
        Row: {
          created_at: string
          deleted_at: string | null
          exercise_id: string
          id: string
          reps: number
          set_number: number
          user_id: string
          variant: string | null
          weight_lb: number | null
          workout_id: string
        }
        Insert: {
          created_at?: string
          deleted_at?: string | null
          exercise_id: string
          id?: string
          reps: number
          set_number: number
          user_id?: string
          variant?: string | null
          weight_lb?: number | null
          workout_id: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          exercise_id?: string
          id?: string
          reps?: number
          set_number?: number
          user_id?: string
          variant?: string | null
          weight_lb?: number | null
          workout_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sets_exercise_id_fkey"
            columns: ["exercise_id"]
            isOneToOne: false
            referencedRelation: "exercises"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sets_workout_id_fkey"
            columns: ["workout_id"]
            isOneToOne: false
            referencedRelation: "workout_history"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sets_workout_id_fkey"
            columns: ["workout_id"]
            isOneToOne: false
            referencedRelation: "workouts"
            referencedColumns: ["id"]
          },
        ]
      }
      settings: {
        Row: {
          archived_tabs: string[]
          calorie_target: number
          confidence_threshold: number
          chess_username: string | null
          context_blurb: string | null
          eod_from_hour: number
          id: number
          protein_target_g: number
          resume_prompt: string | null
          rest_seconds: number
          spending_rolling_days: number
          spending_since: string
          timezone: string
          user_id: string
          watch_off_at: string | null
        }
        Insert: {
          archived_tabs?: string[]
          calorie_target?: number
          confidence_threshold?: number
          chess_username?: string | null
          context_blurb?: string | null
          eod_from_hour?: number
          id?: number
          protein_target_g?: number
          resume_prompt?: string | null
          rest_seconds?: number
          spending_rolling_days?: number
          spending_since?: string
          timezone?: string
          user_id?: string
          watch_off_at?: string | null
        }
        Update: {
          archived_tabs?: string[]
          calorie_target?: number
          confidence_threshold?: number
          chess_username?: string | null
          context_blurb?: string | null
          eod_from_hour?: number
          id?: number
          protein_target_g?: number
          resume_prompt?: string | null
          rest_seconds?: number
          spending_rolling_days?: number
          spending_since?: string
          timezone?: string
          user_id?: string
          watch_off_at?: string | null
        }
        Relationships: []
      }
      spending: {
        Row: {
          amount: number
          category: string
          created_at: string
          deleted_at: string | null
          finance_transaction_id: string | null
          food_log_id: string | null
          id: string
          logical_date: string
          note: string | null
          user_id: string
          what: string
        }
        Insert: {
          amount: number
          category?: string
          created_at?: string
          deleted_at?: string | null
          finance_transaction_id?: string | null
          food_log_id?: string | null
          id?: string
          logical_date: string
          note?: string | null
          user_id?: string
          what: string
        }
        Update: {
          amount?: number
          category?: string
          created_at?: string
          deleted_at?: string | null
          finance_transaction_id?: string | null
          food_log_id?: string | null
          id?: string
          logical_date?: string
          note?: string | null
          user_id?: string
          what?: string
        }
        Relationships: []
      }
      subscriptions: {
        Row: {
          amount: number
          cadence: string
          cancelled_on: string | null
          created_at: string
          deleted_at: string | null
          id: string
          name: string
          note: string | null
          started_on: string
          user_id: string
        }
        Insert: {
          amount: number
          cadence: string
          cancelled_on?: string | null
          created_at?: string
          deleted_at?: string | null
          id?: string
          name: string
          note?: string | null
          started_on: string
          user_id?: string
        }
        Update: {
          amount?: number
          cadence?: string
          cancelled_on?: string | null
          created_at?: string
          deleted_at?: string | null
          id?: string
          name?: string
          note?: string | null
          started_on?: string
          user_id?: string
        }
        Relationships: []
      }
      vanguard_holdings: {
        Row: {
          created_at: string
          deleted_at: string | null
          fund: string
          id: string
          plaid_item: string | null
          plaid_key: string | null
          shares: number
          updated_at: string
          user_id: string
          value: number
        }
        Insert: {
          created_at?: string
          deleted_at?: string | null
          fund: string
          id?: string
          plaid_item?: string | null
          plaid_key?: string | null
          shares: number
          updated_at?: string
          user_id?: string
          value: number
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          fund?: string
          id?: string
          plaid_item?: string | null
          plaid_key?: string | null
          shares?: number
          updated_at?: string
          user_id?: string
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "vanguard_holdings_plaid_item_fkey"
            columns: ["plaid_item"]
            isOneToOne: false
            referencedRelation: "plaid_items"
            referencedColumns: ["id"]
          },
        ]
      }
      watch_items: {
        Row: {
          closed_at: string | null
          data: Json
          first_seen: string
          key: string
          source_id: string
          user_id: string
        }
        Insert: {
          closed_at?: string | null
          data: Json
          first_seen?: string
          key: string
          source_id: string
          user_id?: string
        }
        Update: {
          closed_at?: string | null
          data?: Json
          first_seen?: string
          key?: string
          source_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "watch_items_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "watch_sources"
            referencedColumns: ["id"]
          },
        ]
      }
      watch_sources: {
        Row: {
          config: Json
          created_at: string
          data: Json | null
          enabled: boolean
          error: string | null
          every_minutes: number
          fetched_at: string | null
          id: string
          kind: string
          position: number
          seen_at: string | null
          title: string
          tried_at: string | null
          user_id: string
        }
        Insert: {
          config?: Json
          created_at?: string
          data?: Json | null
          enabled?: boolean
          error?: string | null
          every_minutes?: number
          fetched_at?: string | null
          id?: string
          kind: string
          position?: number
          seen_at?: string | null
          title: string
          tried_at?: string | null
          user_id?: string
        }
        Update: {
          config?: Json
          created_at?: string
          data?: Json | null
          enabled?: boolean
          error?: string | null
          every_minutes?: number
          fetched_at?: string | null
          id?: string
          kind?: string
          position?: number
          seen_at?: string | null
          title?: string
          tried_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      tracker_groups: {
        Row: { created_at: string; deleted_at: string | null; icon: string; id: string; member_ids: string[]; name: string; rows: Json; user_id: string }
        Insert: { created_at?: string; deleted_at?: string | null; icon?: string; id?: string; member_ids: string[]; name: string; rows?: Json; user_id?: string }
        Update: { created_at?: string; deleted_at?: string | null; icon?: string; id?: string; member_ids?: string[]; name?: string; rows?: Json; user_id?: string }
        Relationships: []
      }
      dashboard_order: {
        Row: { card_ids: string[]; user_id: string }
        Insert: { card_ids: string[]; user_id?: string }
        Update: { card_ids?: string[]; user_id?: string }
        Relationships: []
      }
      home_cards: {
        Row: {
          id: number
          rows: Json
          updated_at: string
          user_id: string
        }
        Insert: {
          id?: number
          rows?: Json
          updated_at?: string
          user_id?: string
        }
        Update: {
          id?: number
          rows?: Json
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      mock_answers: {
        Row: {
          content_score: number
          created_at: string
          duration_seconds: number
          feedback: Json
          final_score: number
          id: string
          model: string
          question_id: string
          target_time_seconds: number
          transcription: string
          user_id: string
          yap_penalty: number
        }
        Insert: {
          content_score: number
          created_at?: string
          duration_seconds: number
          feedback: Json
          final_score: number
          id?: string
          model: string
          question_id: string
          target_time_seconds: number
          transcription: string
          user_id?: string
          yap_penalty: number
        }
        Update: {
          content_score?: number
          created_at?: string
          duration_seconds?: number
          feedback?: Json
          final_score?: number
          id?: string
          model?: string
          question_id?: string
          target_time_seconds?: number
          transcription?: string
          user_id?: string
          yap_penalty?: number
        }
        Relationships: [
          {
            foreignKeyName: "mock_answers_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "mock_questions"
            referencedColumns: ["id"]
          },
        ]
      }
      mock_questions: {
        Row: {
          area: string
          created_at: string
          id: string
          model: string
          position: number
          question: string
          rubric: Json
          session_id: string
          target_time_seconds: number
          user_id: string
        }
        Insert: {
          area: string
          created_at?: string
          id?: string
          model: string
          position: number
          question: string
          rubric: Json
          session_id: string
          target_time_seconds: number
          user_id?: string
        }
        Update: {
          area?: string
          created_at?: string
          id?: string
          model?: string
          position?: number
          question?: string
          rubric?: Json
          session_id?: string
          target_time_seconds?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mock_questions_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "mock_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      mock_sessions: {
        Row: {
          company: string
          context: string
          created_at: string
          deleted_at: string | null
          id: string
          include_fit: boolean
          pdf_name: string | null
          role: string
          user_id: string
        }
        Insert: {
          company?: string
          context?: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          include_fit?: boolean
          pdf_name?: string | null
          role: string
          user_id?: string
        }
        Update: {
          company?: string
          context?: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          include_fit?: boolean
          pdf_name?: string | null
          role?: string
          user_id?: string
        }
        Relationships: []
      }
      mock_settings: {
        Row: {
          architect_model: string
          grader_model: string
          id: number
          updated_at: string
          user_id: string
        }
        Insert: {
          architect_model?: string
          grader_model?: string
          id?: number
          updated_at?: string
          user_id?: string
        }
        Update: {
          architect_model?: string
          grader_model?: string
          id?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      workout_log: {
        Row: {
          created_at: string
          deleted_at: string | null
          distance: number | null
          duration: string | null
          exercise: string
          id: string
          logical_date: string
          notes: string | null
          reps: number | null
          rpe: number | null
          seconds: number | null
          set_order: number
          started: string
          user_id: string
          weight: number | null
          workout_name: string
        }
        Insert: {
          created_at?: string
          deleted_at?: string | null
          distance?: number | null
          duration?: string | null
          exercise: string
          id?: string
          logical_date: string
          notes?: string | null
          reps?: number | null
          rpe?: number | null
          seconds?: number | null
          set_order?: number
          started: string
          user_id?: string
          weight?: number | null
          workout_name: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          distance?: number | null
          duration?: string | null
          exercise?: string
          id?: string
          logical_date?: string
          notes?: string | null
          reps?: number | null
          rpe?: number | null
          seconds?: number | null
          set_order?: number
          started?: string
          user_id?: string
          weight?: number | null
          workout_name?: string
        }
        Relationships: []
      }
      push_settings: {
        Row: {
          chess_on: boolean
          chess_since: number | null
          digest_at: string
          digest_on: boolean
          id: number
          overdue_on: boolean
          quiet_end: string
          quiet_start: string
          repeat_hours: number
          updated_at: string
          user_id: string
        }
        Insert: {
          chess_on?: boolean
          chess_since?: number | null
          digest_at?: string
          digest_on?: boolean
          id?: number
          overdue_on?: boolean
          quiet_end?: string
          quiet_start?: string
          repeat_hours?: number
          updated_at?: string
          user_id?: string
        }
        Update: {
          chess_on?: boolean
          chess_since?: number | null
          digest_at?: string
          digest_on?: boolean
          id?: number
          overdue_on?: boolean
          quiet_end?: string
          quiet_start?: string
          repeat_hours?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      feedback: {
        Row: { app_version: string | null; created_at: string; deleted_at: string | null; id: string; message: string; path: string | null; read_at: string | null; sender: string | null; user_agent: string | null; user_id: string }
        Insert: { app_version?: string | null; created_at?: string; deleted_at?: string | null; id?: string; message: string; path?: string | null; read_at?: string | null; sender?: string | null; user_agent?: string | null; user_id?: string }
        Update: { app_version?: string | null; created_at?: string; deleted_at?: string | null; id?: string; message?: string; path?: string | null; read_at?: string | null; sender?: string | null; user_agent?: string | null; user_id?: string }
        Relationships: []
      }
      push_subscriptions: {
        Row: { auth: string; created_at: string; deleted_at: string | null; device: string | null; endpoint: string; id: string; last_ok_at: string | null; p256dh: string; user_id: string }
        Insert: { auth: string; created_at?: string; deleted_at?: string | null; device?: string | null; endpoint: string; id?: string; last_ok_at?: string | null; p256dh: string; user_id?: string }
        Update: { auth?: string; created_at?: string; deleted_at?: string | null; device?: string | null; endpoint?: string; id?: string; last_ok_at?: string | null; p256dh?: string; user_id?: string }
        Relationships: []
      }
      push_log: {
        Row: { id: number; item_key: string; kind: string; sent_at: string; user_id: string }
        Insert: { id?: number; item_key: string; kind: string; sent_at?: string; user_id?: string }
        Update: { id?: number; item_key?: string; kind?: string; sent_at?: string; user_id?: string }
        Relationships: []
      }
      account_deletions: {
        Row: { deleted_user: string; rows_deleted: Json; files_deleted: number; rows_deleted_at: string | null; auth_deleted_at: string | null }
        Insert: { deleted_user: string; rows_deleted?: Json; files_deleted?: number; rows_deleted_at?: string | null; auth_deleted_at?: string | null }
        Update: { deleted_user?: string; rows_deleted?: Json; files_deleted?: number; rows_deleted_at?: string | null; auth_deleted_at?: string | null }
        Relationships: []
      }
      user_features: {
        Row: { enabled: boolean; feature: string; updated_at: string; user_id: string }
        Insert: { enabled?: boolean; feature: string; updated_at?: string; user_id?: string }
        Update: { enabled?: boolean; feature?: string; updated_at?: string; user_id?: string }
        Relationships: []
      }
      onboarding: {
        Row: {
          banner: string
          checklist_dismissed_at: string | null
          checklist_done: string[]
          done_at: string | null
          first_log_at: string | null
          intent_other: string | null
          intents: string[]
          nudge_hour: number | null
          path: string | null
          season_banner_dismissed_at: string | null
          started_at: string
          started_on: string | null
          step: string
          tabs: string[]
          user_id: string
        }
        Insert: { user_id?: string }
        Update: {
          banner?: string
          checklist_dismissed_at?: string | null
          checklist_done?: string[]
          done_at?: string | null
          first_log_at?: string | null
          intent_other?: string | null
          intents?: string[]
          nudge_hour?: number | null
          path?: string | null
          season_banner_dismissed_at?: string | null
          started_on?: string | null
          step?: string
          tabs?: string[]
        }
        Relationships: []
      }
      health_setup: {
        Row: { direction: string | null; focus: string[]; pace: number | null; screen: string | null; status: string; updated_at: string; user_id: string }
        Insert: { user_id?: string }
        Update: { direction?: string | null; focus?: string[]; pace?: number | null; screen?: string | null; status?: string; updated_at?: string }
        Relationships: []
      }
      onboarding_events: {
        Row: { created_at: string; id: string; name: string; user_id: string | null; value: Json | null }
        Insert: { name: string; user_id?: string | null; value?: Json | null }
        Update: never
        Relationships: []
      }
      invites: {
        Row: {
          ai_enabled: boolean
          code: string
          deleted_at: string | null
          email: string
          id: string
          invited_at: string
          used_at: string | null
          user_id: string
        }
        Insert: { ai_enabled?: boolean; email: string; user_id?: string }
        Update: { deleted_at?: string | null }
        Relationships: []
      }
      beta_candidate_entries: {
        Row: { body: string; candidate_id: string; created_at: string; date_approx: boolean; deleted_at: string | null; id: string; kind: string; noted_on: string; user_id: string }
        Insert: { body: string; candidate_id: string; kind: string; noted_on?: string; user_id?: string }
        Update: { body?: string; deleted_at?: string | null; noted_on?: string }
        Relationships: []
      }
      beta_candidates: {
        Row: {
          account_email: string | null
          contact: string | null
          created_at: string
          deleted_at: string | null
          feedback: string
          id: string
          name: string
          notes: string
          status: string
          status_changed_at: string | null
          updated_at: string
          updates: string
          user_id: string
        }
        Insert: {
          contact?: string | null
          feedback?: string
          name: string
          notes?: string
          status?: string
          updates?: string
          user_id?: string
        }
        Update: {
          contact?: string | null
          deleted_at?: string | null
          feedback?: string
          name?: string
          notes?: string
          status?: string
          updated_at?: string
          updates?: string
        }
        Relationships: []
      }
      weekly_email: {
        Row: {
          enabled: boolean
          hide_empty: boolean
          id: number
          last_error: string | null
          last_sent_on: string | null
          season_end_email: boolean
          sections: string[]
          send_day: number
          send_hour: number
          updated_at: string
          user_id: string
        }
        Insert: {
          enabled?: boolean
          hide_empty?: boolean
          id?: number
          last_error?: string | null
          last_sent_on?: string | null
          season_end_email?: boolean
          sections?: string[]
          send_day?: number
          send_hour?: number
          updated_at?: string
          user_id?: string
        }
        Update: {
          enabled?: boolean
          hide_empty?: boolean
          id?: number
          last_error?: string | null
          last_sent_on?: string | null
          season_end_email?: boolean
          sections?: string[]
          send_day?: number
          send_hour?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      weights: {
        Row: {
          created_at: string
          deleted_at: string | null
          id: string
          logical_date: string
          note: string | null
          user_id: string
          weight_lb: number
        }
        Insert: {
          created_at?: string
          deleted_at?: string | null
          id?: string
          logical_date: string
          note?: string | null
          user_id?: string
          weight_lb: number
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          id?: string
          logical_date?: string
          note?: string | null
          user_id?: string
          weight_lb?: number
        }
        Relationships: []
      }
      workouts: {
        Row: {
          created_at: string
          deleted_at: string | null
          ended_at: string | null
          id: string
          logical_date: string
          plan_id: string | null
          skipped_exercise_ids: string[]
          started_at: string
          status: string
          user_id: string
        }
        Insert: {
          created_at?: string
          deleted_at?: string | null
          ended_at?: string | null
          id?: string
          logical_date: string
          plan_id?: string | null
          skipped_exercise_ids?: string[]
          started_at: string
          status?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          ended_at?: string | null
          id?: string
          logical_date?: string
          plan_id?: string | null
          skipped_exercise_ids?: string[]
          started_at?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workouts_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      callback_counts: {
        Row: {
          kind: string | null
          n: number | null
        }
        Relationships: []
      }
      daily_totals: {
        Row: {
          calorie_target: number | null
          calories: number | null
          carbs_g: number | null
          entries: number | null
          fat_g: number | null
          logical_date: string | null
          protein_g: number | null
          protein_target_g: number | null
        }
        Relationships: []
      }
      lift_daily: {
        Row: {
          best_reps: number | null
          best_weight: number | null
          e1rm: number | null
          exercise_id: string | null
          logical_date: string | null
          max_reps: number | null
          sets: number | null
          volume: number | null
        }
        Relationships: [
          {
            foreignKeyName: "sets_exercise_id_fkey"
            columns: ["exercise_id"]
            isOneToOne: false
            referencedRelation: "exercises"
            referencedColumns: ["id"]
          },
        ]
      }
      open_application_reminders: {
        Row: {
          company: string | null
          created_at: string | null
          id: string | null
          noted_date: string | null
          position: string | null
        }
        Relationships: []
      }
      open_long_term_reminders: {
        Row: {
          body: string | null
          created_at: string | null
          due_date: string | null
          id: string | null
          noted_date: string | null
          surface_date: string | null
          surfaced: boolean | null
        }
        Insert: {
          body?: string | null
          created_at?: string | null
          due_date?: string | null
          id?: string | null
          noted_date?: string | null
          surface_date?: string | null
          surfaced?: boolean | null
        }
        Update: {
          body?: string | null
          created_at?: string | null
          due_date?: string | null
          id?: string | null
          noted_date?: string | null
          surface_date?: string | null
          surfaced?: boolean | null
        }
        Relationships: []
      }
      open_reminders: {
        Row: {
          body: string | null
          created_at: string | null
          due_date: string | null
          id: string | null
          noted_date: string | null
          repeats: boolean | null
          surface_date: string | null
        }
        Insert: {
          body?: string | null
          created_at?: string | null
          due_date?: string | null
          id?: string | null
          noted_date?: string | null
          repeats?: boolean | null
          surface_date?: string | null
        }
        Update: {
          body?: string | null
          created_at?: string | null
          due_date?: string | null
          id?: string | null
          noted_date?: string | null
          repeats?: boolean | null
          surface_date?: string | null
        }
        Relationships: []
      }
      open_recurring_reminders: {
        Row: {
          body: string | null
          created_at: string | null
          id: string | null
          month: number | null
          month_day: number | null
          next_date: string | null
          repeats: string | null
          start_date: string | null
          weekdays: number[] | null
        }
        Insert: {
          body?: string | null
          created_at?: string | null
          id?: string | null
          month?: number | null
          month_day?: number | null
          next_date?: string | null
          repeats?: string | null
          start_date?: string | null
          weekdays?: number[] | null
        }
        Update: {
          body?: string | null
          created_at?: string | null
          id?: string | null
          month?: number | null
          month_day?: number | null
          next_date?: string | null
          repeats?: string | null
          start_date?: string | null
          weekdays?: number[] | null
        }
        Relationships: []
      }
      opportunities_v1: {
        Row: {
          application_id: string | null
          applied_on: string | null
          captured_on: string | null
          closure_reason: string | null
          created_at: string | null
          description: string | null
          id: string | null
          link: string | null
          next_action_reminder_id: string | null
          organization: string | null
          role: string | null
          stage: string | null
          status_label: string | null
          to_apply_id: string | null
          user_id: string | null
        }
        Relationships: []
      }
      redo_queue: {
        Row: {
          catalog_id: string | null
          created_at: string | null
          deleted_at: string | null
          difficulty: string | null
          hints: string | null
          id: string | null
          inferred: boolean | null
          logical_date: string | null
          minutes: number | null
          notes: string | null
          redo: boolean | null
          result: string | null
          title: string | null
          topic: string | null
        }
        Relationships: [
          {
            foreignKeyName: "leetcode_log_catalog_id_fkey"
            columns: ["catalog_id"]
            isOneToOne: false
            referencedRelation: "lc_catalog"
            referencedColumns: ["id"]
          },
        ]
      }
      weekly_weights: {
        Row: {
          avg_lb: number | null
          n: number | null
          week_start: string | null
        }
        Relationships: []
      }
      workout_history: {
        Row: {
          ended_at: string | null
          id: string | null
          logical_date: string | null
          minutes: number | null
          plan_id: string | null
          plan_name: string | null
          sets: number | null
          started_at: string | null
          status: string | null
        }
        Relationships: [
          {
            foreignKeyName: "workouts_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      save_push_subscription: {
        Args: { p_endpoint: string; p_p256dh: string; p_auth: string; p_device?: string | null }
        Returns: Json
      }
      remove_push_subscription: {
        Args: { p_endpoint: string }
        Returns: Json
      }
      add_resume_entry: {
        Args: {
          p_kind: string; p_title: string | null; p_org: string | null; p_tech: string | null; p_dates_text: string | null
          p_url: string | null; p_raw_tex: string | null; p_tags?: string[]; p_tool?: string
        }
        Returns: Json
      }
      update_resume_entry: {
        Args: {
          p_id: string; p_title: string | null; p_org: string | null; p_tech: string | null; p_dates_text: string | null
          p_url: string | null; p_raw_tex: string | null; p_tags: string[]; p_tool?: string
        }
        Returns: Json
      }
      delete_recurring_reminder: { Args: { p_id: string; p_tool?: string }; Returns: Json }
      delete_resume_entry: { Args: { p_id: string; p_tool?: string }; Returns: Json }
      save_bullet_to_bank: {
        Args: { p_entry_id: string; p_body: string; p_format?: string; p_tags?: string[]; p_source?: string; p_tool?: string }
        Returns: Json
      }
      update_resume_bullet: { Args: { p_id: string; p_body: string; p_format: string; p_tags: string[]; p_tool?: string }; Returns: Json }
      delete_resume_bullet: { Args: { p_id: string; p_tool?: string }; Returns: Json }
      add_skill_line: { Args: { p_category: string; p_body: string; p_tags?: string[]; p_tool?: string }; Returns: Json }
      update_skill_line: { Args: { p_id: string; p_category: string; p_body: string; p_tags: string[]; p_tool?: string }; Returns: Json }
      delete_skill_line: { Args: { p_id: string; p_tool?: string }; Returns: Json }
      update_resume_template: {
        Args: {
          p_id: string; p_name?: string | null; p_preamble_tex?: string | null; p_header_tex?: string | null
          p_section_order?: string[] | null; p_base_selection?: Json | null; p_base_text?: string | null; p_tool?: string; p_skills_open_tex?: string | null
        }
        Returns: Json
      }
      add_resume_template: { Args: { p_source_id: string | null; p_name: string; p_tool?: string }; Returns: Json }
      remove_resume_template: { Args: { p_id: string; p_tool?: string }; Returns: Json }
      resume_kind: { Args: { p: string }; Returns: string }
      resume_kind_ok: { Args: { p: string }; Returns: boolean }
      resume_tag_keys_ok: { Args: { p: string[] }; Returns: boolean }
      search_resume_bullets: { Args: { p_q: string; p_substring?: boolean }; Returns: Json }
      save_resume_snapshot: {
        Args: {
          p_application_id: string | null; p_reminder_id: string | null; p_template_id: string | null
          p_selection: Json; p_tex: string; p_tex_hash: string; p_tool?: string
        }
        Returns: Json
      }
      import_resume_bank: { Args: { p_payload: Json; p_tool?: string }; Returns: Json }
      import_liftoff: { Args: { p_sets: Json; p_tool?: string }; Returns: Json }
      import_journal_entries: {
        Args: { p_entries: Json; p_journal_id: string; p_kind: string }
        Returns: Json
      }
      import_applications: { Args: { p_rows: Json; p_duplicates: string; p_tool?: string }; Returns: Json }
      import_status: { Args: { p_status: string; p_default: string }; Returns: string }
      owner_today: { Args: never; Returns: string }
      opportunity_id: { Args: { p_record_id: string }; Returns: string }
      set_application_status_stage: {
        Args: { p_closure_reason?: string; p_stage: string; p_status_id: string; p_tool?: string }
        Returns: Json
      }
      status_stage: {
        Args: { p_status: string }
        Returns: { closure_reason: string; stage: string }[]
      }
      set_opportunity_details: {
        Args: { p_employment_type: string; p_location: string; p_record_id: string; p_tool?: string }
        Returns: Json
      }
      get_opportunity_details: { Args: { p_record_id: string }; Returns: Json }
      add_callback_update: {
        Args: {
          p_body: string
          p_callback_id: string
          p_parent_id?: string
          p_tool?: string
        }
        Returns: Json
      }
      edit_callback_update: {
        Args: { p_body: string; p_id: string; p_tool?: string }
        Returns: Json
      }
      delete_callback_update: {
        Args: { p_id: string; p_tool?: string }
        Returns: Json
      }
      add_experience: {
        Args: {
          p_category: string
          p_completed?: boolean
          p_note?: string
          p_rating?: number
          p_recommended_by?: string
          p_title: string
          p_tool?: string
        }
        Returns: Json
      }
      complete_experience: {
        Args: {
          p_id: string
          p_note?: string
          p_rating?: number
          p_tool?: string
        }
        Returns: Json
      }
      delete_experience: {
        Args: {
          p_id: string
          p_tool?: string
        }
        Returns: Json
      }
      apply_inbox_update: { Args: { p_id: string }; Returns: Json }
      set_inbox_scan: { Args: { p_enabled: boolean }; Returns: Json }
      add_spend_category: { Args: { p_name: string; p_tool?: string }; Returns: Json }
      rename_spend_category: { Args: { p_id: string; p_name: string; p_tool?: string }; Returns: Json }
      remove_spend_category: { Args: { p_id: string; p_tool?: string }; Returns: Json }
      move_spend_category: { Args: { p_id: string; p_by: number; p_tool?: string }; Returns: Json }
      spend_category_for: { Args: { p_key: string }; Returns: string }
      add_application_status: { Args: { p_name: string; p_tool?: string }; Returns: Json }
      refile_deleted_journal: { Args: { p_id: string; p_kind: string; p_journal_id?: string }; Returns: Json }
      remove_journal: { Args: { p_id: string; p_tool?: string }; Returns: Json }
      rename_application_status: { Args: { p_id: string; p_name: string; p_tool?: string }; Returns: Json }
      rename_journal: { Args: { p_id: string; p_name: string; p_tool?: string }; Returns: Json }
      remove_application_status: { Args: { p_id: string; p_tool?: string }; Returns: Json }
      move_application_status: { Args: { p_id: string; p_by: number; p_tool?: string }; Returns: Json }
      application_status_name: { Args: { p_status: string }; Returns: string }
      add_experience_category: { Args: { p_name: string; p_tool?: string }; Returns: Json }
      rename_experience_category: { Args: { p_id: string; p_name: string; p_tool?: string }; Returns: Json }
      remove_experience_category: { Args: { p_id: string; p_tool?: string }; Returns: Json }
      move_experience_category: { Args: { p_id: string; p_by: number; p_tool?: string }; Returns: Json }
      set_spending_window: { Args: { p_since: string; p_days: number; p_tool?: string }; Returns: Json }
      save_saved_spend: { Args: { p_name: string; p_aliases: string[]; p_amount: number | null; p_category: string; p_tool?: string; p_meal_id?: string | null }; Returns: Json }
      update_saved_spend: { Args: { p_id: string; p_name: string; p_aliases: string[]; p_amount: number | null; p_category: string; p_tool?: string; p_meal_id?: string | null; p_set_meal?: boolean }; Returns: Json }
      set_resume_template_line_fit: { Args: { p_id: string; p_line_fit: Json | null; p_tool?: string }; Returns: Json }
      set_meal_spend: { Args: { p_meal_id: string; p_spend_id: string | null; p_tool?: string; p_amount_if_blank?: number | null }; Returns: Json }
      undo_actions: { Args: { p_ids: string[]; p_main: string }; Returns: Json }
      unlink_meal_spends: { Args: { p_meal_id: string; p_except: string | null; p_tool: string }; Returns: string }
      delete_saved_spend: { Args: { p_id: string; p_tool?: string }; Returns: Json }
      log_saved_spend: { Args: { p_date: string; p_id: string; p_count?: number; p_amount?: number | null; p_tool?: string }; Returns: Json }
      letter_picture_counts: {
        Args: never
        Returns: {
          id: string
          n: number
        }[]
      }
      letter_picture_letter: { Args: { p_name: string }; Returns: string | null }
      opened_letters: {
        Args: never
        Returns: {
          body: string
          deliver_at: string
          email_error: string | null
          emailed_at: string | null
          id: string
          opened_at: string
          written_at: string
        }[]
      }
      add_application_reminder: {
        Args: {
          p_company: string
          p_date: string
          p_position: string
          p_tool?: string
        }
        Returns: Json
      }
      add_exercise: {
        Args: { p_aliases?: string[]; p_name: string; p_tool?: string }
        Returns: Json
      }
      add_job: {
        Args: {
          p_applied?: boolean
          p_company: string
          p_date: string
          p_jd: string
          p_position: string
          p_status?: string
          p_tool?: string
          p_url: string
        }
        Returns: Json
      }
      add_holding: {
        Args: {
          p_fund: string
          p_shares: number
          p_tool?: string
          p_value: number
        }
        Returns: Json
      }
      turn_on_private_journals: {
        Args: { p_public_key: string; p_wrapped_private_key: string; p_recovery_wrapped_data_key: string; p_wrapped_recovery_key: string; p_credential_id: string; p_prf_salt: string; p_wrapped_data_key: string }
        Returns: Json
      }
      add_private_journal_passkey: { Args: { p_credential_id: string; p_prf_salt: string; p_wrapped_data_key: string }; Returns: Json }
      finish_private_journal_encryption: { Args: Record<PropertyKey, never>; Returns: Json }
      forget_private_journal_history: { Args: Record<PropertyKey, never>; Returns: Json }
      seal_deleted_private_text: { Args: { p_table: string; p_id: string; p_text: string | null; p_title?: string | null }; Returns: Json }
      private_journal_public_key: { Args: Record<PropertyKey, never>; Returns: string | null }
      add_journal: { Args: { p_name: string; p_tool?: string }; Returns: Json }
      add_journal_entry: {
        Args: { p_kind: string; p_date: string; p_body: string; p_title: string; p_journal_id?: string }
        Returns: Json
      }
      add_note: {
        Args: {
          p_body: string
          p_date: string
          p_journal_id?: string
          p_kind: string
          p_tool?: string
        }
        Returns: Json
      }
      add_phase: {
        Args: {
          p_calories: number
          p_description: string
          p_end: string
          p_name: string
          p_protein: number
          p_start: string
          p_tool?: string
        }
        Returns: Json
      }
      add_reminder: {
        Args: {
          p_body: string
          p_date: string
          p_due: string
          p_surface?: string
          p_tool?: string
        }
        Returns: Json
      }
      add_recurring_reminder: {
        Args: {
          p_body: string
          p_month: number
          p_month_day: number
          p_repeats: string
          p_start: string
          p_tool?: string
          p_weekdays: number[]
        }
        Returns: Json
      }
      add_season: {
        Args: {
          p_ends?: string
          p_name: string
          p_plan: string
          p_starts?: string
          p_tool?: string
        }
        Returns: Json
      }
      add_season_note: {
        Args: {
          p_body: string
          p_date: string
          p_label: string
          p_season_id: string
          p_tool?: string
        }
        Returns: Json
      }
      add_subscription: {
        Args: {
          p_amount: number
          p_cadence: string
          p_date: string
          p_name: string
          p_note?: string
          p_tool?: string
        }
        Returns: Json
      }
      application_for: { Args: { p_company: string }; Returns: string }
      apply_application_reminder: {
        Args: {
          p_date: string
          p_id: string
          p_resume_name?: string
          p_tool?: string
        }
        Returns: Json
      }
      chat_day: {
        Args: { p_day: string }
        Returns: {
          created_at: string
          followups: Json
          id: string
          response: Json
          tab: string
          text: string
        }[]
      }
      chat_days: {
        Args: never
        Returns: {
          day: string
          n: number
        }[]
      }
      check_phase: {
        Args: {
          p_calories: number
          p_end: string
          p_protein: number
          p_start: string
        }
        Returns: string
      }
      complete_reminder: {
        Args: { p_id: string; p_tool?: string }
        Returns: Json
      }
      default_user_id: { Args: never; Returns: string }
      delete_application: {
        Args: { p_id: string; p_tool?: string }
        Returns: Json
      }
      delete_break: { Args: { p_id: string; p_tool?: string }; Returns: Json }
      delete_callback: {
        Args: { p_id: string; p_tool?: string }
        Returns: Json
      }
      delete_checking_balance: {
        Args: { p_id: string; p_tool?: string }
        Returns: Json
      }
      delete_food: { Args: { p_id: string; p_tool?: string }; Returns: Json }
      delete_food_entry: {
        Args: { p_id: string; p_tool?: string }
        Returns: Json
      }
      delete_holding: { Args: { p_id: string; p_tool?: string }; Returns: Json }
      delete_leetcode: {
        Args: { p_id: string; p_tool?: string }
        Returns: Json
      }
      delete_meal: { Args: { p_id: string; p_tool?: string }; Returns: Json }
      delete_note: { Args: { p_id: string; p_tool?: string }; Returns: Json }
      delete_phase: { Args: { p_id: string; p_tool?: string }; Returns: Json }
      delete_run: { Args: { p_id: string; p_tool?: string }; Returns: Json }
      delete_season: { Args: { p_id: string; p_tool?: string }; Returns: Json }
      delete_season_note: {
        Args: { p_id: string; p_tool?: string }
        Returns: Json
      }
      delete_set: { Args: { p_id: string; p_tool?: string }; Returns: Json }
      delete_spending: {
        Args: { p_id: string; p_tool?: string }
        Returns: Json
      }
      delete_subscription: {
        Args: { p_id: string; p_tool?: string }
        Returns: Json
      }
      delete_transaction: {
        Args: { p_id: string; p_tool?: string }
        Returns: Json
      }
      delete_weight: { Args: { p_id: string; p_tool?: string }; Returns: Json }
      delete_workout: { Args: { p_id: string; p_tool?: string }; Returns: Json }
      dismiss_application_reminder: {
        Args: { p_id: string; p_tool?: string }
        Returns: Json
      }
      dismiss_reminder: {
        Args: { p_id: string; p_tool?: string }
        Returns: Json
      }
      finance_snapshot: { Args: never; Returns: undefined }
      // Delete account (20261212140000_delete_account).
      account_storage_paths: {
        Args: { p_user: string }
        Returns: { bucket: string; path: string }[]
      }
      delete_account_rows: {
        Args: { p_user: string; p_files?: number }
        Returns: Json
      }
      // Feature switches (20261212110000_user_features).
      revoke_user_tokens: {
        Args: { p_user: string }
        Returns: Database["public"]["Tables"]["account_access"]["Row"]
      }
      set_account_disabled: {
        Args: { p_user: string; p_disabled: boolean; p_reason?: string | null }
        Returns: Database["public"]["Tables"]["account_access"]["Row"]
      }
      set_user_ai: {
        Args: { p_user: string; p_on: boolean }
        Returns: Database["public"]["Tables"]["account_access"]["Row"]
      }
      set_my_ai: {
        Args: { p_on: boolean; p_tool?: string }
        Returns: Json
      }
      set_api_caps: {
        Args: { p_user: string; p_daily: number | null; p_monthly: number | null }
        Returns: Database["public"]["Tables"]["api_caps"]["Row"]
      }
      api_budget: {
        Args: { p_user?: string; p_long_above?: Json }
        Returns: Json
      }
      owner_user_overview: {
        Args: { p_since: string }
        Returns: {
          user_id: string
          email: string | null
          joined_at: string
          last_active_at: string | null
          disabled_at: string | null
          tokens_revoked_at: string | null
          reason: string | null
          usage: Json
        }[]
      }
      owner_user_activity: {
        Args: { p_user_id?: string | null }
        Returns: {
          user_id: string
          tracker: string
          entries: number
          last_at: string
        }[]
      }
      update_onboarding: { Args: { p_changes: Json }; Returns: Json }
      save_health_setup: { Args: { p_changes: Json }; Returns: Json }
      record_first_log: { Args: { p_path: string }; Returns: Json }
      log_onboarding_event: { Args: { p_name: string; p_value?: Json | null }; Returns: undefined }
      check_invite: { Args: { p_email: string; p_code?: string | null }; Returns: string }
      add_invite: { Args: { p_email: string; p_ai_enabled?: boolean }; Returns: Json }
      remove_invite: { Args: { p_id: string }; Returns: Json }
      add_beta_candidate: { Args: { p_name: string; p_contact?: string | null; p_notes?: string; p_status?: string; p_updates?: string; p_feedback?: string }; Returns: Json }
      update_beta_candidate: { Args: { p_id: string; p_name: string; p_contact?: string | null; p_notes?: string; p_status?: string; p_updates?: string | null; p_feedback?: string | null }; Returns: Json }
      remove_beta_candidate: { Args: { p_id: string }; Returns: Json }
      add_beta_candidate_entry: { Args: { p_candidate_id: string; p_kind: string; p_body: string; p_noted_on?: string | null }; Returns: Json }
      update_beta_candidate_entry: { Args: { p_id: string; p_body: string; p_noted_on: string }; Returns: Json }
      remove_beta_candidate_entry: { Args: { p_id: string }; Returns: Json }
      set_beta_candidate_status: { Args: { p_id: string; p_status: string }; Returns: Json }
      set_beta_candidate_account: { Args: { p_id: string; p_email: string }; Returns: Json }
      set_feature: {
        Args: { p_feature: string; p_on: boolean }
        Returns: Json
      }
      feature_on: {
        Args: { p_feature: string }
        Returns: boolean
      }
      google_status: {
        Args: never
        Returns: {
          email: string
          scope: string
          updated_at: string
        }[]
      }
      // Job attachments (20261208150000_job_attachments).
      add_job_attachment: {
        Args: { p_application_id: string | null; p_reminder_id: string | null; p_kind: string; p_text: string; p_label?: string | null; p_tool?: string }
        Returns: Json
      }
      attach_job_file: {
        Args: { p_application_id: string | null; p_reminder_id: string | null; p_path: string; p_name: string; p_label?: string | null; p_tool?: string }
        Returns: Json
      }
      begin_job_attachment_purge: { Args: { p_orphans: string[]; p_rows: Json; p_tool?: string }; Returns: Json }
      job_attachment_counts: { Args: never; Returns: Json }
      job_attachment_default_label: { Args: { p_kind: string; p_text: string }; Returns: string }
      job_attachment_orphan_paths: { Args: never; Returns: string[] }
      job_attachment_parent: { Args: { p_application_id: string | null; p_reminder_id: string | null }; Returns: Json }
      job_attachment_path_state: { Args: { p_path: string }; Returns: string }
      job_attachment_purge_status: { Args: never; Returns: Json }
      job_attachment_row_version: { Args: { p_id: string }; Returns: number }
      job_attachment_types: { Args: never; Returns: string[] }
      create_document: {
        Args: {
          p_kind: string; p_name: string; p_document_id?: string | null; p_path?: string | null; p_file_name?: string | null
          p_url?: string | null; p_from_version_id?: string | null; p_label?: string | null
          p_copied_from_table?: string | null; p_copied_from_id?: string | null; p_tool?: string
        }
        Returns: Json
      }
      add_document_version: {
        Args: {
          p_document_id: string; p_path?: string | null; p_file_name?: string | null; p_url?: string | null
          p_from_version_id?: string | null; p_label?: string | null; p_make_current?: boolean
          p_copied_from_table?: string | null; p_copied_from_id?: string | null; p_tool?: string
        }
        Returns: Json
      }
      update_document: { Args: { p_document_id: string; p_name?: string | null; p_kind?: string | null; p_tool?: string }; Returns: Json }
      set_document_working_copy: { Args: { p_document_id: string; p_version_id: string | null; p_tool?: string }; Returns: Json }
      set_document_version_label: { Args: { p_version_id: string; p_label: string | null; p_tool?: string }; Returns: Json }
      add_contact: {
        Args: { p_name: string; p_organization?: string | null; p_role?: string | null; p_kind?: string | null; p_email?: string | null; p_phone?: string | null; p_link?: string | null; p_notes?: string | null; p_tool?: string }
        Returns: Json
      }
      update_contact: {
        Args: { p_contact_id: string; p_name: string; p_organization: string | null; p_role: string | null; p_kind: string | null; p_email: string | null; p_phone: string | null; p_link: string | null; p_notes: string | null; p_tool?: string }
        Returns: Json
      }
      archive_contact: { Args: { p_contact_id: string; p_archived?: boolean; p_tool?: string }; Returns: Json }
      remove_contact: { Args: { p_contact_id: string; p_tool?: string }; Returns: Json }
      set_contact_follow_up: { Args: { p_contact_id: string; p_body: string; p_due: string | null; p_date: string; p_tool?: string }; Returns: Json }
      clear_contact_follow_up: { Args: { p_contact_id: string; p_tool?: string }; Returns: Json }
      link_contact_opportunity: { Args: { p_contact_id: string; p_record_id: string; p_relationship?: string | null; p_tool?: string }; Returns: Json }
      set_contact_link_relationship: { Args: { p_link_id: string; p_relationship: string | null; p_tool?: string }; Returns: Json }
      unlink_contact_opportunity: { Args: { p_link_id: string; p_tool?: string }; Returns: Json }
      add_contact_interaction: {
        Args: { p_contact_id: string; p_occurred_on: string; p_kind: string; p_summary?: string | null; p_record_id?: string | null; p_tool?: string }
        Returns: Json
      }
      update_contact_interaction: {
        Args: { p_interaction_id: string; p_occurred_on: string; p_kind: string; p_summary: string | null; p_record_id: string | null; p_tool?: string }
        Returns: Json
      }
      remove_contact_interaction: { Args: { p_interaction_id: string; p_tool?: string }; Returns: Json }
      list_opportunity_contacts: {
        Args: { p_record_id: string }
        Returns: Database["public"]["Tables"]["contact_opportunities"]["Row"][]
      }
      resolve_opportunity_ids: { Args: { p_ids: string[] }; Returns: { stored_id: string; opportunity_id: string }[] }
      archive_document: { Args: { p_document_id: string; p_archived?: boolean; p_tool?: string }; Returns: Json }
      remove_document: { Args: { p_document_id: string; p_tool?: string }; Returns: Json }
      change_document_version: { Args: { p_version_id: string; p_change: string; p_tool?: string }; Returns: Json }
      link_document_version: { Args: { p_record_id: string; p_version_id: string; p_use?: string; p_tool?: string }; Returns: Json }
      set_opportunity_document_use: { Args: { p_id: string; p_use: string; p_tool?: string }; Returns: Json }
      unlink_opportunity_document: { Args: { p_id: string; p_tool?: string }; Returns: Json }
      schedule_interview_event: {
        Args: {
          p_company: string; p_kind: string; p_date: string; p_time?: string | null; p_time_zone?: string | null
          p_duration_minutes?: number | null; p_round_label?: string | null; p_meeting_details?: string | null
          p_contact_details?: string | null; p_prep_notes?: string | null; p_record_id?: string | null; p_tool?: string
        }
        Returns: Json
      }
      update_interview_event: {
        Args: {
          p_callback_id: string; p_duration_minutes: number | null; p_round_label: string | null; p_meeting_details: string | null
          p_contact_details: string | null; p_prep_notes: string | null; p_tool?: string
        }
        Returns: Json
      }
      reschedule_interview_event: {
        Args: { p_callback_id: string; p_date: string; p_time?: string | null; p_time_zone?: string | null; p_note?: string | null; p_tool?: string }
        Returns: Json
      }
      set_interview_event_status: { Args: { p_callback_id: string; p_status: string; p_note?: string | null; p_tool?: string }; Returns: Json }
      link_interview_event: { Args: { p_callback_id: string; p_record_id: string | null; p_tool?: string }; Returns: Json }
      set_interview_event_reminder: { Args: { p_callback_id: string; p_body: string | null; p_tool?: string }; Returns: Json }
      interview_event_opportunities: { Args: never; Returns: { callback_id: string; opportunity_id: string | null }[] }
      add_prep_activity_type: { Args: { p_name: string; p_tool?: string }; Returns: Json }
      rename_prep_activity_type: { Args: { p_id: string; p_name: string; p_tool?: string }; Returns: Json }
      archive_prep_activity_type: { Args: { p_id: string; p_archived?: boolean; p_tool?: string }; Returns: Json }
      reorder_prep_activity_types: { Args: { p_ids: string[]; p_tool?: string }; Returns: Json }
      log_prep_entry: {
        Args: {
          p_date: string; p_activity_type_id?: string | null; p_activity_name?: string | null; p_duration_minutes?: number | null
          p_quantity?: number | null; p_unit?: string | null; p_notes?: string | null; p_resources?: string | null
          p_record_id?: string | null; p_tool?: string
        }
        Returns: Json
      }
      update_prep_entry: {
        Args: {
          p_id: string; p_date: string; p_activity_type_id: string; p_duration_minutes: number | null; p_quantity: number | null
          p_unit: string | null; p_notes: string | null; p_resources: string | null; p_record_id: string | null
          p_keep_link?: boolean; p_tool?: string
        }
        Returns: Json
      }
      remove_prep_entry: { Args: { p_id: string; p_tool?: string }; Returns: Json }
      list_opportunity_documents: {
        Args: { p_record_id: string }
        Returns: Database["public"]["Tables"]["opportunity_documents"]["Row"][]
      }
      document_path_state: { Args: { p_path: string }; Returns: string }
      list_legacy_document_files: {
        Args: never
        Returns: {
          source_table: string; source_id: string; bucket: string; path: string; file_name: string; file_type: string | null
          file_bytes: number | null; created_at: string; opportunity_id: string | null; application_id: string | null
          to_apply_id: string | null; company: string | null; position: string | null; copied_version_id: string | null
        }[]
      }
      list_job_attachments: {
        Args: { p_application_id: string | null; p_reminder_id: string | null }
        Returns: Database["public"]["Tables"]["job_attachments"]["Row"][]
      }
      remove_job_attachment: { Args: { p_id: string; p_tool?: string }; Returns: Json }
      update_job_attachment: {
        Args: { p_id: string; p_label?: string | null; p_text?: string | null; p_tool?: string }
        Returns: Json
      }
      is_owner: { Args: never; Returns: boolean }
      lc_add_alias: {
        Args: { p_alias: string; p_title: string }
        Returns: Json
      }
      lc_lookup: {
        Args: { p_title: string }
        Returns: {
          aliases: string[]
          created_at: string
          difficulty: string
          id: string
          title: string
          topic: string
        }[]
        SetofOptions: {
          from: "*"
          to: "lc_catalog"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      leetcode_counts: {
        Args: { p_from: string; p_to: string }
        Returns: {
          dimension: string
          key: string
          n: number
        }[]
      }
      log_app_error: {
        Args: {
          p_digest?: string
          p_fingerprint: string
          p_message: string
          p_route?: string
          p_source: string
          p_stack?: string
          p_user_agent?: string
          p_user_id?: string
        }
        Returns: Json
      }
      log_callback: {
        Args: {
          p_company: string
          p_date: string
          p_debrief?: string
          p_kind: string
          p_outcome?: string
          p_score?: string
          p_tool?: string
        }
        Returns: Json
      }
      log_food: {
        Args: {
          p_calories: number
          p_carbs_g?: number
          p_date: string
          p_description: string
          p_fat_g?: number
          p_protein_g: number
          p_source?: string
          p_tool?: string
        }
        Returns: Json
      }
      log_food_estimate: {
        Args: {
          p_macros?: Json
          p_calories_high: number
          p_calories_low: number
          p_date: string
          p_description: string
          p_protein_high: number
          p_protein_low: number
          p_tool?: string
        }
        Returns: Json
      }
      log_food_item: {
        Args: {
          p_date: string
          p_food_id: string
          p_servings?: number
          p_tool?: string
        }
        Returns: Json
      }
      log_leetcode: {
        Args: {
          p_date: string
          p_difficulty?: string
          p_hints?: string
          p_inferred?: boolean
          p_minutes?: number
          p_notes?: string
          p_redo?: boolean
          p_result?: string
          p_title: string
          p_tool?: string
          p_topic?: string
        }
        Returns: Json
      }
      log_run: {
        Args: {
          p_date: string
          p_distance_mi: number
          p_duration_sec: number
          p_note?: string
          p_tool?: string
        }
        Returns: Json
      }
      log_saved_meal: {
        Args: {
          p_date: string
          p_extras?: Json
          p_meal_id: string
          p_minus?: Json
          p_portions?: number
          p_spend?: boolean
          p_spend_amount?: number | null
          p_require_amount?: boolean
          p_spend_for?: string | null
          p_tool?: string
        }
        Returns: Json
      }
      log_set: {
        Args: {
          p_exercise_id: string
          p_reps: number
          p_tool?: string
          p_variant?: string
          p_weight_lb?: number
          p_workout_id: string
        }
        Returns: Json
      }
      spend_transaction: {
        Args: {
          p_amount: number
          p_category?: string
          p_date: string
          p_note?: string
          p_tool?: string
          p_transaction_id: string
          p_what: string
        }
        Returns: Json
      }
      log_spending: {
        Args: {
          p_amount: number
          p_category?: string
          p_date: string
          p_food_log_id?: string
          p_note?: string
          p_tool?: string
          p_what: string
        }
        Returns: Json
      }
      log_transaction: {
        Args: {
          p_amount: number
          p_category?: string
          p_date: string
          p_description: string
          p_note?: string
          p_tool?: string
        }
        Returns: Json
      }
      phase_overlap: {
        Args: { p_end: string; p_except: string; p_start: string }
        Returns: {
          calorie_target: number | null
          created_at: string
          deleted_at: string | null
          description: string | null
          end_date: string | null
          id: string
          name: string | null
          protein_target_g: number | null
          start_date: string
        }
        SetofOptions: {
          from: "*"
          to: "phases"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      plaid_status: {
        Args: never
        Returns: {
          env: string
          error_code: string
          id: string
          institution_name: string
          kind: string
          last_synced_at: string
          status: string
        }[]
      }
      plaid_sync_tick: { Args: never; Returns: number }
      provision_user: { Args: { p_user: string }; Returns: Json }
      run_calories: {
        Args: { p_date: string; p_distance_mi: number }
        Returns: {
          calories: number
          weight_lb: number
        }[]
      }
      save_application: {
        Args: {
          p_applied_date: string
          p_company: string
          p_position: string
          p_resume_name?: string
          p_status: string
          p_tool?: string
        }
        Returns: Json
      }
      save_break: {
        Args: {
          p_end: string
          p_label: string
          p_start: string
          p_tool?: string
        }
        Returns: Json
      }
      save_food: {
        Args: {
          p_macros?: Json
          p_aliases?: string[]
          p_calories: number
          p_name: string
          p_protein_g: number
          p_serving_amount: number
          p_serving_unit: string
          p_tool?: string
        }
        Returns: Json
      }
      save_meal: {
        Args: {
          p_aliases: string[]
          p_calories: number
          p_carbs_g?: number
          p_fat_g?: number
          p_name: string
          p_portion_unit: string
          p_protein_g: number
          p_price?: number
          p_tool?: string
        }
        Returns: Json
      }
      save_weight: {
        Args: {
          p_date: string
          p_note?: string
          p_tool?: string
          p_weight_lb: number
        }
        Returns: Json
      }
      set_application_link: {
        Args: { p_id: string; p_tool?: string; p_url: string }
        Returns: Json
      }
      set_checking_balance: {
        Args: { p_balance: number; p_date: string; p_tool?: string }
        Returns: Json
      }
      set_chess_note: {
        Args: { p_body: string; p_tool?: string; p_url: string }
        Returns: Json
      }
      set_debrief: {
        Args: { p_debrief: string; p_id: string; p_tool?: string }
        Returns: Json
      }
      set_exercise_skipped: {
        Args: {
          p_exercise_id: string
          p_skipped: boolean
          p_tool?: string
          p_workout_id: string
        }
        Returns: Json
      }
      set_food_portions: {
        Args: {
          p_date: string
          p_id: string
          p_portions: number
          p_tool?: string
        }
        Returns: Json
      }
      set_leetcode_redo: {
        Args: { p_id: string; p_redo: boolean; p_tool?: string }
        Returns: Json
      }
      set_meal_items: {
        Args: { p_items: Json; p_meal_id: string; p_tool?: string }
        Returns: Json
      }
      set_journal_entry:
        | { Args: { p_body: string; p_id: string; p_title: string }; Returns: Json }
        | {
            Args: { p_body: string; p_date: string; p_id: string; p_title: string }
            Returns: Json
          }
      capture_journal_entry: {
        Args: {
          p_id: string
          p_kind: string
          p_date: string
          p_body: string
          p_title: string
          p_journal_id: string | null
          p_body_format: string | null
        }
        Returns: Json
      }
      update_journal_category: { Args: { p_id: string; p_icon?: string; p_pinned?: boolean; p_before?: string }; Returns: Json }
      update_journal_entry: {
        Args: {
          p_body_format: string | null
          p_id: string
          p_body: string
          p_title: string
          p_date: string
          p_kind: string
          p_journal_id: string | null
        }
        Returns: Json
      }
      set_note_body: {
        Args: { p_body: string; p_id: string; p_tool?: string }
        Returns: Json
      }
      set_note_done: {
        Args: { p_done: boolean; p_id: string; p_tool?: string }
        Returns: Json
      }
      mark_season_recap_seen: {
        Args: { p_ends_on: string; p_season_id: string }
        Returns: Json
      }
      season_end_email_due: {
        Args: { p_now?: string }
        Returns: {
          ends_on: string
          kind: string
          season_id: string
          season_name: string
          starts_on: string | null
          today: string
          user_id: string
        }[]
      }
      season_end_email_tick: { Args: never; Returns: number }
      set_season_dates: {
        Args: {
          p_ends: string
          p_id: string
          p_starts: string
          p_tool?: string
        }
        Returns: Json
      }
      set_season_journal: {
        Args: { p_journal_id: string; p_kind: string; p_on: boolean; p_season_id: string }
        Returns: Json
      }
      set_subscription_cancelled: {
        Args: { p_date: string; p_id: string; p_tool?: string }
        Returns: Json
      }
      save_dashboard_layout: {
        Args: { p_archive: string[]; p_card_ids: string[]; p_groups: Json; p_home_cards: Json; p_removed_group_ids: string[]; p_unarchive: string[] }
        Returns: undefined
      }
      save_tracker_group: {
        Args: { p_card_ids: string[]; p_icon: string; p_id: string; p_member_ids: string[]; p_name: string; p_rows: Json }
        Returns: string
      }
      ungroup_tracker_group: {
        Args: { p_card_ids: string[]; p_id: string }
        Returns: undefined
      }
      set_tab_archived: {
        Args: { p_archived: boolean; p_tab: string; p_tool?: string }
        Returns: Json
      }
      set_macro_targets: {
        Args: { p_date: string; p_carbs_g: number | null; p_fat_g: number | null }
        Returns: Json
      }
      set_targets: {
        Args: {
          p_calories: number
          p_date: string
          p_protein_g: number
          p_tool?: string
        }
        Returns: Json
      }
      set_watch_on: {
        Args: { p_on: boolean; p_tool?: string }
        Returns: Json
      }
      start_workout: {
        Args: { p_date: string; p_plan_id: string; p_tool?: string }
        Returns: Json
      }
      connector_lift_bests: {
        Args: { p_from: string; p_to: string }
        Returns: {
          lift: string
          exercise: string
          bodyweight: boolean
          sessions: number
          sets: number
          best_weight: number | null
          best_reps: number | null
          e1rm: number | null
          max_reps: number | null
        }[]
      }
      connector_week: { Args: { p_from: string; p_to: string }; Returns: Json }
      connector_week_overview: { Args: { p_end: string; p_today: string }; Returns: Json }
      connector_period: { Args: { p_from: string; p_to: string; p_monthly: boolean; p_top?: number }; Returns: Json }
      connector_period_words: { Args: { p_from: string; p_to: string }; Returns: Json }
      connector_e1rm: { Args: { p_weight: number; p_reps: number }; Returns: number }
      connector_daily_weights: {
        Args: { p_from: string; p_to: string }
        Returns: { logical_date: string; weight_lb: number; note: string | null }[]
      }
      connector_lift_sessions: {
        Args: { p_exercise: string; p_from: string; p_to: string; p_after_date: string; p_after_started: string; p_limit: number }
        Returns: Json
      }
      targets_for: {
        Args: { p_date: string }
        Returns: {
          calorie_target: number
          protein_target_g: number
        }[]
      }
      undo_action: { Args: { p_action_id?: string }; Returns: Json }
      undoable_table: { Args: { p_table: string }; Returns: boolean }
      attach_resume_pdf: {
        Args: { p_application_id: string | null; p_path: string; p_reminder_id: string | null; p_tool?: string }
        Returns: Json
      }
      list_resume_files: {
        Args: { p_application_id: string | null; p_reminder_id: string | null }
        Returns: Database["public"]["Tables"]["application_resumes"]["Row"][]
      }
      begin_resume_purge: { Args: { p_orphans: string[]; p_rows: Json; p_tool?: string }; Returns: Json }
      list_resume_pdfs: {
        Args: never
        Returns: Database["public"]["Tables"]["application_resumes"]["Row"][]
      }
      remove_resume_file: { Args: { p_id: string; p_tool?: string }; Returns: Json }
      resume_orphan_paths: { Args: never; Returns: string[] }
      resume_purge_status: { Args: never; Returns: Json }
      resume_path_state: { Args: { p_path: string }; Returns: string }
      resume_pdf_name: { Args: { p_company: string; p_day: string; p_n?: number }; Returns: string }
      resume_pdf_slug: { Args: { p_company: string }; Returns: string }
      search_job_descriptions: {
        Args: { p_q: string; p_substring?: boolean }
        Returns: Json
      }
      set_job_description: {
        Args: { p_application_id: string; p_text: string; p_tool?: string }
        Returns: Json
      }
      set_reminder_job_description: {
        Args: { p_reminder_id: string; p_text: string; p_tool?: string }
        Returns: Json
      }
      set_resume_prompt: { Args: { p_text: string; p_tool?: string; p_if_current?: string }; Returns: Json }
      set_template_base_text: {
        Args: { p_id: string; p_text: string; p_tool?: string }
        Returns: Json
      }
      update_application: {
        Args: {
          p_applied_date: string
          p_company: string
          p_id: string
          p_position: string
          p_resume_name: string
          p_status: string
          p_tool?: string
        }
        Returns: Json
      }
      update_application_reminder: {
        Args: {
          p_company: string
          p_id: string
          p_noted_date: string
          p_position: string
          p_tool?: string
          p_url: string
        }
        Returns: Json
      }
      update_break: {
        Args: {
          p_end: string
          p_id: string
          p_label: string
          p_start: string
          p_tool?: string
        }
        Returns: Json
      }
      update_callback: {
        Args: {
          p_company: string
          p_date: string
          p_id: string
          p_kind: string
          p_outcome: string
          p_score: string
          p_tool?: string
        }
        Returns: Json
      }
      update_experience: {
        Args: {
          p_category: string
          p_id: string
          p_note: string
          p_rating: number
          p_recommended_by: string
          p_title: string
          p_tool?: string
        }
        Returns: Json
      }
      update_food: {
        Args: {
          p_macros?: Json
          p_aliases: string[]
          p_calories: number
          p_id: string
          p_name: string
          p_protein_g: number
          p_serving_amount: number
          p_serving_unit: string
          p_tool?: string
        }
        Returns: Json
      }
      update_food_entry: {
        Args: {
          p_calories: number
          p_carbs_g: number
          p_date: string
          p_description: string
          p_fat_g: number
          p_id: string
          p_protein_g: number
          p_tool?: string
        }
        Returns: Json
      }
      update_holding: {
        Args: {
          p_fund: string
          p_id: string
          p_shares: number
          p_tool?: string
          p_value: number
        }
        Returns: Json
      }
      update_leetcode: {
        Args: {
          p_date: string
          p_difficulty: string
          p_hints: string
          p_id: string
          p_minutes: number
          p_notes: string
          p_redo: boolean
          p_result: string
          p_title: string
          p_tool?: string
          p_topic: string
        }
        Returns: Json
      }
      update_meal: {
        Args: {
          p_aliases: string[]
          p_calories: number
          p_carbs_g: number
          p_fat_g: number
          p_id: string
          p_name: string
          p_portion_unit: string
          p_protein_g: number
          p_price?: number
          p_tool?: string
        }
        Returns: Json
      }
      update_phase: {
        Args: {
          p_calories: number
          p_description: string
          p_end: string
          p_id: string
          p_name: string
          p_protein: number
          p_start: string
          p_tool?: string
        }
        Returns: Json
      }
      update_recurring_reminder: {
        Args: {
          p_body: string
          p_id: string
          p_month: number
          p_month_day: number
          p_repeats: string
          p_start: string
          p_tool?: string
          p_weekdays: number[]
        }
        Returns: Json
      }
      update_reminder: {
        Args: {
          p_body: string
          p_due: string
          p_id: string
          p_surface?: string
          p_tool?: string
        }
        Returns: Json
      }
      update_run: {
        Args: {
          p_date: string
          p_distance_mi: number
          p_duration_sec: number
          p_id: string
          p_note: string
          p_tool?: string
        }
        Returns: Json
      }
      update_season: {
        Args: { p_id: string; p_name: string; p_plan: string; p_tool?: string }
        Returns: Json
      }
      update_season_note: {
        Args: {
          p_body: string
          p_date: string
          p_id: string
          p_label: string
          p_tool?: string
        }
        Returns: Json
      }
      update_set: {
        Args: {
          p_id: string
          p_reps: number
          p_tool?: string
          p_variant: string
          p_weight_lb: number
        }
        Returns: Json
      }
      update_settings: {
        Args: { p_changes: Json; p_tool?: string }
        Returns: Json
      }
      update_spending: {
        Args: {
          p_amount: number
          p_category: string
          p_date: string
          p_id: string
          p_note: string
          p_tool?: string
          p_what: string
        }
        Returns: Json
      }
      update_subscription: {
        Args: {
          p_amount: number
          p_cadence: string
          p_date: string
          p_id: string
          p_name: string
          p_note: string
          p_tool?: string
        }
        Returns: Json
      }
      update_transaction: {
        Args: {
          p_amount: number
          p_category: string
          p_date: string
          p_description: string
          p_id: string
          p_note: string
          p_tool?: string
        }
        Returns: Json
      }
      update_weight: {
        Args: {
          p_date: string
          p_id: string
          p_note: string
          p_tool?: string
          p_weight_lb: number
        }
        Returns: Json
      }
      update_workout: {
        Args: {
          p_date: string
          p_ended_at: string
          p_id: string
          p_started_at: string
          p_status: string
          p_tool?: string
        }
        Returns: Json
      }
      watch_tick: { Args: never; Returns: number }
      watch_tick_kind: { Args: { p_kind: string }; Returns: number }
      weekly_email_tick: { Args: never; Returns: number }
      apply_custom_tool: { Args: { p_id: string }; Returns: Json }
      reject_custom_tool: { Args: { p_id: string }; Returns: Json }
      turn_off_custom_tool: { Args: { p_name: string }; Returns: Json }
      check_custom_tool_body: { Args: { p_body: string }; Returns: string | null }
      run_custom_tool: { Args: { p_name: string; p_args: Json }; Returns: Json }
      talos_schema: { Args: { p_filter?: string | null }; Returns: Json }
    }
    Enums: {
      [_ in never]: never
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
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const
